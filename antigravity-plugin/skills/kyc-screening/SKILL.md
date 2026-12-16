---
name: kyc-screening
description: End-to-end KYC and KYB verification workflow using Verifik MCP tools — combining citizen or company identity lookup, Document Liveness triage, SmartScan & SmartEnroll inspection, global adverse media screening, and deterministic compliance scoring.
---

# Verifik KYC & KYB Screening Playbook

Follow this ordered workflow when performing an identity (KYC) or business (KYB) screening for a user.

## 1. Confirm Scope, Mode & Inputs
Collect only the minimum required identifiers for the target country:
- **KYC (Individual):** `country`, `documentType` (e.g., `CC`, `CE`, `CURP`, `DNI`, `RUT`, `CPF`, `PAS`), `documentNumber`, plus optional ID image for Document Liveness.
- **KYB (Company):** `country`, tax ID (`documentNumber`, e.g., `NIT`, `RFC`, `RUC`, `RUT`, `CNPJ`), and optional `companyName`.

Call `verifik_account_status` first if the user has not confirmed whether they are in sandbox or live mode, or to inspect available credits and active unified subscription plan tier.

## 2. Run Primary Verification
- For individuals: call `verifik_verify_citizen` with `{ country, documentType, documentNumber }`.
- For businesses: call `verifik_verify_company` with `{ country, documentNumber, companyName }`.
- For existing SmartEnroll sessions or SmartScan records: inspect `verifik_get_app_registration` or `verifik_get_document_scan` first to avoid duplicating checks already on file.

## 3. Document Authenticity (When an ID Image or SmartScan Record Is Provided)
- Call `verifik_document_liveness` with `{ image, calibration: "REGULAR", includeForensicReport: true }` — optionally customizing per-pipeline thresholds (`screenReplayCalibration`, `printedCopyCalibration`, `portraitSubstitutionCalibration`, `digitalManipulationCalibration`), quality bypass flags (`ignoreDocumentCroppedValidation`, `ignoreColourLessValidation`), `saveImage`, or linking an existing SmartScan record via `documentValidationId`.
- Use `HARD` calibration for high-assurance onboarding or `SOFT` when mobile capture conditions are noisy.
- Flag any failed check (`isLive === false`) clearly with the specific risk categories triggered (`screenReplay`, `printedCopy`, `portraitSubstitution`, `digitalManipulation`).

## 4. Adverse Media Screening
- Call `verifik_adverse_media` with **either** `fullName` **or** `documentType` + `documentNumber` (mutually exclusive), plus `country` and `lang` (e.g. `es-419` or `en`).
- Colombia (`country: "CO"`) runs Colombia-scoped adverse media screening; all other countries run global adverse media screening.

## 5. Synthesize Compliance Score & Action
- Pass the obtained `checks[]` (or a stored SmartReport `reportId`) to `verifik_compliance_brief` with `lang: "en"` or `"es"` to compute a deterministic VerificationScore via `POST /v2/score/verification`.
- For SmartScan or SmartEnroll manual reviews, use `verifik_manual_verify_scan`, `verifik_manual_name_review`, or `verifik_sync_app_registration` (`adminOverride`) only after explicit operator confirmation.
- Present a concise, decision-ready summary (`APPROVE`, `MANUAL_REVIEW`, `ESCALATE`, or `REJECT`) citing only generic *"official source"* checks and never exposing internal upstream providers.
