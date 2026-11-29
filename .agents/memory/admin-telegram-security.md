---
name: Admin Telegram credential handling
description: Security and operational constraints for the admin-managed Telegram alert bot.
---

Store admin-entered Telegram bot tokens only as authenticated encryption at rest; never return or log plaintext. The encryption key is domain-separated from `SESSION_SECRET`, so rotating that secret makes the stored token unreadable and requires reconfiguration from Support Bot settings.

Pair only a private chat through a short-lived, one-time Telegram `/start` challenge. Never accept group or channel chat IDs for admin alerts.

**Why:** This avoids another required secret while keeping the bot configurable from the admin app; private-only delivery matches the owner's intended use.

**How to apply:** Keep the API and admin frontend on the same database and `SESSION_SECRET`. After secret rotation, ask an admin to re-enter the bot token and reconnect the private chat.
