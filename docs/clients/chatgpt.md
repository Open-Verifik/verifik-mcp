# ChatGPT

ChatGPT custom MCP connectors connect to `https://mcp.verifik.co/mcp` using **OAuth 2.1 PKCE with Dynamic Client Registration**.

1. In ChatGPT, open **Settings → Connectors → Add custom MCP connector**.
2. Enter the server URL: `https://mcp.verifik.co/mcp`.
3. Complete the browser OAuth 2.1 sign-in flow when prompted (discovery is served at `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`).
4. Authorize using your Verifik API token from [Smart-Agent](https://ai.verifik.co) → **Settings → API Tokens**, choosing the scopes you want (`mcp:read`, `mcp:verify`, `mcp:sandbox`).

You can also append per-request catalog filters to the URL, for example `https://mcp.verifik.co/mcp?country=CO,MX&read_only=1`.

To load only 3 tools instead of the full set, enter `https://mcp.verifik.co/mcp/lite` in step 2. See the [lite address](../hosted.md#lite-address-3-tools).

Do not paste `npx` into a ChatGPT connector — remote connectors use the hosted Streamable HTTP endpoint.
