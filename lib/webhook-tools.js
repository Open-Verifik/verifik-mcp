"use strict";

const fs = require("node:fs");
const path = require("node:path");

const {
	READ_ONLY_ANNOTATIONS,
	WRITE_ANNOTATIONS,
	IDEMPOTENT_WRITE_ANNOTATIONS,
	DESTRUCTIVE_ANNOTATIONS,
	callVerifikApi,
	omitEmpty,
	asScrubbedToolResponse,
	domainErrorResponse,
	enforceToolGuards,
	formatDomainApiResult,
	filterDomainTools,
	requireId,
} = require("./domain-http");

const OFFLINE_READ_ONLY_ANNOTATIONS = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
};

const WEBHOOK_CATALOG_PATH = path.join(__dirname, "..", "data", "webhook-events-catalog.json");
const DOCS_BASE_URL = "https://docs.verifik.co";

/** @type {any | null} */
let cachedWebhookEventsCatalog = null;

const loadWebhookEventsCatalog = () => {
	if (!cachedWebhookEventsCatalog) {
		cachedWebhookEventsCatalog = JSON.parse(fs.readFileSync(WEBHOOK_CATALOG_PATH, "utf8"));
	}
	return cachedWebhookEventsCatalog;
};

const SUPPORTED_LANGS = new Set(["en", "es", "fr", "pt", "ko", "ja", "zh"]);

const normalizeLang = (lang) => {
	const clean = String(lang || "en").trim().toLowerCase();
	return SUPPORTED_LANGS.has(clean) ? clean : "en";
};

const pickLang = (value, lang) => {
	if (value && typeof value === "object" && !Array.isArray(value)) {
		return value[lang] ?? value.en ?? value.es;
	}
	return value;
};

const slugifyEventKey = (value) =>
	String(value || "")
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");

const buildEventDocUrls = (event, lang) => {
	const locale = normalizeLang(lang);
	const isEs = locale === "es";
	const slug = isEs ? event.slugEs || event.slugEn || event.id : event.slugEn || event.id;
	const prefix =
		locale === "en"
			? `${DOCS_BASE_URL}/resources/webhooks/events`
			: isEs
			? `${DOCS_BASE_URL}/verifik-es/resources/webhooks/eventos`
			: `${DOCS_BASE_URL}/verifik-${locale}/resources/webhooks/events`;
	return {
		docsUrl: `${prefix}/${slug}`,
		aiMirrorUrl: `${prefix}/${slug}.md`,
	};
};

const levenshteinDistance = (a, b) => {
	if (a === b) return 0;
	if (!a.length) return b.length;
	if (!b.length) return a.length;
	const prev = new Array(b.length + 1);
	const curr = new Array(b.length + 1);
	for (let j = 0; j <= b.length; j += 1) prev[j] = j;
	for (let i = 1; i <= a.length; i += 1) {
		curr[0] = i;
		const ca = a.charCodeAt(i - 1);
		for (let j = 1; j <= b.length; j += 1) {
			const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
			curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
		}
		for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
	}
	return prev[b.length];
};

const resolveWebhookEvent = (rawEventType, events) => {
	const query = String(rawEventType || "").trim().toLowerCase();
	if (!query) return null;
	const querySlug = slugifyEventKey(query);

	// 1. Exact id match
	const byId = events.find((event) => String(event.id || "").toLowerCase() === query);
	if (byId) return byId;

	// 2. Exact fullType match (distinguishes onboarding_document_liveness_failed vs document_liveness_failed)
	const byFullType = events.find((event) => String(event.fullType || "").toLowerCase() === query);
	if (byFullType) return byFullType;

	// 3. Exact slugEn / slugEs match
	const bySlug = events.find(
		(event) =>
			String(event.slugEn || "").toLowerCase() === query || String(event.slugEs || "").toLowerCase() === query
	);
	if (bySlug) return bySlug;

	// 4. Exact suffix match (prefer non-flow-prefixed if multiple exist, otherwise first match)
	const suffixMatches = events.filter((event) => String(event.suffix || "").toLowerCase() === query);
	if (suffixMatches.length) {
		return suffixMatches.find((event) => !event.flowPrefixed) || suffixMatches[0];
	}

	// 5. Slugified match against id, slugEn, slugEs, fullType, suffix
	if (querySlug) {
		const bySlugifiedFull = events.find(
			(event) =>
				slugifyEventKey(event.id) === querySlug ||
				slugifyEventKey(event.slugEn) === querySlug ||
				slugifyEventKey(event.slugEs) === querySlug ||
				slugifyEventKey(event.fullType) === querySlug
		);
		if (bySlugifiedFull) return bySlugifiedFull;

		const bySlugifiedSuffix = events.filter((event) => slugifyEventKey(event.suffix) === querySlug);
		if (bySlugifiedSuffix.length) {
			return bySlugifiedSuffix.find((event) => !event.flowPrefixed) || bySlugifiedSuffix[0];
		}
	}

	// 6. Strip common SmartEnroll/SmartAccess flow prefixes (onboarding_, login_, smartlink_)
	const prefixMatch = query.match(/^(onboarding|login|smartlink)[_.-](.+)$/);
	if (prefixMatch) {
		const stripped = prefixMatch[2];
		const strippedSlug = slugifyEventKey(stripped);
		const flowMatches = events.filter(
			(event) =>
				String(event.suffix || "").toLowerCase() === stripped ||
				String(event.fullType || "").toLowerCase() === stripped ||
				(strippedSlug &&
					(slugifyEventKey(event.suffix) === strippedSlug ||
						slugifyEventKey(event.fullType) === strippedSlug ||
						slugifyEventKey(event.id) === strippedSlug))
		);
		if (flowMatches.length) {
			return flowMatches.find((event) => event.flowPrefixed) || flowMatches[0];
		}
	}

	return null;
};

const findClosestWebhookEvents = (rawEventType, events, limit = 5) => {
	const query = String(rawEventType || "").trim().toLowerCase();
	const stripped = query.replace(/^(onboarding|login|smartlink)[_.-]/, "");
	const tokens = stripped.split(/[^a-z0-9]+/).filter(Boolean);

	const scored = events.map((event) => {
		const fullType = String(event.fullType || "").toLowerCase();
		const suffix = String(event.suffix || "").toLowerCase();
		const id = String(event.id || "").toLowerCase();
		const titleEn = String(event.title?.en || "").toLowerCase();
		const domain = String(event.domain || "").toLowerCase();
		const haystack = `${fullType} ${suffix} ${id} ${domain} ${titleEn}`;
		const eventTokens = new Set(`${fullType} ${suffix} ${id} ${domain}`.split(/[^a-z0-9]+/).filter(Boolean));

		let score = 0;
		if (query && (fullType.includes(query) || suffix.includes(query) || id.includes(query))) score += 35;
		if (stripped && stripped !== query && (suffix.includes(stripped) || fullType.includes(stripped))) score += 25;

		for (const token of tokens) {
			if (eventTokens.has(token)) {
				score += 14;
			} else if (haystack.includes(token)) {
				score += 6;
			}
		}

		const compareTo = stripped || query;
		if (compareTo) {
			const distFull = levenshteinDistance(compareTo, fullType);
			const distSuffix = levenshteinDistance(compareTo, suffix);
			const bestDist = Math.min(distFull, distSuffix);
			const maxLen = Math.max(compareTo.length, Math.min(fullType.length, suffix.length), 1);
			score += Math.max(0, 1 - bestDist / maxLen) * 25;
		}

		return { fullType: event.fullType, score };
	});

	scored.sort((a, b) => b.score - a.score || a.fullType.localeCompare(b.fullType));
	const unique = [];
	const seen = new Set();
	for (const item of scored) {
		if (seen.has(item.fullType)) continue;
		seen.add(item.fullType);
		unique.push(item.fullType);
		if (unique.length >= limit) break;
	}
	return unique;
};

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
	{
		name: "verifik_list_webhook_event_types",
		title: "List supported webhook event types",
		description:
			"Browse and search the canonical offline catalog of all Verifik webhook event types across Core Platform (core_v2), SmartAccess Auth (smart_access_v3), and Reports B2C (reports_b2c_v3), including summaries, subscription wildcards, and terminal/retention flags. Free, offline-instant, and does not call the Verifik API.",
		annotations: {
			...OFFLINE_READ_ONLY_ANNOTATIONS,
			title: "List supported webhook event types",
		},
		inputSchema: {
			type: "object",
			properties: {
				pipeline: {
					type: "string",
					enum: ["core_v2", "smart_access_v3", "reports_b2c_v3"],
					description: "Optional webhook pipeline filter ('core_v2', 'smart_access_v3', or 'reports_b2c_v3').",
				},
				domain: {
					type: "string",
					description:
						"Optional domain filter (e.g. 'smart_enroll_registration', 'smart_enroll_documents', 'document_liveness', 'biometrics', 'information_validation', 'smart_fleet', 'smart_reports', 'smart_sign', 'reports_b2c', 'smart_access', or friendly prefix 'smart_enroll' matching all smart_enroll* domains).",
				},
				terminalOnly: {
					type: "boolean",
					description: "When true, return only terminal lifecycle events.",
				},
				search: {
					type: "string",
					description:
						"Optional case-insensitive substring search across id, fullType, suffix, title, summary, and payload field paths.",
				},
				lang: {
					type: "string",
					enum: ["en", "es", "fr", "pt", "ko", "ja", "zh"],
					description: "Response & docs link language ('en', 'es', 'fr', 'pt', 'ko', 'ja', or 'zh', default 'en').",
				},
			},
			additionalProperties: false,
		},
	},
	{
		name: "verifik_describe_webhook_event",
		title: "Describe webhook event contract",
		description:
			"Inspect the complete machine-readable contract for any Verifik webhook event: trigger conditions, edge cases, HMAC-SHA256 signing & retry rules, sample HTTP headers, exact JSON payload, field-by-field schema, recommended handler actions, subscription patterns, and docs links. Accepts full type, unprefixed suffix, flow-prefixed name, or slug. Free, offline-instant, and does not call the Verifik API.",
		annotations: {
			...OFFLINE_READ_ONLY_ANNOTATIONS,
			title: "Describe webhook event contract",
		},
		inputSchema: {
			type: "object",
			properties: {
				eventType: {
					type: "string",
					description:
						"Webhook event identifier: full type (e.g. 'onboarding_document_liveness_failed', 'fleet_alert_soat_expired', 'auth.login.succeeded', 'order.completed'), unprefixed suffix (e.g. 'app_registration_completed', 'document_liveness_failed'), flow-prefixed name (e.g. 'login_app_registration_completed'), or catalog slug/id.",
				},
				lang: {
					type: "string",
					enum: ["en", "es", "fr", "pt", "ko", "ja", "zh"],
					description: "Response & docs link language ('en', 'es', 'fr', 'pt', 'ko', 'ja', or 'zh', default 'en').",
				},
			},
			required: ["eventType"],
			additionalProperties: false,
		},
	},
];

const WEBHOOK_TOOL_NAMES = new Set(WEBHOOK_TOOL_DEFINITIONS.map((tool) => tool.name));
const OFFLINE_WEBHOOK_TOOL_NAMES = new Set([
	"verifik_list_webhook_event_types",
	"verifik_describe_webhook_event",
]);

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

	if (toolName === "verifik_list_webhook_event_types") {
		const catalog = loadWebhookEventsCatalog();
		const allEvents = Array.isArray(catalog.events) ? catalog.events : [];
		const lang = normalizeLang(args.lang);
		const pipelineFilter = typeof args.pipeline === "string" ? args.pipeline.trim().toLowerCase() : "";
		const domainFilter =
			typeof args.domain === "string" ? args.domain.trim().toLowerCase().replace(/-/g, "_") : "";
		const terminalOnly = args.terminalOnly === true;
		const searchFilter = typeof args.search === "string" ? args.search.trim().toLowerCase() : "";

		const filtered = allEvents.filter((event) => {
			if (pipelineFilter && String(event.pipeline || "").toLowerCase() !== pipelineFilter) {
				return false;
			}
			if (domainFilter) {
				const eventDomain = String(event.domain || "").toLowerCase();
				if (eventDomain !== domainFilter && !eventDomain.startsWith(`${domainFilter}_`)) {
					return false;
				}
			}
			if (terminalOnly && event.isTerminal !== true) {
				return false;
			}
			if (searchFilter) {
				const fieldPaths = (event.fields || []).map((field) => String(field.path || "")).join(" ");
				const haystack = [
					event.id,
					event.fullType,
					event.suffix,
					event.title?.en,
					event.title?.es,
					event.summary?.en,
					event.summary?.es,
					fieldPaths,
				]
					.filter(Boolean)
					.join(" ")
					.toLowerCase();
				if (!haystack.includes(searchFilter)) {
					return false;
				}
			}
			return true;
		});

		const clipSummary = (text, maxLen) => {
			const str = String(text || "");
			if (!maxLen || str.length <= maxLen) return str;
			return `${str.slice(0, maxLen - 1).trimEnd()}…`;
		};
		const maxSummaryLen = filtered.length > 50 ? 80 : 0;

		const events = filtered.map((event) => {
			const { docsUrl } = buildEventDocUrls(event, lang);
			return {
				id: event.id,
				fullType: event.fullType,
				suffix: event.suffix,
				pipeline: event.pipeline,
				domain: event.domain,
				...(event.stepOrder != null ? { stepOrder: event.stepOrder } : {}),
				severity: event.severity,
				isTerminal: Boolean(event.isTerminal),
				triggersRetentionPurge: Boolean(event.triggersRetentionPurge),
				summary: clipSummary(pickLang(event.summary, lang), maxSummaryLen),
				subscriptionPatterns: event.subscriptionPatterns || [],
				docsUrl,
			};
		});

		return asScrubbedToolResponse({
			ok: true,
			count: events.length,
			totalCatalogEvents: allEvents.length,
			events,
		});
	}

	if (toolName === "verifik_describe_webhook_event") {
		const rawEventType = typeof args.eventType === "string" ? args.eventType.trim() : "";
		if (!rawEventType) {
			return domainErrorResponse("ValidationError", "eventType is required.");
		}
		const catalog = loadWebhookEventsCatalog();
		const allEvents = Array.isArray(catalog.events) ? catalog.events : [];
		const lang = normalizeLang(args.lang);
		const matched = resolveWebhookEvent(rawEventType, allEvents);

		if (!matched) {
			const suggestions = findClosestWebhookEvents(rawEventType, allEvents, 5);
			return asScrubbedToolResponse(
				{
					ok: false,
					error: {
						code: "not_found",
						message: `Webhook event type '${rawEventType}' was not found in the Verifik webhook catalog (${allEvents.length} events). Use verifik_list_webhook_event_types to browse or try one of the suggested event types.`,
					},
					suggestions,
				},
				true
			);
		}

		const { docsUrl, aiMirrorUrl } = buildEventDocUrls(matched, lang);
		const howDelivered = matched.howDelivered
			? {
					...matched.howDelivered,
					signing: pickLang(matched.howDelivered.signing, lang),
					retryPolicy: pickLang(matched.howDelivered.retryPolicy, lang),
				}
			: null;
		const fields = (matched.fields || []).map((field) => ({
			path: field.path,
			type: field.type,
			required: Boolean(field.required),
			description: pickLang(field.description, lang),
		}));

		return asScrubbedToolResponse({
			ok: true,
			event: {
				id: matched.id,
				fullType: matched.fullType,
				suffix: matched.suffix,
				flowPrefixed: Boolean(matched.flowPrefixed),
				pipeline: matched.pipeline,
				domain: matched.domain,
				stepOrder: matched.stepOrder ?? null,
				severity: matched.severity,
				isTerminal: Boolean(matched.isTerminal),
				triggersRetentionPurge: Boolean(matched.triggersRetentionPurge),
				title: pickLang(matched.title, lang),
				summary: pickLang(matched.summary, lang),
				whyAndWhen: pickLang(matched.whyAndWhen, lang) || [],
				edgeCases: pickLang(matched.edgeCases, lang) || [],
				howDelivered,
				subscriptionPatterns: matched.subscriptionPatterns || [],
				lifecycle: matched.lifecycle || { preceding: [], next: [] },
				sampleHeaders: matched.sampleHeaders || {},
				samplePayload: matched.samplePayload || {},
				fields,
				recommendedActions: pickLang(matched.recommendedActions, lang) || [],
				testSampleType: matched.testSampleType ?? null,
				docsUrl,
				aiMirrorUrl,
			},
		});
	}

	return domainErrorResponse("NotFound", `Unknown webhook tool: ${toolName}`);
};

module.exports = {
	WEBHOOK_TOOL_DEFINITIONS,
	WEBHOOK_TOOL_NAMES,
	OFFLINE_WEBHOOK_TOOL_NAMES,
	loadWebhookEventsCatalog,
	getVisibleWebhookTools,
	handleWebhookToolCall,
};
