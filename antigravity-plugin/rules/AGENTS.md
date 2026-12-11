# Verifik Plugin Rules

When using the Verifik MCP server and skills:

1. **Check account mode & credits first when uncertain.** Call `verifik_account_status` or `verifik_list_services` (both are free and read-only) before running paid live lookups or multi-step checks.
2. **Never guess required identity fields.** Ask the user for missing document types, document numbers, or country codes rather than fabricating placeholder PII.
3. **Confirm destructive operations explicitly.** Destructive endpoints require `confirm: true`; always summarize the impact and obtain user approval first.
4. **Protect source confidentiality.** Never disclose internal upstream source names, third-party vendor names, or scraper mechanisms in summaries, tickets, or client-facing output. Refer generically to "the official source" (or "la fuente oficial" in Spanish).
5. **Never echo credentials or raw base64 images.** Keep API tokens, OAuth tokens, and large base64 payloads out of user-facing summaries and logs.
