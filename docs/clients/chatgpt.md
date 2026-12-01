# ChatGPT

ChatGPT custom connectors need a remote MCP URL and a browser sign-in. Verifik's hosted endpoint is `https://mcp.verifik.co/mcp`, and it accepts `Authorization: Bearer` or `x-api-key`. That is enough for Claude Code, Cursor, and VS Code. ChatGPT's connector screen needs a sign-in flow, which this server does not provide yet.

Do not paste `npx` into a ChatGPT connector. It will not run a local process.

Until sign-in exists, use Cursor, VS Code, Claude Desktop, Claude Code, Windsurf, Codex, or Zed. Claude Code, Cursor, and VS Code can use the hosted URL. The others can use the local server in this folder. Create the token in [Smart-Agent](https://ai.verifik.co) → Settings → API Tokens.
