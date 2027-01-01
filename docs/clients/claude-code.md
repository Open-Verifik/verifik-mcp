# Claude Code

Hosted Streamable HTTP. Use this when the machine can reach `https://mcp.verifik.co`.

You can authenticate either via **OAuth 2.1 PKCE browser sign-in** (add the URL without headers and complete sign-in when prompted) or by passing an `Authorization: Bearer` header on every request:

```bash
# Option A: OAuth 2.1 browser sign-in
claude mcp add --transport http verifik https://mcp.verifik.co/mcp

# Option B: Direct API token header (supports per-request filters like ?country=CO&read_only=1)
claude mcp add --transport http verifik https://mcp.verifik.co/mcp \
  --header "Authorization: Bearer $VERIFIK_API_TOKEN"
```

To load only 3 tools instead of the full set, use the [lite address](../hosted.md#lite-address-3-tools):

```bash
claude mcp add --transport http verifik https://mcp.verifik.co/mcp/lite
```

Restart the session, then ask Claude to call `verifik_list_catalog`.

A missing or rejected token returns HTTP 401 from `https://mcp.verifik.co/mcp`. `/healthz` does not need a token.

## Install as a Claude Code plugin

From a shell, with this repository as the marketplace:

```bash
claude plugin marketplace add Open-Verifik/verifik-mcp
claude plugin install verifik@verifik
```

Claude Code prompts for the API token and stores it as a secret. The plugin runs `npx -y @verifik/mcp` with that token in `VERIFIK_API_TOKEN`. The skill in `skills/verifik/SKILL.md` is included.

## Local stdio

Use this when you want the server on your own machine. Optional filters apply to that process. The process connects immediately and loads the catalog in the background.

```bash
claude mcp add verifik \
  --env VERIFIK_API_TOKEN=YOUR_API_TOKEN \
  -- npx -y @verifik/mcp
```

```bash
claude mcp add verifik \
  --env VERIFIK_API_TOKEN=YOUR_API_TOKEN \
  --env VERIFIK_MCP_COUNTRY=CO,world \
  --env VERIFIK_MCP_READ_ONLY=true \
  -- npx -y @verifik/mcp
```

On Windows, if `npx` is not found as the command, use the `cmd /c` form:

```bash
claude mcp add verifik \
  --env VERIFIK_API_TOKEN=YOUR_API_TOKEN \
  -- cmd /c npx -y @verifik/mcp
```

Create the token in [Smart-Agent](https://ai.verifik.co) → Settings → API Tokens. Running the HTTP process yourself is described in [hosted.md](../hosted.md). Field formats are in [field-formats.md](../field-formats.md).
