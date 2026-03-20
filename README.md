# NoMercy WhatsApp Bot

A simple WhatsApp bot starter built with **Baileys**. It supports QR login, multi-file session storage, and a few starter commands you can extend.

## Features

- QR-based WhatsApp login
- Persistent multi-file auth session in `auth/`
- Configurable bot name, owner details, prefix, and auto-read
- Starter commands for menu, ping, alive, owner, time, and say
- Clean base structure for adding more commands later

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy environment config:

   ```bash
   cp .env.example .env
   ```

3. Edit `.env` and update the values you want.

## Run the bot

```bash
npm start
```

When the bot starts for the first time, scan the QR code shown in the terminal using WhatsApp Linked Devices.

## Commands

- `.menu` or `.help`
- `.ping`
- `.alive`
- `.owner`
- `.time`
- `.say your message`

## Project structure

```text
.
├── .env.example
├── package.json
├── README.md
└── src/
    └── bot.js
```

## Notes

- The auth session is saved in the `auth/` folder after login.
- If WhatsApp logs the bot out, delete `auth/` and connect again.
- You can add your own command cases inside `handleCommand()` in `src/bot.js`.
