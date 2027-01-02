"use strict";

const {
	READ_ONLY_ANNOTATIONS,
	WRITE_ANNOTATIONS,
	callVerifikApi,
	omitEmpty,
	domainErrorResponse,
	enforceToolGuards,
	formatDomainApiResult,
	filterDomainTools,
} = require("./domain-http");

const PORTFOLIO_ID = {
	type: "string",
	description: "Portfolio id returned by create or list.",
};

const COURT_MONITORING_TOOL_DEFINITIONS = [
	{
		name: "verifik_court_monitoring_list_portfolios",
		title: "List court-case monitoring portfolios",
		description:
			"List court-case monitoring portfolios on this account. Free: listing does not charge credits. Each active monitored case is billed separately per UTC month.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List court-case monitoring portfolios",
		},
		inputSchema: {
			type: "object",
			properties: {},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_court_monitoring_get_portfolio",
		title: "Get a court-case monitoring portfolio",
		description:
			"Return one monitoring portfolio and the cases in it. Free: reading a portfolio does not charge credits. Input: id.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get a court-case monitoring portfolio",
		},
		inputSchema: {
			type: "object",
			properties: { id: PORTFOLIO_ID },
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_court_monitoring_create_portfolio",
		title: "Create a court-case monitoring portfolio",
		description:
			"Create a court-case monitoring portfolio. Creating the portfolio does not charge credits. Cases added later to an active portfolio are billed per UTC month. Inputs: name, optional scheduleHours and active.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Create a court-case monitoring portfolio",
		},
		inputSchema: {
			type: "object",
			properties: {
				name: { type: "string", description: "Portfolio name." },
				scheduleHours: {
					type: "number",
					description: "Hours between scheduled sweeps. Default 24.",
				},
				active: {
					type: "boolean",
					description: "Whether the portfolio is active. Default true. Inactive portfolios are not billed.",
				},
			},
			required: ["name"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_court_monitoring_add_items",
		title: "Add cases to a monitoring portfolio",
		description:
			"Add cases to a monitoring portfolio. Each item is either a radicado, or a subject with documentType and documentNumber. Those two groups are mutually exclusive. Adding a case to an active portfolio charges the monthly case fee.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Add cases to a monitoring portfolio",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: PORTFOLIO_ID,
				items: {
					type: "array",
					description:
						"Cases to add (max 100). Each item uses one group: type radicado with radicado (20-25 digits), or type subject with documentType and documentNumber. Optional alias.",
					items: {
						type: "object",
						properties: {
							type: {
								type: "string",
								enum: ["radicado", "subject"],
								description: "radicado watches one case number. subject watches cases for a document.",
							},
							radicado: {
								type: "string",
								description: "20-25 digit radicado. Required when type is radicado. Do not send document fields.",
							},
							documentType: {
								type: "string",
								description: "Document type when type is subject. Do not send radicado.",
							},
							documentNumber: {
								type: "string",
								description: "Document number when type is subject. Do not send radicado.",
							},
							alias: { type: "string", description: "Optional label for this monitored case." },
						},
						additionalProperties: false,
					},
				},
			},
			required: ["id", "items"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_court_monitoring_list_changes",
		title: "Read court-case monitoring changes",
		description:
			"Read stored sweep results for a portfolio: new case actions, new subject cases, and failed checks. Free: reading changes does not charge credits. Inputs: id and optional since (ISO date).",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Read court-case monitoring changes",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: PORTFOLIO_ID,
				since: {
					type: "string",
					description: "Optional ISO timestamp. Only changes detected at or after this time are returned.",
				},
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_court_monitoring_sweep",
		title: "Sweep a court-case monitoring portfolio",
		description:
			"Run a sweep of a monitoring portfolio and store the results. A sweep checks at most 25 already billed cases and does not add a per-call lookup charge. Input: id. Read the stored results with verifik_court_monitoring_list_changes.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Sweep a court-case monitoring portfolio",
		},
		inputSchema: {
			type: "object",
			properties: { id: PORTFOLIO_ID },
			required: ["id"],
			additionalProperties: false,
		},
	},
];

const COURT_MONITORING_TOOL_NAMES = new Set(COURT_MONITORING_TOOL_DEFINITIONS.map((tool) => tool.name));

/**
 * @param {unknown} item
 * @param {number} index
 */
const validateMonitoringItem = (item, index) => {
	if (!item || typeof item !== "object" || Array.isArray(item)) {
		return `items[${index}] must be an object.`;
	}

	const type = item.type === "subject" ? "subject" : item.type === "radicado" || !item.type ? "radicado" : null;
	if (!type) return `items[${index}].type must be radicado or subject.`;

	const hasRadicado = item.radicado != null && item.radicado !== "";
	const hasSubject = (item.documentType != null && item.documentType !== "") || (item.documentNumber != null && item.documentNumber !== "");

	if (hasRadicado && hasSubject) {
		return `items[${index}]: send either radicado, or documentType and documentNumber. Do not mix the two groups.`;
	}

	if (type === "subject" || hasSubject) {
		if (!item.documentType || !item.documentNumber) {
			return `items[${index}]: documentType and documentNumber are both required for a subject.`;
		}
		return null;
	}

	if (!/^\d{20,25}$/.test(String(item.radicado || ""))) {
		return `items[${index}]: radicado must be 20-25 digits.`;
	}

	return null;
};

/**
 * @param {import("./types").McpConfig} config
 */
const getVisibleCourtMonitoringTools = (config) => filterDomainTools(COURT_MONITORING_TOOL_DEFINITIONS, config);

/**
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 * @param {import("./types").McpConfig} config
 */
const handleCourtMonitoringToolCall = async (toolName, args = {}, config) => {
	const def = COURT_MONITORING_TOOL_DEFINITIONS.find((item) => item.name === toolName);
	const guard = enforceToolGuards(def, args, config);
	if (guard) return guard;

	const apiBase = config.apiBase;
	const portfolioId = args.id != null ? encodeURIComponent(String(args.id)) : "";

	if (toolName === "verifik_court_monitoring_list_portfolios") {
		const res = await callVerifikApi(`${apiBase}/v2/court-monitoring/portfolios`, { method: "GET", config });
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_court_monitoring_get_portfolio") {
		if (!args.id) return domainErrorResponse("ValidationError", "id is required.");
		const res = await callVerifikApi(`${apiBase}/v2/court-monitoring/portfolios/${portfolioId}`, {
			method: "GET",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_court_monitoring_create_portfolio") {
		if (!args.name) return domainErrorResponse("ValidationError", "name is required.");
		const res = await callVerifikApi(`${apiBase}/v2/court-monitoring/portfolios`, {
			method: "POST",
			body: omitEmpty({
				name: args.name,
				scheduleHours: args.scheduleHours,
				active: args.active,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_court_monitoring_add_items") {
		if (!args.id) return domainErrorResponse("ValidationError", "id is required.");
		if (!Array.isArray(args.items) || !args.items.length) {
			return domainErrorResponse("ValidationError", "items must be a non-empty array.");
		}
		for (let index = 0; index < args.items.length; index += 1) {
			const error = validateMonitoringItem(args.items[index], index);
			if (error) return domainErrorResponse("ValidationError", error);
		}
		const res = await callVerifikApi(`${apiBase}/v2/court-monitoring/portfolios/${portfolioId}/items`, {
			method: "POST",
			body: { items: args.items },
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_court_monitoring_list_changes") {
		if (!args.id) return domainErrorResponse("ValidationError", "id is required.");
		const res = await callVerifikApi(`${apiBase}/v2/court-monitoring/portfolios/${portfolioId}/changes`, {
			method: "GET",
			query: omitEmpty({ since: args.since }),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_court_monitoring_sweep") {
		if (!args.id) return domainErrorResponse("ValidationError", "id is required.");
		const res = await callVerifikApi(`${apiBase}/v2/court-monitoring/portfolios/${portfolioId}/sweep`, {
			method: "POST",
			body: {},
			config,
		});
		return formatDomainApiResult(res);
	}

	return domainErrorResponse("NotFound", `Unknown court monitoring tool: ${toolName}`);
};

module.exports = {
	COURT_MONITORING_TOOL_DEFINITIONS,
	COURT_MONITORING_TOOL_NAMES,
	getVisibleCourtMonitoringTools,
	handleCourtMonitoringToolCall,
	validateMonitoringItem,
};
