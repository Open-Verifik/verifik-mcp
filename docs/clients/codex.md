# Codex

Add this to `~/.codex/config.toml`:

```toml
[mcp_servers.verifik]
command = "npx"
args = ["-y", "@verifik/mcp"]

[mcp_servers.verifik.env]
VERIFIK_API_TOKEN = "YOUR_API_TOKEN"
```

Start a new Codex session so it loads the server. Ask it to call `verifik_list_catalog` before any paid lookup.

The hosted endpoint is `https://mcp.verifik.co/mcp` with `Authorization: Bearer <token>`. The block above is the local stdio server. See [hosted.md](../hosted.md).
