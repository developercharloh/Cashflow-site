---
name: Lipwa Tasks hosting
description: Hosting and migration constraints for Lipwa Tasks production
---

Production must not depend on Replit hosting. The user says the project has moved to a new Vercel account and wants all production components migrated or reconnected there, including Neon. Neon is a separate provider, so its database must be moved to the intended Neon account/org or explicitly retained and securely reconnected to the new Vercel project.

**Why:** The user wants the new Vercel account to be the production home for the project and its dependencies.

**How to apply:** Before any cutover, inventory the old and new Vercel projects, domains, environment variables, deploy hooks, API routes, storage, and Neon ownership/configuration. Preserve existing production data; verify connectivity and app behavior on the destination before switching traffic. Keep Replit only as a temporary source for one-time migration, not as a production runtime dependency.

## Vercel shared environment variables
- PayHero and other shared secrets are stored as team-level Vercel variables, not project-level variables. Verify that each shared variable is linked to the intended project and targets Production.

**Why:** The Vercel project environment-variable endpoint returned no project variables even though the user had correctly configured the values in the team's Shared tab.

**How to apply:** Query the team shared-variable list filtered by project and inspect only variable names, targets, and project links. Never read or log secret values.
