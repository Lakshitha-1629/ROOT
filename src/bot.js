const {
  default: makeWASocket,
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  makeInMemoryStore,
  jidNormalizedUser,
} = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const logger = pino({ level: 'silent' });
const store = makeInMemoryStore({ logger });
const sessionPath = path.join(__dirname, '..', 'auth');
const BOT_NAME = process.env.BOT_NAME || 'NoMercy';
const PREFIX = process.env.PREFIX || '.';
const OWNER_NAME = process.env.OWNER_NAME || 'NoMercy Owner';
const OWNER_NUMBER = (process.env.OWNER_NUMBER || '').replace(/\D/g, '');
const AUTO_READ = (process.env.AUTO_READ || 'false').toLowerCase() === 'true';
const STARTED_AT = Date.now();

function ensureSessionDir() {
  if (!fs.existsSync(sessionPath)) {
    fs.mkdirSync(sessionPath, { recursive: true });
  }
}

function formatDuration(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
}

function getTextContent(message) {
  if (!message) return '';

  return (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    message.buttonsResponseMessage?.selectedButtonId ||
    message.listResponseMessage?.singleSelectReply?.selectedRowId ||
    message.templateButtonReplyMessage?.selectedId ||
    message.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson ||
    ''
  );
}

function normalizeCommand(rawText) {
  const text = rawText.trim();
  if (!text.startsWith(PREFIX)) {
    return null;
  }

  const withoutPrefix = text.slice(PREFIX.length).trim();
  if (!withoutPrefix) {
    return null;
  }

  const [command, ...args] = withoutPrefix.split(/\s+/);
  return {
    command: command.toLowerCase(),
    args,
  };
}

function buildMenu(pushName = 'friend') {
  return [
    `👋 Hello ${pushName},`,
    `I am *${BOT_NAME}* WhatsApp bot.`,
    '',
    `*Available Commands*`,
    `${PREFIX}menu - show this menu`,
    `${PREFIX}ping - check bot speed`,
    `${PREFIX}alive - bot status`,
    `${PREFIX}owner - owner details`,
    `${PREFIX}time - current UTC time`,
    `${PREFIX}say <text> - repeat your text`,
  ].join('\n');
}

async function sendMessage(sock, jid, text, quoted) {
  return sock.sendMessage(jid, { text }, { quoted });
}

async function handleCommand(sock, msg, parsed) {
  const jid = msg.key.remoteJid;
  const senderName = msg.pushName || 'friend';

  switch (parsed.command) {
    case 'menu':
    case 'help':
      await sendMessage(sock, jid, buildMenu(senderName), msg);
      break;

    case 'ping': {
      const start = Date.now();
      await sendMessage(sock, jid, '🏓 Pinging...', msg);
      const latency = Date.now() - start;
      await sendMessage(sock, jid, `✅ Pong! Response time: *${latency}ms*`, msg);
      break;
    }

    case 'alive':
    case 'status':
      await sendMessage(
        sock,
        jid,
        [
          `🤖 *${BOT_NAME}* is online.`,
          `⏱️ Uptime: *${formatDuration(Date.now() - STARTED_AT)}*`,
          `🔐 Session: *multi-file auth*`,
        ].join('\n'),
        msg,
      );
      break;

    case 'owner':
      await sendMessage(
        sock,
        jid,
        [
          `👤 Owner: *${OWNER_NAME}*`,
          OWNER_NUMBER ? `📞 Contact: wa.me/${OWNER_NUMBER}` : '📞 Contact number not configured.',
        ].join('\n'),
        msg,
      );
      break;

    case 'time':
      await sendMessage(
        sock,
        jid,
        `🕒 UTC time: *${new Date().toISOString().replace('T', ' ').replace('Z', ' UTC')}*`,
        msg,
      );
      break;

    case 'say':
      await sendMessage(
        sock,
        jid,
        parsed.args.length ? parsed.args.join(' ') : '⚠️ Give me a message to repeat.',
        msg,
      );
      break;

    default:
      await sendMessage(
        sock,
        jid,
        `❌ Unknown command *${parsed.command}*\nUse *${PREFIX}menu* to see all commands.`,
        msg,
      );
  }
}

async function startBot() {
  ensureSessionDir();

  const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
    logger,
    browser: [BOT_NAME, 'Chrome', '1.0.0'],
  });

  store.bind(sock.ev);

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log(`\nScan the QR code below to connect ${BOT_NAME}:\n`);
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'open') {
      console.log(`✅ ${BOT_NAME} is connected and ready.`);
    }

    if (connection === 'close') {
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      console.log(`⚠️ Connection closed (status: ${statusCode || 'unknown'}).`);

      if (shouldReconnect) {
        console.log('🔄 Reconnecting...');
        startBot().catch((error) => {
          console.error('❌ Failed to reconnect:', error);
        });
      } else {
        console.log('❌ Logged out. Delete the auth folder and scan again.');
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') {
      return;
    }

    const msg = messages[0];
    if (!msg?.message || msg.key.fromMe) {
      return;
    }

    const jid = jidNormalizedUser(msg.key.remoteJid);
    const rawText = getTextContent(msg.message);
    const parsed = normalizeCommand(rawText);

    if (AUTO_READ) {
      await sock.readMessages([msg.key]).catch(() => null);
    }

    if (!parsed) {
      return;
    }

    console.log(`📩 Command received from ${jid}: ${rawText}`);

    try {
      await handleCommand(sock, msg, parsed);
    } catch (error) {
      console.error('❌ Error while handling command:', error);
      await sendMessage(sock, jid, '❌ Something went wrong while running that command.', msg);
    }
  });
}

startBot().catch((error) => {
  console.error('❌ Failed to start bot:', error);
  process.exit(1);
});
