"use strict";

const {
	READ_ONLY_ANNOTATIONS,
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

const SMARTSCAN_TOOL_DEFINITIONS = [
	{
		name: "verifik_list_document_scans",
		title: "List SmartScan document validations",
		description:
			"List SmartScan document validation records with search, status, documentType, hasDocumentLiveness, livenessStatus ('live', 'spoof', 'none'), and pagination filters. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List SmartScan document validations",
		},
		inputSchema: {
			type: "object",
			properties: {
				search: { type: "string", description: "Free-text search across document number, full name, or scan ID." },
				status: { type: "string", description: "Filter by document validation status (e.g. VALIDATED, FAILED, NEEDS_MANUAL_VERIFICATION)." },
				documentType: { type: "string", description: "Filter by document type code (e.g. CC, PAS, DNI, CURP)." },
				hasDocumentLiveness: {
					type: "boolean",
					description: "Filter scans that have (true) or do not have (false) a linked Document Liveness check.",
				},
				livenessStatus: {
					type: "string",
					enum: ["live", "spoof", "none"],
					description: "Filter by Document Liveness verdict ('live', 'spoof', or 'none').",
				},
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 100, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_document_scans_summary",
		title: "SmartScan summary KPIs",
		description:
			"Get aggregated SmartScan KPI counts including total validations, status breakdown, and Document Liveness pass/spoof counts. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "SmartScan summary KPIs",
		},
		inputSchema: {
			type: "object",
			properties: {
				documentType: { type: "string", description: "Optional document type filter." },
				status: { type: "string", description: "Optional status filter." },
				livenessStatus: {
					type: "string",
					enum: ["live", "spoof", "none"],
					description: "Optional Document Liveness status filter.",
				},
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_get_document_scan",
		title: "Get SmartScan document validation",
		description:
			"Retrieve a single SmartScan document validation record by ID, including OCR extraction fields, presigned document URLs, official registry match results, and populated Document Liveness forensics. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get SmartScan document validation",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "DocumentValidation ID." },
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_manual_verify_scan",
		title: "Manual verify document scan",
		description:
			"Record a manual compliance approval or rejection decision on a SmartScan document validation record.",
		annotations: {
			...IDEMPOTENT_WRITE_ANNOTATIONS,
			title: "Manual verify document scan",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "DocumentValidation ID." },
				status: {
					type: "string",
					description: "Manual decision status (e.g. VALIDATED, FAILED, REJECTED).",
				},
				note: { type: "string", description: "Optional reviewer audit note." },
			},
			required: ["id", "status"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_manual_name_review",
		title: "Manual name review on document scan",
		description:
			"Record a manual name-match review decision on a SmartScan document validation record when OCR name and official registry name differ.",
		annotations: {
			...IDEMPOTENT_WRITE_ANNOTATIONS,
			title: "Manual name review on document scan",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "DocumentValidation ID." },
				namesMatch: {
					type: "boolean",
					description: "Whether the reviewer confirms the extracted name matches the official registry name.",
				},
				note: { type: "string", description: "Optional reviewer justification note." },
			},
			required: ["id", "namesMatch"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_list_document_liveness",
		title: "List Document Liveness records",
		description:
			"List stored Document Liveness & Forensics checks with optional filtering by isLive verdict, documentValidation ID, and pagination. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List Document Liveness records",
		},
		inputSchema: {
			type: "object",
			properties: {
				isLive: { type: "boolean", description: "Optional filter for live (true) or spoofed (false) results." },
				documentValidation: { type: "string", description: "Optional linked DocumentValidation ID filter." },
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 100, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_get_document_liveness",
		title: "Get Document Liveness record",
		description:
			"Retrieve a single Document Liveness & Forensics record by ID, including screen replay, printed copy, portrait substitution, and digital manipulation scores. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get Document Liveness record",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "DocumentLiveness record ID." },
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_delete_document_liveness",
		title: "Delete Document Liveness record",
		description:
			"Permanently delete a stored Document Liveness record by ID. Destructive: requires confirm: true.",
		annotations: {
			...DESTRUCTIVE_ANNOTATIONS,
			title: "Delete Document Liveness record",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "DocumentLiveness record ID to delete." },
				confirm: {
					type: "boolean",
					description: "Must be true to delete this record. The server rejects the call otherwise.",
				},
			},
			required: ["id", "confirm"],
			additionalProperties: false,
		},
	},
];

const SMARTSCAN_TOOL_NAMES = new Set(SMARTSCAN_TOOL_DEFINITIONS.map((tool) => tool.name));

/**
 * @param {import("./types").McpConfig} config
 */
const getVisibleSmartScanTools = (config) => filterDomainTools(SMARTSCAN_TOOL_DEFINITIONS, config);

/**
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 * @param {import("./types").McpConfig} config
 */
const handleSmartScanToolCall = async (toolName, args = {}, config) => {
	const def = SMARTSCAN_TOOL_DEFINITIONS.find((item) => item.name === toolName);
	const guard = enforceToolGuards(def, args, config);
	if (guard) return guard;

	const apiBase = config.apiBase;

	if (toolName === "verifik_list_document_scans") {
		const res = await callVerifikApi(`${apiBase}/v2/document-validations`, {
			method: "GET",
			query: omitEmpty({
				search: args.search,
				where_status: args.status,
				where_documentType: args.documentType,
				hasDocumentLiveness: args.hasDocumentLiveness !== undefined ? String(Boolean(args.hasDocumentLiveness)) : undefined,
				livenessStatus: args.livenessStatus,
				page: args.page,
				perPage: args.perPage,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_document_scans_summary") {
		const res = await callVerifikApi(`${apiBase}/v2/document-validations/summary`, {
			method: "GET",
			query: omitEmpty({
				where_documentType: args.documentType,
				where_status: args.status,
				livenessStatus: args.livenessStatus,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_get_document_scan") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const res = await callVerifikApi(`${apiBase}/v2/document-validations/${encodeURIComponent(id)}`, {
			method: "GET",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_manual_verify_scan") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const status = typeof args.status === "string" ? args.status.trim() : "";
		if (!status) return domainErrorResponse("ValidationError", "status is required.");
		const res = await callVerifikApi(
			`${apiBase}/v2/document-validations/${encodeURIComponent(id)}/manual-verification`,
			{
				method: "PUT",
				body: omitEmpty({
					status,
					note: args.note,
				}),
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_manual_name_review") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		if (typeof args.namesMatch !== "boolean") {
			return domainErrorResponse("ValidationError", "namesMatch (boolean) is required.");
		}
		const res = await callVerifikApi(
			`${apiBase}/v2/document-validations/${encodeURIComponent(id)}/manual-name-review`,
			{
				method: "PUT",
				body: omitEmpty({
					namesMatch: args.namesMatch,
					note: args.note,
				}),
				config,
			}
		);
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_list_document_liveness") {
		const res = await callVerifikApi(`${apiBase}/v2/document-liveness`, {
			method: "GET",
			query: omitEmpty({
				where_isLive: args.isLive !== undefined ? String(Boolean(args.isLive)) : undefined,
				where_documentValidation: args.documentValidation,
				page: args.page,
				perPage: args.perPage,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_get_document_liveness") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const res = await callVerifikApi(`${apiBase}/v2/document-liveness/${encodeURIComponent(id)}`, {
			method: "GET",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_delete_document_liveness") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const res = await callVerifikApi(`${apiBase}/v2/document-liveness/${encodeURIComponent(id)}`, {
			method: "DELETE",
			config,
		});
		return formatDomainApiResult(res);
	}

	return domainErrorResponse("NotFound", `Unknown SmartScan tool: ${toolName}`);
};

module.exports = {
	SMARTSCAN_TOOL_DEFINITIONS,
	SMARTSCAN_TOOL_NAMES,
	getVisibleSmartScanTools,
	handleSmartScanToolCall,
};
