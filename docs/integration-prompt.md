---
name: integrate_verifik
version: "1"
sha256: a866a959a55d931e54f8fc44c70eae0c0b0de8ad597d9af670a1fb1a462e693d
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
   - Hosted smartCHECK / smartENROLL sessions and webhooks are not MCP tools yet. Do not invent those routes. If the person wants a hosted flow, stop and mark it `AWAITING_HUMAN`.
3. Implement a small slice: one backend route that calls Verifik, one status or result route, and typed result mapping. Never call Verifik from the browser.
4. Handle errors: `4xx` means fix the input and show why; `404` means the record was not found; `5xx` and timeouts retry with backoff and then mark the check pending. `401` means the token is missing or rejected. `402` or an insufficient-credits error means stop and ask the person to top up. Do not retry a destructive call.
5. Destructive tools, including `face_recognition_persons_delete`, require `confirm: true`. Do not delete a face record unless the person asked for that deletion.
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
   - Las sesiones smartCHECK / smartENROLL y los webhooks todavía no son herramientas MCP. No inventes esas rutas. Si la persona quiere un flujo alojado, detente y márcalo `AWAITING_HUMAN`.
3. Implementa un corte pequeño: una ruta de backend que llama a Verifik, una ruta de estado o resultado, y un mapeo tipado. Nunca llames a Verifik desde el navegador.
4. Errores: `4xx` se corrige el dato y se explica por qué; `404` es registro no encontrado; `5xx` y timeouts se reintentan con backoff y luego el chequeo queda pendiente. `401` significa que el token falta o fue rechazado. `402` o créditos insuficientes: detente y pide recarga. No reintentes una llamada destructiva.
5. Las herramientas destructivas, incluida `face_recognition_persons_delete`, exigen `confirm: true`. No borres un registro facial si la persona no pidió ese borrado.
6. Prueba con tests unitarios y fixtures grabados. No gastes créditos en un test automático. Una llamada de integración a producción espera `AWAITING_HUMAN`.
7. Reporta: archivos cambiados, endpoints usados, costo por usuario tomado del catálogo, variables de entorno (`VERIFIK_API_KEY` en el servidor, `VERIFIK_API_TOKEN` para el MCP local) y cada ítem `AWAITING_HUMAN` (llave live, tope de créditos, URL de webhook, flujo alojado).
