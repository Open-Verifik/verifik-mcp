"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { matchesCountryFilter } = require("./filters");
const { resolveBearerToken } = require("./request-context");
const { scrubConfidentialText } = require("./confidentiality");
const { DEFAULT_MAX_RESULT_CHARS } = require("./result-limit");
const { buildProxyErrorPayload, sanitizeResponseData } = require("./error-response");
const { formatToolError } = require("./tool-error");

const REPORTS_UI_RESOURCE_URI = "ui://reports/vehicle-report.html";
const REPORTS_UI_MIME_TYPE = "text/html;profile=mcp-app";
const REPORTS_UI_META = {
	ui: {
		prefersBorder: false,
	},
};
const REPORTS_APP_HTML_PATH = path.join(__dirname, "ui", "vehicle-report.html");
const MAX_REPORT_CALL_RESULT_BYTES = 900 * 1024;
const DEFAULT_POW_MAX_ITERATIONS = 25_000_000;

let cachedDefaultAppHtml = null;

/**
 * Load the single-file MCP App HTML document.
 * Honors VERIFIK_MCP_REPORTS_APP_HTML for live UI iteration without caching.
 */
const loadReportsAppHtml = () => {
	const overridePath = String(process.env.VERIFIK_MCP_REPORTS_APP_HTML || "").trim();
	if (overridePath) {
		return fs.readFileSync(path.resolve(overridePath), "utf8");
	}
	if (!cachedDefaultAppHtml) {
		cachedDefaultAppHtml = fs.readFileSync(REPORTS_APP_HTML_PATH, "utf8");
	}
	return cachedDefaultAppHtml;
};

/**
 * Check if a SHA-256 digest buffer has at least `difficulty` leading zero bits.
 * Matches verifik-backend preview-challenge.service.js exactly.
 * @param {Buffer} digest
 * @param {number} difficulty
 */
const hasLeadingZeroBits = (digest, difficulty) => {
	if (!Number.isFinite(difficulty) || difficulty <= 0) return true;
	const fullZeroBytes = Math.floor(difficulty / 8);
	if (fullZeroBytes > digest.length) return false;
	for (let i = 0; i < fullZeroBytes; i += 1) {
		if (digest[i] !== 0) return false;
	}
	const remainderBits = difficulty % 8;
	if (remainderBits > 0) {
		if (fullZeroBytes >= digest.length) return false;
		const mask = (0xff << (8 - remainderBits)) & 0xff;
		if ((digest[fullZeroBytes] & mask) !== 0) return false;
	}
	return true;
};

/**
 * Solve a SHA-256 Hashcash PoW challenge for /v3/reports-b2c/public/preview.
 * Input format: `${salt}:${plate}:${nonce}` (UTF-8).
 * @param {{ salt: string, plate: string, difficulty: number, maxIterations?: number }} params
 * @returns {string}
 */
const solvePreviewPow = ({ salt, plate, difficulty, maxIterations = DEFAULT_POW_MAX_ITERATIONS }) => {
	if (!salt || !plate) {
		const error = new Error("Preview challenge response is missing salt or plate.");
		error.toolErrorCode = "UpstreamError";
		throw error;
	}
	const targetBits = Number(difficulty);
	if (!Number.isFinite(targetBits) || targetBits < 0 || targetBits > 256) {
		const error = new Error(`Invalid preview challenge difficulty: ${difficulty}`);
		error.toolErrorCode = "UpstreamError";
		throw error;
	}

	const prefix = `${salt}:${plate}:`;
	for (let nonce = 0; nonce < maxIterations; nonce += 1) {
		const nonceStr = String(nonce);
		const digest = crypto.createHash("sha256").update(prefix + nonceStr, "utf8").digest();
		if (hasLeadingZeroBits(digest, targetBits)) {
			return nonceStr;
		}
	}

	const error = new Error(`Could not solve preview PoW challenge within ${maxIterations} iterations.`);
	error.toolErrorCode = "Timeout";
	throw error;
};

/**
 * Normalize a license plate string by trimming whitespace/hyphens and uppercasing.
 * @param {unknown} plate
 */
const normalizePlate = (plate) =>
	String(plate ?? "")
		.trim()
		.toUpperCase()
		.replace(/[\s-]+/g, "");

/**
 * Validate a path segment ID (e.g. order ID).
 * @param {unknown} value
 * @param {string} fieldName
 */
const validateSafeId = (value, fieldName = "id") => {
	const trimmed = typeof value === "string" ? value.trim() : "";
	if (!trimmed || /[/\\?#\s]/.test(trimmed) || trimmed.includes("..")) {
		return { ok: false, message: `${fieldName} must be a valid non-empty identifier.` };
	}
	return { ok: true, value: trimmed };
};

const BRANDING_OVERRIDE_SCHEMA = {
	type: "object",
	properties: {
		businessName: { type: "string", maxLength: 120, description: "Custom reseller or agency display name." },
		brandColor: { type: "string", maxLength: 16, description: "Hex accent color (e.g. #2642ff)." },
		logoUrl: { type: "string", maxLength: 1000, description: "Public https:// logo URL for white-label reports." },
		contactWhatsapp: { type: "string", maxLength: 32, description: "Optional WhatsApp contact number." },
		contactEmail: { type: "string", maxLength: 120, description: "Optional support contact email." },
	},
	additionalProperties: false,
};

const REPORT_INPUT_SCHEMA = {
	type: "object",
	properties: {
		plate: { type: "string", minLength: 5, maxLength: 10, description: "Colombian vehicle plate (e.g. ABC123)." },
		documentType: { type: "string", maxLength: 10, description: "Owner document type (CC, CE, NIT, PA, TI, PPT)." },
		documentNumber: { type: "string", maxLength: 32, description: "Owner document number (required for co_vehicle_basic)." },
	},
	additionalProperties: false,
};

const SANDBOX_REPORT_INPUT_SCHEMA = {
	type: "object",
	properties: {
		plate: {
			type: "string",
			maxLength: 10,
			description: "Colombian plate to simulate (defaults to SIM100; SIM100/ABC123=clean, SIM580=warnings, SIM240=alerts).",
		},
		productCode: {
			type: "string",
			maxLength: 80,
			description: "Report product code (co_vehicle_full or co_vehicle_basic). Defaults to co_vehicle_full.",
		},
		scenario: {
			type: "string",
			enum: ["auto", "clean", "warnings", "alerts"],
			description: "Deterministic sandbox scenario override.",
		},
		documentType: { type: "string", maxLength: 10, description: "Simulated owner document type (default CC)." },
		documentNumber: { type: "string", maxLength: 32, description: "Simulated owner document number." },
		businessName: { type: "string", maxLength: 120, description: "Optional white-label business name preview." },
		brandColor: { type: "string", maxLength: 16, description: "Optional white-label hex color preview (#RRGGBB)." },
		lang: { type: "string", enum: ["es", "en"], description: "Report localization language (es or en)." },
	},
	additionalProperties: false,
};

const EXPORT_PDF_INPUT_SCHEMA = {
	type: "object",
	properties: {
		id: { type: "string", minLength: 1, maxLength: 128, description: "Report order ID." },
		lang: { type: "string", enum: ["es", "en"], description: "PDF language (es or en)." },
		forceRegenerate: { type: "boolean", description: "Force re-rendering the PDF even if a cached URL exists." },
	},
	required: ["id"],
	additionalProperties: false,
};

const CREATE_SHARE_LINK_INPUT_SCHEMA = {
	type: "object",
	properties: {
		id: { type: "string", minLength: 1, maxLength: 128, description: "Report order ID." },
		includeBranding: { type: "boolean", description: "Include white-label reseller branding when eligible." },
		regenerate: { type: "boolean", description: "Generate a fresh share token, invalidating the previous share link." },
	},
	required: ["id"],
	additionalProperties: false,
};

const GET_ORDER_INPUT_SCHEMA = {
	type: "object",
	properties: {
		id: { type: "string", minLength: 1, maxLength: 128, description: "Report order ID (24-char hex ObjectId)." },
		lang: { type: "string", enum: ["es", "en"], description: "Dynamically localize composedReport to es or en." },
	},
	required: ["id"],
	additionalProperties: false,
};

/**
 * Tool entries combining public MCP definition + internal execution metadata.
 * Only clean MCP fields are exposed via `toPublicToolDefinition()`.
 */
const RAW_REPORT_TOOLS = [
	{
		isPublic: true,
		hasReportPayload: false,
		tool: {
			name: "reports_list_products",
			title: "List Verifik Reports products",
			description:
				"List available Verifik B2C vehicle report products (e.g. co_vehicle_basic, co_vehicle_full), pricing in COP, required input fields, and included data blocks. Public endpoint — free, no token or credits required.",
			inputSchema: {
				type: "object",
				properties: {
					country: { type: "string", maxLength: 16, description: "Country code (default CO)." },
					lang: { type: "string", enum: ["es", "en"], description: "Language for block/section titles (es or en)." },
				},
				additionalProperties: false,
			},
			annotations: {
				title: "List Verifik Reports products",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: true,
		hasReportPayload: false,
		tool: {
			name: "reports_list_packs",
			title: "List Verifik Reports credit packs",
			description:
				"List prepaid multi-report credit packs with bundle discounts and unit pricing in COP. Public endpoint — free, no token or credits required.",
			inputSchema: {
				type: "object",
				properties: {
					country: { type: "string", maxLength: 16, description: "Country code (default CO)." },
					productCode: { type: "string", maxLength: 80, description: "Optional product code filter (e.g. co_vehicle_full)." },
				},
				additionalProperties: false,
			},
			annotations: {
				title: "List Verifik Reports credit packs",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: true,
		hasReportPayload: false,
		tool: {
			name: "reports_preview_plate",
			title: "Preview vehicle plate availability (free PoW check)",
			description:
				"Check whether a Colombian vehicle plate exists in the official vehicle registry and preview masked availability across data blocks before buying a full report. Automatically solves the SHA-256 Proof-of-Work challenge. Public endpoint — does not charge credits.",
			inputSchema: {
				type: "object",
				properties: {
					plate: { type: "string", minLength: 5, maxLength: 10, description: "Colombian vehicle or motorcycle plate (e.g. ABC123)." },
				},
				required: ["plate"],
				additionalProperties: false,
			},
			annotations: {
				title: "Preview vehicle plate availability (free PoW check)",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: true,
		hasReportPayload: true,
		tool: {
			name: "reports_get_sandbox_report",
			title: "Get sandbox vehicle report (free interactive demo)",
			description:
				"Fetch a deterministic simulated Colombian vehicle report (clean, warnings, or alerts) with diagnostic score, verdict cards, blocks, and audit trail, rendered in the interactive Vehicle Report MCP App. Public endpoint — free, does not charge credits.",
			inputSchema: SANDBOX_REPORT_INPUT_SCHEMA,
			annotations: {
				title: "Get sandbox vehicle report (free interactive demo)",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
			_meta: {
				ui: {
					resourceUri: REPORTS_UI_RESOURCE_URI,
				},
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: true,
		tool: {
			name: "reports_generate_vehicle_report",
			title: "Generate vehicle report (paid / sandbox)",
			description:
				"Generate a full or basic Colombian vehicle report via headless API (billing via voucher or API credits, or sandbox=true for free testing). Always sets createdByChannel='mcp'. Supports sync or async mode and renders the interactive Vehicle Report MCP App.",
			inputSchema: {
				type: "object",
				properties: {
					productCode: {
						type: "string",
						minLength: 2,
						maxLength: 80,
						description: "Product code: co_vehicle_full (default) or co_vehicle_basic.",
					},
					plate: { type: "string", minLength: 5, maxLength: 10, description: "Colombian vehicle plate (can also be passed in input.plate)." },
					documentType: { type: "string", maxLength: 10, description: "Owner document type (required for co_vehicle_basic)." },
					documentNumber: { type: "string", maxLength: 32, description: "Owner document number (required for co_vehicle_basic)." },
					input: REPORT_INPUT_SCHEMA,
					sandbox: { type: "boolean", description: "Run in sandbox mode without charging credits." },
					sandboxScenario: {
						type: "string",
						enum: ["auto", "clean", "warnings", "alerts"],
						description: "Sandbox scenario when sandbox=true.",
					},
					billingPreference: {
						type: "string",
						enum: ["auto", "voucher", "api_credits"],
						description: "Payment source preference (default auto).",
					},
					lang: { type: "string", enum: ["es", "en"], description: "Report language (es or en)." },
					mode: {
						type: "string",
						enum: ["sync", "async"],
						description: "Execution mode: sync waits for completion; async returns orderId immediately for polling.",
					},
					includeShareLink: { type: "boolean", description: "Automatically create a public share URL (default true)." },
					includeComposedReport: { type: "boolean", description: "Include composedReport blocks in response (default true)." },
					brandingOverride: BRANDING_OVERRIDE_SCHEMA,
					externalRefId: { type: "string", maxLength: 128, description: "Optional caller correlation ID." },
					webhookUrl: { type: "string", maxLength: 512, description: "Optional per-order HTTPS webhook callback URL." },
				},
				additionalProperties: false,
			},
			annotations: {
				title: "Generate vehicle report (paid / sandbox)",
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: false,
				openWorldHint: true,
			},
			_meta: {
				ui: {
					resourceUri: REPORTS_UI_RESOURCE_URI,
				},
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: true,
		tool: {
			name: "reports_get_order",
			title: "Get vehicle report order",
			description:
				"Fetch status, step states, verification hash, PDF/share URLs, and localized composedReport for a Reports B2C order by ID, rendered in the interactive Vehicle Report MCP App.",
			inputSchema: GET_ORDER_INPUT_SCHEMA,
			annotations: {
				title: "Get vehicle report order",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
			_meta: {
				ui: {
					resourceUri: REPORTS_UI_RESOURCE_URI,
				},
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: false,
		tool: {
			name: "reports_list_orders",
			title: "List vehicle report orders",
			description:
				"List recent Reports B2C vehicle report orders for the authenticated account with status, productCode, plate, and payment metadata.",
			inputSchema: {
				type: "object",
				properties: {
					limit: { type: "integer", minimum: 1, maximum: 50, description: "Page size (1..50, default 20)." },
					offset: { type: "integer", minimum: 0, description: "Pagination offset (default 0)." },
				},
				additionalProperties: false,
			},
			annotations: {
				title: "List vehicle report orders",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: false,
		tool: {
			name: "reports_export_pdf_url",
			title: "Export vehicle report PDF URL",
			description:
				"Render (or return cached) signed PDF download URL for a completed or partial Reports B2C order.",
			inputSchema: EXPORT_PDF_INPUT_SCHEMA,
			annotations: {
				title: "Export vehicle report PDF URL",
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: false,
		tool: {
			name: "reports_create_share_link",
			title: "Create vehicle report share link",
			description:
				"Create or regenerate a public shareable report URL for a completed or partial Reports B2C order.",
			inputSchema: CREATE_SHARE_LINK_INPUT_SCHEMA,
			annotations: {
				title: "Create vehicle report share link",
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: false,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: false,
		tool: {
			name: "reports_list_vouchers",
			title: "List Reports B2C voucher balances",
			description:
				"Return prepaid Reports B2C voucher balances per product code and recent voucher ledger entries for the authenticated account.",
			inputSchema: {
				type: "object",
				properties: {
					limit: { type: "integer", minimum: 1, maximum: 100, description: "Maximum ledger entries to return (1..100, default 25)." },
				},
				additionalProperties: false,
			},
			annotations: {
				title: "List Reports B2C voucher balances",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: false,
		tool: {
			name: "reports_list_webhooks",
			title: "List Reports B2C webhook endpoints",
			description:
				"List configured Reports B2C webhook endpoints, subscribed lifecycle events, masked secret previews, and last delivery status.",
			inputSchema: {
				type: "object",
				properties: {},
				additionalProperties: false,
			},
			annotations: {
				title: "List Reports B2C webhook endpoints",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: true,
		hasReportPayload: false,
		tool: {
			name: "reports_ask_support_qa",
			title: "Ask Verifik Reports Help Assistant",
			description:
				"Query the bilingual Verifik Reports knowledge base and live pricing catalog (BM25 + Colombian vehicle/payment synonyms + live order diagnostics when authenticated with orderId/packOrderId/plate). Works publicly without a token or with a Bearer token for live order troubleshooting.",
			inputSchema: {
				type: "object",
				properties: {
					query: {
						type: "string",
						minLength: 2,
						maxLength: 600,
						description: "Natural-language question in Spanish or English (e.g. comparendos de tránsito, PSE pendiente, SOAT, valor comercial).",
					},
					lang: {
						type: "string",
						enum: ["es", "en"],
						description: "Response language (`es` or `en`).",
					},
					category: {
						type: "string",
						enum: ["reports", "billing", "account", "api_mcp", "legal", "troubleshooting"],
						description: "Optional knowledge base category filter.",
					},
					orderId: {
						type: "string",
						maxLength: 64,
						description: "Optional linked report order ID (requires VERIFIK_API_TOKEN for personalized diagnostic).",
					},
					packOrderId: {
						type: "string",
						maxLength: 64,
						description: "Optional linked pack order ID (requires VERIFIK_API_TOKEN).",
					},
					plate: {
						type: "string",
						maxLength: 16,
						description: "Optional Colombian vehicle plate associated with the question.",
					},
				},
				required: ["query"],
				additionalProperties: false,
			},
			annotations: {
				title: "Ask Verifik Reports Help Assistant",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: false,
		tool: {
			name: "reports_create_support_ticket",
			title: "Create Verifik Reports support ticket",
			description:
				"Create a tracked support ticket in Verifik's unified SupportTicket system with optional linked report order, pack order, or plate context and optional urgent SLA escalation (1h continuous response).",
			inputSchema: {
				type: "object",
				properties: {
					title: {
						type: "string",
						minLength: 4,
						maxLength: 180,
						description: "Concise ticket subject.",
					},
					message: {
						type: "string",
						minLength: 6,
						maxLength: 5000,
						description: "Detailed problem description.",
					},
					category: {
						type: "string",
						enum: ["billing", "integration", "reportsB2c", "other"],
						description: "Support ticket category (`reportsB2c` default for vehicle reports).",
					},
					linkType: {
						type: "string",
						enum: ["report", "billing", "account", "api", "general"],
						description: "Context category attached to the ticket.",
					},
					orderId: {
						type: "string",
						maxLength: 64,
						description: "Optional owned ReportOrder ID to attach.",
					},
					packOrderId: {
						type: "string",
						maxLength: 64,
						description: "Optional owned ReportPackOrder ID to attach.",
					},
					plate: {
						type: "string",
						maxLength: 16,
						description: "Optional vehicle plate reference.",
					},
					urgent: {
						type: "boolean",
						description: "Set true to promote immediately to Critical priority (1h continuous SLA + Discord/on-call alerts).",
					},
					escalationReason: {
						type: "string",
						maxLength: 500,
						description: "Optional explanation when creating as Urgent.",
					},
				},
				required: ["title", "message"],
				additionalProperties: false,
			},
			annotations: {
				title: "Create Verifik Reports support ticket",
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: false,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: false,
		tool: {
			name: "reports_list_support_tickets",
			title: "List Verifik Reports support tickets",
			description:
				"List support tickets for the authenticated Verifik account (including tickets opened via /soporte, MCP, or support@mg.verifik.co) with SLA deadlines and linked context.",
			inputSchema: {
				type: "object",
				properties: {
					status: {
						type: "string",
						enum: ["all", "pending", "progress", "resolved", "closed", "cancelled"],
						description: "Optional ticket status filter.",
					},
					limit: {
						type: "integer",
						minimum: 1,
						maximum: 100,
						description: "Maximum number of tickets to return (1..100).",
					},
				},
				additionalProperties: false,
			},
			annotations: {
				title: "List Verifik Reports support tickets",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: false,
		tool: {
			name: "reports_update_support_ticket",
			title: "Reply to or escalate support ticket",
			description:
				"Append a reply thread to an existing support ticket or promote an open ticket to Urgent/Critical priority (1h continuous SLA + immediate on-call alerts).",
			inputSchema: {
				type: "object",
				properties: {
					ticketId: {
						type: "string",
						minLength: 1,
						maxLength: 64,
						description: "Target support ticket ID.",
					},
					action: {
						type: "string",
						enum: ["reply", "escalate"],
						description: "Operation to perform (`reply` or `escalate`). Defaults to `reply`.",
					},
					message: {
						type: "string",
						maxLength: 5000,
						description: "Reply message text (required when action is `reply`).",
					},
					reason: {
						type: "string",
						maxLength: 500,
						description: "Urgent escalation reason (used when action is `escalate` or urgent is true).",
					},
					urgent: {
						type: "boolean",
						description: "Set true with `reply` to simultaneously escalate the ticket to Critical priority.",
					},
				},
				required: ["ticketId"],
				additionalProperties: false,
			},
			annotations: {
				title: "Reply to or escalate support ticket",
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: false,
				openWorldHint: true,
			},
		},
	},
];

const RAW_APP_ONLY_TOOLS = [
	{
		isPublic: false,
		hasReportPayload: true,
		pairedModelTool: "reports_get_order",
		tool: {
			name: "reports_app_get_order",
			title: "Poll or re-localize order (MCP App)",
			description:
				"App-only tool for polling async/partial report orders and switching EN/ES localization inside the Vehicle Report view.",
			inputSchema: GET_ORDER_INPUT_SCHEMA,
			annotations: {
				title: "Poll or re-localize order (MCP App)",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
			_meta: {
				ui: {
					visibility: ["app"],
				},
			},
		},
	},
	{
		isPublic: true,
		hasReportPayload: true,
		pairedModelTool: "reports_get_sandbox_report",
		tool: {
			name: "reports_app_get_sandbox_report",
			title: "Re-localize sandbox report (MCP App)",
			description:
				"App-only tool for switching EN/ES localization of a sandbox vehicle report inside the Vehicle Report view.",
			inputSchema: SANDBOX_REPORT_INPUT_SCHEMA,
			annotations: {
				title: "Re-localize sandbox report (MCP App)",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
			_meta: {
				ui: {
					visibility: ["app"],
				},
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: false,
		pairedModelTool: "reports_export_pdf_url",
		tool: {
			name: "reports_app_export_pdf",
			title: "Export PDF URL from view (MCP App)",
			description:
				"App-only tool to generate or retrieve a PDF URL for an order directly from the Vehicle Report view.",
			inputSchema: EXPORT_PDF_INPUT_SCHEMA,
			annotations: {
				title: "Export PDF URL from view (MCP App)",
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: true,
			},
			_meta: {
				ui: {
					visibility: ["app"],
				},
			},
		},
	},
	{
		isPublic: false,
		hasReportPayload: false,
		pairedModelTool: "reports_create_share_link",
		tool: {
			name: "reports_app_create_share_link",
			title: "Create share link from view (MCP App)",
			description:
				"App-only tool to create or retrieve a public share URL directly from the Vehicle Report view.",
			inputSchema: CREATE_SHARE_LINK_INPUT_SCHEMA,
			annotations: {
				title: "Create share link from view (MCP App)",
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: false,
				openWorldHint: true,
			},
			_meta: {
				ui: {
					visibility: ["app"],
				},
			},
		},
	},
];

const ALL_RAW_TOOLS = [...RAW_REPORT_TOOLS, ...RAW_APP_ONLY_TOOLS];
const REPORTS_TOOL_DEFINITIONS = RAW_REPORT_TOOLS.map((entry) => entry.tool);
const REPORTS_APP_TOOL_DEFINITIONS = RAW_APP_ONLY_TOOLS.map((entry) => entry.tool);
const REPORTS_TOOL_SPECS = new Map(ALL_RAW_TOOLS.map((entry) => [entry.tool.name, entry]));
const REPORTS_TOOL_NAMES = new Set(ALL_RAW_TOOLS.map((entry) => entry.tool.name));
const REPORTS_PUBLIC_TOOL_NAMES = new Set(
	ALL_RAW_TOOLS.filter((entry) => entry.isPublic).map((entry) => entry.tool.name)
);

const REPORTS_BASE_CATEGORIES = new Set(["reports", "reports_b2c", "transit"]);

/**
 * Return the list of Reports B2C tools (model + app-only) matching server config filters.
 * @param {import("./types").McpConfig} config
 */
const getVisibleReportsTools = (config = {}) => {
	if (config.smartCheckOnly) return [];
	if (Array.isArray(config.countryFilter) && config.countryFilter.length) {
		if (!matchesCountryFilter("Colombia", config.countryFilter)) return [];
	}
	if (Array.isArray(config.baseCategoryFilter) && config.baseCategoryFilter.length) {
		const matchesCategory = config.baseCategoryFilter.some((entry) =>
			REPORTS_BASE_CATEGORIES.has(String(entry || "").trim().toLowerCase())
		);
		if (!matchesCategory) return [];
	}

	const allowlist = Array.isArray(config.codeAllowlist) ? config.codeAllowlist : [];

	return ALL_RAW_TOOLS.filter((entry) => {
		if (config.readOnly && entry.tool.annotations?.readOnlyHint !== true) return false;
		if (allowlist.length) {
			if (allowlist.includes(entry.tool.name)) return true;
			if (entry.pairedModelTool && allowlist.includes(entry.pairedModelTool)) return true;
			return false;
		}
		return true;
	}).map((entry) => entry.tool);
};

/**
 * Validate arguments locally against a JSON Schema subset so invalid calls fail
 * before contacting the backend.
 * @param {Record<string, unknown>} args
 * @param {Record<string, any>} schema
 * @param {string} [prefix]
 * @returns {string | null}
 */
const validateAgainstSchema = (args, schema, prefix = "") => {
	if (!args || typeof args !== "object" || Array.isArray(args)) {
		return `${prefix || "arguments"} must be an object.`;
	}
	const props = schema.properties || {};

	if (schema.additionalProperties === false) {
		for (const key of Object.keys(args)) {
			if (!Object.prototype.hasOwnProperty.call(props, key)) {
				return `Unknown parameter "${prefix ? `${prefix}.${key}` : key}".`;
			}
		}
	}

	if (Array.isArray(schema.required)) {
		for (const req of schema.required) {
			const val = args[req];
			if (val === undefined || val === null || (typeof val === "string" && !val.trim())) {
				return `${prefix ? `${prefix}.${req}` : req} is required.`;
			}
		}
	}

	for (const [key, propSchema] of Object.entries(props)) {
		const value = args[key];
		if (value === undefined) continue;
		const fullName = prefix ? `${prefix}.${key}` : key;

		if (propSchema.type === "string") {
			if (typeof value !== "string") return `${fullName} must be a string.`;
			const trimmed = value.trim();
			if (propSchema.minLength && trimmed.length < propSchema.minLength) {
				return `${fullName} must be at least ${propSchema.minLength} characters.`;
			}
			if (propSchema.maxLength && trimmed.length > propSchema.maxLength) {
				return `${fullName} must be at most ${propSchema.maxLength} characters.`;
			}
			if (Array.isArray(propSchema.enum) && !propSchema.enum.includes(value)) {
				return `${fullName} must be one of: ${propSchema.enum.join(", ")}.`;
			}
		} else if (propSchema.type === "boolean") {
			if (typeof value !== "boolean") return `${fullName} must be a boolean.`;
		} else if (propSchema.type === "integer") {
			if (typeof value !== "number" || !Number.isInteger(value)) {
				return `${fullName} must be an integer.`;
			}
			if (propSchema.minimum != null && value < propSchema.minimum) {
				return `${fullName} must be >= ${propSchema.minimum}.`;
			}
			if (propSchema.maximum != null && value > propSchema.maximum) {
				return `${fullName} must be <= ${propSchema.maximum}.`;
			}
		} else if (propSchema.type === "object") {
			const nestedErr = validateAgainstSchema(value, propSchema, fullName);
			if (nestedErr) return nestedErr;
		}
	}

	return null;
};

/**
 * Strip raw `data` from composedReport.blocks[*] without mutating the input.
 * The MCP App UI renders exclusively from `summary`, `displayRows`, `tables`, `auditTrail`, and `verificationHash`.
 * @param {unknown} rawData
 * @param {{ maxTableRows?: number | null, dropAuditTrail?: boolean, dropDisplayRows?: boolean, dropBlocks?: boolean }} [options]
 */
const stripComposedReportData = (rawData, options = {}) => {
	if (!rawData || typeof rawData !== "object") return rawData;
	const cloned = { ...rawData };
	if (!cloned.composedReport || typeof cloned.composedReport !== "object") {
		return cloned;
	}

	const composed = { ...cloned.composedReport };
	if (options.dropAuditTrail) {
		delete composed.auditTrail;
		delete cloned.stepStates;
	}

	if (options.dropBlocks) {
		composed.blocks = {};
		cloned._needsAppFetch = true;
	} else if (composed.blocks && typeof composed.blocks === "object" && !Array.isArray(composed.blocks)) {
		const nextBlocks = {};
		for (const [blockId, block] of Object.entries(composed.blocks)) {
			if (!block || typeof block !== "object") continue;
			const nextBlock = { ...block };
			delete nextBlock.data;

			if (options.dropDisplayRows) {
				delete nextBlock.displayRows;
			}

			if (options.maxTableRows != null && Array.isArray(nextBlock.tables)) {
				nextBlock.tables = nextBlock.tables.map((table) => {
					if (!table || typeof table !== "object" || !Array.isArray(table.rows)) return table;
					if (table.rows.length <= options.maxTableRows) return table;
					return {
						...table,
						rows: table.rows.slice(0, options.maxTableRows),
						_truncatedRows: table.rows.length - options.maxTableRows,
					};
				});
			}

			nextBlocks[blockId] = nextBlock;
		}
		composed.blocks = nextBlocks;
	}

	cloned.composedReport = composed;
	return cloned;
};

/**
 * Build a concise human/model-readable summary string for report tool responses.
 * Keeps `content[0].text` small while `structuredContent` delivers full report blocks to the UI.
 * @param {Record<string, any>} data
 */
const buildReportTextSummary = (data) => {
	if (!data || typeof data !== "object") return JSON.stringify(data);
	const plate = data.plate || data.input?.plate || data.composedReport?.meta?.plate || "N/A";
	const orderId = data.orderId || data.id || null;
	const status = data.status || "completed";
	const summary = data.composedReport?.summary || data.summary || null;

	const lines = [
		`Verifik Vehicle Report — Plate ${plate}`,
		`Status: ${status}${data.isSandbox ? " (sandbox)" : ""}${data.async ? " (async)" : ""}`,
	];
	if (orderId) lines.push(`Order ID: ${orderId}`);
	if (data.productCode) lines.push(`Product: ${data.productCode}`);
	if (data.verificationHash || data.composedReport?.verificationHash) {
		lines.push(`Verification Hash: ${data.verificationHash || data.composedReport.verificationHash}`);
	}
	if (summary) {
		if (summary.vehicleTitle) lines.push(`Vehicle: ${summary.vehicleTitle}`);
		if (typeof summary.healthScore === "number") {
			lines.push(`Health Score: ${summary.healthScore}/100${summary.healthLabel ? ` (${summary.healthLabel})` : ""}`);
		}
		if (Array.isArray(summary.categories) && summary.categories.length) {
			lines.push("Categories:");
			for (const cat of summary.categories) {
				lines.push(`- ${cat.label || cat.id}: [${cat.status}] ${cat.note || ""}`.trim());
			}
		}
		const verdictBits = [];
		if (summary.soatVigente != null) verdictBits.push(`SOAT=${summary.soatVigente ? "active" : "expired"}`);
		if (summary.rtmVigente != null) verdictBits.push(`RTM=${summary.rtmVigente ? "active" : "expired"}`);
		if (summary.tieneGravamenes != null) verdictBits.push(`Liens=${summary.tieneGravamenes ? "yes" : "no"}`);
		if (summary.comparendoCount != null) verdictBits.push(`Traffic fines=${summary.comparendoCount}`);
		if (summary.sinisterCount != null) verdictBits.push(`Claims=${summary.sinisterCount}`);
		if (summary.sibgaCommercialValue != null) verdictBits.push(`Commercial value=${summary.sibgaCommercialValue}`);
		if (verdictBits.length) lines.push(`Verdict: ${verdictBits.join(" | ")}`);
	}
	if (data.pdfUrl) lines.push(`PDF URL: ${data.pdfUrl}`);
	if (data.shareUrl) lines.push(`Share URL: ${data.shareUrl}`);
	if (data.pollUrl) lines.push(`Poll URL: ${data.pollUrl}`);

	const blocks = data.composedReport?.blocks;
	if (blocks && typeof blocks === "object") {
		const blockSummary = Object.entries(blocks)
			.map(([id, b]) => `${id}:${b?.status || "unknown"}`)
			.join(", ");
		if (blockSummary) lines.push(`Blocks: ${blockSummary}`);
	}

	return scrubConfidentialText(lines.join("\n"));
};

/**
 * Compact a CallToolResult payload so `structuredContent` stays under `maxChars`
 * (preventing lib/result-limit.js from dropping `structuredContent`) and under 900 KiB.
 * @param {{ ok: boolean, httpStatus: number, statusText?: string, durationMs?: number, data: unknown }} basePayload
 * @param {boolean} isReportPayload
 * @param {number} maxChars
 */
const buildCompactedToolResult = (basePayload, isReportPayload, maxChars = DEFAULT_MAX_RESULT_CHARS) => {
	const charLimit = Number.isFinite(maxChars) && maxChars > 0 ? maxChars : DEFAULT_MAX_RESULT_CHARS;
	const effectiveCharLimit = Math.min(charLimit, MAX_REPORT_CALL_RESULT_BYTES);

	if (!isReportPayload) {
		const text = JSON.stringify(basePayload, null, 2);
		return {
			content: [{ type: "text", text }],
			structuredContent: basePayload,
		};
	}

	const summaryText = buildReportTextSummary(basePayload.data);
	const compactionPasses = [
		{},
		{ maxTableRows: 25 },
		{ maxTableRows: 10 },
		{ maxTableRows: 5, dropAuditTrail: true },
		{ maxTableRows: 0, dropAuditTrail: true },
		{ maxTableRows: 0, dropAuditTrail: true, dropDisplayRows: true },
		{ dropAuditTrail: true, dropBlocks: true },
	];

	let chosenPayload = {
		...basePayload,
		data: stripComposedReportData(basePayload.data, {}),
	};

	for (const pass of compactionPasses) {
		const candidate = {
			...basePayload,
			data: stripComposedReportData(basePayload.data, pass),
		};
		const serialized = JSON.stringify(candidate);
		const totalBytes =
			Buffer.byteLength(serialized, "utf8") + Buffer.byteLength(summaryText, "utf8");
		chosenPayload = candidate;
		if (serialized.length <= effectiveCharLimit && totalBytes <= MAX_REPORT_CALL_RESULT_BYTES) {
			break;
		}
	}

	return {
		content: [{ type: "text", text: summaryText }],
		structuredContent: chosenPayload,
	};
};

const readResponseBody = async (response) => {
	const contentType = response.headers?.get?.("content-type") || "";
	if (contentType.includes("application/json")) {
		return response.json();
	}
	const text = await response.text();
	if (text && (text.trim().startsWith("{") || text.trim().startsWith("["))) {
		try {
			return JSON.parse(text);
		} catch {
			return text;
		}
	}
	return text;
};

/**
 * Perform a JSON HTTP request to `${config.apiBase}/v3/reports-b2c/...`.
 * @param {string} method
 * @param {string} url
 * @param {{ token?: string, body?: unknown, headers?: Record<string, string>, timeoutMs?: number }} options
 */
const fetchReportsJson = async (method, url, options = {}) => {
	const headers = {
		Accept: "application/json",
		...(options.headers || {}),
	};
	if (options.token) {
		headers.Authorization = `Bearer ${options.token}`;
	}
	const init = {
		method,
		headers,
		signal: AbortSignal.timeout(options.timeoutMs || 90_000),
	};
	if (options.body !== undefined) {
		headers["Content-Type"] = "application/json";
		init.body = JSON.stringify(options.body);
	}

	const startedAt = Date.now();
	try {
		const response = await fetch(url, init);
		const body = await readResponseBody(response);
		const durationMs = Date.now() - startedAt;
		return {
			ok: response.ok,
			status: response.status,
			statusText: response.statusText,
			body,
			durationMs,
			timedOut: false,
		};
	} catch (error) {
		const durationMs = Date.now() - startedAt;
		if (error?.name === "TimeoutError" || error?.name === "AbortError") {
			return {
				ok: false,
				status: 504,
				statusText: "Gateway Timeout",
				body: null,
				durationMs,
				timedOut: true,
			};
		}
		throw error;
	}
};

const toErrorResult = (code, message, options) => {
	const formatted = formatToolError(code, message, options);
	return {
		content: [{ type: "text", text: formatted.text }],
		structuredContent: formatted.structuredContent,
		isError: true,
	};
};

const formatUpstreamFailure = (upstream) => {
	if (upstream.timedOut) {
		return toErrorResult("Timeout", "The Verifik Reports request timed out. Try again.", { retryable: true });
	}
	const payload = buildProxyErrorPayload({
		status: upstream.status,
		statusText: upstream.statusText,
		body: upstream.body,
		durationMs: upstream.durationMs,
	});
	return {
		content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
		structuredContent: payload,
		isError: true,
	};
};

const buildQueryUrl = (apiBase, routePath, queryObj = {}) => {
	const base = String(apiBase || "").replace(/\/+$/, "");
	const target = new URL(`${base}${routePath}`);
	for (const [key, value] of Object.entries(queryObj)) {
		if (value === undefined || value === null || value === "") continue;
		target.searchParams.set(key, String(value));
	}
	return target.toString();
};

/**
 * Execute one of the Reports B2C tools (model-facing or app-only).
 * @param {string} toolName
 * @param {Record<string, any>} args
 * @param {import("./types").McpConfig} requestConfig
 * @param {number} [maxResultChars]
 */
const handleReportsToolCall = async (toolName, args = {}, requestConfig = {}, maxResultChars = DEFAULT_MAX_RESULT_CHARS) => {
	const spec = REPORTS_TOOL_SPECS.get(toolName);
	if (!spec) {
		return toErrorResult("NotFound", `Unknown Reports tool: ${toolName}`);
	}

	if (requestConfig.readOnly && spec.tool.annotations?.readOnlyHint !== true) {
		return toErrorResult(
			"ReadOnlyMode",
			`VERIFIK_MCP_READ_ONLY is enabled, so ${toolName} was not called. It is not a read-only tool.`
		);
	}

	const validationError = validateAgainstSchema(args, spec.tool.inputSchema);
	if (validationError) {
		return toErrorResult("ValidationError", validationError);
	}

	const token = resolveBearerToken(requestConfig);
	if (!spec.isPublic && !token) {
		return toErrorResult(
			"AuthError",
			"VERIFIK_API_TOKEN is missing. Set a valid Verifik API token to call authenticated Reports B2C tools."
		);
	}

	const apiBase = String(requestConfig.apiBase || "https://api.verifik.co").replace(/\/+$/, "");
	const timeoutMs = requestConfig.requestTimeoutMs || 90_000;
	const optionalToken = token || "";

	// Dispatch by tool name
	if (toolName === "reports_list_products") {
		const url = buildQueryUrl(apiBase, "/v3/reports-b2c/products", {
			country: args.country,
			lang: args.lang,
		});
		const res = await fetchReportsJson("GET", url, { token: optionalToken, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_list_packs") {
		const url = buildQueryUrl(apiBase, "/v3/reports-b2c/packs", {
			country: args.country,
			productCode: args.productCode,
		});
		const res = await fetchReportsJson("GET", url, { token: optionalToken, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_preview_plate") {
		const normalizedPlate = normalizePlate(args.plate);
		if (normalizedPlate.length < 5 || normalizedPlate.length > 10) {
			return toErrorResult("ValidationError", "plate must be between 5 and 10 alphanumeric characters.");
		}
		const challengeUrl = `${apiBase}/v3/reports-b2c/public/preview/challenge`;
		const challengeRes = await fetchReportsJson("POST", challengeUrl, {
			token: optionalToken,
			body: { plate: normalizedPlate },
			timeoutMs,
		});
		if (!challengeRes.ok) return formatUpstreamFailure(challengeRes);

		const challenge = sanitizeResponseData(challengeRes.body) || {};
		const nonce = solvePreviewPow({
			salt: challenge.salt,
			plate: challenge.plate || normalizedPlate,
			difficulty: challenge.difficulty,
		});

		const previewUrl = buildQueryUrl(apiBase, "/v3/reports-b2c/public/preview", {
			plate: challenge.plate || normalizedPlate,
		});
		const previewRes = await fetchReportsJson("GET", previewUrl, {
			token: optionalToken,
			headers: {
				"x-preview-token": String(challenge.token || ""),
				"x-preview-nonce": nonce,
			},
			timeoutMs,
		});
		if (!previewRes.ok) return formatUpstreamFailure(previewRes);

		return buildCompactedToolResult(
			{
				ok: true,
				httpStatus: previewRes.status,
				statusText: previewRes.statusText,
				durationMs: challengeRes.durationMs + previewRes.durationMs,
				data: sanitizeResponseData(previewRes.body),
			},
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_get_sandbox_report" || toolName === "reports_app_get_sandbox_report") {
		const url = buildQueryUrl(apiBase, "/v3/reports-b2c/public/sandbox-report", {
			plate: args.plate ? normalizePlate(args.plate) : undefined,
			productCode: args.productCode,
			scenario: args.scenario,
			documentType: args.documentType,
			documentNumber: args.documentNumber,
			businessName: args.businessName,
			brandColor: args.brandColor,
			lang: args.lang,
		});
		const res = await fetchReportsJson("GET", url, { token: optionalToken, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			true,
			maxResultChars
		);
	}

	if (toolName === "reports_generate_vehicle_report") {
		const rawPlate = args.plate ?? args.input?.plate;
		const normalizedPlate = normalizePlate(rawPlate);
		if (!normalizedPlate || normalizedPlate.length < 5 || normalizedPlate.length > 10) {
			return toErrorResult("ValidationError", "plate (or input.plate) is required and must be 5 to 10 characters.");
		}

		const body = {
			createdByChannel: "mcp",
		};
		for (const key of [
			"productCode",
			"documentType",
			"documentNumber",
			"sandbox",
			"sandboxScenario",
			"billingPreference",
			"lang",
			"mode",
			"includeShareLink",
			"includeComposedReport",
			"brandingOverride",
			"externalRefId",
			"webhookUrl",
		]) {
			if (args[key] !== undefined) body[key] = args[key];
		}
		if (args.input !== undefined) {
			body.input = {
				...args.input,
				...(args.input.plate ? { plate: normalizePlate(args.input.plate) } : { plate: normalizedPlate }),
			};
		} else {
			body.plate = normalizedPlate;
		}

		const url = `${apiBase}/v3/reports-b2c/generate`;
		const res = await fetchReportsJson("POST", url, { token, body, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			true,
			maxResultChars
		);
	}

	if (toolName === "reports_get_order" || toolName === "reports_app_get_order") {
		const idCheck = validateSafeId(args.id, "id");
		if (!idCheck.ok) return toErrorResult("ValidationError", idCheck.message);
		const url = buildQueryUrl(apiBase, `/v3/reports-b2c/orders/${encodeURIComponent(idCheck.value)}`, {
			lang: args.lang,
		});
		const res = await fetchReportsJson("GET", url, { token, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			true,
			maxResultChars
		);
	}

	if (toolName === "reports_list_orders") {
		const url = buildQueryUrl(apiBase, "/v3/reports-b2c/orders", {
			limit: args.limit,
			offset: args.offset,
		});
		const res = await fetchReportsJson("GET", url, { token, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_export_pdf_url" || toolName === "reports_app_export_pdf") {
		const idCheck = validateSafeId(args.id, "id");
		if (!idCheck.ok) return toErrorResult("ValidationError", idCheck.message);
		const body = {};
		if (args.lang !== undefined) body.lang = args.lang;
		if (args.forceRegenerate !== undefined) body.forceRegenerate = args.forceRegenerate;
		const url = `${apiBase}/v3/reports-b2c/orders/${encodeURIComponent(idCheck.value)}/pdf-url`;
		const res = await fetchReportsJson("POST", url, { token, body, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_create_share_link" || toolName === "reports_app_create_share_link") {
		const idCheck = validateSafeId(args.id, "id");
		if (!idCheck.ok) return toErrorResult("ValidationError", idCheck.message);
		const body = {};
		if (args.includeBranding !== undefined) body.includeBranding = args.includeBranding;
		if (args.regenerate !== undefined) body.regenerate = args.regenerate;
		const url = `${apiBase}/v3/reports-b2c/orders/${encodeURIComponent(idCheck.value)}/share-link`;
		const res = await fetchReportsJson("POST", url, { token, body, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_list_vouchers") {
		const url = buildQueryUrl(apiBase, "/v3/reports-b2c/vouchers", {
			limit: args.limit,
		});
		const res = await fetchReportsJson("GET", url, { token, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_list_webhooks") {
		const url = `${apiBase}/v3/reports-b2c/webhooks`;
		const res = await fetchReportsJson("GET", url, { token, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_ask_support_qa") {
		const hasPrivateContext = Boolean(optionalToken && (args.orderId || args.packOrderId || args.plate));
		const endpoint = hasPrivateContext ? "/v3/reports-b2c/support/ask" : "/v3/reports-b2c/public/support/ask";
		const body = { query: args.query };
		if (args.lang !== undefined) body.lang = args.lang;
		if (args.category !== undefined) body.category = args.category;
		if (hasPrivateContext) {
			if (args.orderId !== undefined) body.orderId = args.orderId;
			if (args.packOrderId !== undefined) body.packOrderId = args.packOrderId;
			if (args.plate !== undefined) body.plate = normalizePlate(args.plate);
		}
		const url = `${apiBase}${endpoint}`;
		const res = await fetchReportsJson("POST", url, {
			token: hasPrivateContext ? optionalToken : "",
			body,
			timeoutMs,
		});
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_create_support_ticket") {
		const body = {
			title: args.title,
			message: args.message,
			channel: "mcp",
		};
		for (const key of ["category", "linkType", "orderId", "packOrderId", "urgent", "escalationReason"]) {
			if (args[key] !== undefined) body[key] = args[key];
		}
		if (args.plate !== undefined) body.plate = normalizePlate(args.plate);
		const url = `${apiBase}/v3/reports-b2c/support/tickets`;
		const res = await fetchReportsJson("POST", url, { token, body, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_list_support_tickets") {
		const url = buildQueryUrl(apiBase, "/v3/reports-b2c/support/tickets", {
			status: args.status,
			limit: args.limit,
		});
		const res = await fetchReportsJson("GET", url, { token, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	if (toolName === "reports_update_support_ticket") {
		const idCheck = validateSafeId(args.ticketId, "ticketId");
		if (!idCheck.ok) return toErrorResult("ValidationError", idCheck.message);
		const action = args.action === "escalate" ? "escalate" : "reply";
		if (action === "escalate") {
			const url = `${apiBase}/v3/reports-b2c/support/tickets/${encodeURIComponent(idCheck.value)}/escalate`;
			const body = {
				reason: args.reason || args.message || "Urgent escalation triggered from MCP agent",
			};
			const res = await fetchReportsJson("POST", url, { token, body, timeoutMs });
			if (!res.ok) return formatUpstreamFailure(res);
			return buildCompactedToolResult(
				{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
				false,
				maxResultChars
			);
		}
		const msg = typeof args.message === "string" ? args.message.trim() : "";
		if (msg.length < 2) {
			return toErrorResult("ValidationError", "message (min 2 chars) is required when action is reply.");
		}
		const url = `${apiBase}/v3/reports-b2c/support/tickets/${encodeURIComponent(idCheck.value)}/reply`;
		const body = { message: msg };
		if (args.urgent !== undefined) body.urgent = Boolean(args.urgent);
		if (args.reason !== undefined) body.escalationReason = args.reason;
		const res = await fetchReportsJson("POST", url, { token, body, timeoutMs });
		if (!res.ok) return formatUpstreamFailure(res);
		return buildCompactedToolResult(
			{ ok: true, httpStatus: res.status, statusText: res.statusText, durationMs: res.durationMs, data: sanitizeResponseData(res.body) },
			false,
			maxResultChars
		);
	}

	return toErrorResult("NotFound", `Unknown Reports tool: ${toolName}`);
};

module.exports = {
	REPORTS_UI_RESOURCE_URI,
	REPORTS_UI_MIME_TYPE,
	REPORTS_UI_META,
	REPORTS_APP_HTML_PATH,
	MAX_REPORT_CALL_RESULT_BYTES,
	REPORTS_TOOL_DEFINITIONS,
	REPORTS_APP_TOOL_DEFINITIONS,
	REPORTS_TOOL_NAMES,
	REPORTS_PUBLIC_TOOL_NAMES,
	REPORTS_TOOL_SPECS,
	loadReportsAppHtml,
	hasLeadingZeroBits,
	solvePreviewPow,
	normalizePlate,
	stripComposedReportData,
	buildReportTextSummary,
	buildCompactedToolResult,
	getVisibleReportsTools,
	handleReportsToolCall,
};
