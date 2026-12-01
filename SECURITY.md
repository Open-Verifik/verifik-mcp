# Security

## Reporting a vulnerability

Email security reports to the maintainers through [GitHub private vulnerability reporting](https://github.com/Open-Verifik/verifik-mcp/security) once this repository is public, or contact Open-Verifik directly if reporting is still closed. Please do not open a public issue that includes a token, a customer payload, or a working exploit.

## Tokens

`VERIFIK_API_TOKEN` is a bearer credential for the local stdio server. The server reads it from the environment and sends it only to the configured API base (default `https://api.verifik.co`). It is not written to logs. Startup errors for a rejected token include the HTTP status, not the token value.

The hosted HTTP server does not read `VERIFIK_API_TOKEN`. Each request supplies `Authorization: Bearer` or `x-api-key`. That value is forwarded only to the API base, then dropped. Logs are JSON lines with a request id, tool name, status, and latency. They do not include the token, request bodies, or tool arguments. Catalog entries are cached under the SHA-256 of the token for about five minutes. A missing or rejected token is HTTP 401 with a fixed message.

Use a dedicated token with the minimum access you need. Rotate it from Smart-Agent → Settings → API Tokens if it leaks.

## Image URLs

Tools that accept an image URL download that URL on the machine running the server. Before a hosted deployment this matters: redirects are manual (at most 3), every hop must be `https://`, and DNS answers in private, loopback, link-local, or metadata ranges are rejected. The TCP connection is pinned to the addresses that passed that check. Responses must be `image/jpeg`, `image/png`, `image/webp`, or `image/gif`, and the body is capped at 8 MB while streaming.

## Data

Lookup results contain identity data. Do not log full tool results. The face-recognition responses are redacted unless the call is scoped with `collection_id`.

## Destructive tools

`face_recognition_persons_delete` is annotated `destructiveHint: true` and is not called unless the argument `confirm` is `true`. `VERIFIK_MCP_READ_ONLY=true` hides and refuses non-read tools.
