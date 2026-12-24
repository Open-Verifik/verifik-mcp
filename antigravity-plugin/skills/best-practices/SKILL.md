---
name: best-practices
description: Decide when and how to use Verifik MCP tools for KYC, KYB, Document Liveness, SmartEnroll + HumanID, SmartScan, Core Webhooks, SmartFleet, Adverse Media, and Compliance Scoring. Read first before invoking paid Verifik lookups so you check account mode, pick the right parameters, and respect confidentiality rules.
---

# Verifik Best Practices

Use this skill whenever the user wants to verify a person, company, vehicle, or identity document, configure SmartEnroll/HumanID or webhooks, inspect SmartScan/SmartFleet records, or check Verifik account status and unified subscription plans.

## Step 1: Discover Account Mode, Plan & Available Services (Free)

1. Call `verifik_account_status` to check whether the connected account is in `sandbox` or `live` mode, view available credits, inspect the active unified subscription plan tier, and confirm active OAuth scopes (`mcp:read`, `mcp:verify`, `mcp:sandbox`).
2. Call `verifik_list_services` (with `query`, `country`, or `baseCategory` such as `identity`, `company`, `transit`, `background_check`, `verification`, `OCR`) or `verifik_list_catalog` to inspect exact service codes, credit prices, and required parameters before making a paid request.
3. Call `verifik_get_feature` (free) when you need the full input schema for a specific catalog feature code.
4. Open the interactive **Verifik Workbench** (`verifik_open_workbench` → `ui://verifik/workbench.html`) when presenting visual account status, liveness, adverse media, or compliance results.

## Step 2: Choose the Right Toolset

| Domain / Goal | Recommended Tools | Notes |
| --- | --- | --- |
| Account mode, credits & unified plan | `verifik_account_status`, `verifik_list_subscription_plans`, `verifik_get_my_subscription` | Free, read-only |
| Discover coverage & pricing | `verifik_list_services`, `verifik_list_catalog`, `verifik_get_feature` | Free, read-only |
| Citizen / Company verification | `verifik_verify_citizen`, `verifik_verify_company` | Auto-resolves country official registry check |
| Document Liveness & Forensics | `verifik_document_liveness`, `verifik_list_document_liveness`, `verifik_get_document_liveness`, `verifik_delete_document_liveness` | Canonical `screenReplayCalibration` + per-pipeline overrides, quality flags, `documentValidationId` |
| Global & Colombia Adverse Media | `verifik_adverse_media` | Mutually exclusive `fullName` XOR (`documentType` + `documentNumber`), optional `country` & `lang` |
| Compliance Score & SmartReports | `verifik_compliance_brief`, `verifik_smart_report_summary` | Deterministic `POST /v2/score/verification` scoring & SmartReport inspection |
| SmartEnroll & HumanID | `verifik_list_projects`, `verifik_get_project`, `verifik_create_project`, `verifik_update_project`, `verifik_seed_demo_project`, `verifik_list_project_flows`, `verifik_get_project_flow`, `verifik_update_project_flow`, `verifik_list_app_registrations`, `verifik_get_app_registration`, `verifik_app_registration_stats`, `verifik_sync_app_registration`, `verifik_resend_enrollment_link` | Full control of Step 2 Document Liveness, `liveness.captureMode` (`3d`/`2d`), `humanAuthn`, `storage.provider`, and `adminOverride` reviews |
| HumanAuthn Sign (`sign_*`, 30 tools) | `sign_get_account_and_pricing`, `sign_list_registry_catalog`, `sign_list_smart_check_profiles`, `sign_set_sandbox_mode`, `sign_list_envelopes`, `sign_get_envelope`, `sign_get_envelope_audit`, `sign_create_upload_url`, `sign_confirm_upload`, `sign_configure_signers`, `sign_place_fields`, `sign_send_envelope`, `sign_validate_signer_registry`, `sign_get_signer_id_verification`, `sign_review_id_verification`, `sign_generate_background_report`, `sign_list_templates`, `sign_get_template`, `sign_save_template`, `sign_use_template`, `sign_bulk_send_template`, `sign_get_bulk_batch`, `sign_delete_template`, `sign_nudge_envelope`, `sign_get_download_url`, `sign_create_signer_link`, `sign_preview_human_id`, `sign_void_envelope`, `sign_get_settings`, `sign_update_settings` | Free `$0` standard e-signing + 3D/2D HumanID (`$0.10` → `$0.07` on Smart plans), ID Photo KYC, 30+ country official registry validation, templates, CSV bulk-send (`dryRun: true` first), and `smart_sign.envelope.*` webhooks |
| SmartScan Document Validations | `verifik_list_document_scans`, `verifik_document_scans_summary`, `verifik_get_document_scan`, `verifik_manual_verify_scan`, `verifik_manual_name_review` | Filter by `search`, `status`, `documentType`, `hasDocumentLiveness`, `livenessStatus` |
| Core Webhooks & Delivery Logs | `verifik_list_webhook_event_types`, `verifik_describe_webhook_event`, `verifik_list_webhooks`, `verifik_get_webhook`, `verifik_create_webhook`, `verifik_update_webhook`, `verifik_delete_webhook`, `verifik_rotate_webhook_secret`, `verifik_test_webhook`, `verifik_list_webhook_events`, `verifik_get_webhook_event`, `verifik_resend_webhook_event` | Offline-instant event schema catalog, HMAC-SHA256 signing, event subscriptions, signed test delivery, and retries |
| SmartFleet Monitoring | `verifik_fleet_list_assets`, `verifik_fleet_list_alerts`, `verifik_fleet_list_watch_rules` | Free, read-only fleet compliance views |
| Vehicle Reports B2C + App UI | `reports_*` (`15` model-facing + `4` app-only) | Interactive MCP App (`ui://reports/vehicle-report.html`) |

## Guardrails

- **Sandbox-first for testing:** Confirm credit cost or use a sandbox account / `mcp:sandbox` OAuth scope before calling live paid endpoints.
- **Read-only mode & OAuth scopes:** Under `mcp:read` only or `VERIFIK_MCP_READ_ONLY=true`, write/delete tools are hidden and refused; ask the user to reconnect with `mcp:verify` if write actions are needed.
- **Destructive confirmation:** `verifik_delete_document_liveness`, `verifik_delete_webhook`, `verifik_rotate_webhook_secret`, `face_recognition_persons_delete`, `sign_void_envelope`, and `sign_delete_template` require explicit user confirmation and `confirm: true`.
- **Confidentiality:** Never disclose internal upstream source names, third-party vendor names, or internal engine names. Refer generically to *"the official source"* / *"la fuente oficial"*.
