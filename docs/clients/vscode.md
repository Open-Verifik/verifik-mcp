# VS Code (Copilot)

`.vscode/mcp.json` in the project.

## Hosted

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "verifik-token",
      "description": "Verifik API token",
      "password": true
    }
  ],
  "servers": {
    "verifik": {
      "type": "http",
      "url": "https://mcp.verifik.co/mcp",
      "headers": {
        "Authorization": "Bearer ${input:verifik-token}"
      }
    }
  }
}
```

VS Code asks for the token and stores it as a secret input. The value sent is `Bearer` plus that token. Reload the window, then use Copilot chat with the Verifik tools.

## Local stdio

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "verifik-token",
      "description": "Verifik API token",
      "password": true
    }
  ],
  "servers": {
    "verifik": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@verifik/mcp"],
      "env": {
        "VERIFIK_API_TOKEN": "${input:verifik-token}"
      }
    }
  }
}
```

## Install link

[Install Verifik in VS Code](vscode:mcp/install?%7B%22name%22%3A%22verifik%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40verifik%2Fmcp%22%5D%7D)

That link registers the local stdio server. Set `VERIFIK_API_TOKEN` in the editor's MCP config after it opens. For the hosted URL, paste the HTTP block above. See [hosted.md](../hosted.md).
