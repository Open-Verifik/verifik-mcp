"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { version: packageVersion } = require("../package.json");
const { loadSnapshotCatalogState } = require("./catalog");
const { formatPrice } = require("./description");
const { isDestructiveMethod } = require("./tool-schema");
const { META_TOOL_DEFINITIONS } = require("./meta-tools");
const { GET_STARTED_TOOL } = require("./auth-guidance");
const {
	REPORTS_TOOL_DEFINITIONS,
	REPORTS_APP_TOOL_DEFINITIONS,
	REPORTS_PUBLIC_TOOL_NAMES,
	REPORTS_UI_RESOURCE_URI,
} = require("./reports-tools");
const { CURATED_TOOL_DEFINITIONS } = require("./curated-tools");
const { WORKBENCH_TOOL_DEFINITIONS, WORKBENCH_UI_RESOURCE_URI } = require("./workbench-app");
const { SMARTENROLL_TOOL_DEFINITIONS } = require("./smartenroll-tools");
const { SMARTSCAN_TOOL_DEFINITIONS } = require("./smartscan-tools");
const { WEBHOOK_TOOL_DEFINITIONS } = require("./webhook-tools");
const { FLEET_PLANS_TOOL_DEFINITIONS } = require("./fleet-plans-tools");
const { SMARTSIGN_TOOL_DEFINITIONS } = require("./smartsign-tools");
const { COURT_MONITORING_TOOL_DEFINITIONS } = require("./court-monitoring-tools");

const SERVER_URL = "https://mcp.verifik.co/mcp";
const TOKEN_PLACEHOLDER = "YOUR_VERIFIK_TOKEN";
const DOCS_URL = "https://docs.verifik.co";
const DASHBOARD_URL = "https://app.verifik.co";
const TOKEN_URL = "https://ai.verifik.co";
const COVERAGE_URL = "https://verifik.co/en/coverage/";
const HOME_URL = "https://verifik.co";
const HEALTH_URL = "https://mcp.verifik.co/healthz";

const LANDING_CSP = [
	"default-src 'none'",
	"base-uri 'none'",
	"form-action 'none'",
	"frame-ancestors 'none'",
	"img-src 'self' data:",
	"style-src 'unsafe-inline' https://fonts.googleapis.com",
	"font-src https://fonts.gstatic.com",
	"script-src 'unsafe-inline'",
	"connect-src 'none'",
	"object-src 'none'",
	"worker-src 'none'",
].join("; ");

const CATEGORY_ORDER = [
	"identity",
	"business",
	"transit",
	"background_check",
	"judicial",
	"faceVerification",
	"AntiSpoofing",
	"Search",
	"verification",
	"OCR",
	"certificates",
	"health",
	"voting",
	"finance",
	"military",
	"payments",
	"email",
	"messaging",
	"look_ups",
];

const CATEGORY_LABELS = {
	identity: "Identity",
	business: "Business",
	transit: "Vehicles and transit",
	background_check: "Watchlists and background",
	judicial: "Judicial",
	faceVerification: "Biometrics",
	AntiSpoofing: "Liveness",
	Search: "Face search",
	verification: "Document liveness",
	OCR: "Document OCR",
	certificates: "Certificates",
	health: "Health",
	voting: "Voting",
	finance: "Finance",
	military: "Military",
	payments: "Payments",
	email: "Email",
	messaging: "Messaging",
	look_ups: "Lookups",
};

const PUBLIC_CATALOG_CONFIG = {
	apiBase: "https://api.verifik.co",
	token: "",
	tokenMissing: true,
	readOnly: false,
	smartCheckOnly: false,
	countryFilter: [],
	baseCategoryFilter: [],
	codeAllowlist: [],
	catalogRefreshMs: 0,
	requestTimeoutMs: 90_000,
	catalogTimeoutMs: 15_000,
};

const BRAND_DIR = path.join(__dirname, "brand");

const wordmarkSvg = () => {
	const raw = fs.readFileSync(path.join(BRAND_DIR, "verifik-wordmark.svg"), "utf8").trim();
	return raw
		.replace(/\s(?:width|height)="[^"]*"/g, "")
		.replace("<svg ", '<svg class="wordmark" aria-hidden="true" focusable="false" ');
};

const FAVICON_SVG = fs.readFileSync(path.join(BRAND_DIR, "favicon.svg"), "utf8");

/**
 * @param {unknown} value
 */
const escapeHtml = (value) =>
	String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");

/**
 * @param {unknown} value
 */
const oneLine = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

/**
 * @param {string} id
 * @param {string} text
 */
const codeBlock = (id, text) =>
	`<pre class="code" id="${id}" tabindex="0">${escapeHtml(text)}</pre>`;

/**
 * @param {string} target
 * @param {string} [label]
 * @param {string} [variant]
 */
const copyButton = (target, label = "Copy", variant = "btn-secondary") =>
	`<button type="button" class="btn ${variant}" data-copy-target="${target}" data-label="${escapeHtml(label)}">${escapeHtml(label)}</button>`;

const prettyJson = (value) => JSON.stringify(value, null, 2);

const cursorServerConfig = {
	url: SERVER_URL,
	headers: {
		Authorization: `Bearer ${TOKEN_PLACEHOLDER}`,
	},
};

const cursorDeeplink = `cursor://anysphere.cursor-deeplink/mcp/install?name=verifik&config=${Buffer.from(
	JSON.stringify(cursorServerConfig)
).toString("base64url")}`;

const cursorJson = prettyJson({
	mcpServers: {
		verifik: cursorServerConfig,
	},
});

const vscodeJson = prettyJson({
	inputs: [
		{
			type: "promptString",
			id: "verifik-token",
			description: "Verifik API token",
			password: true,
		},
	],
	servers: {
		verifik: {
			type: "http",
			url: SERVER_URL,
			headers: {
				Authorization: "Bearer ${input:verifik-token}",
			},
		},
	},
});

const vscodeInstall = `vscode:mcp/install?${encodeURIComponent(
	JSON.stringify({
		name: "verifik",
		type: "http",
		url: SERVER_URL,
		headers: {
			Authorization: "Bearer ${input:verifik-token}",
		},
	})
)}`;

const claudeCommand = `claude mcp add --transport http verifik ${SERVER_URL} --header "Authorization: Bearer ${TOKEN_PLACEHOLDER}"`;

const claudeRemoteJson = prettyJson({
	mcpServers: {
		verifik: {
			url: SERVER_URL,
			headers: {
				Authorization: `Bearer ${TOKEN_PLACEHOLDER}`,
			},
		},
	},
});

const claudeDesktopJson = prettyJson({
	mcpServers: {
		verifik: {
			command: "npx",
			args: ["-y", "@verifik/mcp"],
			env: {
				VERIFIK_API_TOKEN: TOKEN_PLACEHOLDER,
			},
		},
	},
});

const codexCommand = `codex mcp add verifik --url ${SERVER_URL} --bearer-token-env-var VERIFIK_API_TOKEN`;

const genericJson = cursorJson;

const curlCommand = [
	`curl -sS ${SERVER_URL} \\`,
	`  -H "Authorization: Bearer ${TOKEN_PLACEHOLDER}" \\`,
	`  -H "Content-Type: application/json" \\`,
	`  -H "Accept: application/json, text/event-stream" \\`,
	`  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"0"}}}'`,
].join("\n");

const bearerLine = `Authorization: Bearer ${TOKEN_PLACEHOLDER}`;
const apiKeyLine = `x-api-key: ${TOKEN_PLACEHOLDER}`;

/**
 * @param {string | undefined} iso
 */
const formatSnapshotDate = (iso) => {
	if (!iso) return "";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "";
	return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(date);
};

const loadPublicCatalog = () => {
	const state = loadSnapshotCatalogState(PUBLIC_CATALOG_CONFIG);
	/** @type {Map<string, object[]>} */
	const buckets = new Map();

	for (const [toolName, feature] of state.registry.toolNameToFeature) {
		const key = feature.baseCategory || "other";
		if (!buckets.has(key)) buckets.set(key, []);
		const price = formatPrice(feature.smartCheckPrice ?? feature.price);
		buckets.get(key).push({
			name: toolName,
			title: oneLine(feature.name || toolName),
			country: oneLine(feature.country || ""),
			method: oneLine(feature.method || "GET").toUpperCase(),
			price,
			destructive: isDestructiveMethod(feature.method),
		});
	}

	const keys = [...buckets.keys()].sort((left, right) => {
		const leftRank = CATEGORY_ORDER.indexOf(left);
		const rightRank = CATEGORY_ORDER.indexOf(right);
		const leftOrder = leftRank === -1 ? 999 : leftRank;
		const rightOrder = rightRank === -1 ? 999 : rightRank;
		if (leftOrder !== rightOrder) return leftOrder - rightOrder;
		return left.localeCompare(right);
	});

	return {
		total: state.tools.length,
		generatedAt: formatSnapshotDate(state.snapshotGeneratedAt),
		groups: keys.map((key) => ({
			key,
			label: CATEGORY_LABELS[key] || key.replace(/_/g, " "),
			tools: buckets.get(key).sort((left, right) => left.name.localeCompare(right.name)),
		})),
	};
};

/**
 * @param {string} label
 * @param {{ name: string, title?: string, description?: string, country?: string, method?: string, price?: string | null, destructive?: boolean, tag?: string }[]} tools
 */
const renderToolGroup = (label, tools) => {
	const rows = tools
		.map((tool) => {
			const bits = [tool.country, tool.method, tool.price != null ? `${tool.price} credits` : ""]
				.filter(Boolean)
				.join(" · ");
			const haystack = oneLine(
				`${tool.name} ${tool.title || ""} ${tool.description || ""} ${tool.country || ""} ${tool.method || ""} ${label}`
			).toLowerCase();
			const tag = tool.destructive ? "Needs confirm" : tool.tag || "";
			return `<li class="tool" data-tool="${escapeHtml(haystack)}">
				<div class="tool-line">
					<code class="tool-name" translate="no">${escapeHtml(tool.name)}</code>
					${tag ? `<span class="tag${tool.destructive ? " tag-confirm" : ""}">${escapeHtml(tag)}</span>` : ""}
				</div>
				${bits ? `<p class="tool-meta">${escapeHtml(bits)}</p>` : ""}
				${tool.title ? `<p class="tool-title">${escapeHtml(tool.title)}</p>` : ""}
				${tool.description ? `<p class="tool-desc">${escapeHtml(oneLine(tool.description))}</p>` : ""}
			</li>`;
		})
		.join("");

	return `<section class="group" data-tool-group>
		<h3>${escapeHtml(label)} <span>${tools.length}</span></h3>
		<ul class="tool-list">${rows}</ul>
	</section>`;
};

const renderServerTools = () => {
	const tools = [
		...META_TOOL_DEFINITIONS.map((tool) => ({
			name: tool.name,
			title: tool.title || "",
			description: tool.description,
			tag: "Free",
		})),
		{
			name: GET_STARTED_TOOL.name,
			title: GET_STARTED_TOOL.title || "",
			description: `${GET_STARTED_TOOL.description} Registered only when the token is missing or was rejected.`,
			tag: "Conditional",
		},
	];
	return renderToolGroup("Server", tools);
};

const REPORTS_TOOL_METHODS = {
	reports_list_products: "GET",
	reports_list_packs: "GET",
	reports_preview_plate: "POST + GET",
	reports_get_sandbox_report: "GET",
	reports_generate_vehicle_report: "POST",
	reports_get_order: "GET",
	reports_list_orders: "GET",
	reports_export_pdf_url: "POST",
	reports_create_share_link: "POST",
	reports_list_vouchers: "GET",
	reports_list_webhooks: "GET",
};

const renderDomainToolGroup = (label, definitions) => {
	const tools = definitions.map((tool) => ({
		name: tool.name,
		title: tool.title || tool.name,
		description: tool.description || "",
		country: "world",
		method:
			tool.annotations?.openWorldHint === false
				? "LOCAL"
				: tool.annotations?.readOnlyHint
					? "GET"
					: tool.annotations?.destructiveHint
						? "DELETE"
						: "POST/PUT",
		destructive: tool.annotations?.destructiveHint === true,
		tag: label.toLowerCase(),
	}));
	return renderToolGroup(label, tools);
};

const renderPlatformTools = () =>
	[
		renderDomainToolGroup("Curated & Workbench", [...WORKBENCH_TOOL_DEFINITIONS, ...CURATED_TOOL_DEFINITIONS]),
		renderDomainToolGroup("SmartEnroll & HumanID", SMARTENROLL_TOOL_DEFINITIONS),
		renderDomainToolGroup("SmartScan & Document Liveness", SMARTSCAN_TOOL_DEFINITIONS),
		renderDomainToolGroup("Core Webhooks", WEBHOOK_TOOL_DEFINITIONS),
		renderDomainToolGroup("Unified Plans & SmartFleet", FLEET_PLANS_TOOL_DEFINITIONS),
		renderDomainToolGroup("HumanAuthn Sign", SMARTSIGN_TOOL_DEFINITIONS),
		renderDomainToolGroup("Court-Case Monitoring", COURT_MONITORING_TOOL_DEFINITIONS),
	].join("");

const renderReportsTools = () => {
	const tools = REPORTS_TOOL_DEFINITIONS.map((tool) => {
		const isPublic = REPORTS_PUBLIC_TOOL_NAMES.has(tool.name);
		const hasUi = Boolean(tool._meta?.ui?.resourceUri);
		const tag = hasUi ? (isPublic ? "Public · MCP App" : "Auth · MCP App") : isPublic ? "Public" : "Auth";
		return {
			name: tool.name,
			title: tool.title || "",
			description: tool.description,
			country: "Colombia",
			method: REPORTS_TOOL_METHODS[tool.name] || "GET",
			tag,
		};
	});
	return renderToolGroup("Vehicle Reports (B2C)", tools);
};

const renderCatalog = () => {
	const catalog = loadPublicCatalog();
	const groups = catalog.groups.map((group) => renderToolGroup(group.label, group.tools)).join("");
	const when = catalog.generatedAt ? ` Snapshot dated ${catalog.generatedAt} UTC.` : "";
	return {
		total: catalog.total,
		when,
		groups,
	};
};

const navLinks = (className) => `<nav class="${className}" aria-label="${className === "nav-links" ? "Primary" : "Mobile"}">
	<a href="#clients">Clients</a>
	<a href="#auth">Auth</a>
	<a href="#tools">Tools</a>
	<a href="${DOCS_URL}" rel="noopener noreferrer">Docs</a>
	<a href="${COVERAGE_URL}" rel="noopener noreferrer">Coverage</a>
</nav>`;

const PAGE_STYLE = `
:root {
	--bg: #050505;
	--ink: #f4f5f7;
	--muted: #c8c8d2;
	--faint: #a3a3b0;
	--line: rgba(255, 255, 255, 0.1);
	--glass: rgba(255, 255, 255, 0.03);
	--cobalt: #2642FF;
	--cyan: #00FFE0;
	--ok: #4ade80;
	--mono: "JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
	--sans: "Outfit", "Segoe UI", sans-serif;
	color-scheme: dark;
}
*, *::before, *::after { box-sizing: border-box; }
html { overflow-x: clip; }
body {
	margin: 0;
	min-height: 100%;
	background: var(--bg);
	color: var(--ink);
	font-family: var(--sans);
	font-weight: 400;
	font-size: 16px;
	line-height: 1.5;
	text-rendering: optimizeLegibility;
	-webkit-font-smoothing: antialiased;
}
body::selection, *::selection { background: rgba(38, 66, 255, 0.55); color: #fff; }
:focus { outline: none; }
:focus-visible { outline: 2px solid var(--cyan); outline-offset: 3px; }
[hidden] { display: none !important; }
a { color: inherit; }
button, summary { font: inherit; }
.skip {
	position: absolute;
	left: 16px;
	top: -48px;
	z-index: 30;
	padding: 8px 14px;
	border-radius: 99px;
	background: #fff;
	color: #000;
	text-decoration: none;
}
.skip:focus { top: 12px; }
.visually-hidden {
	position: absolute;
	width: 1px;
	height: 1px;
	padding: 0;
	margin: -1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
	border: 0;
}
.glow {
	position: absolute;
	inset: 0 0 auto;
	height: 760px;
	overflow: hidden;
	pointer-events: none;
	z-index: 0;
}
.glow span {
	position: absolute;
	border-radius: 50%;
	filter: blur(8px);
}
.glow .cobalt {
	width: 640px;
	height: 420px;
	left: -80px;
	top: -40px;
	background: radial-gradient(ellipse at center, rgba(38, 66, 255, 0.34), transparent 68%);
}
.glow .cyan {
	width: 480px;
	height: 320px;
	right: -60px;
	top: 80px;
	background: radial-gradient(ellipse at center, rgba(0, 255, 224, 0.12), transparent 70%);
}
@keyframes pulse {
	0%, 100% { opacity: 1; transform: scale(1); }
	50% { opacity: 0.45; transform: scale(0.82); }
}
.nav {
	position: fixed;
	inset: 0 0 auto;
	z-index: 20;
	height: 64px;
	background: rgba(5, 5, 5, 0.6);
	backdrop-filter: blur(16px);
	-webkit-backdrop-filter: blur(16px);
	border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.nav-inner, .wrap { width: min(1120px, calc(100% - 48px)); margin: 0 auto; }
.nav-inner {
	height: 64px;
	display: flex;
	align-items: center;
	gap: 18px;
}
.brand {
	display: inline-flex;
	align-items: center;
	gap: 10px;
	text-decoration: none;
	color: #fff;
	min-width: 0;
}
.wordmark { height: 26px; width: auto; display: block; }
.badge {
	display: inline-flex;
	align-items: center;
	height: 22px;
	padding: 0 8px;
	border-radius: 99px;
	border: 1px solid rgba(255, 255, 255, 0.16);
	background: rgba(255, 255, 255, 0.06);
	font-family: var(--mono);
	font-size: 11px;
	font-weight: 500;
	letter-spacing: 0.14em;
	color: #fff;
}
.nav-links { display: flex; align-items: center; gap: 20px; margin-left: auto; }
.nav-links a, .nav-drawer-panel a {
	color: #d5d5de;
	text-decoration: none;
	font-size: 0.95rem;
	font-weight: 400;
}
.nav-links a:hover, .nav-drawer-panel a:hover { color: #fff; }
.nav-end { display: flex; align-items: center; gap: 10px; margin-left: 16px; }
.nav-links + .nav-end { margin-left: 0; }
.status-pill {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	margin: 0;
	height: 28px;
	padding: 0 12px 0 10px;
	border-radius: 99px;
	background: rgba(74, 222, 128, 0.1);
	color: var(--ok);
	font-family: var(--mono);
	font-size: 12px;
	font-weight: 500;
	letter-spacing: 0;
	white-space: nowrap;
}
.status-pill .dot {
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background: var(--ok);
	flex: none;
}
.hero-pill { height: 32px; margin-bottom: 18px; }
.nav-drawer { display: none; position: relative; }
.nav-drawer summary {
	list-style: none;
	width: 40px;
	height: 40px;
	display: grid;
	place-items: center;
	border-radius: 10px;
	border: 1px solid rgba(255, 255, 255, 0.14);
	color: #fff;
	cursor: pointer;
}
.nav-drawer summary::-webkit-details-marker { display: none; }
.nav-drawer-panel {
	position: fixed;
	left: 0;
	right: 0;
	top: 64px;
	width: auto;
	padding: 8px 16px 12px;
	border-radius: 0;
	background: #0b0b0d;
	border: 0;
	border-bottom: 1px solid rgba(255, 255, 255, 0.1);
	display: grid;
	z-index: 30;
}
.nav-drawer-panel a { padding: 10px 12px; border-radius: 8px; }
.nav-drawer-panel a:hover { background: rgba(255, 255, 255, 0.05); }
main { position: relative; z-index: 1; }
.hero { padding: 104px 0 8px; }
.hero h1 {
	margin: 0;
	max-width: min(11.2em, 100%);
	font-size: clamp(2rem, 4.6vw, 4.35rem);
	font-weight: 700;
	line-height: 0.98;
	letter-spacing: -0.03em;
	text-wrap: balance;
	color: #fff;
}
@supports ((-webkit-background-clip: text) or (background-clip: text)) {
	.hero h1 {
		background: linear-gradient(180deg, #ffffff 0%, #71717a 100%);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
	}
}
.lede {
	margin: 18px 0 0;
	max-width: 66ch;
	color: var(--muted);
	font-size: 1.0625rem;
	font-weight: 400;
	line-height: 1.55;
	text-wrap: pretty;
}
.url-frame {
	margin-top: 28px;
	padding: 1px;
	border-radius: 16px;
	background: linear-gradient(100deg, rgba(38, 66, 255, 0.95), rgba(0, 255, 224, 0.7));
	box-shadow: 0 22px 50px rgba(0, 0, 0, 0.45);
}
.url-bar {
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
	padding: 8px 8px 8px 16px;
	border-radius: 15px;
	background: rgba(8, 8, 10, 0.94);
}
.url-label {
	flex: none;
	font-family: var(--mono);
	font-size: 11px;
	letter-spacing: 0.14em;
	text-transform: uppercase;
	color: var(--faint);
}
.url-value {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-family: var(--mono);
	font-size: 14px;
	color: #fff;
}
.stat-strip {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	margin-top: 12px;
	border: 1px solid var(--line);
	border-radius: 16px;
	background: var(--glass);
	backdrop-filter: blur(16px);
	-webkit-backdrop-filter: blur(16px);
	overflow: hidden;
}
.stat {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
	padding: 16px 18px 15px;
	text-decoration: none;
	border-right: 1px solid rgba(255, 255, 255, 0.08);
	color: inherit;
}
.stat:last-child { border-right: 0; }
.stat:hover, .stat:focus-visible { background: rgba(255, 255, 255, 0.04); }
.stat b {
	font-size: 1.35rem;
	font-weight: 600;
	letter-spacing: -0.03em;
	font-variant-numeric: tabular-nums;
}
.stat-protocol { justify-content: center; }
.stat-protocol b { font-size: 1.12rem; letter-spacing: -0.03em; line-height: 1.15; }
.stat span { color: var(--muted); font-size: 0.84rem; }
.section { padding-top: 72px; }
.section h2 {
	margin: 0;
	font-size: clamp(1.7rem, 2.5vw, 2.2rem);
	font-weight: 600;
	letter-spacing: -0.03em;
	line-height: 1.1;
	text-wrap: balance;
}
.section-lead {
	margin: 12px 0 0;
	max-width: 68ch;
	color: var(--muted);
	font-size: 1.02rem;
	line-height: 1.55;
}
.client-grid, .auth-grid {
	display: grid;
	grid-template-columns: 1fr;
	gap: 14px;
	margin-top: 22px;
}
.panel, .group, .auth-card {
	min-width: 0;
	background: var(--glass);
	border: 1px solid rgba(255, 255, 255, 0.1);
	border-radius: 16px;
	backdrop-filter: blur(16px);
	-webkit-backdrop-filter: blur(16px);
}
.panel, .auth-card { padding: 16px; }
.panel-head, .tool-line, .spec {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
}
.panel h3, .auth-card h3 {
	margin: 0;
	font-size: 1.05rem;
	font-weight: 600;
	letter-spacing: -0.02em;
}
.panel-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
.panel-note, .auth-card p { margin: 10px 0 0; color: var(--muted); font-size: 0.92rem; line-height: 1.5; }
.endpoint {
	margin: 12px 0 0;
	font-family: var(--mono);
	font-size: 13px;
	color: #fff;
	overflow-wrap: anywhere;
}
.code {
	margin: 12px 0 0;
	padding: 12px 14px;
	border-radius: 12px;
	background: rgba(0, 0, 0, 0.45);
	border: 1px solid rgba(255, 255, 255, 0.06);
	font-family: var(--mono);
	font-size: 12.5px;
	line-height: 1.55;
	color: #ececf4;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	max-width: 100%;
}
.fold { margin-top: 12px; }
.fold > summary {
	list-style: none;
	cursor: pointer;
	width: fit-content;
}
.fold > summary::-webkit-details-marker { display: none; }
.btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	height: 36px;
	padding: 0 16px;
	border-radius: 99px;
	border: 1px solid transparent;
	text-decoration: none;
	cursor: pointer;
	font-weight: 500;
	font-size: 0.92rem;
	line-height: 1;
	white-space: nowrap;
}
.btn-primary { background: #fff; color: #000; }
.btn-primary:hover { background: #f4f5ff; }
.btn-cobalt { background: var(--cobalt); color: #fff; }
.btn-cobalt:hover { background: #3a54ff; }
.btn-secondary { background: transparent; color: #fff; border-color: rgba(255, 255, 255, 0.2); }
.btn-secondary:hover { border-color: rgba(255, 255, 255, 0.45); background: rgba(255, 255, 255, 0.04); }
.btn.is-copied { background: rgba(74, 222, 128, 0.16); color: var(--ok); border-color: transparent; }
.btn.is-failed { color: #fecaca; border-color: rgba(254, 202, 202, 0.5); background: transparent; }
.btn:active { transform: translateY(1px); }
.spec {
	margin-top: 12px;
	padding: 10px 10px 10px 14px;
	border-radius: 12px;
	background: rgba(0, 0, 0, 0.35);
	border: 1px solid rgba(255, 255, 255, 0.06);
}
.spec code {
	font-family: var(--mono);
	font-size: 12.5px;
	overflow-wrap: anywhere;
}
.flags { margin: 18px 0 0; display: grid; gap: 12px; }
.flags div {
	padding-top: 12px;
	border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.flags dt { font-weight: 600; font-size: 0.92rem; }
.flags dd { margin: 4px 0 0; color: var(--muted); font-size: 0.92rem; }
.flags code, .section-lead code, .panel-note code, .auth-card code {
	font-family: var(--mono);
	font-size: 0.86em;
	color: #fff;
}
.link-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.tool-search { position: sticky; top: 76px; z-index: 6; margin-top: 20px; }
.tool-search input {
	width: 100%;
	height: 46px;
	border-radius: 12px;
	border: 1px solid rgba(255, 255, 255, 0.14);
	background: rgba(5, 5, 5, 0.82);
	backdrop-filter: blur(16px);
	-webkit-backdrop-filter: blur(16px);
	color: #fff;
	font-family: var(--mono);
	font-size: 13px;
	padding: 0 14px;
}
.tool-search input::placeholder { color: #b7b7c4; }
.registry { display: grid; gap: 14px; margin-top: 16px; }
.group { overflow: hidden; }
.group h3 {
	display: flex;
	justify-content: space-between;
	align-items: baseline;
	gap: 12px;
	margin: 0;
	padding: 14px 16px;
	border-bottom: 1px solid rgba(255, 255, 255, 0.08);
	font-size: 1rem;
	font-weight: 600;
	letter-spacing: -0.02em;
}
.group h3 span {
	font-family: var(--mono);
	font-size: 12px;
	font-weight: 500;
	color: var(--faint);
}
.tool-list { list-style: none; margin: 0; padding: 0; }
.tool { padding: 12px 16px 13px; border-top: 1px solid rgba(255, 255, 255, 0.06); }
.tool:first-child { border-top: 0; }
.tool-name { font-family: var(--mono); font-size: 13px; color: #fff; overflow-wrap: anywhere; }
.tool-meta, .tool-title, .tool-desc { margin: 4px 0 0; color: var(--muted); font-size: 0.9rem; line-height: 1.45; }
.tool-meta { font-family: var(--mono); font-size: 11.5px; color: var(--faint); }
.tag {
	display: inline-flex;
	align-items: center;
	height: 20px;
	padding: 0 8px;
	border-radius: 99px;
	border: 1px solid rgba(255, 255, 255, 0.16);
	color: #e7e7ef;
	font-family: var(--mono);
	font-size: 10px;
	letter-spacing: 0.08em;
	text-transform: uppercase;
	flex: none;
}
.tag-confirm { border-color: rgba(0, 255, 224, 0.45); color: var(--cyan); }
.empty {
	margin: 14px 0 0;
	padding: 18px;
	border-radius: 14px;
	border: 1px solid var(--line);
	color: var(--muted);
}
.footer {
	margin-top: 80px;
	border-top: 1px solid rgba(255, 255, 255, 0.08);
	padding: 28px 0 40px;
}
.footer-inner {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 20px 28px;
	flex-wrap: wrap;
}
.footer-links { display: flex; flex-wrap: wrap; gap: 8px 18px; }
.footer-links a { color: #d5d5de; text-decoration: none; font-size: 0.95rem; }
.footer-links a:hover { color: #fff; }
.footer-meta { width: 100%; margin: 0; color: var(--faint); font-size: 0.85rem; }
html { scrollbar-color: rgba(255, 255, 255, 0.22) #050505; }
@media (min-width: 900px) {
	.client-grid { grid-template-columns: 1fr 1fr; }
	.auth-grid { grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr); align-items: start; }
}
@media (max-width: 720px) {
	.nav-links { display: none; }
	.nav-drawer { display: block; }
	.nav-end { margin-left: auto; }
}
@media (max-width: 720px) {
	.nav-inner, .wrap { width: min(1120px, calc(100% - 32px)); }
	.stat-strip { grid-template-columns: 1fr 1fr; }
	.stat:nth-child(1), .stat:nth-child(2) { border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
	.stat:nth-child(2) { border-right: 0; }
	.stat:nth-child(4) { border-right: 0; }
	.url-label { display: none; }
	.wordmark { height: 22px; }
	.hero { padding-top: 92px; }
	.section { padding-top: 56px; }
}
@media (prefers-reduced-motion: no-preference) {
	html { scroll-behavior: smooth; }
	.status-pill .dot { animation: pulse 2.2s ease-out infinite; }
}
`;

const PAGE_SCRIPT = `
(function () {
	var announce = document.getElementById("copy-status");
	var timers = new WeakMap();
	var report = function (button, ok) {
		var label = button.getAttribute("data-label") || "Copy";
		window.clearTimeout(timers.get(button));
		button.classList.toggle("is-copied", ok);
		button.classList.toggle("is-failed", !ok);
		button.textContent = ok ? "Copied!" : "Copy failed";
		if (announce) announce.textContent = ok ? "Copied" : "Copy failed";
		timers.set(button, window.setTimeout(function () {
			button.textContent = label;
			button.classList.remove("is-copied");
			button.classList.remove("is-failed");
			if (announce) announce.textContent = "";
		}, 1600));
	};
	var legacyCopy = function (text) {
		var previous = document.activeElement;
		var field = document.createElement("textarea");
		field.value = text;
		field.setAttribute("readonly", "");
		field.style.position = "fixed";
		field.style.opacity = "0";
		document.body.appendChild(field);
		field.focus();
		field.select();
		var ok = false;
		try { ok = document.execCommand("copy"); } catch (error) { ok = false; }
		field.remove();
		if (previous && previous.focus) previous.focus();
		return ok;
	};
	document.addEventListener("click", function (event) {
		var button = event.target.closest("[data-copy-target]");
		if (!button) return;
		var source = document.getElementById(button.getAttribute("data-copy-target"));
		if (!source) return;
		var text = (source.innerText || source.textContent || "").trim();
		if (!text) {
			report(button, false);
			return;
		}
		var finish = function (ok) { report(button, ok); };
		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(text).then(function () { finish(true); }).catch(function () {
				finish(legacyCopy(text));
			});
			return;
		}
		finish(legacyCopy(text));
	});
	document.querySelectorAll(".nav-drawer a").forEach(function (link) {
		link.addEventListener("click", function () {
			var drawer = link.closest("details");
			if (drawer) drawer.open = false;
		});
	});
	var search = document.getElementById("tool-search");
	if (!search) return;
	var rows = Array.prototype.slice.call(document.querySelectorAll("[data-tool]"));
	var groups = Array.prototype.slice.call(document.querySelectorAll("[data-tool-group]"));
	var empty = document.getElementById("tool-empty");
	var filterTools = function () {
		var query = search.value.trim().toLowerCase();
		var shown = 0;
		rows.forEach(function (row) {
			var match = !query || (row.getAttribute("data-tool") || "").indexOf(query) !== -1;
			row.hidden = !match;
			if (match) shown += 1;
		});
		groups.forEach(function (group) {
			group.hidden = !group.querySelector("[data-tool]:not([hidden])");
		});
		if (empty) empty.hidden = shown !== 0;
	};
	search.addEventListener("input", filterTools);
})();
`;

/**
 * @param {{ version?: string }} [options]
 */
const buildLandingPage = (options = {}) => {
	const version = options.version || packageVersion;
	const mark = wordmarkSvg();
	const catalog = renderCatalog();
	const serverTools = renderServerTools();
	const platformTools = renderPlatformTools();
	const reportsTools = renderReportsTools();

	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Verifik MCP</title>
<meta name="description" content="Verifik's MCP server lets AI agents verify identities, businesses, documents, biometrics, and watchlists against official registries across 409 APIs in 51 countries.">
<meta name="theme-color" content="#050505">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&amp;family=Outfit:wght@300;400;500;600;700&amp;display=swap" rel="stylesheet">
<style>${PAGE_STYLE}</style>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<div class="glow" aria-hidden="true"><span class="cobalt"></span><span class="cyan"></span></div>
<header class="nav">
	<div class="nav-inner">
		<a class="brand" href="${HOME_URL}" rel="noopener noreferrer" aria-label="Verifik">
			${mark}
			<span class="badge">MCP</span>
		</a>
		${navLinks("nav-links")}
		<div class="nav-end">
			<p class="status-pill" title="Live server"><span class="dot" aria-hidden="true"></span><span>v${escapeHtml(version)}</span></p>
			<details class="nav-drawer">
				<summary aria-label="Open menu">
					<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><path d="M3 5h12M3 9h12M3 13h12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
				</summary>
				<div class="nav-drawer-panel">
					<a href="#clients">Clients</a>
					<a href="#auth">Auth</a>
					<a href="#tools">Tools</a>
					<a href="${DOCS_URL}" rel="noopener noreferrer">Docs</a>
					<a href="${COVERAGE_URL}" rel="noopener noreferrer">Coverage</a>
				</div>
			</details>
		</div>
	</div>
</header>
<main id="content">
	<section class="hero">
		<div class="wrap">
			<p class="status-pill hero-pill"><span class="dot" aria-hidden="true"></span>MCP Server v${escapeHtml(version)} · Streamable HTTP</p>
			<h1>Connect your AI agent to Verifik</h1>
			<p class="lede">Verifik's MCP server lets AI agents verify identities, businesses, documents, biometrics, and watchlists against official registries across 409 APIs in 51 countries.</p>
			<div class="url-frame">
				<div class="url-bar">
					<label class="url-label" for="server-url">Server</label>
					<code class="url-value" id="server-url">${SERVER_URL}</code>
					${copyButton("server-url", "Copy URL", "btn-primary")}
				</div>
			</div>
			<div class="stat-strip">
				<a class="stat" href="#tools"><b>409</b><span>APIs</span></a>
				<a class="stat" href="${COVERAGE_URL}" rel="noopener noreferrer"><b>51</b><span>Countries</span></a>
				<a class="stat" href="${HOME_URL}" rel="noopener noreferrer"><b>15M+</b><span>Validations</span></a>
				<a class="stat stat-protocol" href="#auth"><b>Streamable HTTP</b></a>
			</div>
		</div>
	</section>
	<section class="section" id="clients">
		<div class="wrap">
			<h2>Add it to your client</h2>
			<p class="section-lead">Point the client at <code>${SERVER_URL}</code>. Authenticate via OAuth 2.1 PKCE browser sign-in (with Dynamic Client Registration) or send your Verifik API token per request via <code>Authorization: Bearer</code> or <code>x-api-key</code>. This process does not read <code>VERIFIK_API_TOKEN</code> from its own environment.</p>
			<div class="client-grid">
				<article class="panel">
					<div class="panel-head">
						<h3>Cursor</h3>
						<div class="panel-actions">
							<a class="btn btn-primary" href="${escapeHtml(cursorDeeplink)}">Add to Cursor</a>
						</div>
					</div>
					<p class="endpoint" translate="no">${SERVER_URL}</p>
					<p class="panel-note">Installs the hosted server in Cursor. Replace <code>${TOKEN_PLACEHOLDER}</code> in the header after it opens.</p>
					<details class="fold">
						<summary class="btn btn-secondary">JSON</summary>
						${codeBlock("cursor-json", cursorJson)}
						<div class="link-row">${copyButton("cursor-json", "Copy JSON")}</div>
					</details>
				</article>
				<article class="panel">
					<div class="panel-head">
						<h3>VS Code</h3>
						<div class="panel-actions">
							<a class="btn btn-primary" href="${escapeHtml(vscodeInstall)}">Add to VS Code</a>
						</div>
					</div>
					<p class="endpoint" translate="no">${SERVER_URL}</p>
					<p class="panel-note">Opens VS Code against the hosted URL. The JSON defines a secret input named <code>verifik-token</code> and sends it as <code>Authorization: Bearer</code>.</p>
					<details class="fold">
						<summary class="btn btn-secondary">JSON</summary>
						${codeBlock("vscode-json", vscodeJson)}
						<div class="link-row">${copyButton("vscode-json", "Copy JSON")}</div>
					</details>
				</article>
				<article class="panel">
					<div class="panel-head">
						<h3>Claude Code</h3>
						${copyButton("claude-cmd", "Copy command", "btn-primary")}
					</div>
					${codeBlock("claude-cmd", claudeCommand)}
					<p class="panel-note">Streamable HTTP. Restart the session, then ask for <code>verifik_list_catalog</code>.</p>
				</article>
				<article class="panel">
					<div class="panel-head">
						<h3>Claude Desktop / claude.ai</h3>
						${copyButton("claude-remote", "Copy config", "btn-primary")}
					</div>
					${codeBlock("claude-remote", claudeRemoteJson)}
					<p class="panel-note">Use this remote config in clients that send headers, or connect via OAuth 2.1 browser sign-in (PKCE + DCR at <code>/.well-known/oauth-protected-resource</code>) in OAuth-capable clients such as Claude, ChatGPT, and Antigravity. Claude Desktop can also run the local stdio server below.</p>
					<details class="fold">
						<summary class="btn btn-secondary">Local config</summary>
						${codeBlock("claude-local", claudeDesktopJson)}
						<div class="link-row">${copyButton("claude-local", "Copy JSON")}</div>
					</details>
				</article>
				<article class="panel">
					<div class="panel-head">
						<h3>Codex</h3>
						${copyButton("codex-cmd", "Copy command", "btn-primary")}
					</div>
					${codeBlock("codex-cmd", codexCommand)}
					<p class="panel-note">Codex reads <code>VERIFIK_API_TOKEN</code> from the environment and sends it as <code>Authorization: Bearer</code>.</p>
				</article>
				<article class="panel">
					<div class="panel-head">
						<h3>Any MCP client</h3>
						${copyButton("generic-json", "Copy JSON", "btn-primary")}
					</div>
					${codeBlock("generic-json", genericJson)}
					<p class="panel-note"><code>x-api-key: ${TOKEN_PLACEHOLDER}</code> is accepted in place of the Authorization header.</p>
				</article>
			</div>
		</div>
	</section>
	<section class="section" id="auth">
		<div class="wrap">
			<h2>Authentication</h2>
			<p class="section-lead">Connect via OAuth 2.1 PKCE browser sign-in (scopes: <code>mcp:read</code>, <code>mcp:verify</code>, <code>mcp:sandbox</code>) or create an API token in Smart-Agent at <a href="${TOKEN_URL}">${TOKEN_URL}</a> under Settings, API Tokens. A missing or rejected token is HTTP 401 with a <code>WWW-Authenticate</code> discovery header. The body does not echo the token.</p>
			<div class="auth-grid">
				<article class="auth-card">
					<h3>Headers this server accepts</h3>
					<div class="spec">
						<code id="auth-bearer">${escapeHtml(bearerLine)}</code>
						${copyButton("auth-bearer", "Copy header")}
					</div>
					<div class="spec">
						<code id="auth-key">${escapeHtml(apiKeyLine)}</code>
						${copyButton("auth-key", "Copy header")}
					</div>
					<dl class="flags">
						<div>
							<dt>Per-request filters</dt>
							<dd>Pass query parameters (<code>?read_only=1</code>, <code>?country=CO,MX</code>, <code>?base_category=identity</code>, <code>?codes=...</code>, <code>?smartcheck_only=1</code>) or headers (<code>x-verifik-read-only</code>, <code>x-verifik-country</code>, <code>x-verifik-base-category</code>, <code>x-verifik-codes</code>, <code>x-verifik-smartcheck-only</code>) on <code>/mcp</code> to slice the tenant catalog per request.</dd>
						</div>
						<div>
							<dt>OAuth 2.1 &amp; process limits</dt>
							<dd>Discovery lives at <code>/.well-known/oauth-protected-resource</code> and <code>/.well-known/oauth-authorization-server</code>. Process env filters (<code>VERIFIK_MCP_COUNTRY</code>, <code>VERIFIK_MCP_BASE_CATEGORY</code>, <code>VERIFIK_MCP_CODES</code>, <code>VERIFIK_MCP_SMARTCHECK_ONLY</code>) apply as defaults. Default rate limit: 60 requests/min per token (<code>VERIFIK_MCP_RATE_LIMIT_RPM</code>).</dd>
						</div>
					</dl>
					<div class="link-row">
						<a class="btn btn-primary" href="${DOCS_URL}" rel="noopener noreferrer">Verifik Docs</a>
						<a class="btn btn-secondary" href="${DASHBOARD_URL}" rel="noopener noreferrer">Dashboard</a>
						<a class="btn btn-cobalt" href="${TOKEN_URL}" rel="noopener noreferrer">API tokens</a>
					</div>
				</article>
				<article class="auth-card">
					<div class="panel-head">
						<h3>Smoke test</h3>
						${copyButton("curl-cmd", "Copy curl", "btn-primary")}
					</div>
					<p>Initialize does not charge credits. <code>GET /healthz</code> is public and does not need a token.</p>
					${codeBlock("curl-cmd", curlCommand)}
				</article>
			</div>
		</div>
	</section>
	<section class="section" id="tools">
		<div class="wrap">
			<h2>Exposed MCP tools</h2>
			<p class="section-lead">An authenticated session registers <code>verifik_list_catalog</code>, <code>verifik_get_feature</code>, ${WORKBENCH_TOOL_DEFINITIONS.length + CURATED_TOOL_DEFINITIONS.length} Curated &amp; Workbench tools (with interactive MCP App view <code>${escapeHtml(WORKBENCH_UI_RESOURCE_URI)}</code>), ${SMARTENROLL_TOOL_DEFINITIONS.length + SMARTSCAN_TOOL_DEFINITIONS.length + WEBHOOK_TOOL_DEFINITIONS.length + FLEET_PLANS_TOOL_DEFINITIONS.length + SMARTSIGN_TOOL_DEFINITIONS.length + COURT_MONITORING_TOOL_DEFINITIONS.length} platform management tools (SmartEnroll &amp; HumanID, SmartScan &amp; Document Liveness, Core Webhooks, Unified Plans &amp; SmartFleet, HumanAuthn Sign, Court-Case Monitoring), and ${REPORTS_TOOL_DEFINITIONS.length} model-facing + ${REPORTS_APP_TOOL_DEFINITIONS.length} app-only Vehicle Reports (B2C) tools (with interactive MCP App view <code>${escapeHtml(REPORTS_UI_RESOURCE_URI)}</code>). <code>verifik_get_started</code> is added only when the token is missing or was rejected. Every other tool is one AppFeature from the caller's catalog (${catalog.total} bundled snapshot tools below${escapeHtml(catalog.when)}). The prompt <code>integrate_verifik</code> is also registered. Destructive tools require <code>confirm: true</code>.</p>
			<div class="tool-search">
				<label class="visually-hidden" for="tool-search">Filter tools</label>
				<input id="tool-search" type="search" placeholder="Filter by tool, country, or category" autocomplete="off" spellcheck="false">
			</div>
			<div class="registry">
				${serverTools}
				${platformTools}
				${reportsTools}
				${catalog.groups}
			</div>
			<p class="empty" id="tool-empty" hidden>No tools match that filter.</p>
		</div>
	</section>
</main>
<footer class="footer">
	<div class="wrap footer-inner">
		<a class="brand" href="${HOME_URL}" rel="noopener noreferrer" aria-label="Verifik">${mark}<span class="badge">MCP</span></a>
		<nav class="footer-links" aria-label="Footer">
			<a href="${HOME_URL}" rel="noopener noreferrer">verifik.co</a>
			<a href="${DOCS_URL}" rel="noopener noreferrer">Docs</a>
			<a href="${COVERAGE_URL}" rel="noopener noreferrer">Coverage</a>
			<a href="${HEALTH_URL}">Health</a>
		</nav>
		<p class="footer-meta">Streamable HTTP · v${escapeHtml(version)}</p>
	</div>
</footer>
<div id="copy-status" class="visually-hidden" aria-live="polite"></div>
<script>${PAGE_SCRIPT}</script>
</body>
</html>`;
};

let cachedHtml = "";

/**
 * @param {{ version?: string }} [options]
 */
const renderLandingPage = (options = {}) => {
	if (options.version && options.version !== packageVersion) return buildLandingPage(options);
	if (!cachedHtml) cachedHtml = buildLandingPage();
	return cachedHtml;
};

module.exports = {
	SERVER_URL,
	LANDING_CSP,
	FAVICON_SVG,
	renderLandingPage,
	buildLandingPage,
};
