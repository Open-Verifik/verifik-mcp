"use strict";

const {
	READ_ONLY_ANNOTATIONS,
	callVerifikApi,
	omitEmpty,
	domainErrorResponse,
	enforceToolGuards,
	formatDomainApiResult,
	filterDomainTools,
} = require("./domain-http");

const FLEET_PLANS_TOOL_DEFINITIONS = [
	{
		name: "verifik_list_subscription_plans",
		title: "List unified subscription plans",
		description:
			"List Verifik unified global subscription plan tiers (SmartBasic, SmartPlus, SmartBusiness, SmartEnterprise) including monthly pricing, credit allocations, and per-product discounts across SmartCheck, SmartEnroll, SmartAccess, SmartFleet, SmartScan, and Document Liveness. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List unified subscription plans",
		},
		inputSchema: {
			type: "object",
			properties: {
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 100, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_get_my_subscription",
		title: "Get active client subscription plan",
		description:
			"Retrieve the authenticated account's active unified subscription plan, discount rates, billing cycle, and renewal status via GET /v2/client-subscription-plans. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get active client subscription plan",
		},
		inputSchema: {
			type: "object",
			properties: {
				status: {
					type: "string",
					description: "Optional subscription status filter (e.g. active, cancelled, trialing).",
				},
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_fleet_list_assets",
		title: "List SmartFleet monitored assets",
		description:
			"List vehicles and drivers registered in SmartFleet compliance monitoring with optional country, type, group, search, and pagination filters. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List SmartFleet monitored assets",
		},
		inputSchema: {
			type: "object",
			properties: {
				country: { type: "string", description: "Optional country ISO code filter (e.g. co, mx, pe)." },
				type: { type: "string", enum: ["vehicle", "driver"], description: "Optional asset type filter ('vehicle' or 'driver')." },
				group: { type: "string", description: "Optional named fleet group filter." },
				search: { type: "string", description: "Optional search across plate, VIN, nickname, or owner document." },
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 200, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_fleet_list_alerts",
		title: "List SmartFleet compliance alerts",
		description:
			"List SmartFleet monitoring alerts (expiring insurance, technical inspections, traffic fines, license status changes) with optional severity, alertType, acknowledged, and pagination filters. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List SmartFleet compliance alerts",
		},
		inputSchema: {
			type: "object",
			properties: {
				severity: { type: "string", description: "Optional severity filter (e.g. critical, warning, info)." },
				alertType: { type: "string", description: "Optional alert type filter." },
				acknowledged: { type: "boolean", description: "Filter by acknowledged (true) or unacknowledged (false) alerts." },
				assetId: { type: "string", description: "Optional FleetAsset ID filter." },
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 200, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_fleet_list_watch_rules",
		title: "List SmartFleet watch rules",
		description:
			"List configured SmartFleet scheduled watch rules (check types, frequencies, delivery channels, and scope). Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List SmartFleet watch rules",
		},
		inputSchema: {
			type: "object",
			properties: {
				isActive: { type: "boolean", description: "Optional filter for active (true) or paused (false) watch rules." },
				checkType: { type: "string", description: "Optional check type filter." },
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 200, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
];

const FLEET_PLANS_TOOL_NAMES = new Set(FLEET_PLANS_TOOL_DEFINITIONS.map((tool) => tool.name));

/**
 * @param {import("./types").McpConfig} config
 */
const getVisibleFleetPlansTools = (config) => filterDomainTools(FLEET_PLANS_TOOL_DEFINITIONS, config);

/**
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 * @param {import("./types").McpConfig} config
 */
const handleFleetPlansToolCall = async (toolName, args = {}, config) => {
	const def = FLEET_PLANS_TOOL_DEFINITIONS.find((item) => item.name === toolName);
	const guard = enforceToolGuards(def, args, config);
	if (guard) return guard;

	const apiBase = config.apiBase;

	if (toolName === "verifik_list_subscription_plans") {
		const res = await callVerifikApi(`${apiBase}/v2/subscription-plans`, {
			method: "GET",
			query: omitEmpty({
				page: args.page,
				perPage: args.perPage,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_get_my_subscription") {
		const res = await callVerifikApi(`${apiBase}/v2/client-subscription-plans`, {
			method: "GET",
			query: omitEmpty({
				"populates[]": "subscriptionPlan",
				where_status: args.status,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_fleet_list_assets") {
		const res = await callVerifikApi(`${apiBase}/v2/fleet-assets`, {
			method: "GET",
			query: omitEmpty({
				country: args.country,
				type: args.type,
				group: args.group,
				search: args.search,
				page: args.page,
				perPage: args.perPage,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_fleet_list_alerts") {
		const res = await callVerifikApi(`${apiBase}/v2/fleet-alerts`, {
			method: "GET",
			query: omitEmpty({
				severity: args.severity,
				alertType: args.alertType,
				acknowledged: args.acknowledged !== undefined ? String(Boolean(args.acknowledged)) : undefined,
				assetId: args.assetId,
				page: args.page,
				perPage: args.perPage,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_fleet_list_watch_rules") {
		const res = await callVerifikApi(`${apiBase}/v2/fleet-watch-rules`, {
			method: "GET",
			query: omitEmpty({
				isActive: args.isActive !== undefined ? String(Boolean(args.isActive)) : undefined,
				checkType: args.checkType,
				page: args.page,
				perPage: args.perPage,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	return domainErrorResponse("NotFound", `Unknown Fleet/Plans tool: ${toolName}`);
};

module.exports = {
	FLEET_PLANS_TOOL_DEFINITIONS,
	FLEET_PLANS_TOOL_NAMES,
	getVisibleFleetPlansTools,
	handleFleetPlansToolCall,
};
