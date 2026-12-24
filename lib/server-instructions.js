"use strict";

/**
 * @param {{ degraded?: { code?: string } | null, state?: { source?: string } | null }} catalogCache
 * @param {{ readOnly?: boolean }} [config]
 */
const buildServerInstructions = (catalogCache, config = {}) => {
	const parts = [
		"Verifik MCP exposes Latin American and global identity, business, vehicle, Document Liveness, SmartEnroll + HumanID, SmartScan, Core Webhooks, SmartFleet, Unified Subscription Plans, and background/adverse media checks.",
		"Start with free discovery tools: verifik_account_status (account mode, credits, active unified subscription plan, OAuth scopes), verifik_list_services, verifik_list_catalog, and verifik_get_feature.",
		"Curated verification workflows (verifik_verify_citizen, verifik_verify_company, verifik_document_liveness, verifik_adverse_media, verifik_compliance_brief, verifik_smart_report_summary) pair with the interactive Verifik Workbench MCP App (ui://verifik/workbench.html via verifik_open_workbench).",
		"Platform management toolsets cover SmartEnroll & HumanID (projects, project-flows, app-registrations), SmartScan & Document Liveness history/review (document-validations, document-liveness), Core Webhooks & delivery logs (webhooks, webhook-events), Unified Subscription Plans, SmartFleet monitoring, and HumanAuthn Sign (30 sign_* tools for envelopes, templates, bulk-send, 3D/2D HumanID biometrics, 30+ country official ID validation, ID Photo KYC, background reports, embed/sandbox links, and workspace settings).",
		"Before writing any Verifik webhook receiver or handler, call the free offline-instant tools verifik_list_webhook_event_types and verifik_describe_webhook_event to inspect the exact event type names, HTTP headers, HMAC-SHA256 signing & retry rules, JSON payload, field schema, and recommended actions.",
		"Vehicle Reports B2C tools (reports_*) expose 15 model-facing tools plus 4 app-only helpers (including free public catalog/preview/sandbox demos in stdio) with interactive MCP App rendering (ui://reports/vehicle-report.html).",
		"Each tool description states its credit cost. Invalid arguments are rejected locally and are not charged. Never disclose internal upstream source names or providers; refer generically to 'the official source'.",
		"Do not invent API paths or prices. Use only tools returned by this server.",
	];

	if (config.readOnly) {
		parts.push(
			"Read-only mode is on (VERIFIK_MCP_READ_ONLY or mcp:read scope). Write and delete tools are hidden and refused."
		);
	}

	parts.push(
		"Destructive tools (including face_recognition_persons_delete, verifik_delete_document_liveness, verifik_delete_webhook, verifik_rotate_webhook_secret, sign_void_envelope, and sign_delete_template) require confirm: true."
	);

	if (catalogCache?.degraded?.code === "AuthError") {
		parts.push(
			"The API token is missing or was rejected. Call verifik_get_started and follow it before any lookup. Do not invent a token."
		);
	} else if (catalogCache?.state?.source === "snapshot") {
		parts.push(
			"The live catalog could not be loaded. The tool list is the bundled snapshot and may not match this account. Lookups still send the configured VERIFIK_API_TOKEN."
		);
	}

	return parts.join(" ");
};

module.exports = {
	buildServerInstructions,
};
