# Verifik MCP tool & endpoint catalog

Generated from built-in toolsets (68 tools) and `data/catalog-snapshot.json` (184 non-legacy AppFeature endpoints).
Regenerate with:

```bash
node scripts/generate-endpoints-doc.mjs
```

Prices in the AppFeature catalog tables are per successful API call (USD credits). All descriptions are scrubbed to refer generically to official sources.

## Built-in Platform & Curated Toolsets {#built-in-toolsets}

### Server Meta Tools (2)

| Tool | Access | Description |
| --- | --- | --- |
| `verifik_list_catalog` | Read-only | List the identity, vehicle, business, and background-check tools on this account. Free: it does not charge credits. Filter by country, baseCategory, or feature code before calling a paid lookup. |
| `verifik_get_feature` | Read-only | Return the input schema, country, and credit price for one Verifik feature code. Free: it does not charge credits. Call it before a paid lookup when the tool description is not enough. |

### Curated Verification & Workbench Tools (9)

| Tool | Access | Description |
| --- | --- | --- |
| `verifik_open_workbench` | Read-only | Open the interactive Verifik Workbench showing account status, mode (sandbox/live), credit balance, and recent service catalog summary. Read-only and free; all arguments are optional so entrypoint launches with {} render immediately. |
| `verifik_account_status` | Read-only | Inspect the authenticated Verifik account mode (sandbox or live), available credit balance, active unified subscription plan tier, active OAuth scopes, and loaded catalog count. Free: does not charge credits. |
| `verifik_list_services` | Read-only | Search and discover supported Verifik verification services, countries, required parameters, and per-call credit pricing. Free: does not charge credits. |
| `verifik_verify_citizen` | Read-only | Verify a citizen identity record across supported Latin American and global countries by resolving the matching official registry check on this account. Paid in live mode; free in sandbox mode. |
| `verifik_verify_company` | Read-only | Verify a company or legal entity registration across supported countries by resolving the matching business registry check on this account. Paid in live mode; free in sandbox mode. |
| `verifik_document_liveness` | Write | Inspect an ID document image for screen replay, printed copy, portrait substitution, and digital manipulation with configurable calibration levels. Paid per enabled validation. |
| `verifik_adverse_media` | Read-only | Screen an individual or company for adverse media and reputational risk globally or in Colombia. Send either fullName OR documentType + documentNumber (mutually exclusive). Paid in live mode; free in sandbox mode. |
| `verifik_compliance_brief` | Write | Compute a deterministic VerificationScore and bilingual (EN/ES) compliance summary from obtained checks or a stored SmartReport via POST /v2/score/verification. |
| `verifik_smart_report_summary` | Read-only | Inspect recent SmartReport runs or a specific SmartReport ID, including status, row counts, and summary metadata. Free: does not charge credits. |

### SmartEnroll & HumanID Tools (13)

| Tool | Access | Description |
| --- | --- | --- |
| `verifik_list_projects` | Read-only | List SmartEnroll and HumanID projects on this Verifik account with optional name search and pagination. Free: does not charge credits. |
| `verifik_get_project` | Read-only | Retrieve a single SmartEnroll project by ID, including linked projectFlows, branding, allowedCountries, defaultLanguage, and retentionPolicy. Free: does not charge credits. |
| `verifik_create_project` | Write | Create a unified SmartEnroll + HumanID project with branding, allowedCountries, defaultLanguage, and retentionPolicy. |
| `verifik_update_project` | Write | Update an existing SmartEnroll project's name, branding, allowedCountries, defaultLanguage, contactEmail, or retentionPolicy. |
| `verifik_seed_demo_project` | Write | Seed the preconfigured Driver KYC & HumanID demo SmartEnroll project and flow in the authenticated account for fast sandbox testing. |
| `verifik_list_project_flows` | Read-only | List SmartEnroll project flows, optionally filtered by project ID, type, or status. Free: does not charge credits. |
| `verifik_get_project_flow` | Read-only | Retrieve a SmartEnroll project flow configuration by ID, including documents.documentLiveness, liveness, humanAuthn, storage.provider, integrations.webhook, signUpForm, and onboardingSettings. Free: does not charge credits. |
| `verifik_update_project_flow` | Write | Customize a SmartEnroll project flow via PUT /v3/project-flows/:id, including Step 2 Document Liveness, biometric liveness, HumanID (humanAuthn), storage provider, webhook integration, signUpForm, and onboardingSettings. |
| `verifik_list_app_registrations` | Read-only | List SmartEnroll KYC enrollment sessions (AppRegistrations) with optional filtering by project, projectFlow, status, email, or search term. Free: does not charge credits. |
| `verifik_get_app_registration` | Read-only | Retrieve a single SmartEnroll enrollment session (AppRegistration) by ID, including verification step statuses, document validation, biometric liveness, HumanID status, and manual review history. Free: does not charge credits. |
| `verifik_app_registration_stats` | Read-only | Get aggregated SmartEnroll enrollment metrics (conversion, completion, failure, and status breakdown) optionally scoped by project, projectFlow, or date range. Free: does not charge credits. |
| `verifik_sync_app_registration` | Write | Recompute and synchronize an AppRegistration status, or apply an adminOverride manual approval/rejection decision with an audit note. |
| `verifik_resend_enrollment_link` | Write | Resend the SmartEnroll onboarding invitation link to the enrollee via their configured email or phone channel. |

### SmartScan & Document Liveness Tools (8)

| Tool | Access | Description |
| --- | --- | --- |
| `verifik_list_document_scans` | Read-only | List SmartScan document validation records with search, status, documentType, hasDocumentLiveness, livenessStatus ('live', 'spoof', 'none'), and pagination filters. Free: does not charge credits. |
| `verifik_document_scans_summary` | Read-only | Get aggregated SmartScan KPI counts including total validations, status breakdown, and Document Liveness pass/spoof counts. Free: does not charge credits. |
| `verifik_get_document_scan` | Read-only | Retrieve a single SmartScan document validation record by ID, including OCR extraction fields, presigned document URLs, official registry match results, and populated Document Liveness forensics. Free: does not charge credits. |
| `verifik_manual_verify_scan` | Write | Record a manual compliance approval or rejection decision on a SmartScan document validation record. |
| `verifik_manual_name_review` | Write | Record a manual name-match review decision on a SmartScan document validation record when OCR name and official registry name differ. |
| `verifik_list_document_liveness` | Read-only | List stored Document Liveness & Forensics checks with optional filtering by isLive verdict, documentValidation ID, and pagination. Free: does not charge credits. |
| `verifik_get_document_liveness` | Read-only | Retrieve a single Document Liveness & Forensics record by ID, including screen replay, printed copy, portrait substitution, and digital manipulation scores. Free: does not charge credits. |
| `verifik_delete_document_liveness` | Destructive (`confirm: true`) | Permanently delete a stored Document Liveness record by ID. Destructive: requires confirm: true. |

### Core Webhooks & Delivery Logs Tools (12)

| Tool | Access | Description |
| --- | --- | --- |
| `verifik_list_webhooks` | Read-only | List core Verifik platform webhooks (SmartEnroll, SmartScan, Document Liveness, SmartFleet, SmartBatch) with optional delivery statistics window. Free: does not charge credits. |
| `verifik_get_webhook` | Read-only | Retrieve a single core webhook by ID, including linked project flows, subscribed events, signingSecretPreview, timeoutMs, and optional delivery statistics. Free: does not charge credits. |
| `verifik_create_webhook` | Write | Create a core Verifik webhook endpoint with optional event subscriptions, projectFlow links, failure notifications, and delivery timeout. Returns a one-time HMAC-SHA256 signingSecret on creation when enabled. |
| `verifik_update_webhook` | Write | Update an existing core webhook's URL, active state, event subscriptions, linked/unlinked projectFlows, notifications, or delivery timeout. |
| `verifik_delete_webhook` | Destructive (`confirm: true`) | Permanently delete a core webhook and unlink it from associated project flows. Destructive: requires confirm: true. |
| `verifik_rotate_webhook_secret` | Destructive (`confirm: true`) | Rotate the HMAC-SHA256 signing secret (`whsec_...`) for a core webhook. Retains the previous secret for a 24-hour dual-signature grace period. Destructive: requires confirm: true. |
| `verifik_test_webhook` | Write | Send a synchronous test webhook event to a URL (optionally signed with an existing webhookId's HMAC secret) and inspect HTTP status, latency, and headers sent. |
| `verifik_list_webhook_events` | Read-only | List core webhook delivery logs filtered by webhook, projectFlow, appRegistration, event type, or delivery status. Free: does not charge credits. |
| `verifik_get_webhook_event` | Read-only | Retrieve a single webhook delivery event by ID, including payload, HTTP status, latency, and all retry attempts (`allSameEvents=true`). Free: does not charge credits. |
| `verifik_resend_webhook_event` | Write | Manually resend a failed or historical webhook delivery event synchronously and inspect the delivery result. |
| `verifik_list_webhook_event_types` | Read-only | Browse and search the canonical offline catalog of all Verifik webhook event types across Core Platform (core_v2), SmartAccess Auth (smart_access_v3), and Reports B2C (reports_b2c_v3), including summaries, subscription wildcards, and terminal/retention flags. Free, offline-instant, and does not call the Verifik API. |
| `verifik_describe_webhook_event` | Read-only | Inspect the complete machine-readable contract for any Verifik webhook event: trigger conditions, edge cases, HMAC-SHA256 signing & retry rules, sample HTTP headers, exact JSON payload, field-by-field schema, recommended handler actions, subscription patterns, and docs links. Accepts full type, unprefixed suffix, flow-prefixed name, or slug. Free, offline-instant, and does not call the Verifik API. |

### Unified Subscription Plans & SmartFleet Tools (5)

| Tool | Access | Description |
| --- | --- | --- |
| `verifik_list_subscription_plans` | Read-only | List Verifik unified global subscription plan tiers (SmartBasic, SmartPlus, SmartBusiness, SmartEnterprise) including monthly pricing, credit allocations, and per-product discounts across SmartCheck, SmartEnroll, SmartAccess, SmartFleet, SmartScan, and Document Liveness. Free: does not charge credits. |
| `verifik_get_my_subscription` | Read-only | Retrieve the authenticated account's active unified subscription plan, discount rates, billing cycle, and renewal status via GET /v2/client-subscription-plans. Free: does not charge credits. |
| `verifik_fleet_list_assets` | Read-only | List vehicles and drivers registered in SmartFleet compliance monitoring with optional country, type, group, search, and pagination filters. Free: does not charge credits. |
| `verifik_fleet_list_alerts` | Read-only | List SmartFleet monitoring alerts (expiring insurance, technical inspections, traffic fines, license status changes) with optional severity, alertType, acknowledged, and pagination filters. Free: does not charge credits. |
| `verifik_fleet_list_watch_rules` | Read-only | List configured SmartFleet scheduled watch rules (check types, frequencies, delivery channels, and scope). Free: does not charge credits. |

### Vehicle Reports B2C Tools (Model-Facing) (15)

| Tool | Access | Description |
| --- | --- | --- |
| `reports_list_products` | Read-only | List available Verifik B2C vehicle report products (e.g. co_vehicle_basic, co_vehicle_full), pricing in COP, required input fields, and included data blocks. Public endpoint — free, no token or credits required. |
| `reports_list_packs` | Read-only | List prepaid multi-report credit packs with bundle discounts and unit pricing in COP. Public endpoint — free, no token or credits required. |
| `reports_preview_plate` | Read-only | Check whether a Colombian vehicle plate exists in the official vehicle registry and preview masked availability across data blocks before buying a full report. Automatically solves the SHA-256 Proof-of-Work challenge. Public endpoint — does not charge credits. |
| `reports_get_sandbox_report` | Read-only | Fetch a deterministic simulated Colombian vehicle report (clean, warnings, or alerts) with diagnostic score, verdict cards, blocks, and audit trail, rendered in the interactive Vehicle Report MCP App. Public endpoint — free, does not charge credits. |
| `reports_generate_vehicle_report` | Write | Generate a full or basic Colombian vehicle report via headless API (billing via voucher or API credits, or sandbox=true for free testing). Always sets createdByChannel='mcp'. Supports sync or async mode and renders the interactive Vehicle Report MCP App. |
| `reports_get_order` | Read-only | Fetch status, step states, verification hash, PDF/share URLs, and localized composedReport for a Reports B2C order by ID, rendered in the interactive Vehicle Report MCP App. |
| `reports_list_orders` | Read-only | List recent Reports B2C vehicle report orders for the authenticated account with status, productCode, plate, and payment metadata. |
| `reports_export_pdf_url` | Write | Render (or return cached) signed PDF download URL for a completed or partial Reports B2C order. |
| `reports_create_share_link` | Write | Create or regenerate a public shareable report URL for a completed or partial Reports B2C order. |
| `reports_list_vouchers` | Read-only | Return prepaid Reports B2C voucher balances per product code and recent voucher ledger entries for the authenticated account. |
| `reports_list_webhooks` | Read-only | List configured Reports B2C webhook endpoints, subscribed lifecycle events, masked secret previews, and last delivery status. |
| `reports_ask_support_qa` | Read-only | Query the bilingual Verifik Reports knowledge base and live pricing catalog (BM25 + Colombian vehicle/payment synonyms + live order diagnostics when authenticated with orderId/packOrderId/plate). Works publicly without a token or with a Bearer token for live order troubleshooting. |
| `reports_create_support_ticket` | Write | Create a tracked support ticket in Verifik's unified SupportTicket system with optional linked report order, pack order, or plate context and optional urgent SLA escalation (1h continuous response). |
| `reports_list_support_tickets` | Read-only | List support tickets for the authenticated Verifik account (including tickets opened via /soporte, MCP, or support@mg.verifik.co) with SLA deadlines and linked context. |
| `reports_update_support_ticket` | Write | Append a reply thread to an existing support ticket or promote an open ticket to Urgent/Critical priority (1h continuous SLA + immediate on-call alerts). |

### Vehicle Reports B2C Tools (App-Only UI Helpers) (4)

| Tool | Access | Description |
| --- | --- | --- |
| `reports_app_get_order` | Read-only | App-only tool for polling async/partial report orders and switching EN/ES localization inside the Vehicle Report view. |
| `reports_app_get_sandbox_report` | Read-only | App-only tool for switching EN/ES localization of a sandbox vehicle report inside the Vehicle Report view. |
| `reports_app_export_pdf` | Write | App-only tool to generate or retrieve a PDF URL for an order directly from the Vehicle Report view. |
| `reports_app_create_share_link` | Write | App-only tool to create or retrieve a public share URL directly from the Vehicle Report view. |

## AppFeature Verification Catalog {#catalog}

## Argentina {#argentina}

**9** endpoints.

### background check

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `ar_certificate_verify` | Argentina - Criminal Record Certificate | `GET` `v2/ar/dnrec/antecedentes` | $0.30 |

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `argentina_api_company_lookup` | Argentina - Argentine Business Verification | `GET` `v2/ar/company` | $0.30 |

### health

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `argentina_api_medical_professional` | Argentina - Medical Professional | `GET` `v2/ar/cedula/medico-profesional` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `argentina_api_identity_lookup` | Argentina - Argentine Citizen | `GET` `v2/ar/cedula` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `argentina_api_vehicle` | Argentina - Argentina | `GET` `v2/ar/vehicle` | $0.30 |
| `argentina_api_buenos_aires_technical_inspection` | Argentina - Buenos Aires Technical Inspection | `GET` `v2/ar/buenos-aires/technical-inspection` | $0.30 |
| `argentina_api_buenos_aires_traffic_infractions` | Argentina - Buenos Aires Traffic Infractions | `GET` `v2/ar/buenos-aires/traffic-infractions` | $0.30 |
| `argentina_api_rto` | Argentina - RTO | `GET` `v2/ar/rto` | $0.30 |
| `argentina_api_vehicle_v3` | Argentina - Vehicle v3 | `GET` `v3/ar/vehicle` | $0.30 |

## Bolivia {#bolivia}

**5** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `bolivia_api_business_lookup` | Bolivia - Bolivian Business Verification | `GET` `v2/bo/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `bolivia_api_identity_lookup` | Bolivia - Bolivian Citizen | `GET` `v2/bo/cedula` | $0.30 |
| `bolivia_api_vehicle` | Bolivia - Vehicle Information | `GET` `v2/bo/vehicle` | $0.30 |
| `bolivia_api_voting_location` | Bolivia - Voting Location | `GET` `v2/bo/votacion` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `bolivia_api_vehicle_soat` | Bolivia - Vehicle SOAT | `GET` `v2/bo/vehicle-soat` | $0.60 |

## Brazil {#brazil}

**4** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `brasil_api_company_lookup` | Brazil - Business Verification (CNPJ) | `GET` `v2/br/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `brasil_api_identity_lookup` | Brazil - Brazilian Citizen | `GET` `v2/br/cedula` | $0.40 |

### judicial

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `brasil_api_criminal_history` | Brazil - Background Check (CPF) | `GET` `v2/br/background-check` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `brasil_api_vehicle` | Brazil - Vehicle Information | `GET` `v2/br/vehicle` | $0.30 |

## Canada {#canada}

**3** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `canada_api_company` | Canada - Canadian Business Verification | `GET` `v2/ca/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `canada_api_driver_license_ontario` | Canada - Ontario Driver License | `GET` `v2/ca/ontario/driver-license` | $0.40 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `canada_api_ontario_plate` | Canada - Ontario Plate Expiry | `GET` `v2/ca/ontario/plate` | $0.30 |

## Chile {#chile}

**12** endpoints.

### background check

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `cl_certificate_verify` | Chile - Civil Registry Certificate | `GET` `v2/cl/registro-civil/certificado` | $0.40 |

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `chile_api_business_lookup` | Chile - Business Validation | `GET` `v2/cl/company` | $0.40 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `chile_api_identity_lookup` | Chile - Chilean Citizen | `GET` `v2/cl/cedula` | $0.40 |
| `chile_api_validate` | Chile — Identity document validation | `GET` `v2/cl/validate/documents` | $0.40 |
| `chile_api_taxpayer_lookup` | Chile — Taxpayer (RUT) lookup | `GET` `v2/cl/taxpayer` | $0.40 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `chile_api_driver_license` | Chile - Driver License | `GET` `v2/cl/driver-license` | $0.60 |
| `chile_api_transport_vehicle` | Chile - Public Transport Vehicle | `GET` `v2/cl/transport-vehicle` | $0.40 |
| `chile_api_vehicle_stolen` | Chile - Stolen Vehicle | `GET` `v2/cl/vehicle-stolen` | $0.40 |
| `chile_api_vehicle` | Chile - Vehicle Information | `GET` `v2/cl/vehicle` | $0.40 |
| `chile_api_vehicle_soap` | Chile - Vehicle SOAP | `GET` `v2/cl/vehicle-soap` | $0.40 |
| `chile_api_vehicle_soap_plate` | Chile - Vehicle SOAP (by plate) | `GET` `v2/cl/vehicle-soap-plate` | $0.40 |
| `chile_api_vehicle_v3` | Chile - Vehicle Technical Review | `GET` `v3/cl/vehicle` | $0.40 |

## Colombia {#colombia}

**70** endpoints.

### background check

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_criminal_history` | Colombia - Disciplinary Records in Colombia (attorney's office) | `GET` `v2/co/procuraduria/antecedentes` | $0.30 |
| `api_colombia_contracts` | Colombia - Public Contracts | `GET` `v2/co/contracts` | $0.30 |
| `colombia_api_contraloria_certificate` | Colombia - the official fiscal registry Certificate | `GET` `v2/co/contraloria/certificado` | $0.30 |
| `colombia_api_copnia` | COPNIA | `GET` `v2/co/copnia` | $0.20 |
| `colombia_api_copnia_license` | COPNIA LICENSE | `GET` `v2/co/copnia/matricula` | $0.20 |

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_dian` | Colombia - Colombia DIAN Verification | `GET` `v2/co/company/dian` | $0.30 |
| `colombia_api_dian_invoicer` | Colombia - Colombia Legal Invoicer Verification | `GET` `v2/co/company/dian/invoicer` | $0.30 |
| `colombia_api_rues_full_v3` | Colombia - the official business registry Complete Business Validation (v3) | `GET` `v3/co/rues-complete` | $0.40 |
| `colombia_api_rues_v3` | Colombia — the official business registry business lookup (v3) | `GET` `v3/co/rues` | $0.30 |

### certificates

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_sena` | Colombia - SENA Certificates | `GET` `v2/co/sena/certificados` | $0.30 |
| `colombia_api_min_trabajo_v3` | Colombia — Ministry of Labor certificates (v3) | `GET` `v3/co/ministerio-de-trabajo/certificados` | $0.30 |

### finance

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_delinquent_debtors` | Colombia — Delinquent debtors (BDME) | `GET` `v2/co/deudoresmorosos` | $0.30 |

### health

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_affiliations` | Colombia — Health & social security affiliations | `GET` `v2/co/afiliaciones` | $0.30 |
| `colombia_api_adres` | Colombia — the official health-affiliation registry affiliation | `GET` `v2/co/adres` | $0.30 |
| `colombia_api_rethus` | Professional Healthcare Physicians Verification | `GET` `v2/co/cedula/rethus` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_identity_lookup_by_name` | Colombia - Citizen Lookup by Name | `GET` `v2/co/cedula/by-name` | $0.30 |
| `colombia_api_identity_lookup_registraduria` | Colombia - Citizen Lookup via the official civil registry | `GET` `v2/co/cedula/registraduria` | $0.30 |
| `colombia_api_identity_lookup_procuraduria` | Colombia - Citizen Lookup via the official disciplinary registry | `GET` `v2/co/procuraduria` | $0.30 |
| `colombia_api_registraduria_serial` | Colombia - Civil Registry Lookup by Serial | `GET` `v2/co/registraduria/serial` | $0.30 |
| `colombia_api_identity_lookup` | Colombia - Colombian Citizen | `GET` `v2/co/cedula` | $0.30 |
| `colombia_special_api_police_identity_lookup` | Colombia - Colombian Police Record Check | `GET` `v2/co/policia/consultar` | $0.30 |
| `colombia_api_registraduria_matrimonio` | Colombia - Marriage Civil Registry | `GET` `v2/co/registraduria/matrimonio` | $0.40 |
| `colombia_api_police_rnmc_premium` | Colombia - Police RNMC premium (CC) | `GET` `v2/co/policia/rnmc/premium` | $1.20 |
| `colombia_api_rui` | Colombia - RUI Classification | `GET` `v2/co/rui` | $0.30 |
| `colombia_inpec_lookup` | Colombia - the official custody registry Prison Records Check | `GET` `v2/co/inpec` | $0.30 |
| `colombia_api_police_rnmc` | Colombia - Verify Police Compliance with Corrective Measures | `GET` `v2/co/policia/rnmc` | $0.30 |
| `colombia_api_identity_ce_foreigner_id` | Colombia — CE (Cédula de Extranjería) | `GET` `v2/co/foreigner-id/ce` | $0.30 |
| `colombia_api_judicial_records` | Colombia — Judicial records (court files / expedientes) | `GET` `v2/co/rama/juzgado/expedientes` | $0.30 |
| `colombia_api_identity_lookup_premium` | Colombia — National ID premium lookup (CC) | `GET` `v2/co/cedula/premium` | $2.00 |
| `colombia_api_identity_lookup_vigencia` | Colombia — National ID status (CC) | `GET` `v2/co/cedula/vigencia` | $0.10 |
| `colombia_api_identity_lookup_extra` | Colombia — National ID with extra data (CC) | `GET` `v2/co/cedula/extra` | $0.40 |
| `colombia_api_identity_pep_foreigner_id` | Colombia — PEP (Special Stay Permit) | `GET` `v2/co/foreigner-id/pep` | $0.30 |
| `colombia_pep_lookup` | Colombia — Politically exposed persons (PEP) lookup | `GET` `v2/co/politically-exposed-persons` | $0.30 |
| `colombia_api_identity_ppt_foreigner_id` | Colombia — PPT (Temporary Protection Permit) | `GET` `v2/co/foreigner-id/ppt` | $0.30 |
| `colombia_sigep_by_number` | Colombia — SIGEP lookup by document | `GET` `v2/co/sigep/number` | $0.30 |
| `colombia_sigep_by_name` | Colombia — SIGEP lookup by full name | `GET` `v2/co/sigep/name` | $0.30 |
| `colombia_api_registraduria_certificate` | Colombia — the official civil registry ID validity certificate (CC) | `GET` `v2/co/registraduria/certificado` | $0.30 |
| `ip_lookup` | IP Geolocation Lookup | `GET` `v2/ip-lookup` | $0.30 |

### judicial

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_lawyers_certificate` | Colombia - Certificate of Validity for Legal Professionals | `GET` `v2/co/rama/certificado/vigencia` | $0.30 |
| `colombia_api_judicial_process_details` | Colombia - Retrieve Details of a Legal Process by Number | `GET` `v2/co/rama/proceso` | $0.30 |
| `colombia_api_judicial_processes` | Colombia — Judicial processes | `GET` `v2/co/rama/procesos` | $0.30 |
| `colombia_api_lawyers` | Colombia — Lawyer lookup | `GET` `v2/co/rama/abogados` | $0.30 |

### military

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_military_situation` | Colombia — Military service status | `GET` `v2/co/situacion-militar` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_bogota_taxi_driver_card` | Colombia - Bogotá Taxi Driver by Card | `GET` `v2/co/bogota/taxi-drivers/card` | $0.30 |
| `colombia_bogota_taxi_plate` | Colombia - Bogotá Taxi Driver Information by Plate | `GET` `v2/co/bogota/taxi-drivers/plate` | $0.30 |
| `colombia_api_vehicle_sinister_fasecolda_by_plate` | Colombia - Claims Verification | `GET` `v2/co/fasecolda/sinister` | $0.40 |
| `colombia_api_vehicle_fines_medellin` | Colombia - Medellin Transit Fines | `GET` `v2/co/medellin/vehicle/fines` | $0.30 |
| `colombia_api_pico_placa` | Colombia - Pico y Placa | `GET` `v2/co/vehiculo/pico-y-placa` | $0.30 |
| `colombia_api_vehicle_complete_by_plate_simplified` | Colombia - Simplified Vehicle Records by Plate in the official vehicle registry | `GET` `v2/co/runt/vehicle-by-plate-simplified` | $0.30 |
| `colombia_api_sisconmp` | Colombia - SISCONMP Training Records | `GET` `v2/co/sisconmp/trainings` | $0.30 |
| `colombia_api_vehicle` | Colombia - SOAT and RTM Validation in the official vehicle registry | `GET` `v2/co/runt/vehiculo` | $0.30 |
| `colombia_api_vehicle_tax` | Colombia - Taxes in Bogotá | `GET` `v2/co/bogota/vehicle/tax` | $0.30 |
| `colombia_api_simit_agreements` | Colombia - the official traffic-fines registry - Agreements | `GET` `v2/co/simit/acuerdos` | $0.30 |
| `colombia_api_simit_subpoenas` | Colombia - the official traffic-fines registry - Fines | `GET` `v2/co/simit/comparendos` | $0.30 |
| `colombia_api_simit_complete` | Colombia - the official traffic-fines registry - General query by identification document | `GET` `v2/co/simit/consultar` | $0.30 |
| `colombia_api_simit_plate` | Colombia - the official traffic-fines registry - General query by plate number | `GET` `v2/co/simit/consultar/placa` | $0.30 |
| `colombia_api_simit_suspensions` | Colombia - the official traffic-fines registry - License suspensions | `GET` `v2/co/simit/suspensiones` | $0.30 |
| `colombia_api_simit_resolutions` | Colombia - the official traffic-fines registry - Resolutions | `GET` `v2/co/simit/resoluciones` | $0.30 |
| `colombia_api_simit_subpoenas_details` | Colombia - the official traffic-fines registry Subpoena Details | `GET` `v2/co/simit/comparendo` | $0.30 |
| `colombia_api_driver_basic` | Colombia - the official vehicle registry - Driver's License (Basic) | `GET` `v3/co/runt/conductor` | $0.30 |
| `colombia_api_driver` | Colombia - the official vehicle registry - Driver's License (Premium) | `GET` `v2/co/runt/conductor` | $0.60 |
| `colombia_api_vehicle_accidentality_bogota` | Colombia - Vehicle Accidentality | `GET` `v2/co/bogota/vehicle/accidentality` | $0.30 |
| `colombia_api_vehicle_fines_bogota` | Colombia - Vehicle Fines Check | `GET` `v2/co/bogota/vehicle/fines` | $0.30 |
| `colombia_api_runt_owners` | Colombia - Vehicle Owners | `GET` `v2/co/runt/propietarios` | $6.00 |
| `colombia_api_vehicle_complete_by_plate` | Colombia - Vehicle Records by Plate | `GET` `v2/co/runt/vehicle-by-plate` | $0.40 |
| `colombia_api_runt_vehicle_by_plate_only` | Colombia - Vehicle Records by Plate Only | `GET` `v2/co/runt/vehicle-by-plate-only` | $2.00 |
| `colombia_api_vehicle_complete_by_vin` | Colombia - Vehicle Records by VIN | `GET` `v2/co/runt/vehicle-by-vin` | $0.30 |
| `colombia_api_vehicle_valores_fasecolda_by_code` | Colombia - Vehicle Values by Code | `GET` `v2/co/fasecolda/values-by-code` | $0.30 |
| `colombia_api_vehicle_valores_fasecolda_by_plate` | Colombia - Vehicle Values by Plate | `GET` `v2/co/fasecolda/values-by-plate` | $0.40 |

### voting

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_registraduria_voting` | Colombia - Retrieve Voting Information for Colombian Citizens | `GET` `v2/co/registraduria/votacion` | $0.30 |

## Costa Rica {#costa-rica}

**5** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `costa_rica_api_business_lookup` | Costa Rica - Costa Rican Business Verification (NITE) | `GET` `v2/cr/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `costa_rica_api_identity_lookup` | Costa Rica - Costa Rican Citizen (CCCR) | `GET` `v2/cr/cedula` | $0.30 |
| `costa_rica_api_vehicle` | Costa Rica - Vehicle Information | `GET` `v2/cr/vehicle` | $0.30 |
| `costa_rica_api_voting_location` | Costa Rica - Voting Location | `GET` `v2/cr/votacion` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `costa_rica_api_traffic_infractions` | Costa Rica - Traffic Infractions | `GET` `v2/cr/traffic-infractions` | $0.30 |

## Ecuador {#ecuador}

**6** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `ecuador_api_company_lookup` | Ecuador - Ecuadorian Business Verification | `GET` `v2/ec/company` | $0.30 |
| `ecuador_api_company_lookup_v3` | Ecuador - Ecuadorian Business Verification (v3) | `GET` `v3/ec/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `ecuador_api_identity_lookup` | Ecuador - Ecuadorian Citizen | `GET` `v2/ec/cedula` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `ecuador_api_vehicle_fines` | Ecuador - Vehicle Fines | `GET` `v2/ec/vehiculo/placa/multas` | $0.30 |
| `ecuador_api_vehicle` | Ecuador - Vehicle Verification | `GET` `v2/ec/vehiculo/placa` | $0.30 |
| `ecuador_api_vehicle_v3` | Ecuador - Vehicle Verification | `GET` `v3/ec/vehiculo/placa` | $0.20 |

## El Salvador {#el-salvador}

**1** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `el_salvador_api_identity_lookup` | El Salvador - Salvadoran Citizen | `GET` `v2/sv/dui` | $0.30 |

## Guatemala {#guatemala}

**2** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `guatemala_api_identity_extra_lookup` | Guatemala - Guatemala Extra | `GET` `v2/gt/cedula/extra` | $0.30 |
| `guatemala_api_identity_lookup` | Guatemala - Guatemalan Citizen | `GET` `v2/gt/cedula` | $0.30 |

## Honduras {#honduras}

**2** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `honduras_api_identity_lookup` | Honduras - Honduran Citizen | `GET` `v2/hn/cedula` | $0.30 |
| `honduras_api_voting_location` | Honduras - Voting Location | `GET` `v2/hn/votacion` | $0.30 |

## India {#india}

**2** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `india_api_epic_lookup` | India - India EPIC (Voter ID) — Person & Name Lookup \| Verifik | `GET` `v2/in/epic` | $0.30 |
| `india_api_epic_voting_lookup` | India - India EPIC (Voter ID) — Polling & voting location \| Verifik | `GET` `v2/in/epic/votacion` | $0.30 |

## Mexico {#mexico}

**5** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `mexico_api_company` | Mexico - Mexican Business Verification | `GET` `v2/mx/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `mexico_api_ine_ocr` | Mexico - INE OCR | `POST` `v2/mx/ine/ocr` | $0.40 |
| `mexico_api_ine_validate` | Mexico - INE Validation | `GET` `v2/mx/ine` | $0.40 |
| `mexico_identity_lookup` | Mexico - Mexican Citizen | `GET` `v2/mx/curp` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `mexico_api_vehicle` | Mexico - Mexico | `GET` `v2/mx/vehiculo/placa` | $0.30 |

## Panama {#panama}

**2** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `panama_api_business_lookup` | Panama - Panamanian Business Verification | `GET` `v2/pa/company` | $1.00 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `panama_api_identity_lookup` | Panama - Panamanian Citizen | `GET` `v2/pa/cedula` | $1.00 |

## Paraguay {#paraguay}

**3** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `paraguay_api_business_lookup` | Paraguay - Paraguayan Business Verification | `GET` `v2/py/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `paraguay_api_identity_lookup` | Paraguay - Paraguayan Citizen | `GET` `v2/py/cic` | $0.30 |
| `paraguay_api_vehicle` | Paraguay - Vehicle Information | `GET` `v2/py/vehicle` | $0.30 |

## Peru {#peru}

**8** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `peru_api_company_lookup_v3` | Peru - Peruvian Business Verification | `GET` `v3/pe/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `peru_api_identity_ce_foreigner_id` | Peru - Foreigner ID | `GET` `v2/pe/foreigner-id/ce` | $0.30 |
| `peru_identity_extra_lookup_v3` | Peru - Full ID | `GET` `v3/pe/cedula/extra` | $0.50 |
| `peru_identity_lookup_v3` | Peru - Peru | `GET` `v3/pe/cedula` | $0.50 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `peru_api_driver_license_lookup` | Peru - Driver License | `GET` `v2/pe/driver-license` | $0.30 |
| `peru_api_vehicle` | Peru - Vehicle Information | `GET` `v2/pe/vehiculo/placa` | $0.30 |
| `peru_api_vehicle_v3` | Peru - Vehicle Information | `GET` `v3/pe/vehiculo/placa` | $0.30 |
| `peru_api_vehicle_soat` | Peru - Vehicle Insurance | `GET` `v2/pe/vehiculo/soat` | $0.30 |

## República Dominicana {#republica-dominicana}

**1** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `republica_dominicana_api_citizen_lookup` | República Dominicana - Dominican Citizen | `GET` `v2/do/cedula` | $0.30 |

## Spain {#spain}

**3** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `spain_api_company_lookup` | Spain - Spanish Business Verification | `GET` `v2/es/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `spain_api_identity_lookup` | Spain - Spanish Citizen | `GET` `v2/es/cedula` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `spain_api_vehicle_lookup` | Spain - Spain | `GET` `v2/es/vehicle` | $0.30 |

## United States {#united-states}

**4** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `usa_api_company` | United States - United States Business Verification | `GET` `v2/usa/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `usa_api_driver_license_lookup` | United States - Florida Driver License | `GET` `v2/usa/florida/driver-license` | $0.30 |
| `usa_api_ssn` | United States - United States SSN Verification | `GET` `v2/usa/ssn` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `usa_api_vehicle_lookup_by_vin` | United States - Vehicle by VIN | `GET` `v2/usa/vehicle-by-vin` | $0.30 |

## Uruguay {#uruguay}

**1** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `uruguay_api_identity_lookup` | Uruguay - Uruguayan Citizen | `GET` `v2/uy/cedula` | $0.30 |

## Venezuela {#venezuela}

**2** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `venezuela_foreigner_api` | Venezuela - Foreigner ID (CEVE) | `GET` `v2/ve/foreigner-id` | $0.30 |
| `venezuela_api_identity_lookup` | Venezuela - Venezuelan Citizen (CCVE) | `GET` `v2/ve/cedula` | $0.30 |

## Worldwide {#world}

**34** endpoints.

### AntiSpoofing

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `face_recognition_collections` | Global - Create Face Collection | `POST` `v2/face-recognition/collections` | $0.00 |
| `face_recognition_persons` | Global - Create Face Person | `POST` `v2/face-recognition/persons` | $0.03 |
| `face_recognition_persons_live` | Global - Create Face Person With Liveness | `POST` `v2/face-recognition/persons/search-live-face` | $0.43 |
| `face_recognition_persons_delete` | Global - Delete Face Person | `DELETE` `v2/face-recognition/persons/@monitor.personId` | $0.00 |
| `face_recognition_liveness` | Global - Liveness Detection | `POST` `v2/face-recognition/liveness` | $0.40 |
| `face_recognition_liveness_score` | Global - Liveness Score | `POST` `v2/face-recognition/liveness-score` | $0.40 |

### OCR

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `ocr_scan_gpt` | OCR Document Scan Prompt | `POST` `v2/ocr/scan-gpt` | $0.07 |
| `ocr_scan_studio` | OCR Document Scan Studio | `POST` `v2/ocr/scan-studio` | $0.10 |

### Search

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `face_recognition_detect_face` | Face Detection | `POST` `v2/face-recognition/face-validation` | $0.01 |
| `face_recognition_detect` | Global - Face Detection | `POST` `v2/face-recognition/detect` | $0.03 |
| `face_recognition_search` | Global - Face Search (1:N) | `POST` `v2/face-recognition/search` | $0.03 |
| `face_recognition_search_active_user` | Global - Face Search 1:N (Active User) | `POST` `v2/face-recognition/search-active-user` | $1.00 |
| `face_recognition_search_crops` | Global - Face Search 1:N (Crops) | `POST` `v2/face-recognition/search/crops` | $0.03 |
| `face_recognition_search_live_face` | Global - Face Search 1:N (Live) | `POST` `v2/face-recognition/search-live-face` | $0.43 |
| `face_recognition_verify` | Global - Verify Face (1:1 vs enrolled person) | `POST` `v2/face-recognition/verify` | $0.03 |

### background check

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `world_api_adverse_media` | Global - Adverse Media Screening | `GET` `v2/media/google-rss` | $0.30 |
| `world_api_dea` | Global - DEA Background Check | `GET` `v2/dea` | $0.30 |
| `world_api_europol` | Global - Europol Background Check | `GET` `v2/europol` | $0.30 |
| `world_api_fbi` | Global - FBI Background Check | `GET` `v2/fbi` | $0.30 |
| `world_api_interpol` | Global - Interpol Background Check | `GET` `v2/interpol` | $0.30 |
| `world_api_ofac` | Global - OFAC Background Check | `GET` `v2/ofac` | $0.30 |
| `world_api_onu` | Global - ONU Background Check | `GET` `v2/onu` | $0.30 |

### email

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `communication_global_email_otp` | Email OTP | `GET` `v2/communication/email` | $0.01 |

### faceVerification

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `face_recognition_compare` | Global - Face Comparison | `POST` `v2/face-recognition/compare` | $0.03 |
| `face_recognition_compare_live` | Global - Face Comparison (Live) | `POST` `v2/face-recognition/compare-live` | $0.40 |
| `face_recognition_compare_with_liveness` | Global - Face Comparison With Liveness | `POST` `v2/face-recognition/compare-with-liveness` | $0.40 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `zelf_proofs` | Global - Encrypt HumanID | `POST` `v2/human-id/encrypt` | $0.84 |
| `zelf_proof_liveness_active_user` | Global - Encrypt HumanID with Liveness | `POST` `v2/human-id/encrypt` | $0.40 |

### look ups

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `world_api_phone_lookup` | Global - Phone Lookup | `GET` `v2/look-ups/phone` | $0.30 |

### messaging

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `communication_global_messaging_whatsapp` | Global - WhatsApp Messaging | `GET` `v2/communication/whatsapp` | $0.02 |
| `communication_messaging_sms` | SMS Messaging | `GET` `v2/communication/sms` | $0.10 |

### payments

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `credit_intent` | Credit Purchase Intent | `GET` `v2/credit-intents` | $1.00 |
| `credit_intent_kyc_passwordless` | KYC Passwordless Credit Intent | `GET` `v2/credit-intents/kyc-passwordless` | $0.21 |

### verification

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `document_liveness` | Document Liveness Detection | `POST` `v2/document-liveness` | $0.24 |

