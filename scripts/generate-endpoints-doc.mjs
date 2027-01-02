#!/usr/bin/env node
/**
 * Generate docs/endpoints.md from data/catalog-snapshot.json plus built-in
 * curated, platform domain, and Reports B2C toolsets.
 *
 * Run:
 *   node scripts/generate-endpoints-doc.mjs
 *   node scripts/generate-endpoints-doc.mjs --check
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const require = createRequire(import.meta.url);

const { normalizeToolName } = require("../lib/tool-naming");
const { buildToolRegistry, hasUnsupportedDependencies } = require("../lib/tool-schema");
const { resolveFeatureRequest } = require("../lib/proxy");
const { scrubConfidentialText } = require("../lib/confidentiality");
const { META_TOOL_DEFINITIONS } = require("../lib/meta-tools");
const { WORKBENCH_TOOL_DEFINITIONS } = require("../lib/workbench-app");
const { CURATED_TOOL_DEFINITIONS } = require("../lib/curated-tools");
const { SMARTENROLL_TOOL_DEFINITIONS } = require("../lib/smartenroll-tools");
const { SMARTSCAN_TOOL_DEFINITIONS } = require("../lib/smartscan-tools");
const { WEBHOOK_TOOL_DEFINITIONS } = require("../lib/webhook-tools");
const { FLEET_PLANS_TOOL_DEFINITIONS } = require("../lib/fleet-plans-tools");
const { SMARTSIGN_TOOL_DEFINITIONS } = require("../lib/smartsign-tools");
const { COURT_MONITORING_TOOL_DEFINITIONS } = require("../lib/court-monitoring-tools");
const { REPORTS_TOOL_DEFINITIONS, REPORTS_APP_TOOL_DEFINITIONS } = require("../lib/reports-tools");

const snapshot = JSON.parse(readFileSync(join(root, "data/catalog-snapshot.json"), "utf8"));

const features = snapshot.features.filter((f) => !f.legacy && f.url);
const registry = buildToolRegistry(features);

const slugify = (country) =>
	String(country)
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");

const formatPrice = (price) => {
	if (price == null || price === "") return "—";
	const num = Number(price);
	return Number.isFinite(num) ? `$${num.toFixed(2)}` : String(price);
};

const formatMethodPath = (feature) => {
	const resolved = resolveFeatureRequest(feature);
	const method = String(resolved.method || feature.method || "GET").toUpperCase();
	const rawPath = String(resolved.url || feature.url || "").replace(/^\/+/, "");
	return `\`${method}\` \`${rawPath}\``;
};

const cleanCell = (text) => scrubConfidentialText(String(text || "")).replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

const renderBuiltinTable = (heading, definitions) => {
	const section = [
		`### ${heading} (${definitions.length})`,
		"",
		"| Tool | Access | Description |",
		"| --- | --- | --- |",
	];
	for (const tool of definitions) {
		const access = tool.annotations?.readOnlyHint
			? "Read-only"
			: tool.annotations?.destructiveHint
				? "Destructive (`confirm: true`)"
				: "Write";
		section.push(`| \`${tool.name}\` | ${access} | ${cleanCell(tool.description || tool.title || tool.name)} |`);
	}
	section.push("");
	return section;
};

const byCountry = new Map();
for (const feature of features) {
	const country = feature.country || "unknown";
	if (!byCountry.has(country)) byCountry.set(country, []);
	byCountry.get(country).push(feature);
}

const sortedCountries = [...byCountry.keys()].sort((a, b) => {
	if (a === "world") return 1;
	if (b === "world") return -1;
	return a.localeCompare(b);
});

const builtinCount =
	META_TOOL_DEFINITIONS.length +
	WORKBENCH_TOOL_DEFINITIONS.length +
	CURATED_TOOL_DEFINITIONS.length +
	SMARTENROLL_TOOL_DEFINITIONS.length +
	SMARTSCAN_TOOL_DEFINITIONS.length +
	WEBHOOK_TOOL_DEFINITIONS.length +
	FLEET_PLANS_TOOL_DEFINITIONS.length +
	SMARTSIGN_TOOL_DEFINITIONS.length +
	COURT_MONITORING_TOOL_DEFINITIONS.length +
	REPORTS_TOOL_DEFINITIONS.length +
	REPORTS_APP_TOOL_DEFINITIONS.length;

const lines = [
	"# Verifik MCP tool & endpoint catalog",
	"",
	`Generated from built-in toolsets (${builtinCount} tools) and \`data/catalog-snapshot.json\` (${features.length} non-legacy AppFeature endpoints).`,
	"Regenerate with:",
	"",
	"```bash",
	"node scripts/generate-endpoints-doc.mjs",
	"```",
	"",
	"Prices in the AppFeature catalog tables are per successful API call (USD credits). All descriptions are scrubbed to refer generically to official sources.",
	"",
	"## Built-in Platform & Curated Toolsets {#built-in-toolsets}",
	"",
	...renderBuiltinTable("Server Meta Tools", META_TOOL_DEFINITIONS),
	...renderBuiltinTable("Curated Verification & Workbench Tools", [
		...WORKBENCH_TOOL_DEFINITIONS,
		...CURATED_TOOL_DEFINITIONS,
	]),
	...renderBuiltinTable("SmartEnroll & HumanID Tools", SMARTENROLL_TOOL_DEFINITIONS),
	...renderBuiltinTable("SmartScan & Document Liveness Tools", SMARTSCAN_TOOL_DEFINITIONS),
	...renderBuiltinTable("Core Webhooks & Delivery Logs Tools", WEBHOOK_TOOL_DEFINITIONS),
	...renderBuiltinTable("Unified Subscription Plans & SmartFleet Tools", FLEET_PLANS_TOOL_DEFINITIONS),
	...renderBuiltinTable("HumanAuthn Sign Tools", SMARTSIGN_TOOL_DEFINITIONS),
	...renderBuiltinTable("Court-Case Monitoring Tools", COURT_MONITORING_TOOL_DEFINITIONS),
	...renderBuiltinTable("Vehicle Reports B2C Tools (Model-Facing)", REPORTS_TOOL_DEFINITIONS),
	...renderBuiltinTable("Vehicle Reports B2C Tools (App-Only UI Helpers)", REPORTS_APP_TOOL_DEFINITIONS),
	"## AppFeature Verification Catalog {#catalog}",
	"",
];

for (const country of sortedCountries) {
	const countryFeatures = byCountry.get(country);
	const anchor = slugify(country);
	const displayName = country === "world" ? "Worldwide" : country;

	lines.push(`## ${displayName} {#${anchor}}`);
	lines.push("");
	lines.push(`**${countryFeatures.length}** endpoints.`);
	lines.push("");

	const byCategory = new Map();
	for (const feature of countryFeatures) {
		const category = feature.baseCategory || "other";
		if (!byCategory.has(category)) byCategory.set(category, []);
		byCategory.get(category).push(feature);
	}

	const sortedCategories = [...byCategory.keys()].sort();

	for (const category of sortedCategories) {
		const categoryFeatures = byCategory.get(category).sort((a, b) =>
			String(a.name).localeCompare(String(b.name))
		);

		lines.push(`### ${category.replace(/_/g, " ")}`);
		lines.push("");
		lines.push("| Tool | Description | Method & path | Price |");
		lines.push("| --- | --- | --- | --- |");

		for (const feature of categoryFeatures) {
			const toolName = registry.featureCodeToToolName.get(feature.code) || normalizeToolName(feature.code);
			const supported = !hasUnsupportedDependencies(feature);
			const toolCell = supported ? `\`${toolName}\`` : `~~${toolName}~~ *(binary upload — not exposed via MCP)*`;
			const description = cleanCell(feature.name || feature.code);
			lines.push(`| ${toolCell} | ${description} | ${formatMethodPath(feature)} | ${formatPrice(feature.price)} |`);
		}

		lines.push("");
	}
}

const outputPath = join(root, "docs/endpoints.md");
const rendered = `${lines.join("\n")}\n`;

if (process.argv.includes("--check")) {
	const existing = readFileSync(outputPath, "utf8");
	if (existing !== rendered) {
		console.error("docs/endpoints.md is out of date. Run: node scripts/generate-endpoints-doc.mjs");
		process.exit(1);
	}
	console.log(`OK: ${outputPath} is up to date (${builtinCount} built-in tools + ${features.length} catalog endpoints)`);
	process.exit(0);
}

writeFileSync(outputPath, rendered);
console.log(
	`Wrote ${outputPath} (${builtinCount} built-in tools + ${features.length} catalog endpoints across ${sortedCountries.length} countries)`
);
