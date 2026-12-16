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

const WEBHOOK_TOOL_DEFINITIONS = [
	{
		name: "verifik_list_webhooks",
		title: "List core webhooks",
		description:
			"List core Verifik platform webhooks (SmartEnroll, SmartScan, Document Liveness, SmartFleet, SmartBatch) with optional delivery statistics window. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List core webhooks",
		},
		inputSchema: {
			type: "object",
			properties: {
				name: { type: "string", description: "Optional webhook name search filter." },
				isActive: { type: "boolean", description: "Optional active status filter." },
				eventStatistics: {
					type: "integer",
					minimum: 1,
					maximum: 365,
					description: "Optional number of days to compute delivery statistics (e.g. 7 or 30).",
				},
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 100, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_get_webhook",
		title: "Get core webhook",
		description:
			"Retrieve a single core webhook by ID, including linked project flows, subscribed events, signingSecretPreview, timeoutMs, and optional delivery statistics. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get core webhook",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "Webhook ID." },
				eventStatistics: {
					type: "integer",
					minimum: 1,
					maximum: 365,
					description: "Optional number of days for delivery statistics (default 30).",
				},
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_create_webhook",
		title: "Create core webhook",
		description:
			"Create a core Verifik webhook endpoint with optional event subscriptions, projectFlow links, failure notifications, and delivery timeout. Returns a one-time HMAC-SHA256 signingSecret on creation when enabled.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Create core webhook",
		},
		inputSchema: {
			type: "object",
			properties: {
				name: { type: "string", description: "Descriptive webhook name." },
				url: { type: "string", description: "HTTPS endpoint URL to receive Verifik webhook POST deliveries." },
				isActive: { type: "boolean", description: "Whether the webhook is active immediately (default true)." },
				description: { type: "string", description: "Optional human-readable webhook description." },
				events: {
					type: "array",
					items: { type: "string" },
					description:
						"Optional event subscriptions (empty subscribes to all events; supports exact names or prefix wildcards like 'onboarding_*', 'document_liveness_*', 'fleet_*').",
				},
				link: {
					type: "array",
					items: { type: "string" },
					description: "Optional list of projectFlow IDs to link with this webhook.",
				},
				notification: {
					type: "object",
					description: "Optional email alert configuration ({ success: boolean, fail: boolean }).",
					properties: {
						success: { type: "boolean" },
						fail: { type: "boolean" },
					},
					additionalProperties: true,
				},
				timeoutMs: {
					type: "integer",
					minimum: 2000,
					maximum: 15000,
					description: "Optional HTTP delivery timeout in milliseconds (2000–15000, default 10000).",
				},
			},
			required: ["name", "url"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_update_webhook",
		title: "Update core webhook",
		description:
			"Update an existing core webhook's URL, active state, event subscriptions, linked/unlinked projectFlows, notifications, or delivery timeout.",
		annotations: {
			...IDEMPOTENT_WRITE_ANNOTATIONS,
			title: "Update core webhook",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "Webhook ID to update." },
				name: { type: "string", description: "Updated webhook name." },
				url: { type: "string", description: "Updated HTTPS webhook endpoint URL." },
				isActive: { type: "boolean", description: "Enable or disable the webhook." },
				description: { type: "string", description: "Updated webhook description." },
				events: {
					type: "array",
					items: { type: "string" },
					description: "Updated subscribed events array (empty subscribes to all events).",
				},
				link: {
					type: "array",
					items: { type: "string" },
					description: "ProjectFlow IDs to link to this webhook.",
				},
				unlink: {
					type: "array",
					items: { type: "string" },
					description: "ProjectFlow IDs to unlink from this webhook.",
				},
				notification: {
					type: "object",
					description: "Updated email notification preferences ({ success, fail }).",
				},
				timeoutMs: {
					type: "integer",
					minimum: 2000,
					maximum: 15000,
					description: "Updated HTTP delivery timeout in milliseconds (2000–15000).",
				},
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_delete_webhook",
		title: "Delete core webhook",
		description:
			"Permanently delete a core webhook and unlink it from associated project flows. Destructive: requires confirm: true.",
		annotations: {
			...DESTRUCTIVE_ANNOTATIONS,
			title: "Delete core webhook",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "Webhook ID to delete." },
				confirm: {
					type: "boolean",
					description: "Must be true to delete this webhook. The server rejects the call otherwise.",
				},
			},
			required: ["id", "confirm"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_rotate_webhook_secret",
		title: "Rotate webhook signing secret",
		description:
			"Rotate the HMAC-SHA256 signing secret (`whsec_...`) for a core webhook. Retains the previous secret for a 24-hour dual-signature grace period. Destructive: requires confirm: true.",
		annotations: {
			...DESTRUCTIVE_ANNOTATIONS,
			title: "Rotate webhook signing secret",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "Webhook ID whose signing secret will be rotated." },
				confirm: {
					type: "boolean",
					description: "Must be true to rotate the signing secret. The server rejects the call otherwise.",
				},
			},
			required: ["id", "confirm"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_test_webhook",
		title: "Test core webhook delivery",
		description:
			"Send a synchronous test webhook event to a URL (optionally signed with an existing webhookId's HMAC secret) and inspect HTTP status, latency, and headers sent.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Test core webhook delivery",
		},
		inputSchema: {
			type: "object",
			properties: {
				url: { type: "string", description: "Target HTTPS URL to receive the test POST." },
				webhookId: {
					type: "string",
					description: "Optional existing webhook ID to sign the test payload with its real HMAC secret.",
				},
				type: {
					type: "string",
					description:
						"Optional sample event type (e.g. health_check, onboarding_app_registration_completed, onboarding_document_liveness_failed, document_liveness_completed, smart_batch_batch_completed, fleet_alert).",
				},
			},
			required: ["url"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_list_webhook_events",
		title: "List webhook delivery events",
		description:
			"List core webhook delivery logs filtered by webhook, projectFlow, appRegistration, event type, or delivery status. Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "List webhook delivery events",
		},
		inputSchema: {
			type: "object",
			properties: {
				webhook: { type: "string", description: "Optional webhook ID filter." },
				projectFlow: { type: "string", description: "Optional projectFlow ID filter." },
				appRegistration: { type: "string", description: "Optional appRegistration ID filter." },
				type: { type: "string", description: "Optional event type filter (e.g. onboarding_app_registration_completed)." },
				responseStatus: {
					type: "string",
					enum: ["success", "fail"],
					description: "Optional delivery outcome filter ('success' or 'fail').",
				},
				status: {
					type: "string",
					description: "Optional queue/delivery status filter (e.g. sent, queue, processing, failed).",
				},
				page: { type: "integer", minimum: 1, description: "Page number (default 1)." },
				perPage: { type: "integer", minimum: 1, maximum: 100, description: "Items per page (default 20)." },
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_get_webhook_event",
		title: "Get webhook delivery event",
		description:
			"Retrieve a single webhook delivery event by ID, including payload, HTTP status, latency, and all retry attempts (`allSameEvents=true`). Free: does not charge credits.",
		annotations: {
			...READ_ONLY_ANNOTATIONS,
			title: "Get webhook delivery event",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "WebhookEvent ID." },
				allSameEvents: {
					type: "boolean",
					description: "Include all retry attempts sharing the same original event (default true).",
				},
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
	{
		name: "verifik_resend_webhook_event",
		title: "Resend webhook delivery event",
		description:
			"Manually resend a failed or historical webhook delivery event synchronously and inspect the delivery result.",
		annotations: {
			...WRITE_ANNOTATIONS,
			title: "Resend webhook delivery event",
		},
		inputSchema: {
			type: "object",
			properties: {
				id: { type: "string", description: "WebhookEvent ID to resend." },
			},
			required: ["id"],
			additionalProperties: false,
		},
	},
];

const WEBHOOK_TOOL_NAMES = new Set(WEBHOOK_TOOL_DEFINITIONS.map((tool) => tool.name));

/**
 * @param {import("./types").McpConfig} config
 */
const getVisibleWebhookTools = (config) => filterDomainTools(WEBHOOK_TOOL_DEFINITIONS, config);

/**
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 * @param {import("./types").McpConfig} config
 */
const handleWebhookToolCall = async (toolName, args = {}, config) => {
	const def = WEBHOOK_TOOL_DEFINITIONS.find((item) => item.name === toolName);
	const guard = enforceToolGuards(def, args, config);
	if (guard) return guard;

	const apiBase = config.apiBase;

	if (toolName === "verifik_list_webhooks") {
		const res = await callVerifikApi(`${apiBase}/v2/webhooks`, {
			method: "GET",
			query: omitEmpty({
				like_name: args.name,
				where_isActive: args.isActive !== undefined ? String(Boolean(args.isActive)) : undefined,
				eventStatistics: args.eventStatistics,
				page: args.page,
				perPage: args.perPage,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_get_webhook") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const res = await callVerifikApi(`${apiBase}/v2/webhooks/${encodeURIComponent(id)}`, {
			method: "GET",
			query: omitEmpty({
				eventStatistics: args.eventStatistics ?? 30,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_create_webhook") {
		const name = typeof args.name === "string" ? args.name.trim() : "";
		const url = typeof args.url === "string" ? args.url.trim() : "";
		if (!name || !url) {
			return domainErrorResponse("ValidationError", "name and url are required.");
		}
		const body = omitEmpty({
			name,
			url,
			isActive: args.isActive,
			description: args.description,
			events: args.events,
			link: args.link,
			notification: args.notification,
			timeoutMs: args.timeoutMs,
		});
		const res = await callVerifikApi(`${apiBase}/v2/webhooks`, {
			method: "POST",
			body,
			config,
		});
		if (res.ok && res.body && typeof res.body === "object") {
			const data = res.body.data || res.body;
			const hasSigningSecret = typeof data?.signingSecret === "string" && data.signingSecret.length > 0;
			const sanitizedBody = hasSigningSecret
				? {
						...res.body,
						data: {
							...data,
							signingSecretPresent: true,
							signingSecretPreview:
								data.signingSecretPreview ||
								`${data.signingSecret.slice(0, 6)}••••${data.signingSecret.slice(-4)}`,
						},
					}
				: res.body;
			return formatDomainApiResult(
				{ ...res, body: sanitizedBody },
				hasSigningSecret
					? {
							secretNotice:
								"Store signingSecret immediately in your secret manager — Verifik returns it only once on creation or rotation.",
						}
					: {}
			);
		}
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_update_webhook") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const body = omitEmpty({
			name: args.name,
			url: args.url,
			isActive: args.isActive,
			description: args.description,
			events: args.events,
			link: args.link,
			unlink: args.unlink,
			notification: args.notification,
			timeoutMs: args.timeoutMs,
		});
		const res = await callVerifikApi(`${apiBase}/v2/webhooks/${encodeURIComponent(id)}`, {
			method: "PUT",
			body,
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_delete_webhook") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const res = await callVerifikApi(`${apiBase}/v2/webhooks/${encodeURIComponent(id)}`, {
			method: "DELETE",
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_rotate_webhook_secret") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const res = await callVerifikApi(`${apiBase}/v2/webhooks/${encodeURIComponent(id)}/rotate-secret`, {
			method: "POST",
			body: {},
			config,
		});
		return formatDomainApiResult(res, {
			secretNotice:
				"A new signingSecret was generated; the previous secret remains valid for 24 hours via dual v1 signatures.",
		});
	}

	if (toolName === "verifik_test_webhook") {
		const url = typeof args.url === "string" ? args.url.trim() : "";
		if (!url) return domainErrorResponse("ValidationError", "url is required.");
		const res = await callVerifikApi(`${apiBase}/v2/webhooks/test`, {
			method: "POST",
			body: omitEmpty({
				url,
				webhookId: args.webhookId,
				type: args.type,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_list_webhook_events") {
		const res = await callVerifikApi(`${apiBase}/v2/webhook-events`, {
			method: "GET",
			query: omitEmpty({
				where_webhook: args.webhook,
				where_projectFlow: args.projectFlow,
				where_appRegistration: args.appRegistration,
				where_type: args.type,
				"where_response.status": args.responseStatus,
				where_status: args.status,
				page: args.page,
				perPage: args.perPage,
			}),
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_get_webhook_event") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const allSameEvents = args.allSameEvents !== false;
		const res = await callVerifikApi(`${apiBase}/v2/webhook-events/${encodeURIComponent(id)}`, {
			method: "GET",
			query: { allSameEvents: String(allSameEvents) },
			config,
		});
		return formatDomainApiResult(res);
	}

	if (toolName === "verifik_resend_webhook_event") {
		const { error, value: id } = requireId(args);
		if (error) return error;
		const res = await callVerifikApi(`${apiBase}/v2/webhook-events/${encodeURIComponent(id)}/resend`, {
			method: "PUT",
			body: {},
			config,
		});
		return formatDomainApiResult(res);
	}

	return domainErrorResponse("NotFound", `Unknown webhook tool: ${toolName}`);
};

module.exports = {
	WEBHOOK_TOOL_DEFINITIONS,
	WEBHOOK_TOOL_NAMES,
	getVisibleWebhookTools,
	handleWebhookToolCall,
};
