# Claude Desktop

`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS. On Windows: `%APPDATA%\Claude\claude_desktop_config.json`.

```json
{
  "mcpServers": {
    "verifik": {
      "command": "npx",
      "args": ["-y", "@verifik/mcp"],
      "env": {
        "VERIFIK_API_TOKEN": "YOUR_API_TOKEN"
      }
    }
  }
}
```

Quit Claude Desktop fully and reopen it. The first prompt can be: "Use verifik_list_catalog for Colombia identity checks."

Claude Desktop can run the local stdio server above, or connect to the hosted remote endpoint `https://mcp.verifik.co/mcp` in Claude (Desktop & web) via **OAuth 2.1 PKCE browser sign-in** (discovery at `/.well-known/oauth-protected-resource`, scopes `mcp:read`, `mcp:verify`, `mcp:sandbox`). Claude Code can also use OAuth 2.1 or a bearer token header: [Claude Code](claude-code.md).

An existing config key named `verifik-smartcheck` keeps working. New examples use `verifik`. The name in the config is yours; the server reports itself as `verifik`.
