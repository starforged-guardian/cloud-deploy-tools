# Security Policy

Please do not report secret values or private Cloudflare account details in public issues.

## Supported Versions

The current `0.x` line receives security fixes.

## Reporting A Vulnerability

Open a private security advisory on the project host, or contact the maintainers through the repository security contact once one is published.

## Secret Handling Expectations

This tool is designed to avoid printing secret values. Users are still responsible for:

- Keeping `.env.cloudflare`, `.dev.vars`, `.wrangler/`, private keys, and token files out of git.
- Using least-privilege Cloudflare API tokens when token auth is required.
- Rotating exposed Worker, Pages, or account secrets immediately.
