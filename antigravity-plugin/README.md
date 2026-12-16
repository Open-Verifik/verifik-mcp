# Verifik Antigravity Plugin

Official Antigravity plugin bundle for **Verifik** — connecting Antigravity to the hosted Verifik MCP server (`https://mcp.verifik.co/mcp`) with OAuth 2.1 account sign-in, curated KYC/KYB verification tools, confidentiality guardrails, and bundled agent skills.

## Contents
- `plugin.json` — Plugin metadata, logo reference, and 3 starter prompts.
- `mcp_config.json` — Remote Streamable HTTP MCP endpoint (`https://mcp.verifik.co/mcp`).
- `assets/logo.svg` — Square transparent high-contrast Verifik icon (`256x256`).
- `rules/AGENTS.md` — Always-on verification, credit-awareness, and confidentiality guardrails.
- `skills/` — Bundled `best-practices`, `kyc-screening`, and `sdk-integration` skills.

## Local Installation (Antigravity)
Copy this directory to `~/.gemini/config/plugins/verifik/`. Antigravity discovers it automatically without requiring a restart.
