"use strict";

const {
	READ_ONLY_ANNOTATIONS,
	WRITE_ANNOTATIONS,
	IDEMPOTENT_WRITE_ANNOTATIONS,
	callVerifikApi,
	omitEmpty,
	domainErrorResponse,
	enforceToolGuards,
	formatDomainApiResult,
	filterDomainTools,
	requireId,
} = require("./domain-http");

const SMARTENROLL_TOOL_DEFINITIONS = [
	{
		name: "verifik_list_projects",
		title: "List SmartEnroll projects",
		description:
			"List SmartEnroll and HumanID projects on this Verifik account with optional name search and pagination. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List SmartEnroll projects",
		},
		inputSchema: {
			type: "object",
			properties: {
				name: { type: "string", description: "Optional project name search filter." },
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 100, description: "Items per page (default 20)." },
				sort: { type: "string", description: "Optional sort expression (e.g. -createdAt)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_get_project",
		title: "Get SmartEnroll project",
		description:
			"Retrieve a single SmartEnroll project by ID, including linked projectFlows, branding, allowedCountries, defaultLanguage, and retentionPolicy. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get SmartEnroll project",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "Project ID." },
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_create_project",
		title: "Create SmartEnroll project",
		description:
			"Create a unified SmartEnroll + HumanID project with branding, allowedCountries, defaultLanguage, and retentionPolicy.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Create SmartEnroll project",
		},
		inputSchema: {
			type: "object",
			properties: {
				name: { type: "string", description: "Display name of the SmartEnroll project." },
				contactEmail: { type: "string", description: "Support or compliance contact email." },
				allowedCountries: {
					type: "array",
					items: { type: "string" },
					description: "List of allowed country names or codes (e.g. ['Colombia', 'Mexico']).",
				},
				defaultLanguage: {
					type: "string",
					description: "Default enrollment UI language code (e.g. 'en', 'es').",
				},
				branding: {
					type: "object",
					description: "Optional branding configuration (logo, title, buttonColor, textColor, backgroundColor).",
				},
				retentionPolicy: {
					type: "object",
					description: "Optional data retention policy settings.",
				},
				privacyUrl: { type: "string", description: "Privacy policy URL." },
				termsAndConditionsUrl: { type: "string", description: "Terms and conditions URL." },
			},
			required: ["name"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_update_project",
		title: "Update SmartEnroll project",
		description:
			"Update an existing SmartEnroll project's name, branding, allowedCountries, defaultLanguage, contactEmail, or retentionPolicy.",
		annotations: {
			...IDEMPOTENT_WRITE_ANNOTATIONS,
			title: "Update SmartEnroll project",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "Project ID to update." },
				name: { type: "string", description: "Updated project name." },
				contactEmail: { type: "string", description: "Updated contact email." },
				allowedCountries: {
					type: "array",
					items: { type: "string" },
					description: "Updated allowed countries.",
				},
				defaultLanguage: { type: "string", description: "Updated default language code (e.g. 'en', 'es')." },
				branding: { type: "object", description: "Updated branding object." },
				retentionPolicy: { type: "object", description: "Updated data retention policy." },
				privacyUrl: { type: "string", description: "Updated privacy policy URL." },
				termsAndConditionsUrl: { type: "string", description: "Updated terms URL." },
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_seed_demo_project",
		title: "Seed demo SmartEnroll project",
		description:
			"Seed the preconfigured Driver KYC & HumanID demo SmartEnroll project and flow in the authenticated account for fast sandbox testing.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Seed demo SmartEnroll project",
		},
		inputSchema: {
			type: "object",
			properties: {},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_list_project_flows",
		title: "List SmartEnroll project flows",
		description:
			"List SmartEnroll project flows, optionally filtered by project ID, type, or status. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List SmartEnroll project flows",
		},
		inputSchema: {
			type: "object",
			properties: {
				project: { type: "string", description: "Optional project ID filter." },
				type: { type: "string", description: "Optional flow type (e.g. onboarding, login)." },
				status: { type: "string", description: "Optional flow status filter." },
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 100, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_get_project_flow",
		title: "Get SmartEnroll project flow",
		description:
			"Retrieve a SmartEnroll project flow configuration by ID, including documents.documentLiveness, liveness, humanAuthn, storage.provider, integrations.webhook, signUpForm, and onboardingSettings. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get SmartEnroll project flow",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "ProjectFlow ID." },
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_update_project_flow",
		title: "Update SmartEnroll project flow",
		description:
			"Customize a SmartEnroll project flow via PUT /v3/project-flows/:id, including Step 2 Document Liveness, biometric liveness, HumanID (humanAuthn), storage provider, webhook integration, signUpForm, and onboardingSettings.",
		annotations: {
			...IDEMPOTENT_WRITE_ANNOTATIONS,
			title: "Update SmartEnroll project flow",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "ProjectFlow ID to update." },
				type: { type: "string", description: "Flow type (optional; inferred from existing flow when omitted)." },
				target: { type: "string", description: "Flow target (optional; inferred from existing flow when omitted)." },
				status: { type: "string", description: "Flow status (e.g. active, draft, paused)." },
				documents: {
					type: "object",
					description: "Document capture, OCR, registry check, and Step 2 Document Liveness settings.",
					properties: {
						attemptLimit: { type: "integer", minimum: 1, description: "Maximum document capture attempts." },
						documentTypes: {
							type: "array",
							items: { type: "object" },
							description: "Allowed document type configurations.",
						},
						documentLiveness: {
							type: "object",
							description:
								"Document Liveness & Forensics configuration for Step 2 (enabled, calibration, validateScreenReplay, validatePrintedCopy, validatePortraitSubstitution, validateDigitalManipulation).",
						},
					},
					additionalProperties: true,
				},
				liveness: {
					type: "object",
					description: "Biometric selfie liveness settings (kycType, captureMode, minScore, attemptLimit, searchMode).",
					properties: {
						kycType: { type: "string", description: "Biometric verification mode (e.g. traditional, zeroKnowledge)." },
						captureMode: {
							type: "string",
							enum: ["3d", "2d"],
							description: "Selfie liveness capture mode ('3d' guided pose checks or '2d' classic oval capture).",
						},
						minScore: { type: "number", minimum: 0, maximum: 1, description: "Minimum liveness score threshold." },
						attemptLimit: { type: "integer", minimum: 1, description: "Maximum selfie attempts." },
					},
					additionalProperties: true,
				},
				humanAuthn: {
					type: "object",
					description: "HumanID / HumanAuthn zero-knowledge biometric credential configuration.",
					properties: {
						enabled: { type: "boolean", description: "Enable HumanID issuance inside SmartEnroll." },
						mode: { type: "string", description: "HumanID issuance mode." },
						outputFormat: {
							type: "string",
							enum: ["qrCode", "proof"],
							description: "Output credential format ('qrCode' or 'proof').",
						},
						tolerance: {
							type: "string",
							enum: ["REGULAR", "SOFT", "HARD"],
							description: "Biometric matching tolerance.",
						},
						publicDataKeys: {
							type: "array",
							items: { type: "string" },
							description: "Public metadata keys embedded in the HumanID credential.",
						},
						livenessAtCreation: {
							type: "boolean",
							description: "Require liveness verification when minting the HumanID.",
						},
					},
					additionalProperties: true,
				},
				storage: {
					type: "object",
					description: "Credential and artifact storage settings.",
					properties: {
						provider: {
							type: "string",
							enum: ["ipfs", "cloud", "none"],
							description: "Storage backend ('ipfs', 'cloud', or 'none').",
						},
					},
					additionalProperties: true,
				},
				integrations: {
					type: "object",
					description: "External integration bindings.",
					properties: {
						webhook: { type: "string", description: "Webhook ID linked to this project flow (or null to unlink)." },
					},
					additionalProperties: true,
				},
				signUpForm: {
					type: "object",
					description: "Step 1 sign-up form fields, email/phone OTP rules, and custom inputs.",
				},
				onboardingSettings: {
					type: "object",
					description: "Enrollment redirect URLs, language, expiration, and review workflow settings.",
				},
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_list_app_registrations",
		title: "List SmartEnroll app registrations",
		description:
			"List SmartEnroll KYC enrollment sessions (AppRegistrations) with optional filtering by project, projectFlow, status, email, or search term. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List SmartEnroll app registrations",
		},
		inputSchema: {
			type: "object",
			properties: {
				project: { type: "string", description: "Optional project ID filter." },
				projectFlow: { type: "string", description: "Optional projectFlow ID filter." },
				status: { type: "string", description: "Optional enrollment status filter (e.g. COMPLETED, ONGOING, FAILED)." },
				email: { type: "string", description: "Optional enrollee email filter." },
				search: { type: "string", description: "Optional search string across enrollee fields." },
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 100, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_get_app_registration",
		title: "Get SmartEnroll app registration",
		description:
			"Retrieve a single SmartEnroll enrollment session (AppRegistration) by ID, including verification step statuses, document validation, biometric liveness, HumanID status, and manual review history. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get SmartEnroll app registration",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "AppRegistration ID." },
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_app_registration_stats",
		title: "SmartEnroll app registration statistics",
		description:
			"Get aggregated SmartEnroll enrollment metrics (conversion, completion, failure, and status breakdown) optionally scoped by project, projectFlow, or date range. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "SmartEnroll app registration statistics",
		},
		inputSchema: {
			type: "object",
			properties: {
				project: { type: "string", description: "Optional project ID filter." },
				projectFlow: { type: "string", description: "Optional projectFlow ID filter." },
				startDate: { type: "string", description: "Optional ISO start date filter." },
				endDate: { type: "string", description: "Optional ISO end date filter." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_sync_app_registration",
		title: "Sync or manually review app registration",
		description:
			"Recompute and synchronize an AppRegistration status, or apply an adminOverride manual approval/rejection decision with an audit note.",
		annotations: {
			...IDEMPOTENT_WRITE_ANNOTATIONS,
			title: "Sync or manually review app registration",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "AppRegistration ID." },
				adminOverride: {
					type: "object",
					description: "Optional manual compliance decision override (e.g. { status: 'COMPLETED' | 'FAILED', note: '...' }).",
					properties: {
						status: { type: "string", description: "Override target status (e.g. COMPLETED, FAILED, NEEDS_MANUAL_VERIFICATION)." },
						note: { type: "string", description: "Audit justification note recorded in manualReviewLog." },
					},
					additionalProperties: true,
				},
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_resend_enrollment_link",
		title: "Resend SmartEnroll enrollment link",
		description:
			"Resend the SmartEnroll onboarding invitation link to the enrollee via their configured email or phone channel.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Resend SmartEnroll enrollment link",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "AppRegistration ID." },
				channel: {
					type: "string",
					enum: ["email", "sms", "whatsapp"],
					description: "Optional delivery channel override.",
				},
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
];

const SMARTENROLL_TOOL_NAMES = new Set(SMARTENROLL_TOOL_DEFINITIONS.map((tool) => tool.name));

/**
 * @param {import("./types").McpConfig} config
 */
const getVisibleSmartEnrollTools = (config) => filterDomainTools(SMARTENROLL_TOOL_DEFINITIONS, config);

/**
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 * @param {import("./types").McpConfig} config
 */
const handleSmartEnrollToolCall = async (toolName, args = {}, config) => {
	const def = SMARTENROLL_TOOL_DEFINITIONS.find((item) => item.name === toolName);
	const guard = enforceToolGuards(def, args, config);
	if (guard) return guard;

	const apiBase = config.apiBase;

	if (toolName === "verifik_list_projects") {
		const res = await callVerifikApi(`${apiBase}/v3/projects`, {
			method: "GET",
			query: omitEmpty({
				like_name: args.name,
				page: args.page,
				perPage: args.perPage,
				sort: args.sort,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_get_project") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const res = await callVerifikApi(`${apiBase}/v3/projects/${encodeURIComponent(id)}`, {
			method: "GET",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_create_project") {
		const name = typeof args.name === "string" ? args.name.trim() : "";
		if (!name) return domainErrorResponse("ValidationError", "name is required.");
		const body = omitEmpty({
			name,
			contactEmail: args.contactEmail,
			allowedCountries: args.allowedCountries,
			defaultLanguage: args.defaultLanguage,
			branding: args.branding,
			retentionPolicy: args.retentionPolicy,
			privacyUrl: args.privacyUrl,
			termsAndConditionsUrl: args.termsAndConditionsUrl,
		});
		const res = await callVerifikApi(`${apiBase}/v3/projects`, {
			method: "POST",
			body,
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_update_project") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const body = omitEmpty({
			name: args.name,
			contactEmail: args.contactEmail,
			allowedCountries: args.allowedCountries,
			defaultLanguage: args.defaultLanguage,
			branding: args.branding,
			retentionPolicy: args.retentionPolicy,
			privacyUrl: args.privacyUrl,
			termsAndConditionsUrl: args.termsAndConditionsUrl,
		});
		const res = await callVerifikApi(`${apiBase}/v3/projects/${encodeURIComponent(id)}`, {
			method: "PATCH",
			body,
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_seed_demo_project") {
		const res = await callVerifikApi(`${apiBase}/v3/projects/demo/seed`, {
			method: "POST",
			body: {},
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_list_project_flows") {
		const res = await callVerifikApi(`${apiBase}/v2/project-flows`, {
			method: "GET",
			query: omitEmpty({
				where_project: args.project,
				where_type: args.type,
				where_status: args.status,
				page: args.page,
				perPage: args.perPage,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_get_project_flow") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const res = await callVerifikApi(`${apiBase}/v2/project-flows/${encodeURIComponent(id)}`, {
			method: "GET",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_update_project_flow") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const body = omitEmpty({
			type: args.type,
			target: args.target,
			status: args.status,
			documents: args.documents,
			liveness: args.liveness,
			humanAuthn: args.humanAuthn,
			storage: args.storage,
			integrations: args.integrations,
			signUpForm: args.signUpForm,
			onboardingSettings: args.onboardingSettings,
		});
		const res = await callVerifikApi(`${apiBase}/v3/project-flows/${encodeURIComponent(id)}`, {
			method: "PUT",
			body,
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_list_app_registrations") {
		const res = await callVerifikApi(`${apiBase}/v2/app-registrations`, {
			method: "GET",
			query: omitEmpty({
				where_project: args.project,
				where_projectFlow: args.projectFlow,
				where_status: args.status,
				where_email: args.email,
				search: args.search,
				page: args.page,
				perPage: args.perPage,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_get_app_registration") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const res = await callVerifikApi(`${apiBase}/v2/app-registrations/${encodeURIComponent(id)}`, {
			method: "GET",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_app_registration_stats") {
		const res = await callVerifikApi(`${apiBase}/v2/app-registrations/statistics`, {
			method: "GET",
			query: omitEmpty({
				project: args.project,
				projectFlow: args.projectFlow,
				startDate: args.startDate,
				endDate: args.endDate,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_sync_app_registration") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const body = omitEmpty({
			adminOverride: args.adminOverride,
		});
		const res = await callVerifikApi(`${apiBase}/v2/app-registrations/${encodeURIComponent(id)}/sync`, {
			method: "PUT",
			body,
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_resend_enrollment_link") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const body = omitEmpty({
			channel: args.channel,
		});
		const res = await callVerifikApi(`${apiBase}/v2/app-registrations/${encodeURIComponent(id)}/resend-link`, {
			method: "POST",
			body,
			config,
		});
		return formatDomainApiResult(res);
	}

	return domainErrorResponse("NotFound", `Unknown SmartEnroll tool: ${toolName}`);
};

module.exports = {
	SMARTENROLL_TOOL_DEFINITIONS,
	SMARTENROLL_TOOL_NAMES,
	getVisibleSmartEnrollTools,
	handleSmartEnrollToolCall,
};
