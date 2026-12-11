---
name: sdk-integration
description: Guide developers through integrating Verifik REST APIs, webhooks, SmartEnroll, Document Liveness, and MCP endpoints into their own applications with proper auth, error handling, and sandbox testing.
---

# Verifik API & SDK Integration Guide

Use this skill when a user wants to integrate Verifik into their backend or frontend codebase.

## 1. Inspect Exact Schemas Before Writing Code
- Call `verifik_list_services` to confirm the exact `code`, HTTP `method`, `url`, and credit cost for every feature the user needs.
- Call `verifik_get_feature` for each target code to verify exact required query/body fields and enum values instead of guessing parameter names.
- You can also read the bundled `integrate_verifik` MCP prompt (`prompts/get`) for full starter patterns.

## 2. Authentication & Environments
- Server-to-server REST calls authenticate with `Authorization: Bearer <VERIFIK_API_TOKEN>` against `https://api.verifik.co`.
- Never hardcode tokens in client-side bundles or commit `.env` secrets.
- Use sandbox accounts/tokens during local development and CI tests so tests do not burn production credits.

## 3. Production Hardening Checklist
When writing integration code for a customer:
- Handle `401` (invalid/expired token), `402` (insufficient credits), `404` (record not found vs feature unavailable), `429` (rate limit with retry backoff), and `502/503/504` (retryable temporary outage).
- Set explicit request timeouts (`30s–90s` depending on endpoint type) and log Verifik's returned request `id` for support traceability.
- Validate document numbers and date formats (`DD/MM/YYYY` where required) client-side before sending requests.
- Keep user-facing error copy generic—never expose internal upstream registry names in application UIs.
