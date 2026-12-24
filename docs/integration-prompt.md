---
name: integrate_verifik
version: "1"
sha256: 54b9b9aa4ca5e99c87dd0cb37e93c74d7dd593d516ef454aa7a4356b0240c748
---
# Integrate Verifik into this application

Add Verifik identity verification (Latin American government-source lookups, biometrics, and AML screening) to this existing app. Follow the steps in order. Keep the change small.

## Credentials

- REST API: `https://api.verifik.co`. Send `Authorization: Bearer $VERIFIK_API_KEY`.
- Load the key from the runtime secret store. Never hard-code it, never print it, and never commit it.
- Verifik supports sandbox mode via OAuth 2.1 (`mcp:sandbox` scope or sandbox-enabled account settings) and does not use static public keys—never invent a `vk_test_` or `sk_test_` key. Before running live billable calls, confirm with the person and set a credit cap. Mark that confirmation `AWAITING_HUMAN`.
- If Verifik MCP tools are connected (names start with `verifik_` or a country, such as `colombia_`), call `verifik_list_catalog` and `verifik_get_feature` before writing code. Both are free. Use them to pick the endpoint, read the schema, and read the credit cost. Never invent a path or a price.
- API reference: https://docs.verifik.co. A machine-readable `llms.txt` index is not published yet. Do not guess a URL under that host. Only call endpoints listed in the catalog response or in this prompt.

## Procedure

1. Inspect the app. Read the entry points, auth, user model, existing KYC code, and tests. Print no secrets and no customer data.
2. Choose the smallest scope and name each endpoint's credit cost from the catalog:
   - Colombia onboarding: `GET /v2/co/cedula` (`colombia_api_identity_lookup`; `documentType` is one of `CC`, `CE`, `PPT`, `NIT`, `PEP`, plus `documentNumber`).
   - Peru DNI: `GET /v3/pe/cedula` (`peru_identity_lookup_v3`).
   - Mexico CURP: `GET /v2/mx/curp` (`mexico_identity_lookup`).
   - Chile RUN: `GET /v2/cl/cedula` (`chile_api_identity_lookup`).
   - Vehicles: Colombia official vehicle registry (`colombia_api_vehicle`, look up the exact path and schema via `verifik_get_feature`); Peru SOAT (`peru_api_vehicle_soat`).
   - Selfie and document: `POST /v2/face-recognition/liveness` and the document-liveness tool. Send images as base64 or `https://` URLs, never `http://`.
   - SmartEnroll & HumanID (`verifik_list_projects`, `verifik_create_project`, `verifik_update_project_flow`, `verifik_list_app_registrations`, `verifik_sync_app_registration`), SmartScan & Document Liveness (`verifik_document_liveness`, `verifik_list_document_scans`, `verifik_manual_verify_scan`), HumanAuthn Sign (30 `sign_*` tools for envelopes, templates, CSV bulk-send with `dryRun: true`, 3D/2D HumanID, 30+ country official ID validation, ID Photo KYC, and `smart_sign.envelope.*` webhooks), Core Webhooks (`verifik_list_webhooks`, `verifik_create_webhook`, `verifik_test_webhook`, `verifik_rotate_webhook_secret`, `verifik_list_webhook_events`), and Unified Plans / SmartFleet (`verifik_list_subscription_plans`, `verifik_get_my_subscription`, `verifik_fleet_list_assets`) are available as first-class MCP tools. Confirm with the user before creating/mutating production projects, flows, envelopes, or webhooks.
3. Implement a small slice: one backend route that calls Verifik, one status or result route, and typed result mapping. Never call Verifik from the browser.
4. Handle errors: `4xx` means fix the input and show why; `404` means the record was not found; `5xx` and timeouts retry with backoff and then mark the check pending. `401` means the token is missing or rejected. `402` or an insufficient-credits error means stop and ask the person to top up. Do not retry a destructive call.
5. Destructive tools, including `face_recognition_persons_delete`, `verifik_delete_document_liveness`, `verifik_delete_webhook`, `verifik_rotate_webhook_secret`, `sign_void_envelope`, and `sign_delete_template`, require `confirm: true`. Do not execute destructive actions unless the person explicitly asked for them.
6. Test with unit tests and recorded fixtures. Do not spend credits from an automated test. An integration call against production waits for `AWAITING_HUMAN`.
7. Report: files changed, endpoints used, cost per user taken from the catalog, env vars to set (`VERIFIK_API_KEY` on the server, `VERIFIK_API_TOKEN` for the local MCP server), and every `AWAITING_HUMAN` item (live key, credit cap, webhook URL, hosted flow).

# Integra Verifik en esta aplicación

Agrega verificación de identidad de Verifik (consultas a fuentes oficiales de Latinoamérica, biometría y screening AML) a esta aplicación existente. Sigue los pasos en orden. Mantén el cambio pequeño.

## Credenciales

- API REST: `https://api.verifik.co`. Envía `Authorization: Bearer $VERIFIK_API_KEY`.
- Lee la llave desde el almacén de secretos del runtime. No la escribas en el código, no la imprimas y no la subas al repositorio.
- Verifik soporta modo sandbox mediante OAuth 2.1 (alcance `mcp:sandbox` o cuentas configuradas en sandbox) y no usa llaves públicas estáticas—nunca inventes una llave `vk_test_` ni `sk_test_`. Antes de ejecutar llamadas de producción con costo, confírmalo con la persona y define un tope de créditos. Márcalo como `AWAITING_HUMAN`.
- Si hay herramientas MCP de Verifik (nombres que empiezan por `verifik_` o por un país, como `colombia_`), llama `verifik_list_catalog` y `verifik_get_feature` antes de escribir código. Son gratis. Úsalas para elegir el endpoint, leer el esquema y leer el costo en créditos. No inventes rutas ni precios.
- Referencia: https://docs.verifik.co. El índice `llms.txt` todavía no está publicado. No adivines una URL en ese sitio. Solo llama endpoints que devuelva el catálogo o que estén en este prompt.

## Procedimiento

1. Inspecciona la app: puntos de entrada, autenticación, modelo de usuario, código KYC existente y pruebas. No imprimas secretos ni datos de clientes.
2. Elige el alcance mínimo y nombra el costo en créditos de cada endpoint según el catálogo:
   - Onboarding en Colombia: `GET /v2/co/cedula` (`colombia_api_identity_lookup`; `documentType` es `CC`, `CE`, `PPT`, `NIT` o `PEP`, más `documentNumber`).
   - DNI de Perú: `GET /v3/pe/cedula` (`peru_identity_lookup_v3`).
   - CURP de México: `GET /v2/mx/curp` (`mexico_identity_lookup`).
   - RUN de Chile: `GET /v2/cl/cedula` (`chile_api_identity_lookup`).
   - Vehículos: registro oficial vehicular de Colombia (`colombia_api_vehicle`, consulta la ruta exacta y el esquema con `verifik_get_feature`); SOAT Perú (`peru_api_vehicle_soat`).
   - Selfie y documento: `POST /v2/face-recognition/liveness` y la herramienta de document liveness. Envía imágenes en base64 o por URL `https://`, nunca `http://`.
   - SmartEnroll & HumanID (`verifik_list_projects`, `verifik_create_project`, `verifik_update_project_flow`, `verifik_list_app_registrations`, `verifik_sync_app_registration`), SmartScan & Document Liveness (`verifik_document_liveness`, `verifik_list_document_scans`, `verifik_manual_verify_scan`), HumanAuthn Sign (30 herramientas `sign_*` para sobres, plantillas, envío masivo CSV con `dryRun: true`, HumanID 3D/2D, validación oficial en 30+ países, ID Photo KYC y webhooks `smart_sign.envelope.*`), Webhooks Core (`verifik_list_webhooks`, `verifik_create_webhook`, `verifik_test_webhook`, `verifik_rotate_webhook_secret`, `verifik_list_webhook_events`) y Planes Unificados / SmartFleet (`verifik_list_subscription_plans`, `verifik_get_my_subscription`, `verifik_fleet_list_assets`) están disponibles como herramientas MCP de primera clase. Confirma con la persona antes de crear o modificar proyectos, flujos, sobres o webhooks en producción.
3. Implementa un corte pequeño: una ruta de backend que llama a Verifik, una ruta de estado o resultado, y un mapeo tipado. Nunca llames a Verifik desde el navegador.
4. Errores: `4xx` se corrige el dato y se explica por qué; `404` es registro no encontrado; `5xx` y timeouts se reintentan con backoff y luego el chequeo queda pendiente. `401` significa que el token falta o fue rechazado. `402` o créditos insuficientes: detente y pide recarga. No reintentes una llamada destructiva.
5. Las herramientas destructivas, incluidas `face_recognition_persons_delete`, `verifik_delete_document_liveness`, `verifik_delete_webhook`, `verifik_rotate_webhook_secret`, `sign_void_envelope` y `sign_delete_template`, exigen `confirm: true`. No ejecutes acciones destructivas sin confirmación explícita de la persona.
6. Prueba con tests unitarios y fixtures grabados. No gastes créditos en un test automático. Una llamada de integración a producción espera `AWAITING_HUMAN`.
7. Reporta: archivos cambiados, endpoints usados, costo por usuario tomado del catálogo, variables de entorno (`VERIFIK_API_KEY` en el servidor, `VERIFIK_API_TOKEN` para el MCP local) y cada ítem `AWAITING_HUMAN` (llave live, tope de créditos, URL de webhook, flujo alojado).
