---
name: best-practices
description: Decide when and how to use Verifik MCP tools for KYC, KYB, document liveness, adverse media, and compliance scoring. Read first before invoking paid Verifik lookups so you check account mode, pick the right country/document parameters, and respect confidentiality rules.
---

# Verifik Best Practices

Use this skill whenever the user wants to verify a person, company, vehicle, or identity document, or asks about Verifik coverage and account status.

## Step 1: Discover Account Mode & Available Services (Free)

1. Call `verifik_account_status` to check whether the connected account is in `sandbox` or `live` mode, view available credits, and confirm active OAuth scopes (`mcp:read`, `mcp:verify`, `mcp:sandbox`).
2. Call `verifik_list_services` (with `country`, `baseCategory`, or `query`) or `verifik_list_catalog` to inspect exact service codes, credit prices, and required parameters before making a paid request.
3. If you need full parameter schemas for a specific feature code, call `verifik_get_feature` (free).

## Step 2: Choose the Right Tool

| Goal | Recommended Tool | Notes |
| --- | --- | --- |
| Check credits / sandbox vs live | `verifik_account_status` | Free, read-only |
| Browse coverage & pricing | `verifik_list_services` | Free, supports `query` & `country` |
| Verify a citizen by ID | `verifik_verify_citizen` | Resolves the right country service automatically |
| Verify a company / tax ID | `verifik_verify_company` | Supports NIT, RFC, RUC, RUT, CNPJ, etc. |
| Detect fake/replayed ID images | `verifik_document_liveness` | Supports screen replay, printed copy, portrait substitution, manipulation |
| Screen reputational / AML news | `verifik_adverse_media` | Supports `aiTriage`, `aiSummary`, `deepSearch`, `context` |
| Score & summarize checks | `verifik_compliance_brief` | Generates EN/ES brief + stateful Q&A via `interactionId` |
| Inspect SmartReports | `verifik_smart_report_summary` | Lists or opens stored SmartReport runs |

## Guardrails

- **Sandbox-first for testing:** When the user is testing an integration, prefer a sandbox account or confirm credit cost before calling live paid endpoints.
- **Read-only OAuth scopes:** If the user connected with `mcp:read` only, write tools such as `verifik_document_liveness` are disabled; inform the user to reconnect with `mcp:verify` if needed.
- **Confidentiality:** Refer to underlying verification registries generically as *"the official source"* / *"la fuente oficial"*.
