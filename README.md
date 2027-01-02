# @verifik/mcp

Connect your AI assistant to **Verifik** — identity verification, document checks, vehicle lookups, business validation, and background screening across Latin America and worldwide. This package is a [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server that exposes the Verifik APIs your account already has access to as tools in Cursor, Claude Desktop, or any MCP client.

Each paid tool call goes straight to the Verifik REST API with your API token. Credits are charged on your Verifik account the same way as a direct API call.

## Quick start

1. **Get an API token** — sign in to [Smart-Agent](https://ai.verifik.co), open **Settings → API Tokens**, and create a token.
2. **Add the MCP server** to your client (examples below).
3. **Restart** your MCP client, then ask your assistant to verify an identity, run a background check, or look up a vehicle.

No install step is required. MCP clients run the server with:

```bash
npx -y @verifik/mcp
```

On Windows, if `npx` is not on the command path the client uses, call it through `cmd`:

```json
{
  "command": "cmd",
  "args": ["/c", "npx", "-y", "@verifik/mcp"]
}
```

### Cursor (`mcp.json`)

```json
{
  "mcpServers": {
    "verifik": {
      "command": "npx",
      "args": ["-y", "@verifik/mcp"],
      "env": {
        "VERIFIK_API_TOKEN": "YOUR_API_TOKEN",
        "VERIFIK_API_BASE": "https://api.verifik.co"
      }
    }
  }
}
```

### Claude Desktop

`~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or the equivalent config file on your OS:

```json
{
  "mcpServers": {
    "verifik": {
      "command": "npx",
      "args": ["-y", "@verifik/mcp"],
      "env": {
        "VERIFIK_API_TOKEN": "YOUR_API_TOKEN",
        "VERIFIK_API_BASE": "https://api.verifik.co"
      }
    }
  }
}
```

### CLI (stdio MCP server)

```bash
export VERIFIK_API_TOKEN="YOUR_API_TOKEN"
export VERIFIK_API_BASE="https://api.verifik.co"
npx -y @verifik/mcp
```

The server speaks MCP over stdio and reports its name as `verifik`. Point any MCP-compatible client at the same `npx` command and environment variables. An older config key named `verifik-smartcheck` still works; it is only a local label.

### Hosted (`https://mcp.verifik.co/mcp`)

Any remote-capable MCP client (Claude Code, Claude Desktop / claude.ai, ChatGPT, Antigravity, Cursor, VS Code, Codex, Zed) can connect to the hosted Streamable HTTP server using **OAuth 2.1 PKCE browser sign-in** (with Dynamic Client Registration via `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`, scopes `mcp:read`, `mcp:verify`, `mcp:sandbox`) or an API token header (`Authorization: Bearer <token>` or `x-api-key: <token>`):

```bash
# Option A: OAuth 2.1 browser sign-in
claude mcp add --transport http verifik https://mcp.verifik.co/mcp

# Option B: Direct API token header (supports per-request filters like ?country=CO&read_only=1)
claude mcp add --transport http verifik https://mcp.verifik.co/mcp \
  --header "Authorization: Bearer $VERIFIK_API_TOKEN"
```

For an assistant with limited context, `https://mcp.verifik.co/mcp/lite` exposes the same catalog through 3 tools: list the catalog, get a feature, run a check. See [docs/hosted.md](docs/hosted.md#lite-address-3-tools).

`GET /healthz` is public. `/mcp` returns HTTP 401 with a `WWW-Authenticate` OAuth discovery header when unauthenticated. Per-request query parameters (`?read_only=1`, `?country=`, `?base_category=`, `?codes=`, `?smartcheck_only=1`) and matching `x-verifik-*` headers slice the tenant catalog per request. Run the same process yourself with `npm run start:http` or the included `Dockerfile`. Environment variables, OAuth settings, CORS, rate limits, and the log format are in [docs/hosted.md](docs/hosted.md). Client snippets: [Claude Code](docs/clients/claude-code.md), [Claude Desktop](docs/clients/claude-desktop.md), [ChatGPT](docs/clients/chatgpt.md), [Cursor](docs/clients/cursor.md), [VS Code](docs/clients/vscode.md).

## Integrate in 5 minutes

1. Connect via **OAuth 2.1 browser sign-in** at `https://mcp.verifik.co/mcp` or create a token in [Smart-Agent](https://ai.verifik.co) → **Settings → API Tokens**.
2. Call `verifik_account_status` (free), then run a check such as `verifik_verify_citizen` or `colombia_api_identity_lookup`.
3. The full walkthrough is [docs/quickstart.md](docs/quickstart.md).

Install pages: [Claude Code](docs/clients/claude-code.md), [Claude Desktop](docs/clients/claude-desktop.md), [ChatGPT](docs/clients/chatgpt.md), [Cursor](docs/clients/cursor.md) (includes an Add to Cursor link), [VS Code](docs/clients/vscode.md), [Windsurf](docs/clients/windsurf.md), [Codex](docs/clients/codex.md), [Zed](docs/clients/zed.md), and the [Antigravity Plugin](docs/antigravity-plugin.md).

Field shapes, document types, and synthetic examples are in [docs/field-formats.md](docs/field-formats.md).

The copyable agent instructions are [docs/integration-prompt.md](docs/integration-prompt.md) (English and Spanish, versioned). The MCP server exposes the same text as the prompt `integrate_verifik`. The agent skill is [skills/verifik/SKILL.md](skills/verifik/SKILL.md), in the Agent Skills format, ready to move to a future `Open-Verifik/skills` repo.

`server.json` is the official MCP Registry manifest for `co.verifik/mcp`. It is not published. Making this repository public, publishing to npm with provenance, and submitting the registry entry are maintainer decisions.

## How tools are discovered

You do **not** need to upgrade this package when Verifik adds new API endpoints. The server builds its tool list from your live account catalog at startup.

### 1. Catalog load (`lib/catalog.js`)

The stdio server connects as soon as it starts. It does not wait for the full catalog. A fresh on-disk cache (`~/.cache/verifik-mcp`, keyed by a hash of the token and the non-secret filters, never the token itself) makes a restart list tools immediately. Otherwise `tools/list` returns the core tools (`verifik_list_catalog`, `verifik_get_feature`) after a short wait, then the server sends `notifications/tools/list_changed` when the live catalog is ready.

The catalog call is `GET /v2/app-features/my-list` on `VERIFIK_API_BASE` (default `https://api.verifik.co`), 500 features per page, with later pages fetched a few at a time. `VERIFIK_API_TOKEN` is sent as a `Bearer` token. The hosted server does the same for each request token, keeps that catalog in memory for about five minutes, and can use Redis when `REDIS_URL` is set.

Each item in the response is an **AppFeature** with fields such as `code`, `name`, `description`, `url`, `method`, `country`, `baseCategory`, `smartCheckEnabled`, `dependencies[]`, and pricing metadata.

### 2. Filtering (`lib/filters.js`)

Features are kept or dropped based on your environment:

| Filter | Source | Default / behavior |
| --- | --- | --- |
| SmartCheck only | `VERIFIK_MCP_SMARTCHECK_ONLY` | `false` — expose every catalog feature your account can access; set `true` to limit to SmartCheck-enabled features |
| Country | `VERIFIK_MCP_COUNTRY` | Optional comma-separated list (see [accepted country values](#verifik_mcp_country-values) below) |
| Category | `VERIFIK_MCP_BASE_CATEGORY` | Optional comma-separated `baseCategory` values |
| Code allowlist | `VERIFIK_MCP_CODES` | Optional comma-separated feature `code` values |
| Client access | `clientHasAccess` on catalog items | When present on `my-list`, preferred over the `/v2/client-features` grant check |

A feature must have both `code` and `url`, and must not be marked `legacy`, to become a tool.

### Narrowing a large tool list

The tool count depends on the account. The server ships **104 built-in tools** (2 meta helpers, 1 Workbench MCP App launcher, 8 curated verification tools, 13 SmartEnroll & HumanID tools, 8 SmartScan & Document Liveness tools, 12 Core Webhooks & Event Catalog tools, 5 Unified Plans & SmartFleet tools, 30 HumanAuthn Sign `sign_*` tools, 6 court-case monitoring tools, and 15 model-facing + 4 app-only Reports B2C tools) plus your live account AppFeature catalog (**192** non-legacy proxy endpoints in `data/catalog-snapshot.json`, **296** total). Some MCP clients struggle with large tool lists. Narrow what is registered at startup (or per request on `/mcp` via `?country=`, `?base_category=`, `?codes=`, `?smartcheck_only=1`, `?read_only=1` and `x-verifik-*` headers):

```bash
# Colombia only
VERIFIK_MCP_COUNTRY=Colombia

# Multiple countries by catalog name
VERIFIK_MCP_COUNTRY=Colombia,Mexico,world

# ISO 3166-1 alpha-2 codes also work
VERIFIK_MCP_COUNTRY=CO,MX,world

# SmartCheck subset only
VERIFIK_MCP_SMARTCHECK_ONLY=true

# Category filter (identity, company, transit, background_check, verification, OCR)
VERIFIK_MCP_BASE_CATEGORY=identity,transit

# Explicit feature codes
VERIFIK_MCP_CODES=colombia_api_identity_lookup,colombia_api_vehicle
```

Filters can be combined. Use the free meta tools `verifik_list_catalog` and `verifik_get_feature` to search the in-memory catalog before spending credits — pass the same `country`, `baseCategory`, `code`, or `smartCheckOnly` arguments to preview what would match.

### 3. Tool schema (`lib/tool-schema.js`)

Each eligible feature becomes one MCP tool:

- **Tool name** — sanitized from the feature `code` (letters, digits, `.`, `_`, `-`; max 128 characters).
- **Description** — what the check returns, the country, the inputs, and the credit cost. Maintained copy in `data/descriptions.json` is merged over the live catalog text.
- **Input schema** — built from `dependencies[]`:
  - `String` → JSON Schema `string`
  - `Number` / `Integer` → `number`
  - `Boolean` → `boolean`
  - `enum`, `min`, `max`, `description`, and `required` are preserved when present.

Endpoints that accept images expose an `image` field (or similar) as a **base64 JPEG/PNG string** or a public **`https://` image URL** — see [Images](#images) below. Unsupported binary upload types (multipart file fields) are still skipped.

### 4. Meta tools (`lib/meta-tools.js`) — free, no credits

Two helper tools are always available and do **not** call paid endpoints:

| Tool | Purpose |
| --- | --- |
| `verifik_list_catalog` | List features available in the in-memory catalog, with optional `country`, `baseCategory`, `code`, and `smartCheckOnly` filters |
| `verifik_get_feature` | Return full metadata and the input JSON Schema for one feature by `code` |

Use these to search what your account can access before spending credits.

### 5. Tool calls (`lib/proxy.js`)

When the assistant calls a feature tool, the server proxies an HTTP request to `${VERIFIK_API_BASE}/${feature.url}` using the feature's `method` (usually `GET`). Arguments become query parameters (GET) or a JSON body (POST/PUT). Your token is sent as `Authorization: Bearer …`.

The catalog can optionally refresh in memory when `VERIFIK_MCP_CATALOG_REFRESH_MS` is set to a positive interval (milliseconds).

**New Verifik endpoints appear automatically** the next time the catalog loads — no package update required.

### 6. Built-in Curated & Platform Domain Toolsets

In addition to the dynamic AppFeature catalog, `@verifik/mcp` ships built-in first-class toolsets with MCP annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`), `confirm: true` guards on destructive operations, and universal confidentiality scrubbing:

| Domain | Count | Tools |
| --- | ---: | --- |
| **Curated Verification & Workbench** (`lib/curated-tools.js`, `lib/workbench-app.js`) | 9 | `verifik_open_workbench` (`ui://verifik/workbench.html`), `verifik_account_status`, `verifik_list_services`, `verifik_verify_citizen`, `verifik_verify_company`, `verifik_document_liveness`, `verifik_adverse_media`, `verifik_compliance_brief`, `verifik_smart_report_summary` |
| **SmartEnroll & HumanID** (`lib/smartenroll-tools.js`) | 13 | `verifik_list_projects`, `verifik_get_project`, `verifik_create_project`, `verifik_update_project`, `verifik_seed_demo_project`, `verifik_list_project_flows`, `verifik_get_project_flow`, `verifik_update_project_flow`, `verifik_list_app_registrations`, `verifik_get_app_registration`, `verifik_app_registration_stats`, `verifik_sync_app_registration`, `verifik_resend_enrollment_link` |
| **SmartScan & Document Liveness** (`lib/smartscan-tools.js`) | 8 | `verifik_list_document_scans`, `verifik_document_scans_summary`, `verifik_get_document_scan`, `verifik_manual_verify_scan`, `verifik_manual_name_review`, `verifik_list_document_liveness`, `verifik_get_document_liveness`, `verifik_delete_document_liveness` (`confirm: true`) |
| **Core Webhooks & Delivery Logs** (`lib/webhook-tools.js`) | 12 | `verifik_list_webhooks`, `verifik_get_webhook`, `verifik_create_webhook`, `verifik_update_webhook`, `verifik_delete_webhook` (`confirm: true`), `verifik_rotate_webhook_secret` (`confirm: true`), `verifik_test_webhook`, `verifik_list_webhook_events`, `verifik_get_webhook_event`, `verifik_resend_webhook_event`, `verifik_list_webhook_event_types` (offline), `verifik_describe_webhook_event` (offline) |
| **Unified Plans & SmartFleet** (`lib/fleet-plans-tools.js`) | 5 | `verifik_list_subscription_plans`, `verifik_get_my_subscription`, `verifik_fleet_list_assets`, `verifik_fleet_list_alerts`, `verifik_fleet_list_watch_rules` |
| **HumanAuthn Sign** (`lib/smartsign-tools.js`) | 30 | `sign_get_account_and_pricing`, `sign_list_registry_catalog`, `sign_list_smart_check_profiles`, `sign_set_sandbox_mode`, `sign_list_envelopes`, `sign_get_envelope`, `sign_get_envelope_audit`, `sign_create_upload_url`, `sign_confirm_upload`, `sign_configure_signers`, `sign_place_fields`, `sign_send_envelope`, `sign_validate_signer_registry`, `sign_get_signer_id_verification`, `sign_review_id_verification`, `sign_generate_background_report`, `sign_list_templates`, `sign_get_template`, `sign_save_template`, `sign_use_template`, `sign_bulk_send_template`, `sign_get_bulk_batch`, `sign_delete_template` (`confirm: true`), `sign_nudge_envelope`, `sign_get_download_url`, `sign_create_signer_link`, `sign_preview_human_id`, `sign_void_envelope` (`confirm: true`), `sign_get_settings`, `sign_update_settings` |
| **Court-case monitoring** (`lib/court-monitoring-tools.js`) | 6 | `verifik_court_monitoring_list_portfolios`, `verifik_court_monitoring_get_portfolio`, `verifik_court_monitoring_create_portfolio`, `verifik_court_monitoring_add_items`, `verifik_court_monitoring_list_changes`, `verifik_court_monitoring_sweep` |

### 7. Vehicle Reports (B2C) & MCP App (`lib/reports-tools.js`)

The server registers **15 model-facing + 4 app-only Reports B2C tools** (`reports_*`) targeting `/v3/reports-b2c/*` and an interactive **MCP App** view (`ui://reports/vehicle-report.html`, `mimeType: "text/html;profile=mcp-app"`):

| Tool | Auth | Purpose |
| --- | --- | --- |
| `reports_list_products` | Public | List report products (`co_vehicle_basic`, `co_vehicle_full`), COP pricing, and included blocks |
| `reports_list_packs` | Public | List prepaid multi-report credit packs and discounts |
| `reports_preview_plate` | Public | Solve the SHA-256 Hashcash PoW challenge and preview plate availability in the official vehicle registry |
| `reports_get_sandbox_report` | Public · MCP App | Free deterministic sandbox report (`clean`, `warnings`, `alerts`) rendered in the MCP App UI |
| `reports_generate_vehicle_report` | Bearer token · MCP App | Generate a live or sandbox report (`createdByChannel: "mcp"` injected automatically) |
| `reports_get_order` | Bearer token · MCP App | Fetch order status, localized `composedReport`, PDF/share URLs, and verification hash |
| `reports_list_orders` | Bearer token | List recent Reports B2C orders (`limit`, `offset`) |
| `reports_export_pdf_url` | Bearer token | Export or retrieve a signed PDF download URL for a completed/partial order |
| `reports_create_share_link` | Bearer token | Create or regenerate a public shareable report URL |
| `reports_list_vouchers` | Bearer token | Check prepaid voucher balances and recent ledger entries |
| `reports_list_webhooks` | Bearer token | Inspect configured Reports B2C webhook endpoints and delivery status |
| `reports_ask_support_qa` | Public or Bearer | Query the bilingual Reports Help Assistant with optional live order diagnostics |
| `reports_create_support_ticket` | Bearer token | Open or escalate a Reports B2C support ticket |
| `reports_list_support_tickets` | Bearer token | List support tickets on the authenticated account |
| `reports_update_support_ticket` | Bearer token | Reply to or update an existing support ticket |

- **Public tools in stdio**: `reports_list_products`, `reports_list_packs`, `reports_preview_plate`, `reports_get_sandbox_report`, and `reports_ask_support_qa` work in stdio mode even without `VERIFIK_API_TOKEN`.
- **MCP App UIs**: Both `ui://verifik/workbench.html` (`npm run build:workbench`) and `ui://reports/vehicle-report.html` (`npm run build:ui`) are bundled as single-file HTML assets with `@modelcontextprotocol/ext-apps` and `esbuild`.
- **Result compaction**: Raw `composedReport.blocks[*].data` payloads are stripped automatically so `CallToolResult` stays within `VERIFIK_MCP_MAX_RESULT_CHARS` (`45000`) and under `1 MiB`.

## Response format

MCP tool results are structured JSON returned in both `content[0].text` and `structuredContent`. Successful tool calls use a consistent envelope:

```json
{
  "ok": true,
  "httpStatus": 200,
  "statusText": "OK",
  "durationMs": 312,
  "creditsCharged": 0.3,
  "data": { }
}
```

| Field | Description |
| --- | --- |
| `ok` | `true` for 2xx responses, `false` for validation or upstream errors |
| `httpStatus` | HTTP status code returned by Verifik |
| `statusText` | HTTP reason phrase (e.g. `"OK"`, `"Not Found"`) |
| `durationMs` | Upstream round-trip duration in milliseconds |
| `creditsCharged` | Optional — USD credits charged when returned by the endpoint |
| `data` | Scrubbed verification or platform resource payload (`data` on 2xx; omitted on error) |

The examples below show representative **MCP tool results** (all names and document numbers are fictional).

---

### Example 1 — Colombian national ID (cédula)

**Tool:** `colombia_api_identity_lookup` (or `verifik_verify_citizen`)

**Arguments:**

```json
{
  "documentType": "CC",
  "documentNumber": "1234567890"
}
```

**MCP result (HTTP 200):**

```json
{
  "ok": true,
  "httpStatus": 200,
  "statusText": "OK",
  "durationMs": 284,
  "creditsCharged": 0.3,
  "data": {
    "documentType": "CC",
    "documentNumber": "1234567890",
    "firstName": "María",
    "lastName": "Gómez López",
    "fullName": "María Gómez López"
  }
}
```

---

### Example 2 — Peruvian DNI

**Tool:** `peru_identity_lookup_v3`

**Arguments:**

```json
{
  "documentType": "DNI",
  "documentNumber": "87654321"
}
```

**MCP result (HTTP 200):**

```json
{
  "ok": true,
  "httpStatus": 200,
  "statusText": "OK",
  "durationMs": 410,
  "creditsCharged": 0.3,
  "data": {
    "documentType": "DNI",
    "documentNumber": "87654321",
    "firstName": "Carlos",
    "lastName": "Vega Mendoza",
    "fullName": "Carlos Vega Mendoza",
    "dateOfBirth": "19-12-1995",
    "civilStatus": "SOLTERO",
    "sex": "M",
    "address": "Av. Ejemplo 100"
  }
}
```

---

### Example 3 — Mexico CURP

**Tool:** `mexico_identity_lookup`

**Arguments:**

```json
{
  "documentType": "CURP",
  "documentNumber": "GOML900101HDFRNS09"
}
```

**MCP result (HTTP 200):**

```json
{
  "ok": true,
  "httpStatus": 200,
  "statusText": "OK",
  "durationMs": 356,
  "creditsCharged": 0.3,
  "data": {
    "documentType": "CURP",
    "documentNumber": "GOML900101HDFRNS09",
    "firstName": "Luis",
    "lastName": "Ramírez",
    "fullName": "Luis Ramírez",
    "dateOfBirth": "1990-01-01",
    "nationality": "Mexican"
  }
}
```

---

### Example 4 — Chile RUN / RUT

**Tool:** `chile_api_identity_lookup`

**Arguments:**

```json
{
  "documentType": "RUN",
  "documentNumber": "123456789"
}
```

**MCP result (HTTP 200):**

```json
{
  "ok": true,
  "httpStatus": 200,
  "statusText": "OK",
  "durationMs": 298,
  "creditsCharged": 0.3,
  "data": {
    "documentType": "RUN",
    "documentNumber": "123456789",
    "firstName": "Valentina",
    "lastName": "Soto",
    "fullName": "Valentina Soto"
  }
}
```

---

### Example 5 — Colombia vehicle by plate

**Tool:** `colombia_api_vehicle_complete_by_plate`

**Arguments:**

```json
{
  "documentType": "CC",
  "documentNumber": "1234567890",
  "plate": "ABC123"
}
```

**MCP result (HTTP 200):**

```json
{
  "ok": true,
  "httpStatus": 200,
  "statusText": "OK",
  "durationMs": 520,
  "creditsCharged": 0.4,
  "data": {
    "plate": "ABC123",
    "brand": "Toyota",
    "model": "Corolla",
    "year": 2019,
    "color": "Blanco",
    "status": "Activo"
  }
}
```

---

### Example 6 — Brazil background check (CPF)

**Tool:** `brasil_api_background_check`

**Arguments:**

```json
{
  "documentType": "CPF",
  "documentNumber": "123.456.789-00",
  "dateOfBirth": "17/02/1990"
}
```

**MCP result (HTTP 200):**

```json
{
  "ok": true,
  "httpStatus": 200,
  "statusText": "OK",
  "durationMs": 1840,
  "creditsCharged": 0.3,
  "data": {
    "documentType": "CPF",
    "documentNumber": "123.456.789-00",
    "firstName": "Ana",
    "lastName": "Oliveira",
    "fullName": "Ana Oliveira",
    "dateOfBirth": "17/02/1990",
    "status": "clear",
    "canIssueReports": true
  }
}
```

---

### Images

Several tools accept a face or document photo via MCP text arguments:

| Input | Accepted formats |
| --- | --- |
| **Base64** | Raw base64, or a `data:image/jpeg;base64,…` / `data:image/png;base64,…` prefix |
| **URL** | Public `https://` links only (`http://` is rejected). The server downloads the image (max **8 MB**, image content-type check, request timeout) and forwards base64 to Verifik. |

Invalid or oversized images return a local `InvalidParameter` error before any credits are charged.

Tools with image fields include face liveness, face detection, face search (live/active user), OCR document scan, and document liveness. See [docs/endpoints.md](docs/endpoints.md) for the full list.

---

### Document / face / KYC & SmartEnroll endpoints

Verifik offers document validation, Document Liveness & Forensics (`verifik_document_liveness`), face comparison/liveness (`v2/face-recognition/*`), OCR (`v2/ocr/*`), SmartScan history/review (`verifik_list_document_scans`), and SmartEnroll + HumanID project/flow management (`verifik_list_projects`, `verifik_update_project_flow`, `verifik_list_app_registrations`).

---

### Error responses

Non-2xx responses are returned as structured JSON (marked with `isError: true`) so agents can handle them cleanly:

**404 — record not found:**

```json
{
  "ok": false,
  "httpStatus": 404,
  "statusText": "Not Found",
  "durationMs": 198,
  "error": {
    "code": "NotFound",
    "message": "Document not found",
    "retryable": false
  }
}
```

**409 — validation / missing parameter:**

```json
{
  "ok": false,
  "httpStatus": 409,
  "statusText": "Conflict",
  "durationMs": 142,
  "error": {
    "code": "MissingParameter",
    "message": "documentNumber is required",
    "retryable": false
  }
}
```

## Country coverage

The exact tools you see depend on **your Verifik plan and enabled features**. The catalog snapshot lists **192** non-legacy AppFeature endpoints alongside the **104** built-in tools (**296** total). `verifik_get_started` appears only when the token is missing or rejected.

See the full generated catalog in [docs/endpoints.md](docs/endpoints.md) — every built-in toolset plus country-by-country AppFeature endpoints with method, path, and price per call.

| Country / region | Endpoints | Full list |
| --- | ---: | --- |
| Argentina | 9 | [docs/endpoints.md#argentina](docs/endpoints.md#argentina) |
| Bolivia | 5 | [docs/endpoints.md#bolivia](docs/endpoints.md#bolivia) |
| Brazil | 4 | [docs/endpoints.md#brazil](docs/endpoints.md#brazil) |
| Canada | 3 | [docs/endpoints.md#canada](docs/endpoints.md#canada) |
| Chile | 12 | [docs/endpoints.md#chile](docs/endpoints.md#chile) |
| **Colombia** | **78** | [docs/endpoints.md#colombia](docs/endpoints.md#colombia) |
| Costa Rica | 5 | [docs/endpoints.md#costa-rica](docs/endpoints.md#costa-rica) |
| Ecuador | 6 | [docs/endpoints.md#ecuador](docs/endpoints.md#ecuador) |
| El Salvador | 1 | [docs/endpoints.md#el-salvador](docs/endpoints.md#el-salvador) |
| Guatemala | 2 | [docs/endpoints.md#guatemala](docs/endpoints.md#guatemala) |
| Honduras | 2 | [docs/endpoints.md#honduras](docs/endpoints.md#honduras) |
| India | 2 | [docs/endpoints.md#india](docs/endpoints.md#india) |
| Mexico | 5 | [docs/endpoints.md#mexico](docs/endpoints.md#mexico) |
| Panama | 2 | [docs/endpoints.md#panama](docs/endpoints.md#panama) |
| Paraguay | 3 | [docs/endpoints.md#paraguay](docs/endpoints.md#paraguay) |
| Peru | 8 | [docs/endpoints.md#peru](docs/endpoints.md#peru) |
| República Dominicana | 1 | [docs/endpoints.md#republica-dominicana](docs/endpoints.md#republica-dominicana) |
| Spain | 3 | [docs/endpoints.md#spain](docs/endpoints.md#spain) |
| United States | 4 | [docs/endpoints.md#united-states](docs/endpoints.md#united-states) |
| Uruguay | 1 | [docs/endpoints.md#uruguay](docs/endpoints.md#uruguay) |
| Venezuela | 2 | [docs/endpoints.md#venezuela](docs/endpoints.md#venezuela) |
| Worldwide | 34 | [docs/endpoints.md#world](docs/endpoints.md#world) |

See [docs/endpoints.md#colombia](docs/endpoints.md#colombia) for all 78 Colombia endpoints and [docs/endpoints.md#world](docs/endpoints.md#world) for all 34 worldwide endpoints.

Run `verifik_list_catalog` or `verifik_list_services` in your MCP client to see the live list for your token. Filter by country with `VERIFIK_MCP_COUNTRY`, `?country=`, `x-verifik-country`, or the `country` argument on the meta tools.

## Configuration

These variables configure the local stdio server. The hosted process uses the same filters and ignores `VERIFIK_API_TOKEN`; its listen port, CORS allow-list, and rate limit are in [docs/hosted.md](docs/hosted.md).

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VERIFIK_API_TOKEN` | Yes, for live lookups | — | API token from Smart-Agent → Settings → API Tokens. If it is missing or rejected, the server still starts and `verifik_get_started` explains how to set it |
| `VERIFIK_API_BASE` | No | `https://api.verifik.co` | API base URL. Use the production host. |
| `VERIFIK_MCP_SMARTCHECK_ONLY` | No | `false` | When `true`, only expose SmartCheck-enabled features |
| `VERIFIK_MCP_COUNTRY` | No | — | Comma-separated country filter — see [accepted values](#verifik_mcp_country-values) |
| `VERIFIK_MCP_BASE_CATEGORY` | No | — | Comma-separated `baseCategory` filter |
| `VERIFIK_MCP_CODES` | No | — | Comma-separated feature code allowlist |
| `VERIFIK_MCP_CATALOG_REFRESH_MS` | No | `0` | In-memory catalog refresh interval in ms (`0` = load once at startup). After a refresh that changes the tool set, the server sends `notifications/tools/list_changed` |
| `VERIFIK_MCP_CATALOG_TIMEOUT_MS` | No | `15000` | Overall deadline for each catalog and client-feature request, including one retry. If the live catalog cannot be loaded, the server uses the bundled snapshot |
| `VERIFIK_MCP_CATALOG_PAGE_CONCURRENCY` | No | `5` | How many catalog or client-feature pages are fetched at once |
| `VERIFIK_MCP_CATALOG_LIST_WAIT_MS` | No | `1500` | How long `tools/list` waits for an in-flight catalog load before returning the core tools |
| `VERIFIK_MCP_DISK_CACHE` | No | on for the local server | Set to `0` to skip the on-disk catalog cache |
| `VERIFIK_MCP_CACHE_DIR` | No | `~/.cache/verifik-mcp` | Directory for the on-disk catalog cache |
| `VERIFIK_MCP_CATALOG_DISK_TTL_MS` | No | `86400000` | How long a disk cache entry is reused. `0` disables reuse |
| `VERIFIK_MCP_REQUEST_TIMEOUT_MS` | No | `90000` | Per-call HTTP timeout in ms (some endpoints can take 40–60s; increase if you see timeout errors) |
| `VERIFIK_MCP_MAX_RESULT_CHARS` | No | `45000` | Tool results are cut off at this size so Claude Code can keep them inline. Large base64 images are replaced with a short note first |
| `VERIFIK_MCP_READ_ONLY` | No | `false` | When `true`, only read-only tools are listed. POST and DELETE tools are refused even if called by name. DELETE tools such as `face_recognition_persons_delete` also require `confirm: true` |

## Security

- For the local server, the API token stays in environment variables or your MCP client's secure config. The server never logs the token.
- Local tool calls go from your machine to `api.verifik.co` (or your configured base URL).
- The hosted server at `https://mcp.verifik.co/mcp` forwards each request to the same API with that request's bearer token. It does not log the token, the request body, or lookup arguments. The catalog cache is keyed by the SHA-256 of the token.
- Use a dedicated API token with the minimum access your workflow needs. Rotate tokens from the Smart-Agent dashboard if compromised.
- Handle personal data according to your privacy policy and applicable regulations. Verifik responses contain sensitive identity information.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Client shows `verifik_get_started`, or the assistant says the token is missing | The server stays up without a token. Set `VERIFIK_API_TOKEN` in your MCP config `env` block. Create the token in [Smart-Agent](https://ai.verifik.co) → Settings → API Tokens, then restart the client. See [docs.verifik.co](https://docs.verifik.co) |
| Client shows `verifik_get_started` and mentions HTTP 401 or 403 | The token was rejected. Generate a new one on the same Settings → API Tokens page and replace `VERIFIK_API_TOKEN` |
| No tools / empty catalog | Confirm the token is valid, your account has features enabled, and `VERIFIK_MCP_SMARTCHECK_ONLY` / country filters are not too restrictive. If the live catalog timed out, the tool list is the bundled snapshot (`source: "snapshot"` from `verifik_list_catalog`) |
| `401` / authentication errors on a lookup | Regenerate the token in Smart-Agent → Settings → API Tokens |
| `402` / insufficient credits | Top up credits in your Verifik dashboard |
| `404` on a lookup | The document or record was not found — normal for invalid or non-existent identifiers |
| `409` on a lookup | Missing or invalid parameters — call `verifik_get_feature` with the feature `code` to see required fields |
| Expected tool missing | It may not be SmartCheck-enabled, may not be on your plan, or may use an unsupported multipart upload — use `verifik_list_catalog` to inspect |
| Stale tool list after Verifik adds endpoints | Restart the MCP server, or set `VERIFIK_MCP_CATALOG_REFRESH_MS` to refresh periodically |

## Links

- [Verifik documentation](https://docs.verifik.co) — API reference, guides, and endpoint index
- [Smart-Agent dashboard](https://ai.verifik.co) — API tokens, SmartCheck catalog, Check Lists
- [Verifik website](https://verifik.co) — product overview and contact
- [Model Context Protocol](https://modelcontextprotocol.io) — MCP specification

## Requirements

- Node.js 18+
- A Verifik account with API access and available credits

## License

MIT. See [LICENSE](LICENSE).

## Install as a Claude Code plugin

The repository is a Claude Code plugin and a marketplace. From a shell:

```bash
claude plugin marketplace add Open-Verifik/verifik-mcp
claude plugin install verifik@verifik
```

Claude Code asks for an API token and stores it as a secret (`userConfig.api_token`, `sensitive: true`). The plugin then runs `npx -y @verifik/mcp` with `VERIFIK_API_TOKEN` set from that value. The bundled skill is [skills/verifik/SKILL.md](skills/verifik/SKILL.md).

The hosted URL (`https://mcp.verifik.co/mcp`) also supports **OAuth 2.1 PKCE browser sign-in** as well as `Authorization: Bearer` headers and per-request catalog filters.

## Antigravity Plugin

The repository also includes the official **Verifik Antigravity Plugin** bundle in [antigravity-plugin/](antigravity-plugin/) — providing OAuth 2.1 PKCE sign-in, curated KYC/KYB verification tools, interactive **Verifik Workbench** MCP App views (`ui://verifik/workbench.html`), always-on confidentiality rules, and bundled agent skills.

Install locally into `~/.gemini/config/plugins/verifik/` without modifying tracked repository files:

```bash
# Point at a local HTTP server (http://127.0.0.1:8080/mcp)
node scripts/install-antigravity-plugin.mjs --env local

# Point at a staging host (staging-mcp.verifik.co has no DNS record yet; set VERIFIK_MCP_STAGING_URL or use --url)
VERIFIK_MCP_STAGING_URL="https://<your-staging-host>/mcp" node scripts/install-antigravity-plugin.mjs --env staging

# Point at production (https://mcp.verifik.co/mcp)
node scripts/install-antigravity-plugin.mjs --env prod
```

See [docs/antigravity-plugin.md](docs/antigravity-plugin.md) for the complete local testing loop, OAuth 2.1 walkthrough, Verifik Workbench verification steps, and staging deployment checklist.

## Changelog

### 0.2.0

- **36 new platform domain MCP tools** across SmartEnroll & HumanID (13 tools), SmartScan & Document Liveness (8 tools), Core Webhooks & Delivery Logs (10 tools), and Unified Subscription Plans & SmartFleet (5 tools) — all with proper MCP annotations and `confirm: true` destructive guards.
- **OAuth 2.1 PKCE + Dynamic Client Registration** (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/oauth/register`, `/oauth/authorize`, `/oauth/token`) with optional Redis backing, production `VERIFIK_MCP_OAUTH_SECRET` startup warning, and the **Verifik Antigravity Plugin** + **Verifik Workbench MCP App** (`ui://verifik/workbench.html`).
- **Per-request hosted HTTP catalog filters** on `/mcp`: `?country=`, `?base_category=`, `?codes=`, `?smartcheck_only=1`, `?read_only=1` and headers `x-verifik-country`, `x-verifik-base-category`, `x-verifik-codes`, `x-verifik-smartcheck-only`, `x-verifik-read-only`.
- **Upgraded curated tools**: canonical `screenReplayCalibration` + per-pipeline calibrations/quality flags/`documentValidationId` in `verifik_document_liveness`; `world_api_adverse_media` parity in `verifik_adverse_media`; deterministic `POST /v2/score/verification` in `verifik_compliance_brief`; active unified subscription plan in `verifik_account_status`.
- **Path-parameter interpolation** in `lib/url-builder.js` (`:param` and `@monitor.<param>`) and **universal confidentiality scrubbing** across descriptions, titles, meta tools, proxy results, Reports B2C, static data, and `docs/endpoints.md`.

### 0.1.5

- Stdio connects immediately. The catalog loads in the background, pages are fetched with limited concurrency, and `notifications/tools/list_changed` fires when the tool list changes. A disk cache under `~/.cache/verifik-mcp` makes the next start instant. The hosted server can use `REDIS_URL`; memory remains the default.
- Tool descriptions in `data/descriptions.json` say what each check returns, the country, the inputs, and when to use it. They are merged over the live catalog text.
- Default tool-result limit is 45,000 characters (`VERIFIK_MCP_MAX_RESULT_CHARS`). Tools set `_meta["anthropic/maxResultSizeChars"]`. Large base64 images are omitted from the payload.
- Criminal-search and marriage-search input schemas no longer use top-level `anyOf`. The one-of rule stays in the description and in runtime validation.
- Claude Code plugin manifest (`.claude-plugin/plugin.json`, `.mcp.json`, `.claude-plugin/marketplace.json`).
- npm publish uses `--provenance`. `mcp-publisher publish` runs only when DNS auth for the MCP registry is configured.

### Unreleased

- Colombia court lookups from the live AppFeature catalog: radicado, process details by radicado, name search, SAMAI, publications, hearings, Fiscalía case, and TYBA. Snapshot fallback, descriptions, and input schemas are updated. `force` stays hidden. `/mcp/lite` picks these checks the same way as other catalog tools.
- Court-case monitoring tools on `/mcp` for portfolios, cases, change reads, and sweeps. The catalog billing SKU `court_monitoring_case_month` is not exposed as a check.
- Vehicle Reports (B2C) tools (`reports_*`, 11 model-facing + 4 app-only tools) with automatic SHA-256 PoW preview solver, `createdByChannel: "mcp"` attribution, and interactive MCP App view (`ui://reports/vehicle-report.html`, `npm run build:ui`)
- Hosted stateless Streamable HTTP at `https://mcp.verifik.co/mcp` (`npm run start:http`), with per-request bearer tokens, `GET /healthz`, and the same tool registry as stdio
- The server stays up when `VERIFIK_API_TOKEN` is missing or rejected and explains how to fix it (`verifik_get_started`)
- Catalog loads time out (`VERIFIK_MCP_CATALOG_TIMEOUT_MS`, default 15s), retry once, and fall back to the bundled snapshot
- Tool errors use distinct codes with a `retryable` flag, and a catalog refresh sends `notifications/tools/list_changed`
- Image URL downloads reject unsafe redirects and private addresses
- Tools carry MCP annotations. `VERIFIK_MCP_READ_ONLY=true` hides writes. Destructive tools require `confirm: true`
- Server name is `verifik`. Registry manifest is `server.json` (`co.verifik/mcp`), not yet published
- Integration prompt, agent skill, and per-client install docs

### 0.1.4

- Face, OCR, and document-liveness tools accept a base64 image or an `https://` image URL

### 0.1.3

- Default `VERIFIK_MCP_SMARTCHECK_ONLY` to `false` — expose the full catalog your account can access (typically 182 Verifik tools + 2 meta tools)
- Add `docs/endpoints.md` generated from `data/catalog-snapshot.json` with every non-legacy endpoint
- Country filter accepts catalog names (case/accent-insensitive) and ISO 3166-1 alpha-2 aliases
- Prefer `clientHasAccess` from `my-list` when present; exclude `legacy` features from tools and docs
- Document narrowing filters for large MCP tool lists

### 0.1.2

- Agent-ready tool schemas, local validation, and clean error responses

### 0.1.1

- Initial npm release with SmartCheck catalog support

## `VERIFIK_MCP_COUNTRY` values

`VERIFIK_MCP_COUNTRY` uses the **catalog country names** stored on each AppFeature (the same values Smart-Agent writes, e.g. `Colombia`). Matching is **case-insensitive** and **accent-insensitive** (`republica dominicana` matches `República Dominicana`).

You may also use **ISO 3166-1 alpha-2** codes as aliases. Separate multiple values with commas.

| Catalog name | ISO alias |
| --- | --- |
| `Argentina` | `AR` |
| `Bolivia` | `BO` |
| `Brazil` | `BR` |
| `Canada` | `CA` |
| `Chile` | `CL` |
| `Colombia` | `CO` |
| `Costa Rica` | `CR` |
| `Ecuador` | `EC` |
| `El Salvador` | `SV` |
| `Guatemala` | `GT` |
| `Honduras` | `HN` |
| `India` | `IN` |
| `Mexico` | `MX` |
| `Panama` | `PA` |
| `Paraguay` | `PY` |
| `Peru` | `PE` |
| `República Dominicana` | `DO` |
| `Spain` | `ES` |
| `United States` | `US` |
| `Uruguay` | `UY` |
| `Venezuela` | `VE` |
| `world` (global features) | `world` |

Examples:

```bash
VERIFIK_MCP_COUNTRY=Colombia
VERIFIK_MCP_COUNTRY=CO,MX,world
VERIFIK_MCP_COUNTRY=republica dominicana,peru
```
