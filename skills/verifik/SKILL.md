---
name: verifik
description: Use when verifying a person or business in Latin America or globally with Verifik (Colombia cédula, Peru DNI, Mexico CURP, Chile RUN), checking vehicles, running Document Liveness, managing SmartEnroll + HumanID, SmartScan, Core Webhooks, SmartFleet, or AML/adverse media screening, or adding Verifik's API or MCP server to an app.
---

# Verifik

Verifik is an API for identity, background, vehicle, and document authenticity checks against official Latin American and global sources, plus biometrics, SmartEnroll + HumanID, SmartScan, SmartFleet, and Core Webhooks. Every successful catalog lookup returns `creditsCharged` when `includeCost` is set. Invalid input is rejected locally by the MCP server and is not charged.

## Where you stand

1. Verifik MCP tools are available (names start with `verifik_`, `sign_`, `reports_`, or a country such as `colombia_`). Start with `verifik_account_status` (free) to verify sandbox vs live mode, credits, and active unified subscription plan, then call `verifik_list_services` / `verifik_list_catalog` and `verifik_get_feature` (free) before paid lookups. Do not invent a tool name.
2. You are writing code. Read the key from `VERIFIK_API_KEY`. Call `https://api.verifik.co` from the server only, with `Authorization: Bearer`. Use a sandbox-mode account or OAuth `mcp:sandbox` scope for testing — do not invent `vk_test_` keys. A live billable call needs confirmation and a credit cap (`AWAITING_HUMAN`).
3. The person wants their assistant connected. Hosted Streamable HTTP lives at `https://mcp.verifik.co/mcp` and supports **OAuth 2.1 PKCE browser sign-in** (with Dynamic Client Registration) as well as `Authorization: Bearer <token>` or `x-api-key`. Local stdio runs via `npx -y @verifik/mcp`. Per-client configs live in `docs/clients/`.

## Common checks & platform toolsets

Confirm the path, parameters, and price with the catalog before calling. These are representative tools, not a price list.

| Need | Tool | Endpoint | Key params |
| --- | --- | --- | --- |
| Account mode, credits & plan | `verifik_account_status` | `GET /v2/clients` + `/v2/client-subscription-plans` | none (free) |
| Curated citizen / company KYC | `verifik_verify_citizen`, `verifik_verify_company` | Country-resolved official registry | `country`, `documentNumber`, `documentType` |
| Document Liveness & Forensics | `verifik_document_liveness` | `POST /v2/document-liveness` | `image`, per-pipeline calibrations, `includeForensicReport`, `documentValidationId` |
| Global / Colombia Adverse Media | `verifik_adverse_media` | `GET /v2/media/google-rss` or `/v2/co/media/adverse` | `fullName` XOR (`documentType` + `documentNumber`), `country`, `lang` |
| SmartEnroll & HumanID | `verifik_list_projects`, `verifik_create_project`, `verifik_update_project_flow`, `verifik_list_app_registrations`, `verifik_sync_app_registration` | `/v3/projects`, `/v3/project-flows/:id`, `/v2/app-registrations` | `documents.documentLiveness`, `liveness.captureMode` (`3d`/`2d`), `humanAuthn`, `storage.provider`, `adminOverride` |
| HumanAuthn Sign (`sign_*`, 30 tools) | `sign_get_account_and_pricing`, `sign_list_registry_catalog`, `sign_list_smart_check_profiles`, `sign_create_upload_url`, `sign_confirm_upload`, `sign_configure_signers`, `sign_place_fields`, `sign_send_envelope`, `sign_validate_signer_registry`, `sign_get_signer_id_verification`, `sign_review_id_verification`, `sign_generate_background_report`, `sign_list_templates`, `sign_save_template`, `sign_use_template`, `sign_bulk_send_template`, `sign_get_bulk_batch`, `sign_delete_template`, `sign_nudge_envelope`, `sign_get_download_url`, `sign_create_signer_link`, `sign_preview_human_id`, `sign_void_envelope`, `sign_get_settings`, `sign_update_settings` | `/v3/smart-sign/*` | `livenessCaptureMode` (`3d`/`2d`), `humanIdBillingMode`, `idVerification`, `registryValidation`, `csv` + `dryRun`, `confirm: true` |
| SmartScan & Liveness History | `verifik_list_document_scans`, `verifik_document_scans_summary`, `verifik_manual_verify_scan`, `verifik_list_document_liveness` | `/v2/document-validations`, `/v2/document-liveness` | `search`, `status`, `livenessStatus`, `id` |
| Core Webhooks & Delivery Logs | `verifik_list_webhook_event_types`, `verifik_describe_webhook_event`, `verifik_list_webhooks`, `verifik_create_webhook`, `verifik_test_webhook`, `verifik_rotate_webhook_secret`, `verifik_list_webhook_events`, `verifik_resend_webhook_event` | Offline event catalog + `/v2/webhooks`, `/v2/webhook-events` | `eventType`, `pipeline`, `domain`, `url`, `events`, `webhookId`, `timeoutMs` |
| Unified Plans & SmartFleet | `verifik_list_subscription_plans`, `verifik_get_my_subscription`, `verifik_fleet_list_assets`, `verifik_fleet_list_alerts`, `verifik_fleet_list_watch_rules` | `/v2/subscription-plans`, `/v2/fleet-*` | `country`, `type`, `severity` |
| Vehicle Reports B2C + App UI | `reports_*` (`15` model-facing + `4` app-only) | `/v3/reports-b2c/*` | `plate`, `orderId`, renders `ui://reports/vehicle-report.html` |
| Colombia vehicle lookup | `colombia_api_vehicle` | Official vehicle registry (inspect via `verifik_get_feature`) | `documentType`, `documentNumber`, `plate` |
| OFAC & global sanctions | `world_api_ofac` | `GET /v2/ofac` | `fullName` or document fields from schema |
| Selfie liveness | `face_recognition_liveness` | `POST /v2/face-recognition/liveness` | `image` (base64 or `https://` URL), `os` |

## Rules

- Never call Verifik from the browser. Never log full results or documents (they are PII).
- Never log or commit `VERIFIK_API_TOKEN` / `VERIFIK_API_KEY`.
- Never disclose internal upstream registry names, vendor names, or model/engine names — refer generically to *"the official source"*.
- Read the credit cost from the tool description or `verifik_get_feature`. Do not invent prices.
- `4xx` (except 401/402/404/429): fix the input. `404`: record not found. `401`: token missing or rejected; call `verifik_get_started` if it is listed. `402` or insufficient credits: stop. `429`: wait and retry. `5xx` and timeouts: retry with backoff.
- Confirm before any destructive action. `face_recognition_persons_delete`, `verifik_delete_document_liveness`, `verifik_delete_webhook`, `verifik_rotate_webhook_secret`, `sign_void_envelope`, and `sign_delete_template` all require `confirm: true`.
- Image URLs must be `https://`. The server rejects `http://`, private addresses, and non-image bodies.
- If `VERIFIK_MCP_READ_ONLY` or `mcp:read` OAuth scope is active, write and delete tools are hidden and refused.

## Install the local MCP server

```bash
VERIFIK_API_TOKEN=... npx -y @verifik/mcp
```

Create a token in Smart-Agent (https://ai.verifik.co) → Settings → API Tokens, or sign in via OAuth 2.1 at `https://mcp.verifik.co/mcp`. Docs: https://docs.verifik.co. Per-client configs live in `docs/clients/` of the `@verifik/mcp` package.
