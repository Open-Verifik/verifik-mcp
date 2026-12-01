# Contributing

## Setup

```bash
npm ci
npm test
```

Node.js 18 or newer. Tests use Node's built-in test runner (`node --test`).

## Tests

- Do not call the live Verifik API from tests, and do not spend credits. Mock `fetch`.
- Do not commit tokens, `.env` files, or customer payloads.
- A change to startup, catalog loading, tool errors, image downloads, annotations, or the HTTP server needs a unit test next to the existing ones in `tests/`.
- HTTP tests must not log or assert by printing tokens, request bodies, or lookup arguments.

## Pull requests

Open a PR against `main`. Describe the user-facing change and how you tested it. Do not bump the npm version or edit the publish workflow unless a maintainer asked for a release.

Publishing to npm and to the MCP Registry is a maintainer decision. `server.json` is the registry manifest; adding it does not publish the server.

## Secrets in the catalog

Tool descriptions come from the Verifik catalog. Do not add credentials or internal hostnames to docs or snapshots. The customer-facing API base is `https://api.verifik.co`.
