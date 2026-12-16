"use strict";

const { invokeFeature, formatProxyResult, appendQueryParams } = require("./proxy");
const { handleListCatalog } = require("./meta-tools");
const { buildProxyErrorPayload, sanitizeResponseData, extractCreditsCharged } = require("./error-response");
const { resolveBearerToken, getRequestContext } = require("./request-context");
const { scrubConfidentialText, scrubConfidentialValue } = require("./confidentiality");
const { WORKBENCH_INLINE_META } = require("./workbench-app");

const READ_ONLY_FREE_ANNOTATIONS = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
};

const READ_ONLY_PAID_ANNOTATIONS = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: true,
};

const WRITE_PAID_ANNOTATIONS = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: false,
	openWorldHint: true,
};

const CURATED_TOOL_DEFINITIONS = [
	{
		name: "verifik_account_status",
		title: "Verifik account status",
		description:
			"Inspect the authenticated Verifik account mode (sandbox or live), available credit balance, active unified subscription plan tier, active OAuth scopes, and loaded catalog count. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_FREE_ANNOTATIONS,
			title: "Verifik account status",
		},
		inputSchema: {
			type: "object",
			properties: {},
			additionalProperties: false,
		},
		_meta: WORKBENCH_INLINE_META,
	},
	{
		name: "verifik_list_services",
		title: "List Verifik services",
		description:
			"Search and discover supported Verifik verification services, countries, required parameters, and per-call credit pricing. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_FREE_ANNOTATIONS,
			title: "List Verifik services",
		},
		inputSchema: {
			type: "object",
			properties: {
				query: {
					type: "string",
					description: "Optional free-text search across service code, name, description, and category.",
				},
				country: {
					type: "string",
					description: "Optional country name or ISO code filter (e.g. Colombia, CO, MX, PE, CL, BR, world).",
				},
				baseCategory: {
					type: "string",
					description: "Optional category filter (e.g. identity, company, transit, background_check, verification, OCR).",
				},
				smartCheckOnly: {
					type: "boolean",
					description: "When true, only return SmartCheck-enabled services.",
				},
				limit: {
					type: "integer",
					minimum: 1,
					maximum: 200,
					description: "Maximum number of services to return (default 50).",
				},
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_verify_citizen",
		title: "Verify citizen identity",
		description:
			"Verify a citizen identity record across supported Latin American and global countries by resolving the matching official registry check on this account. Paid in live mode; free in sandbox mode.",
		annotations: {
			...READ_ONLY_PAID_ANNOTATIONS,
			title: "Verify citizen identity",
		},
		inputSchema: {
			type: "object",
			properties: {
				country: {
					type: "string",
					description: "Country ISO code or name (e.g. CO, MX, PE, CL, BR, EC, PA, AR, US).",
				},
				documentType: {
					type: "string",
					description: "Document type code (e.g. CC, CE, CURP, DNI, RUT, CPF, PAS).",
				},
				documentNumber: {
					type: "string",
					description: "Citizen document or national ID number.",
				},
				dateOfBirth: {
					type: "string",
					description: "Optional date of birth when required by the country registry (e.g. DD/MM/YYYY).",
				},
				expirationDate: {
					type: "string",
					description: "Optional document expiration date when required by the document type.",
				},
				featureCode: {
					type: "string",
					description: "Optional explicit AppFeature code to override automatic country resolution.",
				},
			},
			required: ["country", "documentNumber"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_verify_company",
		title: "Verify company or business",
		description:
			"Verify a company or legal entity registration across supported countries by resolving the matching business registry check on this account. Paid in live mode; free in sandbox mode.",
		annotations: {
			...READ_ONLY_PAID_ANNOTATIONS,
			title: "Verify company or business",
		},
		inputSchema: {
			type: "object",
			properties: {
				country: {
					type: "string",
					description: "Country ISO code or name (e.g. CO, MX, CL, PE, EC, BR, PA).",
				},
				documentNumber: {
					type: "string",
					description: "Company tax ID or registration number (e.g. NIT, RFC, RUC, RUT, CNPJ).",
				},
				documentType: {
					type: "string",
					description: "Optional business document type (e.g. NIT, RFC, RUC, RUT, CNPJ).",
				},
				companyName: {
					type: "string",
					description: "Optional company legal name when supported by the target country lookup.",
				},
				featureCode: {
					type: "string",
					description: "Optional explicit AppFeature code to override automatic country resolution.",
				},
			},
			required: ["country"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_document_liveness",
		title: "Document liveness & authenticity check",
		description:
			"Inspect an ID document image for screen replay, printed copy, portrait substitution, and digital manipulation with configurable calibration levels. Paid per enabled validation.",
		annotations: {
			...WRITE_PAID_ANNOTATIONS,
			title: "Document liveness & authenticity check",
		},
		inputSchema: {
			type: "object",
			properties: {
				image: {
					type: "string",
					description: "Document image as an HTTPS URL, data URI / base64 string, or local file path.",
				},
				validateScreenReplay: {
					type: "boolean",
					description: "Check whether the document was photographed off a digital screen (default true).",
				},
				validatePrintedCopy: {
					type: "boolean",
					description: "Check whether the document is a photocopy or paper printout (default true).",
				},
				validatePortraitSubstitution: {
					type: "boolean",
					description: "Check whether the portrait photo was substituted or tampered with (default true).",
				},
				validateDigitalManipulation: {
					type: "boolean",
					description: "Check whether document text or layout was digitally altered (default true).",
				},
				calibration: {
					type: "string",
					enum: ["SOFT", "REGULAR", "HARD"],
					description: "Default calibration strictness applied to enabled checks when a per-pipeline calibration is not specified (default REGULAR).",
				},
				screenReplayCalibration: {
					type: "string",
					enum: ["SOFT", "REGULAR", "HARD"],
					description: "Optional per-pipeline calibration override for screen-replay detection.",
				},
				printedCopyCalibration: {
					type: "string",
					enum: ["SOFT", "REGULAR", "HARD"],
					description: "Optional per-pipeline calibration override for printed-copy detection.",
				},
				portraitSubstitutionCalibration: {
					type: "string",
					enum: ["SOFT", "REGULAR", "HARD"],
					description: "Optional per-pipeline calibration override for portrait-substitution detection.",
				},
				digitalManipulationCalibration: {
					type: "string",
					enum: ["SOFT", "REGULAR", "HARD"],
					description: "Optional per-pipeline calibration override for digital-manipulation detection.",
				},
				ignoreDocumentCroppedValidation: {
					type: "boolean",
					description: "When true, skip cropped-document quality warnings.",
				},
				ignoreColourLessValidation: {
					type: "boolean",
					description: "When true, skip grayscale/colorless quality warnings.",
				},
				includeForensicReport: {
					type: "boolean",
					description: "When true, request structured forensic anomaly indicators when supported.",
				},
				saveImage: {
					type: "boolean",
					description: "When true, persist the inspected document image on the DocumentLiveness record.",
				},
				documentValidationId: {
					type: "string",
					description: "Optional DocumentValidation record ID to link or re-run liveness on an existing SmartScan record.",
				},
			},
			required: ["image"],
			additionalProperties: false,
		},
		_meta: WORKBENCH_INLINE_META,
	},
	{
		name: "verifik_adverse_media",
		title: "Adverse media screening",
		description:
			"Screen an individual or company for adverse media and reputational risk globally or in Colombia. Send either fullName OR documentType + documentNumber (mutually exclusive). Paid in live mode; free in sandbox mode.",
		annotations: {
			...READ_ONLY_PAID_ANNOTATIONS,
			title: "Adverse media screening",
		},
		inputSchema: {
			type: "object",
			properties: {
				fullName: {
					type: "string",
					description: "Full name of the person or company to screen (mutually exclusive with documentType/documentNumber).",
				},
				documentType: {
					type: "string",
					description: "Document type (e.g. CC, CE, NIT, PAS, DNI, CURP, CPF; required with documentNumber outside Colombia).",
				},
				documentNumber: {
					type: "string",
					description: "Document number to resolve the subject name before screening (mutually exclusive with fullName).",
				},
				country: {
					type: "string",
					description: "Country ISO code (default CO; any other country routes to global adverse media screening).",
				},
				lang: {
					type: "string",
					description: "Preferred language code (e.g. es-419, en, pt-BR).",
				},
			},
			additionalProperties: false,
		},
		_meta: WORKBENCH_INLINE_META,
	},
	{
		name: "verifik_compliance_brief",
		title: "Compliance score & executive brief",
		description:
			"Compute a deterministic VerificationScore and bilingual (EN/ES) compliance summary from obtained checks or a stored SmartReport via POST /v2/score/verification.",
		annotations: {
			...WRITE_PAID_ANNOTATIONS,
			title: "Compliance score & executive brief",
		},
		inputSchema: {
			type: "object",
			properties: {
				reportId: {
					type: "string",
					description: "Stored SmartReport ID to score and summarize.",
				},
				rowIndex: {
					type: "integer",
					description: "Optional batch row index inside the SmartReport.",
				},
				checks: {
					type: "array",
					items: { type: "object" },
					description: "Inline array of already-obtained verification check results to score.",
				},
				profile: {
					type: "string",
					description: "Optional scoring profile name.",
				},
				applicant: {
					type: "object",
					description: "Optional applicant metadata for name/document consistency scoring.",
				},
				lang: {
					type: "string",
					enum: ["en", "es"],
					description: "Preferred brief language (default en).",
				},
			},
			additionalProperties: false,
		},
		_meta: WORKBENCH_INLINE_META,
	},
	{
		name: "verifik_smart_report_summary",
		title: "SmartReport & SmartBatch summary",
		description:
			"Inspect recent SmartReport runs or a specific SmartReport ID, including status, row counts, and summary metadata. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_FREE_ANNOTATIONS,
			title: "SmartReport & SmartBatch summary",
		},
		inputSchema: {
			type: "object",
			properties: {
				reportId: {
					type: "string",
					description: "Optional SmartReport ID to inspect a single report in detail.",
				},
				page: {
					type: "integer",
					minimum: 1,
					description: "Page number when listing reports (default 1).",
				},
				limit: {
					type: "integer",
					minimum: 1,
					maximum: 50,
					description: "Items per page when listing reports (default 10).",
				},
				perPage: {
					type: "integer",
					minimum: 1,
					maximum: 50,
					description: "Optional alias for limit when listing reports (mapped to limit).",
				},
			},
			additionalProperties: false,
		},
		_meta: WORKBENCH_INLINE_META,
	},
];

const CURATED_TOOL_NAMES = new Set(CURATED_TOOL_DEFINITIONS.map((tool) => tool.name));

const COUNTRY_CODE_MAP = {
	co: {
		names: ["colombia", "co"],
		citizenCodes: ["colombia_api_identity_lookup"],
		companyCodes: ["colombia_api_rues_v3", "colombia_api_company_lookup"],
		citizenPrefix: "colombia_api_identity",
		companyPrefix: "colombia_api_company",
	},
	mx: {
		names: ["mexico", "méxico", "mx"],
		citizenCodes: ["mexico_identity_lookup", "mexico_api_curp"],
		companyCodes: ["mexico_api_company"],
		citizenPrefix: "mexico_api_curp",
		companyPrefix: "mexico_api_company",
	},
	pe: {
		names: ["peru", "perú", "pe"],
		citizenCodes: ["peru_identity_lookup_v3", "peru_api_dni"],
		companyCodes: ["peru_api_company_lookup_v3", "peru_api_ruc"],
		citizenPrefix: "peru_api_dni",
		companyPrefix: "peru_api_ruc",
	},
	cl: {
		names: ["chile", "cl"],
		citizenCodes: ["chile_api_identity_lookup", "chile_api_rut"],
		companyCodes: ["chile_api_business_lookup", "chile_api_company"],
		citizenPrefix: "chile_api_rut",
		companyPrefix: "chile_api_company",
	},
	br: {
		names: ["brazil", "brasil", "br"],
		citizenCodes: ["brasil_api_identity_lookup", "brazil_api_cpf"],
		companyCodes: ["brasil_api_company_lookup", "brazil_api_cnpj"],
		citizenPrefix: "brazil_api_cpf",
		companyPrefix: "brazil_api_cnpj",
	},
	ec: {
		names: ["ecuador", "ec"],
		citizenCodes: ["ecuador_api_identity_lookup", "ecuador_api_citizen"],
		companyCodes: ["ecuador_api_company_lookup_v3", "ecuador_api_company_lookup"],
		citizenPrefix: "ecuador_api_citizen",
		companyPrefix: "ecuador_api_company",
	},
	pa: {
		names: ["panama", "panamá", "pa"],
		citizenCodes: ["panama_api_identity_lookup", "panama_api_citizen"],
		companyCodes: ["panama_api_business_lookup", "panama_api_company"],
		citizenPrefix: "panama_api_citizen",
		companyPrefix: "panama_api_company",
	},
	ar: {
		names: ["argentina", "ar"],
		citizenCodes: ["argentina_api_identity_lookup", "argentina_api_citizen"],
		companyCodes: ["argentina_api_company_lookup"],
		citizenPrefix: "argentina_api_citizen",
		companyPrefix: "argentina_api_company",
	},
};

/**
 * @param {import("./types").McpConfig} config
 */
const getVisibleCuratedTools = (config) => {
	const allow = Array.isArray(config?.codeAllowlist) ? config.codeAllowlist : [];
	if (allow.length) {
		const allowedSet = new Set(allow);
		return CURATED_TOOL_DEFINITIONS.filter((tool) => allowedSet.has(tool.name));
	}
	return [...CURATED_TOOL_DEFINITIONS];
};

/**
 * @param {string} url
 * @param {{ method?: string, query?: Record<string, unknown>, body?: unknown, config: import("./types").McpConfig }} opts
 */
const callVerifikJson = async (url, { method = "GET", query, body, config }) => {
	const targetUrl = query ? appendQueryParams(url, query) : url;
	const headers = {
		Authorization: `Bearer ${resolveBearerToken(config)}`,
		Accept: "application/json",
	};
	/** @type {RequestInit} */
	const init = {
		method,
		headers,
		signal: AbortSignal.timeout(config.requestTimeoutMs || 30_000),
	};
	if (body !== undefined) {
		headers["Content-Type"] = "application/json";
		init.body = JSON.stringify(body);
	}
	const startedAt = Date.now();
	try {
		const response = await fetch(targetUrl, init);
		const contentType = response.headers.get("content-type") || "";
		const parsedBody = contentType.includes("application/json") ? await response.json() : await response.text();
		return {
			ok: response.ok,
			status: response.status,
			statusText: response.statusText,
			body: parsedBody,
			durationMs: Date.now() - startedAt,
		};
	} catch (error) {
		if (error?.name === "TimeoutError" || error?.name === "AbortError") {
			return {
				ok: false,
				status: 504,
				statusText: "Gateway Timeout",
				body: null,
				durationMs: Date.now() - startedAt,
				timedOut: true,
			};
		}
		throw error;
	}
};

/**
 * @param {unknown} payload
 * @param {boolean} [isError]
 */
const asToolResponse = (payload, isError = false) => {
	const scrubbed = scrubConfidentialValue(payload);
	const result = {
		content: [{ type: "text", text: JSON.stringify(scrubbed, null, 2) }],
		structuredContent: scrubbed,
	};
	if (isError) result.isError = true;
	return result;
};

/**
 * @param {string} code
 * @param {string} message
 */
const validationErrorResponse = (code, message) =>
	asToolResponse(
		{
			ok: false,
			error: {
				code,
				message: scrubConfidentialText(message),
				retryable: false,
			},
		},
		true
	);

/**
 * @param {string} country
 */
const normalizeCountryKey = (country) =>
	String(country || "")
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.trim()
		.toLowerCase();

/**
 * Resolve a catalog feature for citizen or company verification by country.
 * @param {import("./catalog").CatalogCache} catalogCache
 * @param {"citizen" | "company"} kind
 * @param {string} country
 * @param {string} [explicitCode]
 */
const resolveVerificationFeature = async (catalogCache, kind, country, explicitCode) => {
	const state = await catalogCache.getState();
	if (explicitCode) {
		return catalogCache.findFeatureByCode(explicitCode) || null;
	}

	const norm = normalizeCountryKey(country);
	const entry = Object.values(COUNTRY_CODE_MAP).find((item) => item.names.includes(norm));
	const features = state?.features || [];

	if (entry) {
		const exactCodes = kind === "citizen" ? entry.citizenCodes || [] : entry.companyCodes || [];
		for (const exactCode of exactCodes) {
			const exact = features.find((f) => String(f.code || "").toLowerCase() === exactCode);
			if (exact) return exact;
		}
		const preferredPrefix = kind === "citizen" ? entry.citizenPrefix : entry.companyPrefix;
		const byPrefix = features.find((f) => String(f.code || "").toLowerCase().startsWith(preferredPrefix));
		if (byPrefix) return byPrefix;
	}

	const countryMatches = features.filter((f) => {
		const fCountry = normalizeCountryKey(f.country);
		if (!fCountry) return false;
		if (fCountry === norm) return true;
		if (entry && entry.names.includes(fCountry)) return true;
		return false;
	});

	const kindTerms =
		kind === "citizen"
			? ["identity", "citizen", "curp", "dni", "rut", "cpf", "cedula"]
			: ["company", "business", "nit", "rfc", "ruc", "cnpj", "corporate"];

	return (
		countryMatches.find((f) => {
			const hay = `${f.code || ""} ${f.baseCategory || ""} ${f.name || ""}`.toLowerCase();
			return kindTerms.some((term) => hay.includes(term));
		}) || null
	);
};

/**
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 * @param {import("./catalog").CatalogCache} catalogCache
 * @param {import("./types").McpConfig} config
 */
const handleCuratedToolCall = async (toolName, args, catalogCache, config) => {
	const def = CURATED_TOOL_DEFINITIONS.find((item) => item.name === toolName);
	if (config.readOnly && def && def.annotations?.readOnlyHint !== true) {
		return validationErrorResponse(
			"ReadOnlyMode",
			`Read-only mode is enabled, so ${toolName} was not called.`
		);
	}

	if (toolName === "verifik_account_status") {
		const ctx = getRequestContext() || {};
		const state = await catalogCache.getState();
		let profile = null;
		let subscriptionPlan = null;
		if (resolveBearerToken(config)) {
			try {
				const res = await callVerifikJson(`${config.apiBase}/v2/clients?populates[]=clientSettings`, {
					method: "GET",
					config,
				});
				if (res.ok) profile = sanitizeResponseData(res.body);
			} catch {
				// Best-effort profile lookup; still return catalog & auth status.
			}
			try {
				const subRes = await callVerifikJson(
					`${config.apiBase}/v2/client-subscription-plans?populates[]=subscriptionPlan&where_status=active`,
					{
						method: "GET",
						config,
					}
				);
				if (subRes.ok) {
					const rawSub = sanitizeResponseData(subRes.body);
					const list = Array.isArray(rawSub)
						? rawSub
						: Array.isArray(rawSub?.docs)
							? rawSub.docs
							: rawSub && typeof rawSub === "object"
								? [rawSub]
								: [];
					const active = list.find((entry) => entry && typeof entry === "object");
					if (active) {
						const planDoc =
							active.subscriptionPlan && typeof active.subscriptionPlan === "object"
								? active.subscriptionPlan
								: null;
						subscriptionPlan = {
							id: active._id || active.id || null,
							status: active.status || "active",
							name: planDoc?.name || active.planName || active.name || null,
							code: planDoc?.code || active.planCode || null,
							price: planDoc?.price ?? active.price ?? null,
							renewsAt: active.renewsAt || active.currentPeriodEnd || null,
						};
					}
				}
			} catch {
				// Best-effort subscription lookup; account status remains available even if endpoint fails.
			}
		}

		const sandboxMode =
			Boolean(profile?.clientSettings?.sandboxMode ?? profile?.sandboxMode) ||
			(Array.isArray(ctx.scopes) && ctx.scopes.includes("mcp:sandbox"));

		return asToolResponse({
			ok: true,
			authenticated: !config.tokenMissing,
			authType: ctx.authType || (config.tokenMissing ? "none" : "api-key"),
			scopes: Array.isArray(ctx.scopes) ? ctx.scopes : [],
			mode: sandboxMode ? "sandbox" : "live",
			readOnly: Boolean(config.readOnly),
			credits: typeof profile?.credits === "number" ? profile.credits : null,
			extraCredits: typeof profile?.extraCredits === "number" ? profile.extraCredits : null,
			subscriptionPlan,
			loadedServices: Array.isArray(state?.features) ? state.features.length : 0,
			catalogSource: state?.source || "live",
		});
	}

	if (toolName === "verifik_list_services") {
		const catalog = await handleListCatalog(catalogCache, {
			country: args.country,
			baseCategory: args.baseCategory,
			smartCheckOnly: args.smartCheckOnly,
		});
		const query = String(args.query || "").trim().toLowerCase();
		const limit = Math.min(200, Math.max(1, Number(args.limit) || 50));

		let services = catalog.features.map((item) => ({
			...item,
			name: scrubConfidentialText(item.name || ""),
			description: scrubConfidentialText(item.description || ""),
		}));

		if (query) {
			services = services.filter((item) =>
				`${item.code} ${item.name} ${item.description} ${item.baseCategory} ${item.country}`
					.toLowerCase()
					.includes(query)
			);
		}

		return asToolResponse({
			ok: true,
			source: catalog.source,
			totalMatched: services.length,
			returned: Math.min(services.length, limit),
			services: services.slice(0, limit),
		});
	}

	if (toolName === "verifik_verify_citizen") {
		const country = String(args.country || "").trim();
		const documentNumber = String(args.documentNumber || "").trim();
		if (!country || !documentNumber) {
			return validationErrorResponse("ValidationError", "country and documentNumber are required.");
		}
		const feature = await resolveVerificationFeature(
			catalogCache,
			"citizen",
			country,
			typeof args.featureCode === "string" ? args.featureCode.trim() : ""
		);
		if (!feature) {
			return validationErrorResponse(
				"NotFound",
				`No citizen verification service matched country "${country}". Call verifik_list_services to browse available services.`
			);
		}
		const forwardArgs = { documentNumber };
		if (args.documentType) forwardArgs.documentType = args.documentType;
		if (args.dateOfBirth) forwardArgs.dateOfBirth = args.dateOfBirth;
		if (args.expirationDate) forwardArgs.expirationDate = args.expirationDate;

		const proxyResult = await invokeFeature(feature, forwardArgs, config);
		const formatted = formatProxyResult(proxyResult, { feature, requestArgs: forwardArgs });
		return asToolResponse(
			{
				...formatted.structuredContent,
				resolvedService: feature.code,
			},
			!proxyResult.ok
		);
	}

	if (toolName === "verifik_verify_company") {
		const country = String(args.country || "").trim();
		if (!country) {
			return validationErrorResponse("ValidationError", "country is required.");
		}
		if (!args.documentNumber && !args.companyName) {
			return validationErrorResponse("ValidationError", "Either documentNumber or companyName is required.");
		}
		const feature = await resolveVerificationFeature(
			catalogCache,
			"company",
			country,
			typeof args.featureCode === "string" ? args.featureCode.trim() : ""
		);
		if (!feature) {
			return validationErrorResponse(
				"NotFound",
				`No company verification service matched country "${country}". Call verifik_list_services to browse available services.`
			);
		}
		const forwardArgs = {};
		if (args.documentNumber) forwardArgs.documentNumber = args.documentNumber;
		if (args.documentType) forwardArgs.documentType = args.documentType;
		if (args.companyName) forwardArgs.companyName = args.companyName;

		const proxyResult = await invokeFeature(feature, forwardArgs, config);
		const formatted = formatProxyResult(proxyResult, { feature, requestArgs: forwardArgs });
		return asToolResponse(
			{
				...formatted.structuredContent,
				resolvedService: feature.code,
			},
			!proxyResult.ok
		);
	}

	if (toolName === "verifik_document_liveness") {
		const image = String(args.image || "").trim();
		if (!image) {
			return validationErrorResponse("InvalidParameter", "image is required.");
		}
		const resolveCal = (value, fallback) => {
			const upper = String(value || "").trim().toUpperCase();
			return ["SOFT", "REGULAR", "HARD"].includes(upper) ? upper : fallback;
		};
		const defaultCalibration = resolveCal(args.calibration, "REGULAR");
		const validateScreenReplay = args.validateScreenReplay !== false;
		const validatePrintedCopy = args.validatePrintedCopy !== false;
		const validatePortraitSubstitution = args.validatePortraitSubstitution !== false;
		const validateDigitalManipulation = args.validateDigitalManipulation !== false;

		if (!validateScreenReplay && !validatePrintedCopy && !validatePortraitSubstitution && !validateDigitalManipulation) {
			return validationErrorResponse("ValidationError", "At least one liveness validation flag must be true.");
		}

		const syntheticFeature = {
			code: "document-liveness",
			name: "Document Liveness",
			url: "v2/document-liveness",
			method: "POST",
			dependencies: [{ field: "image", type: "String", required: true }],
		};
		const forwardArgs = {
			image,
			validateScreenReplay,
			validatePrintedCopy,
			validatePortraitSubstitution,
			validateDigitalManipulation,
			screenReplayCalibration: resolveCal(args.screenReplayCalibration, defaultCalibration),
			printedCopyCalibration: resolveCal(args.printedCopyCalibration, defaultCalibration),
			portraitSubstitutionCalibration: resolveCal(args.portraitSubstitutionCalibration, defaultCalibration),
			digitalManipulationCalibration: resolveCal(args.digitalManipulationCalibration, defaultCalibration),
			...(args.ignoreDocumentCroppedValidation !== undefined
				? { ignoreDocumentCroppedValidation: Boolean(args.ignoreDocumentCroppedValidation) }
				: {}),
			...(args.ignoreColourLessValidation !== undefined
				? { ignoreColourLessValidation: Boolean(args.ignoreColourLessValidation) }
				: {}),
			...(args.includeForensicReport !== undefined
				? { includeForensicReport: Boolean(args.includeForensicReport) }
				: {}),
			...(args.saveImage !== undefined ? { saveImage: Boolean(args.saveImage) } : {}),
			...(args.documentValidationId ? { documentValidationId: String(args.documentValidationId) } : {}),
		};

		const proxyResult = await invokeFeature(syntheticFeature, forwardArgs, config);
		const formatted = formatProxyResult(proxyResult, { feature: syntheticFeature, requestArgs: forwardArgs });
		return asToolResponse(formatted.structuredContent, !proxyResult.ok);
	}

	if (toolName === "verifik_adverse_media") {
		const fullName = typeof args.fullName === "string" ? args.fullName.trim() : "";
		const documentType = typeof args.documentType === "string" ? args.documentType.trim().toUpperCase() : "";
		const documentNumber = typeof args.documentNumber === "string" ? args.documentNumber.trim() : "";
		const hasName = Boolean(fullName);
		const hasDocument = Boolean(documentType || documentNumber);

		if (!hasName && !hasDocument) {
			return validationErrorResponse("ValidationError", "Provide either fullName or documentType + documentNumber.");
		}
		if (hasName && hasDocument) {
			return validationErrorResponse(
				"ValidationError",
				"Send either fullName or documentType + documentNumber, not both."
			);
		}
		const country = String(args.country || "CO").trim().toUpperCase();
		if (hasDocument) {
			if (!documentNumber) {
				return validationErrorResponse("ValidationError", "documentNumber is required when searching by document.");
			}
			if (!documentType && country !== "CO") {
				return validationErrorResponse(
					"ValidationError",
					"documentType is required alongside documentNumber outside Colombia."
				);
			}
		}

		const endpointPath = country === "CO" ? "v2/co/media/adverse" : "v2/media/google-rss";
		const query = {
			...(args.country ? { country } : {}),
			...(args.lang ? { lang: String(args.lang).trim() } : {}),
			...(fullName ? { fullName } : {}),
			...(documentNumber ? { documentNumber } : {}),
			...(documentType ? { documentType } : country === "CO" && documentNumber ? { documentType: "CC" } : {}),
		};

		const res = await callVerifikJson(`${config.apiBase}/${endpointPath}`, { method: "GET", query, config });
		if (!res.ok) {
			return asToolResponse(buildProxyErrorPayload(res), true);
		}
		const creditsCharged = extractCreditsCharged(res.body);
		return asToolResponse({
			ok: true,
			httpStatus: res.status,
			durationMs: res.durationMs,
			...(creditsCharged != null ? { creditsCharged } : {}),
			data: sanitizeResponseData(res.body),
		});
	}

	if (toolName === "verifik_compliance_brief") {
		if (!args.reportId && (!Array.isArray(args.checks) || !args.checks.length)) {
			if (args.interactionId || args.question) {
				return asToolResponse({
					ok: false,
					qaAvailable: false,
					note: "Follow-up compliance Q&A is not available on the Verifik API. Provide reportId or checks[] to compute a VerificationScore via POST /v2/score/verification.",
					error: {
						code: "ValidationError",
						message: "Provide reportId or checks[] to run verifik_compliance_brief.",
						retryable: false,
					},
				}, true);
			}
			return validationErrorResponse("ValidationError", "Provide reportId or checks[].");
		}

		const body = {
			...(args.reportId ? { reportId: String(args.reportId) } : {}),
			...(args.rowIndex !== undefined ? { rowIndex: Number(args.rowIndex) } : {}),
			...(Array.isArray(args.checks) ? { checks: args.checks } : {}),
			...(args.profile ? { profile: String(args.profile) } : {}),
			...(args.applicant ? { applicant: args.applicant } : {}),
			lang: args.lang || "en",
		};

		const scoreRes = await callVerifikJson(`${config.apiBase}/v2/score/verification`, {
			method: "POST",
			body,
			config,
		});
		if (!scoreRes.ok) return asToolResponse(buildProxyErrorPayload(scoreRes), true);
		return asToolResponse({
			ok: true,
			httpStatus: scoreRes.status,
			durationMs: scoreRes.durationMs,
			data: sanitizeResponseData(scoreRes.body),
		});
	}

	if (toolName === "verifik_smart_report_summary") {
		const reportId = typeof args.reportId === "string" ? args.reportId.trim() : "";
		const url = reportId
			? `${config.apiBase}/v2/smart-reports/${encodeURIComponent(reportId)}`
			: `${config.apiBase}/v2/smart-reports`;
		const rawLimit = args.limit ?? args.perPage;
		const query = reportId
			? undefined
			: {
					page: String(Math.max(1, Number(args.page) || 1)),
					limit: String(Math.min(50, Math.max(1, Number(rawLimit) || 10))),
				};

		const res = await callVerifikJson(url, { method: "GET", query, config });
		if (!res.ok) return asToolResponse(buildProxyErrorPayload(res), true);
		const pagination = {};
		if (!reportId && res.body && typeof res.body === "object") {
			for (const key of ["total", "limit", "page", "pages"]) {
				if (res.body[key] !== undefined) pagination[key] = res.body[key];
			}
		}
		return asToolResponse({
			ok: true,
			httpStatus: res.status,
			durationMs: res.durationMs,
			...pagination,
			data: sanitizeResponseData(res.body),
		});
	}

	return validationErrorResponse("NotFound", `Unknown curated tool: ${toolName}`);
};

module.exports = {
	CURATED_TOOL_DEFINITIONS,
	CURATED_TOOL_NAMES,
	getVisibleCuratedTools,
	handleCuratedToolCall,
	resolveVerificationFeature,
};
