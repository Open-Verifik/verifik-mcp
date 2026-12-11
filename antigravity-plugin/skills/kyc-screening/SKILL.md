---
name: kyc-screening
description: End-to-end KYC and KYB verification workflow using Verifik MCP tools — combining citizen or company identity lookup, document liveness triage, adverse media screening, and structured compliance executive briefs.
---

# Verifik KYC & KYB Screening Playbook

Follow this ordered workflow when performing an identity (KYC) or business (KYB) screening for a user.

## 1. Confirm Scope & Inputs
Collect only the minimum required identifiers for the target country:
- **KYC (Individual):** `country`, `documentType` (e.g., `CC`, `CE`, `CURP`, `DNI`, `RUT`, `CPF`, `PAS`), `documentNumber`, plus optional ID image for liveness.
- **KYB (Company):** `country`, tax ID (`documentNumber`, e.g., `NIT`, `RFC`, `RUC`, `RUT`, `CNPJ`), and optional `companyName`.

Check `verifik_account_status` first if the user has not confirmed whether they are in sandbox or live mode.

## 2. Run Primary Verification
- For individuals: call `verifik_verify_citizen` with `{ country, documentType, documentNumber }`.
- For businesses: call `verifik_verify_company` with `{ country, documentNumber, companyName }`.

## 3. Document Authenticity (When an ID Image Is Provided)
- Call `verifik_document_liveness` with `{ image, calibration: "REGULAR", includeForensicReport: true }`.
- Use `HARD` calibration for high-assurance onboarding or `SOFT` when mobile capture conditions are noisy.
- Flag any failed check (`isLive === false`) clearly with the specific risk categories triggered (`screenReplay`, `printedCopy`, `portraitSubstitution`, `digitalManipulation`).

## 4. Adverse Media Screening
- Call `verifik_adverse_media` using the verified `fullName` (or `documentType` + `documentNumber`), `country`, and `context` (city/company) to minimize homonym false positives.
- Pass `aiTriage: true` and `aiSummary: true` when deeper risk disambiguation is requested.

## 5. Synthesize Compliance Brief
- Pass the obtained check results (or a `reportId`) to `verifik_compliance_brief` with `lang: "en"` or `"es"`.
- For follow-up analyst questions, pass the returned `interactionId` and `question` back to `verifik_compliance_brief`.
- Present a concise, decision-ready summary (`APPROVE`, `MANUAL_REVIEW`, `ESCALATE`, or `REJECT`) citing only generic *"official source"* checks and never exposing internal upstream providers.
