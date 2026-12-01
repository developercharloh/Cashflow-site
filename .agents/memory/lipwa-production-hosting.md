---
name: Lipwa Tasks hosting
description: Hosting and migration constraints for Lipwa Tasks production
---

Production must not depend on Replit hosting. The user says the project has moved to a new Vercel account and wants all production components migrated or reconnected there, including Neon. Neon is a separate provider, so its database must be moved to the intended Neon account/org or explicitly retained and securely reconnected to the new Vercel project.

**Why:** The user wants the new Vercel account to be the production home for the project and its dependencies.

**How to apply:** Before any cutover, inventory the old and new Vercel projects, domains, environment variables, deploy hooks, API routes, storage, and Neon ownership/configuration. Preserve existing production data; verify connectivity and app behavior on the destination before switching traffic. Keep Replit only as a temporary source for one-time migration, not as a production runtime dependency.

## Active Vercel destination
The user confirmed the new production account is `qantumfxbot-7389`, under the Kyalo team (`kyalo1`). `elite-signals-pro` serves `lipwatasks.site`; `taskearn-admin` serves `taskearn-admin.vercel.app`. Both projects are linked to `developercharloh/Cashflow-site` on `main`.

**Why:** The user asked to remember the new account, and the installed Vercel connector points to a different account.

**How to apply:** Use `VERCEL_NEW_ACCOUNT_TOKEN` with the Kyalo team for production configuration and deployments. Verify both project aliases and the deployed `main` commit; do not use the installed Vercel connector for this account.

The new user-app project does not inherit variables from Replit or the admin project. Its production API requires `DATABASE_URL` and `SESSION_SECRET` to be set explicitly; check both project-level and team-shared variables after account changes.

**Why:** Missing these variables caused all API functions in the new user-app deployment to return 500.

**How to apply:** Before promoting a new Vercel deployment, verify the required runtime variables are present in the exact project and target environment, then check a health endpoint and one protected route.

## Vercel shared environment variables
- PayHero and other shared secrets are stored as team-level Vercel variables, not project-level variables. Verify that each shared variable is linked to the intended project and targets Production.

**Why:** The Vercel project environment-variable endpoint returned no project variables even though the user had correctly configured the values in the team's Shared tab.

**How to apply:** Query the team shared-variable list filtered by project and inspect only variable names, targets, and project links. Never read or log secret values.
