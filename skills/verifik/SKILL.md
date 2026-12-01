---
name: verifik
description: Use when verifying a person or business in Latin America with Verifik (Colombia cédula, Peru DNI, Mexico CURP, Chile RUN), checking a vehicle (RUNT, SOAT), running AML/PEP/OFAC screening, comparing faces or checking liveness, or adding Verifik's API or local MCP server to an app.
---

# Verifik

Verifik is an API for identity, background, and vehicle checks against official Latin American sources, plus biometrics. Every successful lookup returns `creditsCharged` when `includeCost` is set. Invalid input is rejected locally by the MCP server and is not charged.

## Where you stand

1. Verifik MCP tools are available (names start with `verifik_` or a country such as `colombia_`). Call `verifik_list_catalog` (free) to find the check, then `verifik_get_feature` for its schema and credit cost, then the tool. Do not invent a tool name.
2. You are writing code. Read the key from `VERIFIK_API_KEY`. Call `https://api.verifik.co` from the server only, with `Authorization: Bearer`. There is no public sandbox key yet. Do not invent `vk_test_` keys. A live call needs the person to confirm it and set a credit cap (`AWAITING_HUMAN`).
3. The person wants their assistant connected. Give them the install snippet for their client from `docs/clients/` in the `@verifik/mcp` repo, then stop. Claude Code, Cursor, and VS Code can use `https://mcp.verifik.co/mcp` with `Authorization: Bearer <token>`. Other clients use the local `npx -y @verifik/mcp` server.

## Common checks

Confirm the path, parameters, and price with the catalog before calling. These are the usual endpoints, not a price list.

| Need | Tool | Endpoint | Required params |
| --- | --- | --- | --- |
| Colombia cédula | `colombia_api_identity_lookup` | `GET /v2/co/cedula` | `documentType` (`CC`, `CE`, `PPT`, `NIT`, `PEP`), `documentNumber` |
| Peru DNI | `peru_identity_lookup_v3` | `GET /v3/pe/cedula` | `documentType`, `documentNumber` |
| Mexico CURP | `mexico_identity_lookup` | `GET /v2/mx/curp` | `documentType` (`CURP`), `documentNumber` |
| Chile RUN | `chile_api_identity_lookup` | `GET /v2/cl/cedula` | `documentType` (`RUN`), `documentNumber` |
| Colombia vehicle (RUNT) | `colombia_api_vehicle` | `GET /v2/co/runt/vehiculo` | `plate` |
| OFAC | `world_api_ofac` | `GET /v2/ofac` | name or document fields from the schema |
| Liveness | `face_recognition_liveness` | `POST /v2/face-recognition/liveness` | `image` (base64 or `https://` URL), `os` |

## Rules

- Never call Verifik from the browser. Never log full results or documents (they are PII).
- Never log or commit `VERIFIK_API_TOKEN` / `VERIFIK_API_KEY`.
- Read the credit cost from the tool description or `verifik_get_feature`. Do not invent prices. The catalog snapshot and a live account can disagree.
- `4xx` (except 401/402/404/429): fix the input. `404`: record not found. `401`: token missing or rejected; call `verifik_get_started` if it is listed. `402` or insufficient credits: stop. `429`: wait and retry. `5xx` and timeouts: retry with backoff, then mark the check pending.
- Confirm before any write or delete. `face_recognition_persons_delete` requires `confirm: true` and is destructive.
- Image URLs must be `https://`. The server rejects `http://`, private addresses, and non-image bodies.
- smartCHECK sessions, smartENROLL app registrations, and webhooks are not MCP tools yet. Do not invent those paths.
- If `VERIFIK_MCP_READ_ONLY` is on, do not try to call POST or DELETE tools.

## Install the local MCP server

```bash
VERIFIK_API_TOKEN=... npx -y @verifik/mcp
```

Create the token in Smart-Agent (https://ai.verifik.co) → Settings → API Tokens. Docs: https://docs.verifik.co. Per-client configs live in `docs/clients/` of the `@verifik/mcp` package.
