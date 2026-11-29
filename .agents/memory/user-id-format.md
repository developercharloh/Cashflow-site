---
name: User ID format
description: Product requirement for the copyable account ID shown on user profiles
---

User profile IDs must be unique, exactly 10 characters, contain both letters and numbers, and have no `LT` prefix. Apply this to existing accounts as well as newly created accounts.

**Why:** The user said the long prefixed ID was difficult to use and requested a short mixed-character ID for every user.

**How to apply:** Keep the database generation and validation rules aligned with the profile value that users copy and share.
