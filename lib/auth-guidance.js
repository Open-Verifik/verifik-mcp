"use strict";

const TOKEN_SETTINGS_URL = "https://ai.verifik.co";
const DOCS_URL = "https://docs.verifik.co";

const tokenSetupSteps = () =>
	[
		"Create a token:",
		"1. Open Smart-Agent at https://ai.verifik.co",
		"2. Go to Settings → API Tokens",
		"3. Create a token and copy it",
		"Set VERIFIK_API_TOKEN to that value in your MCP client configuration, then restart the server.",
		`Documentation: ${DOCS_URL}`,
	].join("\n");

/**
 * @param {{ status?: number }} [details]
 */
const buildAuthFailureMessage = (details = {}) => {
	const status = Number(details.status) || 0;
	const lead =
		status > 0
			? `Verifik rejected the API token (HTTP ${status}). Live lookups are disabled until you replace it.`
			: "VERIFIK_API_TOKEN is not set. Live lookups are disabled until you set it.";

	return [
		lead,
		"",
		tokenSetupSteps(),
		"Tools listed right now come from the bundled catalog snapshot. They are not limited to this account until a valid token loads the live catalog.",
	].join("\n");
};

/**
 * @param {{ status?: number }} [details]
 */
const buildAuthLogMessage = (details = {}) => {
	const status = Number(details.status) || 0;
	if (status > 0) {
		return `Catalog request returned HTTP ${status}. The API token was rejected. Starting with the bundled catalog snapshot. Create a token in Smart-Agent → Settings → API Tokens (${TOKEN_SETTINGS_URL}).`;
	}

	return `VERIFIK_API_TOKEN is not set. Starting with the bundled catalog snapshot. Create a token in Smart-Agent → Settings → API Tokens (${TOKEN_SETTINGS_URL}).`;
};

const GET_STARTED_TOOL_NAME = "verifik_get_started";

const GET_STARTED_TOOL = {
	name: GET_STARTED_TOOL_NAME,
	title: "Get started with Verifik",
	description:
		"Explain how to set VERIFIK_API_TOKEN so Verifik lookups can run. Free. Call this when the token is missing or was rejected. Does not charge credits.",
	inputSchema: {
		type: "object",
		properties: {},
		additionalProperties: false,
	},
	annotations: {
		title: "Get started with Verifik",
		readOnlyHint: true,
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: false,
	},
};

/**
 * @param {{ status?: number }} [details]
 */
const buildGetStartedPayload = (details = {}) => {
	const message = buildAuthFailureMessage(details);
	return {
		ok: false,
		degraded: true,
		error: {
			code: "AuthError",
			message,
			retryable: false,
		},
		tokenSettingsUrl: TOKEN_SETTINGS_URL,
		docsUrl: DOCS_URL,
	};
};

module.exports = {
	TOKEN_SETTINGS_URL,
	DOCS_URL,
	GET_STARTED_TOOL_NAME,
	GET_STARTED_TOOL,
	tokenSetupSteps,
	buildAuthFailureMessage,
	buildAuthLogMessage,
	buildGetStartedPayload,
};
