# Cloudflare Operations Runbook Template

Use this as the project-local runbook next to your `cloudflare-deploy-tools.config.jsonc`.
Do not commit account tokens, secret values, private keys, or live incident notes that expose
private users.

## Source Of Truth

| Surface | Source |
| --- | --- |
| Worker bindings, routes, and vars | `wrangler.jsonc` |
| Deployment shortcuts | `cloudflare-deploy-tools.config.jsonc` |
| D1 migrations | `migrations/*.sql` |
| Production secrets | `wrangler secret put` or protected CI secrets |
| Local Cloudflare auth | Wrangler OAuth or ignored `.env.cloudflare` |

## Golden Commands

```sh
npm run typecheck
npm test
npx cfdt d1:list
npx cfdt d1:migrate
npx cfdt deploy:worker -- --dry-run
npx cfdt deploy --message "Short release reason"
npx cfdt smoke
```

## Deployment Order

1. Run local checks.
2. Apply remote D1 migrations before deploying Worker code that depends on the new schema.
3. Deploy the Worker with a short message.
4. Deploy Pages when the static admin or site changed.
5. Run smoke checks against public health endpoints and protected admin surfaces.
6. Record any changed Worker version IDs, Pages deployment URLs, or manual dashboard changes.

## Secret Handling

Keep local token material in ignored files such as `.env.cloudflare`.

```sh
printf '%s' "$SESSION_SECRET" | npx cfdt secret:put SESSION_SECRET
npx cfdt secret:put API_TOKEN --from-env API_TOKEN
npx cfdt secret:put PAGES_SECRET --pages --project-name example-admin --from-env PAGES_SECRET
```

Before opening a PR or release:

```sh
git status --short
git check-ignore -v .env.cloudflare .dev.vars .wrangler
```

## Manual Dashboard Changes

Record any dashboard-only changes here, especially:

- Cloudflare Access applications and policies.
- Pages custom domains.
- DNS records.
- Email Routing rules.
- WAF or rate-limiting rules.
- Token scope changes.
