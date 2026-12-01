# Hosted server

`https://mcp.verifik.co/mcp` is the stateless Streamable HTTP endpoint. Claude Code, Cursor, and VS Code connect with that URL and an `Authorization: Bearer` header. Until OAuth exists, that header is required on every `/mcp` request. There is no browser sign-in. The local stdio server (`npx -y @verifik/mcp`) is unchanged and still reads `VERIFIK_API_TOKEN` from the environment.

Each HTTP request brings its own API token. The process does not fall back to `VERIFIK_API_TOKEN`, so one deployment can serve many accounts. The token is sent only to `VERIFIK_API_BASE` (default `https://api.verifik.co`). It is not written to logs, not placed in tool results, and not used as a cache key. The catalog cache key is the SHA-256 of the token.

## Run

```bash
npm ci --omit=dev
npm run start:http
```

The process listens on `0.0.0.0:8080` unless `PORT` is set. `GET /` and `HEAD /` serve the HTML landing page. `GET /favicon.svg` serves the mark. `GET /healthz` is public and returns `{ "status": "ok", "version": "<package version>" }`. Any other path returns JSON `{ "error": "not_found" }`. `POST`, `GET`, and `DELETE` on `/mcp` require a token:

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

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Listen port. `VERIFIK_MCP_HTTP_PORT` is the fallback. |
| `VERIFIK_MCP_HTTP_HOST` | `0.0.0.0` | Listen address. |
| `VERIFIK_API_BASE` | `https://api.verifik.co` | Upstream API origin. |
| `VERIFIK_MCP_CORS_ORIGINS` | empty | Comma-separated browser origins. Empty means no `Access-Control-Allow-Origin`. There is no wildcard. |
| `VERIFIK_MCP_RATE_LIMIT_RPM` | `60` | Requests per minute for each token. `0` disables the limit. |
| `VERIFIK_MCP_MAX_BODY_BYTES` | `12582912` | Maximum POST body (12 MiB). Larger bodies are HTTP 413. |
| `VERIFIK_MCP_CATALOG_CACHE_TTL_MS` | `300000` | How long a catalog stays cached for one token hash. `0` refetches every request. |
| `VERIFIK_MCP_CATALOG_CACHE_MAX` | `256` | Maximum cached catalogs in one process. |
| `VERIFIK_MCP_MAX_RESULT_CHARS` | `45000` | Tool results are cut off at this size. Large base64 images are replaced with a short note first. |
| `REDIS_URL` | unset | Optional Redis catalog cache (`redis://` or `rediss://`). When unset, catalogs stay in memory only. The cache key is a hash of the token, not the token. |
| `VERIFIK_MCP_READ_ONLY` | `false` | When true, every request is read-only. A single request can also pass `?read_only=1` or `x-verifik-read-only: true`. |
| `VERIFIK_MCP_COUNTRY` | empty | Same catalog filter as stdio, applied to every tenant on this process. |
| `VERIFIK_MCP_REQUEST_TIMEOUT_MS` | `90000` | Upstream tool-call timeout. |
| `VERIFIK_MCP_CATALOG_TIMEOUT_MS` | `15000` | Upstream catalog timeout. On timeout or a 5xx, the bundled snapshot is used and the request still runs. |

Logs are one JSON object per line on stdout: `requestId`, `httpMethod`, `path`, `mcpMethod`, `tool`, `status`, `latencyMs`, and `cache`. They do not include the token, the request body, or lookup arguments.

## Clients

- [Claude Code](clients/claude-code.md)
- [Cursor](clients/cursor.md)
- [VS Code](clients/vscode.md)
