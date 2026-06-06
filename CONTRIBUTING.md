# Contributing

Thanks for helping improve Cloudflare Deploy Tools.

## Local Checks

```sh
npm test
```

Keep new features generic. Do not add account IDs, project domains, Worker names, token values, private keys, or assumptions tied to one deployment.

## Command Design

- Prefer Wrangler for Cloudflare operations.
- Keep command specs as arrays so they do not rely on shell interpolation.
- Keep secrets out of argv when possible; prefer stdin, env files, or Wrangler-managed secrets.
- Add tests for config parsing, smoke assertions, or command behavior that can regress.

## Documentation

When adding a command, update:

- `README.md`
- `schema/cloudflare-deploy-tools.schema.json`
- An example config if users need to see the new shape
