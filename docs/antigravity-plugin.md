# Verifik Antigravity Plugin

The **Verifik Antigravity Plugin** bundles the remote Verifik Streamable HTTP MCP server (`antigravity-plugin/mcp_config.json`), OAuth 2.1 PKCE account sign-in, interactive **Verifik Workbench** MCP App views (`ui://verifik/workbench.html`), always-on verification & confidentiality rules (`antigravity-plugin/rules/AGENTS.md`), and three KYC/KYB/SDK agent skills (`best-practices`, `kyc-screening`, `sdk-integration`).

## Plugin bundle contents

| Path | Purpose |
| --- | --- |
| `antigravity-plugin/plugin.json` | Plugin manifest, display metadata, logo, and starter prompts |
| `antigravity-plugin/mcp_config.json` | Remote Streamable HTTP MCP configuration (tracked default: `https://mcp.verifik.co/mcp`) |
| `antigravity-plugin/assets/logo.svg` | High-contrast Verifik icon (`256x256`) |
| `antigravity-plugin/rules/AGENTS.md` | Always-on credit awareness, destructive-action confirmation, and source confidentiality rules |
| `antigravity-plugin/skills/` | Bundled `best-practices`, `kyc-screening`, and `sdk-integration` skills |

> **Note:** Keep `antigravity-plugin/mcp_config.json` in the repository pointed at `https://mcp.verifik.co/mcp`. Use the installer script below to point your local Antigravity installation at `local`, `staging`, or a custom URL without modifying tracked files.

---

## Local testing loop

Follow this workflow to test OAuth 2.1, curated verification tools, and the interactive **Verifik Workbench** MCP App locally before deploying to staging.

### 1. Build the interactive MCP App bundles (if UI sources changed)

```bash
npm run build:ui
npm run build:workbench
```

This generates the self-contained single-file HTML bundles under `lib/ui/vehicle-report.html` and `lib/ui/workbench.html`.

### 2. Start the local Streamable HTTP MCP server

```bash
VERIFIK_MCP_OAUTH_SECRET="dev-local-oauth-secret-change-me" \
VERIFIK_MCP_HTTP_PORT=8080 \
node http.js
```

To test against the live Verifik staging REST API (`https://sandbox-api.verifik.co`) instead of production, add `VERIFIK_API_BASE`:

```bash
VERIFIK_MCP_OAUTH_SECRET="dev-local-oauth-secret-change-me" \
VERIFIK_MCP_HTTP_PORT=8080 \
VERIFIK_API_BASE="https://sandbox-api.verifik.co" \
node http.js
```

Verify the local server responds:

```bash
curl -sS http://127.0.0.1:8080/healthz
curl -sS http://127.0.0.1:8080/.well-known/oauth-protected-resource
curl -sS http://127.0.0.1:8080/.well-known/oauth-authorization-server
```

### 3. Install the plugin pointing to your local server

Run the installer script from the `verifik-mcp` directory:

```bash
node scripts/install-antigravity-plugin.mjs --env local
```

This copies `antigravity-plugin/` to `~/.gemini/config/plugins/verifik/` and writes `"serverUrl": "http://127.0.0.1:8080/mcp"` into the **installed** `mcp_config.json` (leaving the tracked repo file untouched).

Other installer options:

```bash
# Local server on a custom port
node scripts/install-antigravity-plugin.mjs --env local --port 8787

# Staging server (set VERIFIK_MCP_STAGING_URL or pass --url; staging-mcp.verifik.co has no DNS record yet)
VERIFIK_MCP_STAGING_URL="https://<your-staging-host>/mcp" \
  node scripts/install-antigravity-plugin.mjs --env staging

# Production server (https://mcp.verifik.co/mcp)
node scripts/install-antigravity-plugin.mjs --env prod

# Explicit URL and/or custom destination directory
node scripts/install-antigravity-plugin.mjs --url http://127.0.0.1:8080/mcp --dest /tmp/verifik-plugin
```

Antigravity discovers plugins under `~/.gemini/config/plugins/` automatically — no restart is required.

### 4. Test OAuth 2.1 discovery & PKCE sign-in in Antigravity

1. Open **Antigravity → Plugins Manager** and verify **Verifik** appears with its icon, description, and starter prompts.
2. Open the **Accounts** tab (or click **Sign in** on the Verifik plugin card).
3. Antigravity performs the full OAuth 2.1 discovery and PKCE (`S256`) flow automatically:
   - Unauthenticated `POST /mcp` returns `HTTP 401` with `WWW-Authenticate: Bearer realm="...", resource_metadata="http://127.0.0.1:8080/.well-known/oauth-protected-resource", error="invalid_token"`.
   - Client fetches RFC 9728 metadata (`/.well-known/oauth-protected-resource`) and RFC 8414 metadata (`/.well-known/oauth-authorization-server`).
   - Client registers via RFC 7591 (`POST /oauth/register`) with its loopback or `antigravity:` redirect URI.
   - Browser opens `GET /oauth/authorize` displaying the requested scopes (`mcp:read`, `mcp:verify`, `mcp:sandbox`).
   - Paste your Verifik API token from [Smart-Agent](https://ai.verifik.co) (or your staging account when `VERIFIK_API_BASE=https://sandbox-api.verifik.co`) and submit **Authorize & Connect**.
   - The server verifies the token against Verifik, redirects with a single-use authorization code, and exchanges it at `POST /oauth/token` (verifying PKCE `S256`) for AES-256-GCM sealed `vko_...` access and `vkr_...` refresh tokens.
4. Confirm the Verifik account shows as **Connected** in the Accounts tab.
   - **Scope enforcement check:** Tokens granted only `mcp:read` (without `mcp:verify`) automatically run the MCP session in read-only mode, hiding write/mutating tools.

### 5. Test Verifik Workbench across all three Antigravity surfaces

The plugin registers `verifik_open_workbench` and attaches `ui://verifik/workbench.html` (`mimeType: "text/html;profile=mcp-app"`) to both standalone entrypoints and curated tool responses:

1. **Inline chat cards**
   - Ask Antigravity to check your account status (`verifik_account_status`), inspect a document image for liveness (`verifik_document_liveness`), run an adverse media screening (`verifik_adverse_media`), generate a compliance brief (`verifik_compliance_brief`), or list SmartReports (`verifik_smart_report_summary`).
   - Verify the interactive **Verifik Workbench** card renders inline in the chat with host light/dark theme adaptation and no broken external assets.
2. **Side pane (`aux_pane`)**
   - Open **Verifik Workbench** in the Antigravity side pane.
   - Confirm it launches cleanly with empty `{}` arguments (`verifik_open_workbench`), showing account mode (`sandbox`/`live`), credit balance, and interactive quick actions (`verifik_account_status`, `verifik_smart_report_summary`).
3. **Sidebar / full-page (`global`)**
   - Launch **Verifik Workbench** from the Antigravity sidebar.
   - Verify theme variables, interactive tool refresh buttons, and clean rendering across narrow and wide viewports.

---

## Staging deployment checklist

Use this checklist before exposing a staging MCP host (for example `staging-mcp.verifik.co` once DNS is provisioned, or a temporary staging URL) for team or Antigravity QA testing.

> **DNS status note:** `staging-mcp.verifik.co` currently has **no DNS record yet** (NXDOMAIN). Until DNS and reverse-proxy routing are provisioned for a dedicated staging MCP host, install the plugin with `--url <your-staging-url>` or `VERIFIK_MCP_STAGING_URL=<your-staging-url> node scripts/install-antigravity-plugin.mjs --env staging` — or run `http.js` locally against `VERIFIK_API_BASE=https://sandbox-api.verifik.co` with `--env local`.

### 1. Container & build prerequisites

- [ ] Build the container image with `docker build` — `Dockerfile` uses a 2-stage Node 22 Alpine build: the `builder` stage runs `npm ci`, `npm run build:ui`, and `npm run build:workbench`, and the `runtime` stage installs production-only dependencies (`npm ci --omit=dev`) and copies fresh single-file `lib/ui/vehicle-report.html` and `lib/ui/workbench.html` bundles from `builder`. (For local non-Docker runs, run `npm run build:ui && npm run build:workbench` directly.)
- [ ] Run `npm test` and confirm all unit and OAuth/Workbench tests pass.
- [ ] Do **not** inject `VERIFIK_API_TOKEN` into the staging container environment — each client authenticates via OAuth 2.1 or per-request `Authorization: Bearer` headers.

### 2. Required & recommended staging environment variables

| Variable | Staging value / guidance | Purpose |
| --- | --- | --- |
| `VERIFIK_MCP_PUBLIC_ORIGIN` | `https://<your-staging-mcp-host>` (e.g. `https://staging-mcp.verifik.co` once DNS is provisioned) | Canonical external origin used in `WWW-Authenticate`, RFC 9728, and RFC 8414 metadata (prevents `http://` or internal container hostnames from leaking behind a TLS terminator) |
| `VERIFIK_MCP_OAUTH_SECRET` | High-entropy random secret (`openssl rand -hex 32`) | AES-256-GCM key seed for sealing/unsealing `vko_...` access tokens, `vkr_...` refresh tokens, and `vkt_...` consent transactions; **must be identical across all staging replicas and persist across restarts** |
| `VERIFIK_MCP_CONSENT_URL` | `https://staging.verifik.co/auth/mcp-connect` (prod: `https://ai.verifik.co/auth/mcp-connect`; local: `http://localhost:4200/auth/mcp-connect`) | Optional first-party Smart-Agent OAuth consent UI URL (mirrors `/auth/docs-connect`). When set, `GET /oauth/authorize` redirects there with a signed `vkt_...` transaction so already-signed-in users connect in one click without copy-pasting a JWT. When unset, the built-in dark consent page is served directly. |
| `VERIFIK_API_BASE` | `https://sandbox-api.verifik.co` | Routes all Verifik REST API lookups and token validations to the live Verifik staging backend (`staging-api.verifik.co` is a git branch name only and does not resolve in DNS) |
| `REDIS_URL` | `rediss://...` (or `redis://...` on private VPC) | Shared catalog cache (keys are SHA-256 hashes of tokens, never raw tokens) and multi-replica OAuth 2.1 state: DCR clients (`oauth:client:<clientId>`, 30-day TTL) and single-use AES-256-GCM-sealed authorization codes (`oauth:code:<code>`, 300s TTL, consumed atomically via `GETDEL`) |
| `PORT` | `8080` | Container listen port (`VERIFIK_MCP_HTTP_PORT` is the fallback) |
| `VERIFIK_MCP_OAUTH_ISSUER` | Unset (defaults to `VERIFIK_MCP_PUBLIC_ORIGIN`) | Override only if an external authorization server issues tokens |
| `VERIFIK_MCP_CORS_ORIGINS` | Comma-separated allowed browser origins (if needed) | Strict allow-list; never uses a wildcard |
| `VERIFIK_MCP_RATE_LIMIT_RPM` | `60` (default) | Per-token requests-per-minute limit |

> **Multi-replica OAuth persistence:** Access tokens (`vko_...`), refresh tokens (`vkr_...`), and external consent transactions (`vkt_...`) are stateless AES-256-GCM tokens that decrypt cleanly on any replica sharing `VERIFIK_MCP_OAUTH_SECRET`. When `REDIS_URL` is configured, dynamic client registrations (`oauth:client:<clientId>`, 30-day TTL) and single-use encrypted authorization codes (`oauth:code:<code>`, 300s TTL, consumed atomically with `GETDEL` and `GET`+`DEL` fallback for Redis < 6.2) are persisted in Redis so `/oauth/register` → `/oauth/authorize` → `/oauth/token` can hit any replica without sticky sessions. When `REDIS_URL` is unset (or during a transient Redis outage), `OAuthStore` falls back cleanly to in-memory Maps; configure sticky sessions or a single replica if running without Redis.

### 3. Reverse proxy / edge routes to expose

Your staging reverse proxy, load balancer, or Cloudflare edge for `staging-mcp.verifik.co` must terminate TLS (HTTPS) and forward all of the following paths to the `verifik-mcp` container on port `8080`:

| Path | Methods | Purpose |
| --- | --- | --- |
| `/mcp` | `POST`, `GET`, `DELETE`, `OPTIONS` | Streamable HTTP MCP transport |
| `/.well-known/oauth-protected-resource` | `GET`, `HEAD` | RFC 9728 Protected Resource Metadata |
| `/.well-known/oauth-protected-resource/mcp` | `GET`, `HEAD` | Path-scoped RFC 9728 metadata alias |
| `/.well-known/oauth-authorization-server` | `GET`, `HEAD` | RFC 8414 Authorization Server Metadata |
| `/oauth/register` | `POST` | RFC 7591 Dynamic Client Registration |
| `/oauth/authorize` | `GET`, `POST` | OAuth 2.1 PKCE consent UI and redirect |
| `/oauth/token` | `POST` | Token exchange (`authorization_code`) and refresh (`refresh_token`) |
| `/healthz` | `GET`, `HEAD` | Public health check (`{ "status": "ok", "version": "..." }`) |
| `/` and `/favicon.svg` *(optional)* | `GET`, `HEAD` | Server info page and icon |

Reference staging nginx configuration snippet:

```nginx
server {
    listen 443 ssl;
    server_name staging-mcp.verifik.co;

    # TLS certs managed by your staging edge / ingress
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;

    location ~ ^(/mcp/?|/\.well-known/oauth-(protected-resource(/mcp)?|authorization-server)|/oauth/(register|authorize|token)|/healthz/?|/favicon\.svg|/?)$ {
        proxy_pass http://verifik-mcp:8080;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

> **Reverse proxy checks:**
> - Keep `proxy_buffering off;` so Streamable HTTP responses are not buffered.
> - Do **not** strip `Authorization`, `WWW-Authenticate`, `Mcp-Protocol-Version`, `Mcp-Session-Id`, or `Content-Security-Policy` headers.
> - Do **not** cache `/mcp`, `/oauth/authorize`, `/oauth/token`, or `/healthz` at the CDN/edge layer (only `/.well-known/*` sets `Cache-Control: public, max-age=300`).

### 4. Staging smoke verification

After your staging host (and DNS record) is up, run these read-only checks from your workstation:

```bash
# Replace with your provisioned staging MCP origin (staging-mcp.verifik.co has no DNS record yet)
STAGING="${VERIFIK_MCP_PUBLIC_ORIGIN:-https://staging-mcp.verifik.co}"

# 1. Health check -> HTTP 200 {"status":"ok",...}
curl -sfS "$STAGING/healthz"

# 2. RFC 9728 Protected Resource Metadata -> resource == "$STAGING/mcp"
curl -sfS "$STAGING/.well-known/oauth-protected-resource"

# 3. RFC 8414 Authorization Server Metadata -> issuer == "$STAGING"
curl -sfS "$STAGING/.well-known/oauth-authorization-server"

# 4. Unauthenticated /mcp -> HTTP 401 with WWW-Authenticate resource_metadata header
curl -i -sS -X POST "$STAGING/mcp" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}'
```

Then point your local Antigravity plugin at your staging URL and test the full OAuth + Workbench flow:

```bash
VERIFIK_MCP_STAGING_URL="$STAGING/mcp" node scripts/install-antigravity-plugin.mjs --env staging
# Or pass an explicit URL directly:
node scripts/install-antigravity-plugin.mjs --url "$STAGING/mcp"
```

---

## Confidentiality & security guardrails

- **No internal source disclosure:** Tool responses, error payloads, bundled rules, and Workbench views scrub internal upstream source details. User-facing summaries must refer generically to "the official source" (or "la fuente oficial" in Spanish).
- **No credential leakage:** The HTTP server scrubs `Authorization` and `x-api-key` headers before passing requests to the MCP transport, never logs API or OAuth tokens, and keys catalog caches by token SHA-256 hash.
- **Strict CSP:** Both the OAuth consent page (`/oauth/authorize`) and the **Verifik Workbench** MCP App (`ui://verifik/workbench.html`) run without external network scripts or stylesheets.
- **Clean repo state:** Never commit local or staging URLs into `antigravity-plugin/mcp_config.json`; always use `scripts/install-antigravity-plugin.mjs` to write environment-specific URLs into the installed destination directory.
