# Zed

In Zed settings, under `context_servers`:

```json
{
  "context_servers": {
    "verifik": {
      "source": "custom",
      "command": "npx",
      "args": ["-y", "@verifik/mcp"],
      "env": {
        "VERIFIK_API_TOKEN": "YOUR_API_TOKEN"
      }
    }
  }
}
```

Reload Zed. The block above is the local server. The hosted endpoint is `https://mcp.verifik.co/mcp` with header `Authorization: Bearer <token>`. See [hosted.md](../hosted.md).
