"use strict";

const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const {
	CallToolRequestSchema,
	GetPromptRequestSchema,
	ListPromptsRequestSchema,
	ListResourcesRequestSchema,
	ListToolsRequestSchema,
	ReadResourceRequestSchema,
} = require("@modelcontextprotocol/sdk/types.js");

const { version: packageVersion } = require("../package.json");
const { credentialsFor } = require("./request-context");
const { DEFAULT_MAX_RESULT_CHARS, limitToolResult } = require("./result-limit");
const {
	invokeFeature,
	formatProxyResult,
	formatValidationError,
	formatInvalidParameterError,
} = require("./proxy");
const { supportsImageInput } = require("./image-fields");
const {
	LIST_CATALOG_TOOL,
	GET_FEATURE_TOOL,
	META_TOOL_DEFINITIONS,
	META_TOOL_NAMES,
	handleListCatalog,
	handleGetFeature,
} = require("./meta-tools");
const { buildInputSchema, isDestructiveMethod, isReadOnlyMethod } = require("./tool-schema");
const { validateToolArgs } = require("./validate-args");
const { formatToolError, classifyThrownToolError } = require("./tool-error");
const { buildServerInstructions } = require("./server-instructions");
const {
	GET_STARTED_TOOL_NAME,
	GET_STARTED_TOOL,
	buildGetStartedPayload,
} = require("./auth-guidance");
const { loadIntegrationPrompt, PROMPT_NAME } = require("./integration-prompt");
const {
	REPORTS_UI_RESOURCE_URI,
	REPORTS_UI_MIME_TYPE,
	REPORTS_UI_META,
	REPORTS_TOOL_NAMES,
	loadReportsAppHtml,
	getVisibleReportsTools,
	handleReportsToolCall,
} = require("./reports-tools");
const {
	CURATED_TOOL_NAMES,
	getVisibleCuratedTools,
	handleCuratedToolCall,
} = require("./curated-tools");
const {
	WORKBENCH_UI_RESOURCE_URI,
	WORKBENCH_UI_MIME_TYPE,
	WORKBENCH_UI_META,
	WORKBENCH_TOOL_NAMES,
	loadWorkbenchAppHtml,
	getVisibleWorkbenchTools,
	handleWorkbenchToolCall,
} = require("./workbench-app");
const {
	SMARTENROLL_TOOL_NAMES,
	getVisibleSmartEnrollTools,
	handleSmartEnrollToolCall,
} = require("./smartenroll-tools");
const {
	SMARTSCAN_TOOL_NAMES,
	getVisibleSmartScanTools,
	handleSmartScanToolCall,
} = require("./smartscan-tools");
const {
	WEBHOOK_TOOL_NAMES,
	OFFLINE_WEBHOOK_TOOL_NAMES,
	getVisibleWebhookTools,
	handleWebhookToolCall,
} = require("./webhook-tools");
const {
	FLEET_PLANS_TOOL_NAMES,
	getVisibleFleetPlansTools,
	handleFleetPlansToolCall,
} = require("./fleet-plans-tools");
const {
	SMARTSIGN_TOOL_NAMES,
	getVisibleSmartSignTools,
	handleSmartSignToolCall,
} = require("./smartsign-tools");
const {
	COURT_MONITORING_TOOL_NAMES,
	getVisibleCourtMonitoringTools,
	handleCourtMonitoringToolCall,
} = require("./court-monitoring-tools");

const {
	RUN_CHECK_TOOL,
	getLiteTools,
	handleLiteListCatalog,
	handleLiteGetFeature,
	resolveLiteRun,
	buildLiteInstructions,
} = require("./lite-mode");

const AUTH_EXEMPT_CURATED_TOOLS = new Set(["verifik_account_status", "verifik_list_services"]);

const SERVER_NAME = "verifik";
const SERVER_VERSION = packageVersion;

/**
 * The lite server: three tools, no prompts or resources. Every check still goes
 * through runFeature, so guards, validation and charging match the full server.
 * @param {Parameters<typeof buildServer>[0]} context
 * @param {number} maxResultChars
 */
const buildLiteServer = ({ config, catalogCache }, maxResultChars) => {
	const server = new Server(
		{ name: SERVER_NAME, version: SERVER_VERSION },
		{ capabilities: { tools: {} }, instructions: buildLiteInstructions(catalogCache, config) }
	);

	server.setRequestHandler(ListToolsRequestSchema, async () => ({
		tools: getLiteTools(config).map((tool) => ({
			...tool,
			_meta: { "anthropic/maxResultSizeChars": maxResultChars },
		})),
	}));

	const callTool = async (toolName, args, requestConfig) => {
		if (toolName === LIST_CATALOG_TOOL) {
			return structuredResult(await handleLiteListCatalog(catalogCache, args, requestConfig));
		}
		if (toolName === GET_FEATURE_TOOL) {
			return structuredResult(await handleLiteGetFeature(catalogCache, args));
		}
		if (toolName === RUN_CHECK_TOOL) {
			const { feature, input } = await resolveLiteRun(catalogCache, args);
			return runFeature(feature, feature.code, input, requestConfig);
		}
		return toolErrorResult(
			"NotFound",
			`Unknown tool: ${toolName}. This address has ${LIST_CATALOG_TOOL}, ${GET_FEATURE_TOOL} and ${RUN_CHECK_TOOL}.`
		);
	};

	server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
		const requestConfig = credentialsFor(config, extra);
		let result;
		try {
			result = await callTool(request.params.name, request.params.arguments || {}, requestConfig);
		} catch (error) {
			const classified = classifyThrownToolError(error);
			result = toolErrorResult(classified.code, classified.message, { retryable: classified.retryable });
		}
		return limitToolResult(result, requestConfig.token, maxResultChars);
	});

	return server;
};

/**
 * Register the shared tool and prompt handlers. Stdio and HTTP both use this.
 * Credentials come from the MCP request auth info, then the config captured
 * for this server (the stdio env token). They do not come from a process-wide
 * singleton read inside the handlers.
 *
 * @param {{
 *   config: import("./types").McpConfig,
 *   catalogCache: import("./catalog").CatalogCache,
 *   log?: (message: string) => void,
 *   listChanged?: boolean,
 *   maxResultChars?: number,
 *   lite?: boolean,
 * }} context
 */
const buildServer = (context) => {
	const { config, catalogCache } = context;
	const log = context.log || (() => {});
	const listChanged = context.listChanged !== false;
	const maxResultChars =
		Number.isFinite(context.maxResultChars) && context.maxResultChars > 0
			? context.maxResultChars
			: DEFAULT_MAX_RESULT_CHARS;
	if (context.lite) return buildLiteServer(context, maxResultChars);

	const integrationPrompt = loadIntegrationPrompt();

	const server = new Server(
		{
			name: SERVER_NAME,
			version: SERVER_VERSION,
		},
		{
			capabilities: {
				tools: listChanged ? { listChanged: true } : {},
				prompts: {},
				resources: {},
			},
			instructions: buildServerInstructions(catalogCache, config),
		}
	);

	if (listChanged) {
		catalogCache.onToolsChanged(() => {
			server.sendToolListChanged().catch((error) => {
				log(`tools/list_changed notification failed: ${error instanceof Error ? error.message : String(error)}`);
			});
		});
	}

	const finish = (result, extra) => limitToolResult(result, credentialsFor(config, extra).token, maxResultChars);

	server.setRequestHandler(ListPromptsRequestSchema, async () => ({
		prompts: [
			{
				name: PROMPT_NAME,
				title: "Integrate Verifik",
				description: `Copyable instructions for adding Verifik to an existing app. Version ${integrationPrompt.version}. sha256 ${integrationPrompt.sha256}.`,
			},
		],
	}));

	server.setRequestHandler(GetPromptRequestSchema, async (request) => {
		if (request.params.name !== PROMPT_NAME) {
			const error = new Error(`Unknown prompt: ${request.params.name}`);
			error.toolErrorCode = "NotFound";
			throw error;
		}

		return {
			description: `Integrate Verifik (version ${integrationPrompt.version})`,
			messages: [
				{
					role: "user",
					content: {
						type: "text",
						text: integrationPrompt.body,
					},
				},
			],
		};
	});

	server.setRequestHandler(ListResourcesRequestSchema, async () => ({
		resources: [
			{
				uri: REPORTS_UI_RESOURCE_URI,
				name: "Verifik Vehicle Report",
				title: "Verifik Vehicle Report",
				description:
					"Interactive MCP App view for Verifik Colombian vehicle reports (diagnostic score, verdict cards, blocks, audit trail, PDF/share actions).",
				mimeType: REPORTS_UI_MIME_TYPE,
				_meta: REPORTS_UI_META,
			},
			{
				uri: WORKBENCH_UI_RESOURCE_URI,
				name: "Verifik Workbench",
				title: "Verifik Workbench",
				description:
					"Interactive MCP App Workbench for Verifik account status, document liveness, adverse media screening, compliance briefs, and SmartReport summaries.",
				mimeType: WORKBENCH_UI_MIME_TYPE,
				_meta: WORKBENCH_UI_META,
			},
		],
	}));

	server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
		const uri = request.params?.uri;
		if (uri === REPORTS_UI_RESOURCE_URI) {
			return {
				contents: [
					{
						uri: REPORTS_UI_RESOURCE_URI,
						mimeType: REPORTS_UI_MIME_TYPE,
						text: loadReportsAppHtml(),
						_meta: REPORTS_UI_META,
					},
				],
			};
		}
		if (uri === WORKBENCH_UI_RESOURCE_URI) {
			return {
				contents: [
					{
						uri: WORKBENCH_UI_RESOURCE_URI,
						mimeType: WORKBENCH_UI_MIME_TYPE,
						text: loadWorkbenchAppHtml(),
						_meta: WORKBENCH_UI_META,
					},
				],
			};
		}
		const error = new Error(`Unknown resource: ${uri}`);
		error.toolErrorCode = "NotFound";
		throw error;
	});

	server.setRequestHandler(ListToolsRequestSchema, async () => {
		const state = catalogCache.getStateForList
			? await catalogCache.getStateForList()
			: await catalogCache.getState();
		const reportsTools = getVisibleReportsTools(config);
		const curatedTools = getVisibleCuratedTools(config);
		const workbenchTools = getVisibleWorkbenchTools(config);
		const smartEnrollTools = getVisibleSmartEnrollTools(config);
		const smartScanTools = getVisibleSmartScanTools(config);
		const webhookTools = getVisibleWebhookTools(config);
		const fleetPlansTools = getVisibleFleetPlansTools(config);
		const smartSignTools = getVisibleSmartSignTools(config);
		const courtMonitoringTools = getVisibleCourtMonitoringTools(config);
		const tools = [
			...META_TOOL_DEFINITIONS,
			...workbenchTools,
			...curatedTools,
			...smartEnrollTools,
			...smartScanTools,
			...webhookTools,
			...fleetPlansTools,
			...smartSignTools,
			...courtMonitoringTools,
			...reportsTools,
			...(state?.tools || []),
		];
		if (catalogCache.isAuthDegraded()) tools.unshift(GET_STARTED_TOOL);
		const visible = config.readOnly ? tools.filter((tool) => tool.annotations?.readOnlyHint === true) : tools;
		return {
			tools: visible.map((tool) => ({
				...tool,
				_meta: {
					...(tool._meta || {}),
					"anthropic/maxResultSizeChars": maxResultChars,
				},
			})),
		};
	});

	server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
		const toolName = request.params.name;
		const args = request.params.arguments || {};
		const requestConfig = credentialsFor(config, extra);

		try {
			if (toolName === GET_STARTED_TOOL_NAME) {
				if (!catalogCache.isAuthDegraded()) {
					return finish(
						structuredResult({
							ok: true,
							degraded: false,
							message:
								"VERIFIK_API_TOKEN is set and the server can call Verifik. Use verifik_list_catalog to choose a check.",
						}),
						extra
					);
				}

				return finish(structuredResult(buildGetStartedPayload({ status: catalogCache.degraded?.status })), extra);
			}

			if (toolName === "verifik_list_catalog") {
				const payload = await handleListCatalog(catalogCache, args);
				return finish(structuredResult({ ...payload, source: catalogCache.state?.source || "live" }), extra);
			}

			if (toolName === "verifik_get_feature") {
				const payload = await handleGetFeature(catalogCache, args);
				return finish(structuredResult(payload), extra);
			}

			if (WORKBENCH_TOOL_NAMES.has(toolName)) {
				const allowedByFilters = getVisibleWorkbenchTools({ ...requestConfig, readOnly: false }).some(
					(tool) => tool.name === toolName
				);
				if (!allowedByFilters) {
					return finish(
						toolErrorResult(
							"NotFound",
							`Unknown tool: ${toolName}. Call verifik_list_catalog to see registered tools.`
						),
						extra
					);
				}
				const workbenchResult = await handleWorkbenchToolCall(toolName, args, catalogCache, requestConfig);
				return finish(workbenchResult, extra);
			}

			if (CURATED_TOOL_NAMES.has(toolName)) {
				const allowedByFilters = getVisibleCuratedTools({ ...requestConfig, readOnly: false }).some(
					(tool) => tool.name === toolName
				);
				if (!allowedByFilters) {
					return finish(
						toolErrorResult(
							"NotFound",
							`Unknown tool: ${toolName}. Call verifik_list_catalog to see registered tools.`
						),
						extra
					);
				}
				if (catalogCache.isAuthDegraded() && !AUTH_EXEMPT_CURATED_TOOLS.has(toolName)) {
					return finish(toolErrorResult("AuthError", catalogCache.degraded.message), extra);
				}
				const curatedResult = await handleCuratedToolCall(toolName, args, catalogCache, requestConfig);
				return finish(curatedResult, extra);
			}

			if (SMARTENROLL_TOOL_NAMES.has(toolName)) {
				const allowedByFilters = getVisibleSmartEnrollTools({ ...requestConfig, readOnly: false }).some(
					(tool) => tool.name === toolName
				);
				if (!allowedByFilters) {
					return finish(
						toolErrorResult(
							"NotFound",
							`Unknown tool: ${toolName}. Call verifik_list_catalog to see registered tools.`
						),
						extra
					);
				}
				if (catalogCache.isAuthDegraded()) {
					return finish(toolErrorResult("AuthError", catalogCache.degraded.message), extra);
				}
				const result = await handleSmartEnrollToolCall(toolName, args, requestConfig);
				return finish(result, extra);
			}

			if (SMARTSCAN_TOOL_NAMES.has(toolName)) {
				const allowedByFilters = getVisibleSmartScanTools({ ...requestConfig, readOnly: false }).some(
					(tool) => tool.name === toolName
				);
				if (!allowedByFilters) {
					return finish(
						toolErrorResult(
							"NotFound",
							`Unknown tool: ${toolName}. Call verifik_list_catalog to see registered tools.`
						),
						extra
					);
				}
				if (catalogCache.isAuthDegraded()) {
					return finish(toolErrorResult("AuthError", catalogCache.degraded.message), extra);
				}
				const result = await handleSmartScanToolCall(toolName, args, requestConfig);
				return finish(result, extra);
			}

			if (WEBHOOK_TOOL_NAMES.has(toolName)) {
				const allowedByFilters = getVisibleWebhookTools({ ...requestConfig, readOnly: false }).some(
					(tool) => tool.name === toolName
				);
				if (!allowedByFilters) {
					return finish(
						toolErrorResult(
							"NotFound",
							`Unknown tool: ${toolName}. Call verifik_list_catalog to see registered tools.`
						),
						extra
					);
				}
				if (catalogCache.isAuthDegraded() && !OFFLINE_WEBHOOK_TOOL_NAMES.has(toolName)) {
					return finish(toolErrorResult("AuthError", catalogCache.degraded.message), extra);
				}
				const result = await handleWebhookToolCall(toolName, args, requestConfig);
				return finish(result, extra);
			}

			if (FLEET_PLANS_TOOL_NAMES.has(toolName)) {
				const allowedByFilters = getVisibleFleetPlansTools({ ...requestConfig, readOnly: false }).some(
					(tool) => tool.name === toolName
				);
				if (!allowedByFilters) {
					return finish(
						toolErrorResult(
							"NotFound",
							`Unknown tool: ${toolName}. Call verifik_list_catalog to see registered tools.`
						),
						extra
					);
				}
				if (catalogCache.isAuthDegraded()) {
					return finish(toolErrorResult("AuthError", catalogCache.degraded.message), extra);
				}
				const result = await handleFleetPlansToolCall(toolName, args, requestConfig);
				return finish(result, extra);
			}

			if (COURT_MONITORING_TOOL_NAMES.has(toolName)) {
				const allowedByFilters = getVisibleCourtMonitoringTools({ ...requestConfig, readOnly: false }).some(
					(tool) => tool.name === toolName
				);
				if (!allowedByFilters) {
					return finish(
						toolErrorResult(
							"NotFound",
							`Unknown tool: ${toolName}. Call verifik_list_catalog to see registered tools.`
						),
						extra
					);
				}
				if (catalogCache.isAuthDegraded()) {
					return finish(toolErrorResult("AuthError", catalogCache.degraded.message), extra);
				}
				const result = await handleCourtMonitoringToolCall(toolName, args, requestConfig);
				return finish(result, extra);
			}

			if (SMARTSIGN_TOOL_NAMES.has(toolName)) {
				const allowedByFilters = getVisibleSmartSignTools({ ...requestConfig, readOnly: false }).some(
					(tool) => tool.name === toolName
				);
				if (!allowedByFilters) {
					return finish(
						toolErrorResult(
							"NotFound",
							`Unknown tool: ${toolName}. Call verifik_list_catalog to see registered tools.`
						),
						extra
					);
				}
				if (catalogCache.isAuthDegraded()) {
					return finish(toolErrorResult("AuthError", catalogCache.degraded.message), extra);
				}
				const result = await handleSmartSignToolCall(toolName, args, requestConfig);
				return finish(result, extra);
			}

			if (REPORTS_TOOL_NAMES.has(toolName)) {
				const allowedByFilters = getVisibleReportsTools({ ...requestConfig, readOnly: false }).some(
					(tool) => tool.name === toolName
				);
				if (!allowedByFilters) {
					return finish(
						toolErrorResult(
							"NotFound",
							`Unknown tool: ${toolName}. Call verifik_list_catalog to see registered tools.`
						),
						extra
					);
				}
				const reportResult = await handleReportsToolCall(toolName, args, requestConfig, maxResultChars);
				return finish(reportResult, extra);
			}

			if (catalogCache.isAuthDegraded() && !META_TOOL_NAMES.has(toolName)) {
				return finish(toolErrorResult("AuthError", catalogCache.degraded.message), extra);
			}

			const feature = catalogCache.resolveFeatureByToolName(toolName);

			if (!feature) {
				return finish(
					toolErrorResult(
						"NotFound",
						`Unknown tool: ${toolName}. Call verifik_list_catalog to see registered tools.`
					),
					extra
				);
			}

			return finish(await runFeature(feature, toolName, args, requestConfig), extra);
		} catch (error) {
			const classified = classifyThrownToolError(error);
			return finish(toolErrorResult(classified.code, classified.message, { retryable: classified.retryable }), extra);
		}
	});

	return server;
};

/**
 * Run one catalog feature: read-only and confirm guards, local validation,
 * then the charged request with the caller's own token.
 * @param {import("./types").AppFeature} feature
 * @param {string} label tool name or check code to show in errors
 * @param {Record<string, unknown>} args
 * @param {import("./types").McpConfig} requestConfig
 */
const runFeature = async (feature, label, args, requestConfig) => {
	if (requestConfig.readOnly && !isReadOnlyMethod(feature.method)) {
		return toolErrorResult(
			"ReadOnlyMode",
			`VERIFIK_MCP_READ_ONLY is enabled, so ${label} was not called. It is not a read-only tool.`
		);
	}

	if (isDestructiveMethod(feature.method) && args.confirm !== true) {
		return toolErrorResult(
			"ValidationError",
			`${label} is destructive. Call it again with confirm set to true. Nothing was sent to Verifik.`
		);
	}

	const inputSchema = buildInputSchema(feature);
	const validationError = validateToolArgs(args, feature, inputSchema);

	if (validationError) {
		const formatError =
			supportsImageInput(feature.code) || feature.code === "document-liveness"
				? formatInvalidParameterError
				: formatValidationError;
		const formatted = formatError(validationError);
		return {
			content: [{ type: "text", text: formatted.text }],
			structuredContent: formatted.structuredContent,
			isError: true,
		};
	}

	const requestArgs = { ...args };
	delete requestArgs.confirm;
	const proxyResult = await invokeFeature(feature, requestArgs, requestConfig);
	const formatted = formatProxyResult(proxyResult, { feature, requestArgs });

	return {
		content: [{ type: "text", text: formatted.text }],
		structuredContent: formatted.structuredContent,
		isError: !proxyResult.ok,
	};
};

/**
 * @param {unknown} payload
 */
const structuredResult = (payload) => {
	const text = JSON.stringify(payload, null, 2);
	return {
		content: [{ type: "text", text }],
		structuredContent: payload,
	};
};

/**
 * @param {string} code
 * @param {string} message
 * @param {{ retryable?: boolean }} [options]
 */
const toolErrorResult = (code, message, options) => {
	const formatted = formatToolError(code, message, options);
	return {
		content: [{ type: "text", text: formatted.text }],
		structuredContent: formatted.structuredContent,
		isError: true,
	};
};

module.exports = {
	SERVER_NAME,
	SERVER_VERSION,
	buildServer,
};
