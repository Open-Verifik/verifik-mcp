# Windsurf

`~/.codeium/windsurf/mcp_config.json` (global) or the project MCP config.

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

Refresh MCP servers in Windsurf settings. The block above is the local stdio server. The hosted endpoint is `https://mcp.verifik.co/mcp` with header `Authorization: Bearer <token>`. See [hosted.md](../hosted.md).
