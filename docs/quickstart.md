# Integrate Verifik in 5 minutes

This is the local path. Claude Code, Cursor, and VS Code can instead use `https://mcp.verifik.co/mcp` with `Authorization: Bearer <token>`. See [hosted.md](hosted.md) and the pages in [clients/](clients/).

## 1. Create a token (about 1 minute)

1. Sign in to [Smart-Agent](https://ai.verifik.co).
2. Open **Settings → API Tokens**.
3. Create a token and copy it.

Put it in `VERIFIK_API_TOKEN` for the MCP server, or in `VERIFIK_API_KEY` for your own backend. Do not commit it.

If the token is missing or rejected, the MCP server still starts. Call `verifik_get_started`. It names the HTTP status and these same steps. Docs: [docs.verifik.co](https://docs.verifik.co).

## 2. First cédula call with curl (about 2 minutes)

This charges credits. Use a document number you are allowed to look up. The example number is a placeholder, not a published test identity (Verifik does not publish sandbox identities yet).

```bash
curl -sS "https://api.verifik.co/v2/co/cedula?documentType=CC&documentNumber=DOCUMENT_NUMBER&includeCost=true" \
  -H "Authorization: Bearer $VERIFIK_API_KEY"
```

A successful body includes the person fields and `creditsCharged`. `404` means no record. `401` means the token is wrong. Invalid `documentType` values are rejected before a charge when you go through the MCP server.

## 3. The same lookup through MCP (about 2 minutes)

```bash
export VERIFIK_API_TOKEN="YOUR_API_TOKEN"
npx -y @verifik/mcp
```

In the assistant:

1. `verifik_list_catalog` with `country` `Colombia` and `baseCategory` `identity` (free).
2. `verifik_get_feature` with `code` `colombia_api_identity_lookup` (free). Read the credit cost from the result.
3. Call `colombia_api_identity_lookup` with `documentType` `CC` and the document number.

Per-client config: [clients/](clients/).

## 4. Next

- Narrow a large tool list with `VERIFIK_MCP_COUNTRY` or `VERIFIK_MCP_READ_ONLY=true`. See the [README](../README.md#configuration).
- Hand an agent the [integration prompt](integration-prompt.md) (`integrate_verifik` in the MCP server).
- Point a coding agent at the [Verifik skill](../skills/verifik/SKILL.md).
