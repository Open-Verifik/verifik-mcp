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

Claude Desktop uses the local server above. Claude Code can use the hosted URL with a bearer token: [Claude Code](claude-code.md). A browser sign-in for Claude on the web is not part of this server yet, because that client cannot send an `Authorization` header. Use Claude Desktop or Claude Code until that sign-in exists.

An existing config key named `verifik-smartcheck` keeps working. New examples use `verifik`. The name in the config is yours; the server reports itself as `verifik`.
