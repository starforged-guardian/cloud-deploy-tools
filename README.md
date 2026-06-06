# Cloudflare Deploy Tools

Cloudflare Deploy Tools is a small open-source CLI for repeatable Cloudflare admin and deployment workflows. It wraps common Wrangler commands with project-local config, preflight checks, D1 migration shortcuts, Worker and Pages deploys, secret uploads, and HTTP smoke checks.

It is intentionally generic: no account IDs, domains, Worker names, or product-specific assertions are baked in.

## What It Wraps

- `wrangler deploy` for Workers, including `--dry-run`, `--message`, and passthrough flags.
- `wrangler d1 migrations apply/list` for local or remote D1 databases.
- `wrangler pages deploy` for direct Pages uploads.
- `wrangler secret put` and `wrangler pages secret put` with stdin, env-file, or file input.
- HTTP smoke checks for health endpoints, JSON fields, text snippets, and Cloudflare Access redirects.

The command choices follow the current Cloudflare Wrangler docs for [Worker deploys](https://developers.cloudflare.com/workers/wrangler/commands/workers/), [D1 migrations](https://developers.cloudflare.com/d1/wrangler-commands/), and [Pages deploys](https://developers.cloudflare.com/workers/wrangler/commands/pages/).

## Install

In a project that already uses Wrangler:

```sh
npm install -D cloudflare-deploy-tools wrangler
```

Then create a config:

```sh
npx cfdt init
```

Or copy one of the examples:

- `examples/basic/cloudflare-deploy-tools.config.jsonc`
- `examples/monorepo/cloudflare-deploy-tools.config.jsonc`

## Package Scripts

Add shortcuts to your app's `package.json`:

```json
{
  "scripts": {
    "cf:whoami": "cfdt whoami",
    "cf:d1:migrate": "cfdt d1:migrate",
    "cf:d1:list": "cfdt d1:list",
    "cf:deploy:worker": "cfdt deploy:worker",
    "cf:deploy:pages": "cfdt deploy:pages",
    "cf:deploy": "cfdt deploy",
    "cf:smoke": "cfdt smoke"
  }
}
```

## Common Commands

```sh
npm run cf:whoami
npm run cf:d1:list
npm run cf:d1:migrate
npm run cf:deploy:worker -- --message "Fix health response"
npm run cf:deploy:worker -- --dry-run
npm run cf:deploy:pages -- --branch main
npm run cf:deploy -- --message "Production release"
npm run cf:smoke
```

Pass raw Wrangler flags after `--`:

```sh
npx cfdt deploy:worker -- --keep-vars
npx cfdt wrangler -- r2 bucket list
```

## Secret Uploads

Avoid putting secret values in shell history:

```sh
printf '%s' "$SESSION_SECRET" | npx cfdt secret:put SESSION_SECRET
npx cfdt secret:put API_TOKEN --from-env API_TOKEN
npx cfdt secret:put PRIVATE_KEY --file ./private-key.txt
npx cfdt secret:put PAGES_SECRET --pages --project-name example-admin --from-env PAGES_SECRET
```

Local env files are supported:

```sh
npx cfdt --env-file .env.cloudflare secret:put API_TOKEN --from-env API_TOKEN
```

Keep `.env.cloudflare`, `.dev.vars`, `.wrangler/`, and private key files ignored by git.

## Config

`cloudflare-deploy-tools.config.jsonc` is JSON with comments. Commands are arrays so they run without shell interpolation:

```jsonc
{
  "$schema": "./node_modules/cloudflare-deploy-tools/schema/cloudflare-deploy-tools.schema.json",
  "envFiles": [{ "path": ".env.cloudflare", "required": false }],
  "wrangler": {
    "command": ["npm", "exec", "--", "wrangler"],
    "cwd": ".",
    "logPath": ".wrangler/logs"
  },
  "checks": [["npm", "run", "typecheck"], ["npm", "test"]],
  "worker": {
    "name": "example-worker",
    "configPath": "wrangler.jsonc",
    "checks": [["npm", "run", "typecheck"]],
    "healthUrl": "https://api.example.com/health",
    "healthExpectJson": {
      "configuration.ready": true
    }
  },
  "d1": {
    "database": "example-db",
    "remote": true
  },
  "pages": {
    "projectName": "example-admin",
    "directory": "dist",
    "branch": "main",
    "predeploy": [["npm", "run", "build"]],
    "commitDirty": true
  }
}
```

For monorepos, set `wrangler.command` to your workspace exec command and point Pages/Worker commands at the right workspaces. See `examples/monorepo`.

## Smoke Checks

```jsonc
{
  "smoke": [
    {
      "name": "Worker health",
      "url": "https://api.example.com/health",
      "expectStatus": 200,
      "expectJson": {
        "configuration.ready": true
      }
    },
    {
      "name": "Admin Access redirect",
      "url": "https://admin.example.com",
      "method": "HEAD",
      "redirect": "manual",
      "expectStatus": 302,
      "expectHeaderIncludes": {
        "location": "cloudflareaccess.com"
      }
    }
  ]
}
```

## Development

```sh
npm test
```

This package has no runtime dependencies beyond Node.js and the Wrangler installation in the target project.
