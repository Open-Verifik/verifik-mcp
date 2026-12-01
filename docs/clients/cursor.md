# Cursor

Project file `.cursor/mcp.json`, or the global `~/.cursor/mcp.json`.

## Hosted

```json
{
  "mcpServers": {
    "verifik": {
      "url": "https://mcp.verifik.co/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_API_TOKEN"
      }
    }
  }
}
```

Reload MCP servers from Cursor Settings → MCP. Ask the agent to call `verifik_get_feature` for `colombia_api_identity_lookup` before a paid lookup.

## Local stdio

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

## Add to Cursor

The button below installs the local stdio server. Replace `YOUR_API_TOKEN` after it opens, or rely on a token already in your environment and edit the `env` block.

[Add Verifik to Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=verifik&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkB2ZXJpZmlrL21jcCJdLCJlbnYiOnsiVkVSSUZJS19BUElfVE9LRU4iOiJZT1VSX0FQSV9UT0tFTiJ9fQ)

The `config` value is the base64url JSON:

```json
{
  "command": "npx",
  "args": ["-y", "@verifik/mcp"],
  "env": { "VERIFIK_API_TOKEN": "YOUR_API_TOKEN" }
}
```

To point Cursor at the hosted server instead, use the URL block above. See [hosted.md](../hosted.md) to run that process yourself.
