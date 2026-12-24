---
name: sdk-integration
description: Guide developers through integrating Verifik REST APIs, Core Webhooks (HMAC-SHA256 signing & retries), SmartEnroll + HumanID, SmartScan (Scan Agent & Document Liveness), and hosted MCP endpoints into their applications.
---

# Verifik API & SDK Integration Guide

Use this skill when a user wants to integrate Verifik into their backend or frontend codebase.

## 1. Inspect Exact Schemas Before Writing Code
- Call `verifik_list_services` to confirm the exact `code`, HTTP `method`, `url`, and credit cost for every feature the user needs.
- Call `verifik_get_feature` for each target code to verify exact required query/body fields and enum values instead of guessing parameter names.
- Before writing any Verifik webhook receiver or handler, call `verifik_list_webhook_event_types` and `verifik_describe_webhook_event` (free, offline-instant) to inspect the exact event names, sample JSON payloads, HTTP headers, HMAC-SHA256 signing & retry rules, field breakdown, and recommended handler actions.
- You can also read the bundled `integrate_verifik` MCP prompt (`prompts/get`) for full starter patterns.

## 2. SmartEnroll + HumanID, SmartScan & Webhooks Setup via MCP
- **SmartEnroll & HumanID:** Use `verifik_create_project`, `verifik_seed_demo_project`, and `verifik_update_project_flow` to configure Step 2 `documents.documentLiveness`, biometric `liveness` (including `captureMode: "3d" | "2d"`), `humanAuthn` (`enabled`, `mode`, `outputFormat`, `tolerance`, `publicDataKeys`, `livenessAtCreation`), `storage.provider` (`ipfs`, `cloud`, or `none`), and `integrations.webhook`.
- **HumanAuthn Sign (`sign_*`, 30 tools):** Use `sign_get_account_and_pricing` and `sign_list_registry_catalog` (free) before creating envelopes with `sign_create_upload_url` → `sign_confirm_upload` → `sign_configure_signers` (`signatureMode`, `livenessCaptureMode: "3d" | "2d"`, `humanIdBillingMode`, `registryValidation`, `idVerification`) → `sign_place_fields` → `sign_send_envelope`. For high-volume workflows, use `sign_save_template`, `sign_use_template`, and `sign_bulk_send_template` (always pass `dryRun: true` first). Inspect KYC results with `sign_get_signer_id_verification`, generate embedded/sandbox links with `sign_create_signer_link`, and monitor lifecycle events under the `smart_sign` webhook domain (`smart_sign.envelope.sent|viewed|signed|declined|voided|completed`).
- **SmartScan & OCR:** Prefer **Scan Agent** (`POST /v2/ocr/scan-agent`) and `POST /v2/ocr/scan-prompt` for new document extraction workflows, paired with `POST /v2/document-liveness` and `/v2/document-validations` history/review endpoints.
- **Core Webhooks:** First inspect exact event contracts with `verifik_list_webhook_event_types` and `verifik_describe_webhook_event` (covers Core Platform `core_v2` including `smart_sign`, SmartAccess `smart_access_v3`, and Reports B2C `reports_b2c_v3`). Then use `verifik_create_webhook` (save the one-time `whsec_...` signing secret), `verifik_test_webhook` (pass `webhookId` to test signed deliveries with `X-Verifik-Signature`), `verifik_rotate_webhook_secret` (24-hour dual-signature zero-downtime rotation), and `verifik_list_webhook_events` / `verifik_resend_webhook_event` for delivery troubleshooting. Always verify `X-Verifik-Signature` (`t=<unix>,v1=<hex>`) against the raw JSON request body and deduplicate by `X-Verifik-Event-Id`.

## 3. Authentication & Environments
- Server-to-server REST calls authenticate with `Authorization: Bearer <VERIFIK_API_TOKEN>` against `https://api.verifik.co`.
- Hosted MCP (`https://mcp.verifik.co/mcp`) supports OAuth 2.1 PKCE browser sign-in (`mcp:read`, `mcp:verify`, `mcp:sandbox`), `Authorization: Bearer`, `x-api-key`, and per-request filters (`?country=`, `?base_category=`, `?codes=`, `?smartcheck_only=1`, `?read_only=1` or matching `x-verifik-*` headers).
- Never hardcode tokens in client-side bundles or commit `.env` secrets. Use sandbox accounts/tokens during local development and CI tests.

## 4. Production Hardening Checklist
- Handle `401` (invalid/expired token), `402` (insufficient credits), `404` (record not found vs feature unavailable), `429` (rate limit with retry backoff), and `502/503/504` (retryable temporary outage).
- Set explicit request timeouts (`30s–90s` depending on endpoint type) and log Verifik's returned request `id` for support traceability.
- Validate document numbers and date formats (`DD/MM/YYYY` where required) client-side before sending requests.
- Keep user-facing error copy generic—never expose internal upstream registry names or engine names in application UIs.
