"use strict";

const {
	READ_ONLY_ANNOTATIONS,
	WRITE_ANNOTATIONS,
	IDEMPOTENT_WRITE_ANNOTATIONS,
	DESTRUCTIVE_ANNOTATIONS,
	callVerifikApi,
	omitEmpty,
	domainErrorResponse,
	enforceToolGuards,
	formatDomainApiResult,
	filterDomainTools,
	requireId,
} = require("./domain-http");

const SMARTSIGN_TOOL_DEFINITIONS = [
	{
		name: "sign_get_account_and_pricing",
		title: "Get HumanAuthn Sign account and plan pricing",
		description:
			"Retrieve the authenticated account's active Smart subscription tier, resolved HumanAuthn Sign unit prices (free $0 standard signing, 3D/2D HumanID per-session and active-user rates, OCR, Document Liveness per check, Face Match, SmartCheck, and official identity lookups), 5-tier comparison matrix, and monthly Sandbox HumanID quota via GET /v3/smart-sign/pricing. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get HumanAuthn Sign account and plan pricing",
		},
		inputSchema: {
			type: "object",
			properties: {},
			additionalProperties: false,
		},
	},
	{
		name: "sign_list_registry_catalog",
		title: "List 30+ country official identity catalog",
		description:
			"List supported countries, document types, dynamic required/optional secondary fields, and plan-discounted unit prices for HumanAuthn Sign official civil registry validation via GET /v3/smart-sign/registry/catalog. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List 30+ country official identity catalog",
		},
		inputSchema: {
			type: "object",
			properties: {
				country: {
					type: "string",
					description: "Optional ISO-2 country code filter (e.g. CO, VE, PE, MX, BR, CL, ES, US).",
				},
				region: {
					type: "string",
					enum: ["latam", "north_america", "europe", "apac", "other"],
					description: "Optional region filter.",
				},
			},
			additionalProperties: false,
		},
	},
	{
		name: "sign_list_smart_check_profiles",
		title: "List SmartCheck screening profiles",
		description:
			"List available SmartCheck signer screening profiles (global_watchlists, pep_and_watchlists, adverse_media) with included feature codes, list prices, and plan-discounted unit prices via GET /v3/smart-sign/smart-check/profiles. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List SmartCheck screening profiles",
		},
		inputSchema: {
			type: "object",
			properties: {},
			additionalProperties: false,
		},
	},
	{
		name: "sign_set_sandbox_mode",
		title: "Toggle HumanAuthn Sign Sandbox mode",
		description:
			"Enable or disable Sandbox mode for HumanAuthn Sign via PUT /v3/smart-sign/me/sandbox. Sandbox lets you test watermarked PDFs, up to 100 HumanID proofs/month, official registry checks, and ID Photo KYC at $0 credit cost. Free: does not charge credits.",
		annotations: {
			...IDEMPOTENT_WRITE_ANNOTATIONS,
			title: "Toggle HumanAuthn Sign Sandbox mode",
		},
		inputSchema: {
			type: "object",
			properties: {
				sandboxMode: {
					type: "boolean",
					description: "Set true for $0 Sandbox simulation or false for Live production mode.",
				},
			},
			required: ["sandboxMode"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_list_envelopes",
		title: "List HumanAuthn Sign envelopes",
		description:
			"List envelopes on the authenticated HumanAuthn Sign workspace with optional status, view, and pagination filters via GET /v3/smart-sign/envelopes. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List HumanAuthn Sign envelopes",
		},
		inputSchema: {
			type: "object",
			properties: {
				status: {
					type: "string",
					enum: ["draft", "sent", "completed", "declined", "voided"],
					description: "Optional envelope status filter.",
				},
				view: {
					type: "string",
					enum: ["mine", "team", "all"],
					description: "Optional workspace view scope.",
				},
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				limit: { type: "integer", minimum: 1, maximum: 100, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "sign_get_envelope",
		title: "Get HumanAuthn Sign envelope details",
		description:
			"Fetch envelope metadata, signers, verification statuses (HumanID, official registry, ID Photo KYC, background report), itemized pricing estimate, and timeline via GET /v3/smart-sign/envelopes/:id. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get HumanAuthn Sign envelope details",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Envelope ID." },
			},
			required: ["envelopeId"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_get_envelope_audit",
		title: "Get hash-chained envelope audit trail",
		description:
			"Fetch the immutable hash-chained JSON audit trail (events, sequence numbers, prevHash/rowHash, timestamps) for an envelope via GET /v3/smart-sign/envelopes/:id/audit?format=json. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get hash-chained envelope audit trail",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Envelope ID." },
			},
			required: ["envelopeId"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_create_upload_url",
		title: "Create presigned PDF upload URL",
		description:
			"Request a short-lived presigned upload URL for a PDF (max 10 MB) before creating a draft envelope via POST /v3/smart-sign/uploads. Free: does not charge credits.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Create presigned PDF upload URL",
		},
		inputSchema: {
			type: "object",
			properties: {
				filename: { type: "string", description: "PDF filename (e.g. contract.pdf)." },
				sizeBytes: { type: "integer", minimum: 1, maximum: 10485760, description: "File size in bytes (max 10 MB)." },
				contentType: { type: "string", description: "MIME type (default application/pdf)." },
			},
			required: ["filename", "sizeBytes"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_confirm_upload",
		title: "Confirm PDF upload and create draft envelope",
		description:
			"Validate an uploaded PDF and create a draft HumanAuthn Sign envelope via POST /v3/smart-sign/uploads/confirm. Free: does not charge credits.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Confirm PDF upload and create draft envelope",
		},
		inputSchema: {
			type: "object",
			properties: {
				uploadKey: { type: "string", description: "Storage key returned by sign_create_upload_url." },
				title: { type: "string", description: "Human-readable envelope title." },
				filename: { type: "string", description: "Original PDF filename." },
				sizeBytes: { type: "integer", minimum: 1, maximum: 10485760, description: "File size in bytes." },
			},
			required: ["uploadKey", "title", "filename", "sizeBytes"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_configure_signers",
		title: "Configure signers and KYC policies",
		description:
			"Replace signers and copy recipients on a draft envelope via PUT /v3/smart-sign/envelopes/:id/signers. Supports signatureMode (standard|combined|biometric_only), livenessCaptureMode (3d|2d), humanIdBillingMode (per_session|active_user), verificationMethod, deliveryChannel (email|whatsapp|both), registryValidation (30+ countries + extraParams), idVerification (OCR + 1-4 Document Liveness checks + Face Match + SmartCheck), and backgroundReport. Does not charge immediately; paid checks are billed on execution/completion in Live mode.",
		annotations: {
			...IDEMPOTENT_WRITE_ANNOTATIONS,
			title: "Configure signers and KYC policies",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Draft envelope ID." },
				signers: {
					type: "array",
					description: "Ordered array of signers, approvers, and cc recipients.",
					items: {
						type: "object",
						properties: {
							name: { type: "string" },
							email: { type: "string" },
							phone: { type: "string" },
							countryCode: { type: "string" },
							role: { type: "string", enum: ["signer", "approver", "cc"] },
							signOrder: { type: "integer", minimum: 1 },
							signatureMode: { type: "string", enum: ["standard", "combined", "biometric_only"] },
							livenessCaptureMode: { type: "string", enum: ["3d", "2d"] },
							humanIdBillingMode: { type: "string", enum: ["per_session", "active_user"] },
							isPrimaryBiometric: { type: "boolean" },
							deliveryChannel: { type: "string", enum: ["email", "whatsapp", "both"] },
							verificationMethod: {
								type: "string",
								enum: ["none", "access_code", "email_code", "phone_code", "human_authn"],
							},
							verificationChannel: { type: "string", enum: ["email", "sms", "whatsapp"] },
							registryValidation: { type: "object" },
							idVerification: { type: "object" },
							backgroundReport: { type: "object" },
						},
						required: ["name", "email"],
					},
				},
			},
			required: ["envelopeId", "signers"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_place_fields",
		title: "Place document fields on a draft envelope",
		description:
			"Save normalized signature, initials, date, name, text, checkbox, number, dropdown, and radio fields on a draft envelope via PUT /v3/smart-sign/envelopes/:id/fields. Free: does not charge credits.",
		annotations: {
			...IDEMPOTENT_WRITE_ANNOTATIONS,
			title: "Place document fields on a draft envelope",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Draft envelope ID." },
				fields: {
					type: "array",
					description: "Normalized field descriptors.",
					items: { type: "object" },
				},
			},
			required: ["envelopeId", "fields"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_send_envelope",
		title: "Send envelope to signers",
		description:
			"Run pre-flight balance/plan checks and dispatch signing invitations for a draft envelope via POST /v3/smart-sign/envelopes/:id/send. Basic e-signatures are $0 forever; HumanID, OCR, Document Liveness, SmartCheck, and official identity lookups charge per your active Smart plan in Live mode ($0 in Sandbox).",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Send envelope to signers",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Draft envelope ID." },
				permittedUseConfirmed: {
					type: "boolean",
					description: "Must be true to confirm permitted legal use.",
				},
				deadlineDays: { type: "integer", minimum: 1, maximum: 365, description: "Optional expiration window in days." },
				reminderIntervalDays: { type: "integer", minimum: 1, maximum: 30, description: "Optional auto-reminder cadence." },
			},
			required: ["envelopeId", "permittedUseConfirmed"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_validate_signer_registry",
		title: "Validate signer against official civil registry",
		description:
			"Execute sender-initiated official identity lookup for a configured signer across 30+ countries via POST /v3/smart-sign/envelopes/:id/signers/:signerId/validate-registry. Billable in Live mode at your plan-discounted rate ($0.30 list → $0.25–$0.10 on Smart plans; $0 in Sandbox).",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Validate signer against official civil registry",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Envelope ID." },
				signerId: { type: "string", description: "Signer ID." },
				country: { type: "string", description: "Optional ISO-2 country code override." },
				documentType: { type: "string", description: "Optional document type override (e.g. CC, DNI, CURP, CPF, RUT)." },
				documentNumber: { type: "string", description: "Optional document number override." },
				extraParams: { type: "object", description: "Optional secondary fields required by the selected country." },
				simulateSandbox: { type: "boolean", description: "Simulate on sandbox envelopes only." },
			},
			required: ["envelopeId", "signerId"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_review_id_verification",
		title: "Approve or reject flagged ID verification",
		description:
			"Submit a manual reviewer decision (approve or reject) for a signer whose ID Photo verification is in_review via POST /v3/smart-sign/envelopes/:id/signers/:signerId/id-verification/review. Free: does not charge credits.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Approve or reject flagged ID verification",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Envelope ID." },
				signerId: { type: "string", description: "Signer ID." },
				decision: { type: "string", enum: ["approve", "reject"], description: "Manual review decision." },
				note: { type: "string", maxLength: 500, description: "Optional audit trail note." },
			},
			required: ["envelopeId", "signerId", "decision"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_void_envelope",
		title: "Void a sent envelope (destructive)",
		description:
			"Permanently void an in-progress envelope and invalidate all remaining signing links via POST /v3/smart-sign/envelopes/:id/void. Requires confirm: true.",
		annotations: {
			...DESTRUCTIVE_ANNOTATIONS,
			title: "Void a sent envelope (destructive)",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Envelope ID to void." },
				reason: { type: "string", maxLength: 500, description: "Optional void reason recorded in audit log." },
				confirm: { type: "boolean", description: "Must be true to void the envelope." },
			},
			required: ["envelopeId", "confirm"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_list_templates",
		title: "List reusable HumanAuthn Sign templates",
		description:
			"List reusable signing templates saved on the authenticated HumanAuthn Sign workspace, including signer role definitions, verification presets, and field counts via GET /v3/smart-sign/templates. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List reusable HumanAuthn Sign templates",
		},
		inputSchema: {
			type: "object",
			properties: {
				search: { type: "string", description: "Optional template name search filter." },
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				limit: { type: "integer", minimum: 1, maximum: 100, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "sign_get_template",
		title: "Get HumanAuthn Sign template details",
		description:
			"Retrieve a single reusable HumanAuthn Sign template with its role definitions, pre-configured HumanID/registry/ID Photo KYC policies, and placed field coordinates via GET /v3/smart-sign/templates/:id. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get HumanAuthn Sign template details",
		},
		inputSchema: {
			type: "object",
			properties: {
				templateId: { type: "string", description: "Template ID." },
			},
			required: ["templateId"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_save_template",
		title: "Save draft or sent envelope as template",
		description:
			"Convert an existing unencrypted HumanAuthn Sign envelope (its PDF, signer roles, verification policies, and placed fields) into a reusable template via POST /v3/smart-sign/envelopes/:id/template. Free: does not charge credits.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Save draft or sent envelope as template",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Source envelope ID (must not be encrypted)." },
				name: { type: "string", minLength: 1, maxLength: 160, description: "Template display name." },
				roleNames: {
					type: "array",
					items: { type: "string" },
					description: "Optional custom role labels mapped in signOrder.",
				},
				rolePolicies: {
					type: "object",
					description: "Optional per-role policy overrides (HumanID, registry validation, ID Photo KYC).",
				},
			},
			required: ["envelopeId", "name"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_use_template",
		title: "Instantiate a draft envelope from a template",
		description:
			"Create a new draft HumanAuthn Sign envelope from a saved template by mapping concrete signer names and emails to every template role via POST /v3/smart-sign/templates/:id/use. Free: does not charge credits until sent/executed in Live mode.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Instantiate a draft envelope from a template",
		},
		inputSchema: {
			type: "object",
			properties: {
				templateId: { type: "string", description: "Template ID." },
				title: { type: "string", minLength: 1, maxLength: 200, description: "New envelope title." },
				signers: {
					type: "array",
					description: "Concrete signer assignments matching every template role.",
					items: {
						type: "object",
						properties: {
							roleId: { type: "string" },
							name: { type: "string" },
							email: { type: "string" },
							phone: { type: "string" },
							countryCode: { type: "string" },
						},
						required: ["name", "email"],
					},
				},
				copyRecipients: {
					type: "array",
					description: "Optional CC recipients receiving the finalized copy.",
					items: { type: "object" },
				},
			},
			required: ["templateId", "title", "signers"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_bulk_send_template",
		title: "Bulk-send a template from CSV rows",
		description:
			"Validate (with dryRun: true) or dispatch a batch of envelopes from a saved template using CSV recipient data via POST /v3/smart-sign/templates/:id/bulk-send. Always run with dryRun: true first to preview parsed rows and plan-discounted pricing at $0 cost before dispatching in Live mode.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Bulk-send a template from CSV rows",
		},
		inputSchema: {
			type: "object",
			properties: {
				templateId: { type: "string", description: "Template ID." },
				csv: { type: "string", minLength: 1, description: "CSV string containing headers and recipient rows." },
				dryRun: { type: "boolean", description: "When true, parses rows and estimates pricing without sending or charging." },
				confirm: { type: "boolean", description: "Set false for preview-only mode; true to execute dispatch." },
				batchKey: { type: "string", description: "Optional idempotency key for the bulk batch." },
				expiresInDays: { type: "integer", minimum: 1, maximum: 365, description: "Optional expiration window in days (default 14)." },
				reminderIntervalDays: { type: "integer", minimum: 1, maximum: 30, description: "Optional auto-reminder interval in days." },
				requireEmailCode: { type: "boolean", description: "Require email OTP verification on generated envelopes." },
				copyRecipients: { type: "array", items: { type: "object" }, description: "Optional CC recipients added to every envelope." },
			},
			required: ["templateId", "csv"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_get_bulk_batch",
		title: "Get bulk-send batch status",
		description:
			"Check progress, per-row dispatch results, sent/failed/skipped counts, and created envelope IDs for a HumanAuthn Sign bulk-send batch via GET /v3/smart-sign/bulk-batches/:id. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get bulk-send batch status",
		},
		inputSchema: {
			type: "object",
			properties: {
				batchId: { type: "string", description: "Bulk batch ID returned by sign_bulk_send_template." },
			},
			required: ["batchId"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_delete_template",
		title: "Delete a HumanAuthn Sign template (destructive)",
		description:
			"Permanently delete a saved reusable HumanAuthn Sign template via DELETE /v3/smart-sign/templates/:id. Existing envelopes already created from the template are unaffected. Requires confirm: true.",
		annotations: {
			...DESTRUCTIVE_ANNOTATIONS,
			title: "Delete a HumanAuthn Sign template (destructive)",
		},
		inputSchema: {
			type: "object",
			properties: {
				templateId: { type: "string", description: "Template ID to delete." },
				confirm: { type: "boolean", description: "Must be true to delete the template." },
			},
			required: ["templateId", "confirm"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_get_signer_id_verification",
		title: "Inspect signer ID Photo KYC results",
		description:
			"Retrieve a signer's ID Photo KYC outcome — OCR extracted fields, Document Liveness forensic checks (screen replay, printed copy, portrait substitution, digital manipulation), Face Match score, SmartCheck watchlist status, Trust Score, and review state — via GET /v3/smart-sign/envelopes/:id/signers/:signerId/id-verification. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Inspect signer ID Photo KYC results",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Envelope ID." },
				signerId: { type: "string", description: "Signer ID." },
			},
			required: ["envelopeId", "signerId"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_generate_background_report",
		title: "Run signer background check report",
		description:
			"Trigger a background screening report for a verified signer on an envelope via POST /v3/smart-sign/envelopes/:id/signers/:signerId/background-report. Requires reportsB2c execute permission and explicit signer consent in Live mode. Billable in Live mode ($0 in Sandbox).",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Run signer background check report",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Envelope ID." },
				signerId: { type: "string", description: "Signer ID." },
				productCode: { type: "string", description: "Optional background report product code (default co_person_standard)." },
				useCaseProfile: { type: "string", description: "Optional use-case profile (default background_check)." },
				consentAccepted: { type: "boolean", description: "Confirm signer consent was captured for background screening." },
				simulateSandbox: { type: "boolean", description: "Simulate on sandbox envelopes only." },
			},
			required: ["envelopeId", "signerId"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_nudge_envelope",
		title: "Send reminder nudge to pending signers",
		description:
			"Send an immediate signing reminder notification to all pending signers on an active in-progress envelope via POST /v3/smart-sign/envelopes/:id/nudge. Free: does not charge credits.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Send reminder nudge to pending signers",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Sent envelope ID." },
			},
			required: ["envelopeId"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_get_download_url",
		title: "Get authenticated envelope PDF download URL",
		description:
			"Verify envelope access via GET /v3/smart-sign/envelopes/:id and return the authenticated PDF download URL for either the signed document or the sealed evidence/certificate packet (GET /v3/smart-sign/envelopes/:id/download?type=signed|evidence). Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get authenticated envelope PDF download URL",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Envelope ID." },
				type: {
					type: "string",
					enum: ["signed", "evidence", "certificate"],
					description: "PDF artifact type (default 'signed'; 'certificate' maps to 'evidence').",
				},
			},
			required: ["envelopeId"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_create_signer_link",
		title: "Create embedded or sandbox signing link",
		description:
			"Generate a short-lived embedded signing link (requiring an allowlisted origin) or a $0 Sandbox test signing link for a specific signer via POST /v3/smart-sign/envelopes/:id/signers/:signerId/embed-link or /sandbox-link. Free: does not charge credits.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Create embedded or sandbox signing link",
		},
		inputSchema: {
			type: "object",
			properties: {
				envelopeId: { type: "string", description: "Envelope ID." },
				signerId: { type: "string", description: "Signer ID." },
				linkType: {
					type: "string",
					enum: ["embed", "sandbox"],
					description: "Choose 'embed' for an iframe/embedded link or 'sandbox' for a direct Sandbox test link.",
				},
				origin: {
					type: "string",
					description: "Required when linkType is 'embed': allowlisted HTTPS origin hosting the signing frame.",
				},
			},
			required: ["envelopeId", "signerId", "linkType"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_preview_human_id",
		title: "Preview HumanID biometric seal metadata",
		description:
			"Inspect the public, non-biometric seal summary (issuance timestamp, document integrity reference, and verification status) of a HumanID credential via POST /v3/smart-sign/public/verify/human-id/preview. Does not decrypt or expose biometric templates. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Preview HumanID biometric seal metadata",
		},
		inputSchema: {
			type: "object",
			properties: {
				humanId: {
					type: "string",
					minLength: 10,
					description: "Public HumanID identifier embedded in the signed PDF or verification QR.",
				},
			},
			required: ["humanId"],
			additionalProperties: false,
		},
	},
	{
		name: "sign_get_settings",
		title: "Get HumanAuthn Sign workspace settings",
		description:
			"Retrieve workspace branding, default envelope deadline and reminder intervals, consent disclosure text, signature meanings, retention days, Sandbox mode, biometric escrow flag, and embed allowed origins via GET /v3/smart-sign/settings. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get HumanAuthn Sign workspace settings",
		},
		inputSchema: {
			type: "object",
			properties: {},
			additionalProperties: false,
		},
	},
	{
		name: "sign_update_settings",
		title: "Update HumanAuthn Sign workspace settings",
		description:
			"Update workspace branding, default deadlines/reminders, consent disclosure, allowed signature meanings, retention days, Sandbox mode, biometric escrow, or embed allowed origins via PUT /v3/smart-sign/settings. Free: does not charge credits.",
		annotations: {
			...IDEMPOTENT_WRITE_ANNOTATIONS,
			title: "Update HumanAuthn Sign workspace settings",
		},
		inputSchema: {
			type: "object",
			properties: {
				organizationName: { type: "string", maxLength: 160 },
				supportEmail: { type: "string" },
				brandColor: { type: "string", description: "Hex color like #4F46E5." },
				defaultDeadlineDays: { type: "integer", minimum: 1, maximum: 365 },
				defaultReminderIntervalDays: { type: "integer", minimum: 1, maximum: 30 },
				consentDisclosure: { type: "string", maxLength: 6000 },
				signatureMeanings: {
					type: "array",
					items: { type: "string", enum: ["approval", "review", "responsibility", "authorship"] },
				},
				retentionDays: { type: "integer", minimum: 1 },
				sandboxMode: { type: "boolean" },
				biometricEscrowEnabled: { type: "boolean" },
				embedAllowedOrigins: { type: "array", items: { type: "string" } },
			},
			additionalProperties: false,
		},
	},
];

const SMARTSIGN_TOOL_NAMES = new Set(SMARTSIGN_TOOL_DEFINITIONS.map((tool) => tool.name));

/**
 * @param {import("./types").McpConfig} config
 */
const getVisibleSmartSignTools = (config) => filterDomainTools(SMARTSIGN_TOOL_DEFINITIONS, config);

/**
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 * @param {import("./types").McpConfig} config
 */
const handleSmartSignToolCall = async (toolName, args = {}, config) => {
	const def = SMARTSIGN_TOOL_DEFINITIONS.find((item) => item.name === toolName);
	const guard = enforceToolGuards(def, args, config);
	if (guard) return guard;

	const apiBase = config.apiBase;

	if (toolName === "sign_get_account_and_pricing") {
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/pricing`, { method: "GET", config });
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_list_registry_catalog") {
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/registry/catalog`, {
			method: "GET",
			query: omitEmpty({ country: args.country, region: args.region }),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_list_smart_check_profiles") {
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/smart-check/profiles`, { method: "GET", config });
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_set_sandbox_mode") {
		if (typeof args.sandboxMode !== "boolean") {
			return domainErrorResponse("ValidationError", "sandboxMode must be a boolean.");
		}
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/me/sandbox`, {
			method: "PUT",
			body: { sandboxMode: args.sandboxMode },
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_list_envelopes") {
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/envelopes`, {
			method: "GET",
			query: omitEmpty({
				status: args.status,
				view: args.view,
				page: args.page,
				limit: args.limit,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_get_envelope") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}`, {
			method: "GET",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_get_envelope_audit") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/audit`, {
			method: "GET",
			query: { format: "json" },
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_create_upload_url") {
		if (!args.filename || !Number.isFinite(Number(args.sizeBytes))) {
			return domainErrorResponse("ValidationError", "filename and sizeBytes are required.");
		}
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/uploads`, {
			method: "POST",
			body: omitEmpty({
				filename: args.filename,
				sizeBytes: Number(args.sizeBytes),
				contentType: args.contentType || "application/pdf",
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_confirm_upload") {
		if (!args.uploadKey || !args.title || !args.filename || !Number.isFinite(Number(args.sizeBytes))) {
			return domainErrorResponse("ValidationError", "uploadKey, title, filename, and sizeBytes are required.");
		}
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/uploads/confirm`, {
			method: "POST",
			body: {
				uploadKey: args.uploadKey,
				title: args.title,
				filename: args.filename,
				sizeBytes: Number(args.sizeBytes),
			},
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_configure_signers") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		if (!Array.isArray(args.signers) || args.signers.length === 0) {
			return domainErrorResponse("ValidationError", "signers must be a non-empty array.");
		}
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/signers`,
			{
				method: "PUT",
				body: { signers: args.signers },
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_place_fields") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		if (!Array.isArray(args.fields)) {
			return domainErrorResponse("ValidationError", "fields must be an array.");
		}
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/fields`,
			{
				method: "PUT",
				body: { fields: args.fields },
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_send_envelope") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		if (args.permittedUseConfirmed !== true) {
			return domainErrorResponse("ValidationError", "permittedUseConfirmed must be true to send an envelope.");
		}
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/send`,
			{
				method: "POST",
				body: omitEmpty({
					permittedUseConfirmed: true,
					deadlineDays: args.deadlineDays,
					reminderIntervalDays: args.reminderIntervalDays,
				}),
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_validate_signer_registry") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const sid = requireId(args, "signerId");
		if (sid.error) return sid.error;
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/signers/${encodeURIComponent(sid.value)}/validate-registry`,
			{
				method: "POST",
				body: omitEmpty({
					country: args.country,
					documentType: args.documentType,
					documentNumber: args.documentNumber,
					extraParams: args.extraParams,
					simulateSandbox: args.simulateSandbox,
				}),
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_review_id_verification") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const sid = requireId(args, "signerId");
		if (sid.error) return sid.error;
		if (args.decision !== "approve" && args.decision !== "reject") {
			return domainErrorResponse("ValidationError", "decision must be 'approve' or 'reject'.");
		}
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/signers/${encodeURIComponent(sid.value)}/id-verification/review`,
			{
				method: "POST",
				body: omitEmpty({
					decision: args.decision,
					note: args.note,
				}),
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_void_envelope") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/void`,
			{
				method: "POST",
				body: omitEmpty({ reason: args.reason }),
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_list_templates") {
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/templates`, {
			method: "GET",
			query: omitEmpty({ search: args.search, page: args.page, limit: args.limit }),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_get_template") {
		const id = requireId(args, "templateId");
		if (id.error) return id.error;
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/templates/${encodeURIComponent(id.value)}`, {
			method: "GET",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_save_template") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const name = typeof args.name === "string" ? args.name.trim() : "";
		if (!name) {
			return domainErrorResponse("ValidationError", "name is required.");
		}
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/template`,
			{
				method: "POST",
				body: omitEmpty({
					name,
					roleNames: args.roleNames,
					rolePolicies: args.rolePolicies,
				}),
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_use_template") {
		const id = requireId(args, "templateId");
		if (id.error) return id.error;
		const title = typeof args.title === "string" ? args.title.trim() : "";
		if (!title || !Array.isArray(args.signers) || args.signers.length === 0) {
			return domainErrorResponse("ValidationError", "title and a non-empty signers array are required.");
		}
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/templates/${encodeURIComponent(id.value)}/use`,
			{
				method: "POST",
				body: omitEmpty({
					title,
					signers: args.signers,
					copyRecipients: args.copyRecipients,
				}),
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_bulk_send_template") {
		const id = requireId(args, "templateId");
		if (id.error) return id.error;
		const csv = typeof args.csv === "string" ? args.csv.trim() : "";
		if (!csv) {
			return domainErrorResponse("ValidationError", "csv is required.");
		}
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/templates/${encodeURIComponent(id.value)}/bulk-send`,
			{
				method: "POST",
				body: omitEmpty({
					csv,
					dryRun: args.dryRun,
					confirm: args.confirm,
					batchKey: args.batchKey,
					expiresInDays: args.expiresInDays,
					reminderIntervalDays: args.reminderIntervalDays,
					requireEmailCode: args.requireEmailCode,
					copyRecipients: args.copyRecipients,
				}),
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_get_bulk_batch") {
		const id = requireId(args, "batchId");
		if (id.error) return id.error;
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/bulk-batches/${encodeURIComponent(id.value)}`, {
			method: "GET",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_delete_template") {
		const id = requireId(args, "templateId");
		if (id.error) return id.error;
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/templates/${encodeURIComponent(id.value)}`, {
			method: "DELETE",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_get_signer_id_verification") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const sid = requireId(args, "signerId");
		if (sid.error) return sid.error;
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/signers/${encodeURIComponent(sid.value)}/id-verification`,
			{ method: "GET", config }
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_generate_background_report") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const sid = requireId(args, "signerId");
		if (sid.error) return sid.error;
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/signers/${encodeURIComponent(sid.value)}/background-report`,
			{
				method: "POST",
				body: omitEmpty({
					productCode: args.productCode,
					useCaseProfile: args.useCaseProfile,
					consentAccepted: args.consentAccepted,
					simulateSandbox: args.simulateSandbox,
				}),
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_nudge_envelope") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/nudge`,
			{ method: "POST", body: {}, config }
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_get_download_url") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const fileType = args.type === "evidence" || args.type === "certificate" ? "evidence" : "signed";
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}`, {
			method: "GET",
			config,
		});
		if (!res.ok || res.timedOut) {
			return formatDomainApiResult(res);
		}
		const envelope = res.body?.data || res.body || {};
		const downloadUrl = `${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/download?type=${fileType}`;
		return formatDomainApiResult({
			...res,
			body: {
				data: {
					envelopeId: id.value,
					title: envelope.title,
					status: envelope.status,
					fileType,
					downloadUrl,
					method: "GET",
					contentType: "application/pdf",
					authHeaderRequired: true,
				},
			},
		});
	}

	if (toolName === "sign_create_signer_link") {
		const id = requireId(args, "envelopeId");
		if (id.error) return id.error;
		const sid = requireId(args, "signerId");
		if (sid.error) return sid.error;
		if (args.linkType !== "embed" && args.linkType !== "sandbox") {
			return domainErrorResponse("ValidationError", "linkType must be 'embed' or 'sandbox'.");
		}
		if (args.linkType === "embed" && (!args.origin || typeof args.origin !== "string" || !args.origin.trim())) {
			return domainErrorResponse("ValidationError", "origin is required when linkType is 'embed'.");
		}
		const suffix = args.linkType === "embed" ? "embed-link" : "sandbox-link";
		const res = await callVerifikApi(
			`${apiBase}/v3/smart-sign/envelopes/${encodeURIComponent(id.value)}/signers/${encodeURIComponent(sid.value)}/${suffix}`,
			{
				method: "POST",
				body: args.linkType === "embed" ? { origin: args.origin.trim() } : {},
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_preview_human_id") {
		const humanId = typeof args.humanId === "string" ? args.humanId.trim() : "";
		if (humanId.length < 10) {
			return domainErrorResponse("ValidationError", "humanId must be at least 10 characters.");
		}
		const headers = {
			Accept: "application/json",
			"Content-Type": "application/json",
		};
		if (config?.token) {
			headers.Authorization = `Bearer ${config.token}`;
		}
		const startedAt = Date.now();
		const response = await fetch(`${apiBase}/v3/smart-sign/public/verify/human-id/preview`, {
			method: "POST",
			headers,
			body: JSON.stringify({ humanId }),
			signal: AbortSignal.timeout(config?.requestTimeoutMs || 30_000),
		});
		const contentType = response.headers.get("content-type") || "";
		const parsedBody = contentType.includes("application/json") ? await response.json() : await response.text();
		return formatDomainApiResult({
			ok: response.ok,
			status: response.status,
			statusText: response.statusText,
			body: parsedBody,
			durationMs: Date.now() - startedAt,
		});
	}

	if (toolName === "sign_get_settings") {
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/settings`, { method: "GET", config });
		return formatDomainApiResult(res);
	}

	if (toolName === "sign_update_settings") {
		const body = omitEmpty({
			organizationName: args.organizationName,
			supportEmail: args.supportEmail,
			brandColor: args.brandColor,
			defaultDeadlineDays: args.defaultDeadlineDays,
			defaultReminderIntervalDays: args.defaultReminderIntervalDays,
			consentDisclosure: args.consentDisclosure,
			signatureMeanings: args.signatureMeanings,
			retentionDays: args.retentionDays,
			sandboxMode: args.sandboxMode,
			biometricEscrowEnabled: args.biometricEscrowEnabled,
			embedAllowedOrigins: args.embedAllowedOrigins,
		});
		if (Object.keys(body).length === 0) {
			return domainErrorResponse("ValidationError", "Provide at least one setting field to update.");
		}
		const res = await callVerifikApi(`${apiBase}/v3/smart-sign/settings`, {
			method: "PUT",
			body,
			config,
		});
		return formatDomainApiResult(res);
	}

	return domainErrorResponse("NotFound", `Unknown SmartSign tool: ${toolName}`);
};

module.exports = {
	SMARTSIGN_TOOL_DEFINITIONS,
	SMARTSIGN_TOOL_NAMES,
	getVisibleSmartSignTools,
	handleSmartSignToolCall,
};
