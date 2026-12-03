# Focus Resource Hub v1

Source snapshot of published Site version 22, from commit `879a9ad690371bcf002a64c66f1c7da95dfa324a`.

## Build

Use Node.js 22.13 or later and pnpm 11.25.0 (pinned in `package.json`).

```sh
pnpm install --frozen-lockfile
npm run build
```

The build produces the Cloudflare Worker entry point at `dist/server/index.js`. Run `node tests/run.mjs` after installing dependencies to check the app against local D1.

## Deploy in a second ChatGPT account

1. Connect a GitHub account that can read this private repository and open `main` in Codex.
2. Create a new ChatGPT Site from the checkout. Set `project_id` in `.openai/hosting.json` to the new Site ID before packaging. The manifest declares the D1 binding as `DB`.
3. Apply the four SQL migrations in `drizzle/` in order to the new Site's D1 database through the Sites deployment workflow.
4. In the new Site's environment settings, set `ADMIN_EMAILS` as a secret using the email addresses of the intended ChatGPT administrators, separated by commas. Sign into `/admin` with one of those accounts to manage content.
5. The database starts empty. Add entries in `/admin` or import a separately supplied entries JSON through `/admin/import`. Publish entries to show them on `/events` and `/resources`.

The logo, favicon, styles, and browser scripts are bundled in `public/`. The repository contains the database schema and migrations. Site secrets and live entries, audit logs, and import history stay with the existing deployment.
