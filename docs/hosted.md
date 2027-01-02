# Hosted server

`https://mcp.verifik.co/mcp` is the stateless Streamable HTTP endpoint. Clients can authenticate via **OAuth 2.1 PKCE browser sign-in** (with Dynamic Client Registration via `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`, scopes `mcp:read`, `mcp:verify`, `mcp:sandbox`) or send an `Authorization: Bearer <token>` / `x-api-key: <token>` header on every `/mcp` request. The local stdio server (`npx -y @verifik/mcp`) still reads `VERIFIK_API_TOKEN` from the environment.

Each HTTP request brings its own API token. The process does not fall back to `VERIFIK_API_TOKEN`, so one deployment can serve many accounts. The token is sent only to `VERIFIK_API_BASE` (default `https://api.verifik.co`). It is not written to logs, not placed in tool results, and not used as a cache key. The catalog cache key is the SHA-256 of the token.

## Run

```bash
npm ci --omit=dev
npm run start:http
```

The process listens on `0.0.0.0:8080` unless `PORT` is set. `GET /` and `HEAD /` serve the HTML landing page. `GET /favicon.svg` serves the mark. `GET /healthz` is public and returns `{ "status": "ok", "version": "<package version>" }`. OAuth 2.1 endpoints (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/oauth/register`, `/oauth/authorize`, `/oauth/token`) handle PKCE browser sign-in. Any other path returns JSON `{ "error": "not_found" }`. `POST`, `GET`, and `DELETE` on `/mcp` and `/mcp/lite` require a valid OAuth access token or API token:

```bash
curl -sS https://mcp.verifik.co/healthz
curl -sS https://mcp.verifik.co/mcp \
  -H "Authorization: Bearer $VERIFIK_API_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"0"}}}'
```

`x-api-key: <token>` is accepted as well. A missing or rejected token is HTTP 401. The body does not echo the token.

Put TLS in front of the process (Cloudflare is the intended edge for `mcp.verifik.co`). The Node process speaks plain HTTP on `PORT`.

## Docker

```bash
docker build -t verifik-mcp .
docker run --rm -p 8080:8080 \
  -e VERIFIK_MCP_CORS_ORIGINS=https://verifik.co \
  verifik-mcp
```

The image runs `node http.js` as the `node` user. Do not pass `VERIFIK_API_TOKEN` into the container. Clients send the token per request.

## Lite address: 3 tools

`https://mcp.verifik.co/mcp/lite` serves the same account with only three tools, so an assistant spends little of its context on tool definitions:

| Tool | Cost | Purpose |
| --- | --- | --- |
| `verifik_list_catalog` | Free | Find checks by `query`, `country` and `baseCategory` |
| `verifik_get_feature` | Free | Read one check's credit cost and input schema by `code` |
| `verifik_run_check` | The check's credits | Run one check: `code` plus its fields in `input` |

Sign-in, scopes, rate limit, validation, credit charging and the filters below are the same as on `/mcp`. Deletions, payments and the account tools (projects, webhooks, Sign, court-case monitoring, vehicle reports) are only on `/mcp`. There are no prompts or MCP App views here.

## Per-request filters

In addition to process-level defaults, each `/mcp` or `/mcp/lite` request can slice the tenant's cached catalog using query parameters or headers:

| Query parameter | Header | Example |
| --- | --- | --- |
| `?read_only=1` | `x-verifik-read-only: true` | Hide and refuse write/delete tools |
| `?country=CO,MX` | `x-verifik-country: CO,MX` | Scope AppFeature tools by country name or ISO code |
| `?base_category=identity` | `x-verifik-base-category: identity` | Scope AppFeature tools by category (`identity`, `company`, `transit`, `background_check`, `verification`, `OCR`) |
| `?codes=...` | `x-verifik-codes: ...` | Exact comma-separated tool/feature allowlist |
| `?smartcheck_only=1` | `x-verifik-smartcheck-only: true` | Only expose SmartCheck-enabled catalog features |

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Listen port. `VERIFIK_MCP_HTTP_PORT` is the fallback. |
| `VERIFIK_MCP_HTTP_HOST` | `0.0.0.0` | Listen address. |
| `VERIFIK_API_BASE` | `https://api.verifik.co` | Upstream API origin. |
| `VERIFIK_MCP_OAUTH_SECRET` | ephemeral | **Required in production.** Stable secret used to seal OAuth 2.1 access/refresh tokens across restarts and replicas. |
| `VERIFIK_MCP_PUBLIC_ORIGIN` | derived | Explicit public origin (e.g. `https://mcp.verifik.co`) for OAuth discovery metadata. |
| `VERIFIK_MCP_OAUTH_ISSUER` | public origin | Optional OAuth issuer override. |
| `VERIFIK_MCP_CONSENT_URL` | unset | Optional external consent UI redirect URL. |
| `VERIFIK_MCP_CORS_ORIGINS` | empty | Comma-separated browser origins. Empty means no `Access-Control-Allow-Origin`. There is no wildcard. |
| `VERIFIK_MCP_RATE_LIMIT_RPM` | `60` | Requests per minute for each token. `0` disables the limit. |
| `VERIFIK_MCP_MAX_BODY_BYTES` | `12582912` | Maximum POST body (12 MiB). Larger bodies are HTTP 413. |
| `VERIFIK_MCP_CATALOG_CACHE_TTL_MS` | `300000` | How long a catalog stays cached for one token hash. `0` refetches every request. |
| `VERIFIK_MCP_CATALOG_CACHE_MAX` | `256` | Maximum cached catalogs in one process. |
| `VERIFIK_MCP_MAX_RESULT_CHARS` | `45000` | Tool results are cut off at this size. Large base64 images are replaced with a short note first. |
| `REDIS_URL` | unset | Optional Redis cache (`redis://` or `rediss://`) for tenant catalogs and OAuth clients/codes. |
| `VERIFIK_MCP_READ_ONLY` | `false` | When true, every request is read-only. Can also be requested per call via `?read_only=1` or `x-verifik-read-only: true` or `mcp:read` OAuth scope. |
| `VERIFIK_MCP_COUNTRY` | empty | Default catalog country filter for this process. |
| `VERIFIK_MCP_REQUEST_TIMEOUT_MS` | `90000` | Upstream tool-call timeout. |
| `VERIFIK_MCP_CATALOG_TIMEOUT_MS` | `15000` | Upstream catalog timeout. On timeout or a 5xx, the bundled snapshot is used and the request still runs. |

Logs are one JSON object per line on stdout: `requestId`, `httpMethod`, `path`, `mcpMethod`, `tool`, `status`, `latencyMs`, and `cache`. They do not include the token, the request body, or lookup arguments.

## Clients

- [Claude Code](clients/claude-code.md)
- [Cursor](clients/cursor.md)
- [VS Code](clients/vscode.md)
