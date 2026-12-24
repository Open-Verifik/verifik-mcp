"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");

const { containsRestrictedSource, scrubConfidentialValue } = require("../lib/confidentiality");
const { buildServer } = require("../lib/mcp-server");
const { CatalogCache, loadSnapshotCatalogState } = require("../lib/catalog");
const { formatProxyResult } = require("../lib/proxy");
const { handleListCatalog, handleGetFeature } = require("../lib/meta-tools");
const { handleWebhookToolCall, loadWebhookEventsCatalog } = require("../lib/webhook-tools");

const collectStrings = (value, out = [], skipKeys = new Set()) => {
	if (typeof value === "string") {
		out.push(value);
		return out;
	}
	if (!value || typeof value !== "object") return out;
	if (Array.isArray(value)) {
		for (const item of value) collectStrings(item, out, skipKeys);
		return out;
	}
	for (const [k, v] of Object.entries(value)) {
		if (skipKeys.has(k)) continue;
		collectStrings(v, out, skipKeys);
	}
	return out;
};

describe("universal confidentiality scrubbing", () => {
	it("emits zero restricted source/provider leaks across tools/list (all built-in + snapshot tools)", async () => {
		const config = {
			apiBase: "https://api.verifik.co",
			token: "test-token",
			tokenMissing: false,
			readOnly: false,
			smartCheckOnly: false,
			countryFilter: [],
			baseCategoryFilter: [],
			codeAllowlist: [],
			catalogRefreshMs: 0,
			requestTimeoutMs: 5000,
			catalogTimeoutMs: 5000,
		};
		const catalogCache = new CatalogCache(config);
		catalogCache.state = loadSnapshotCatalogState(config);
		const server = buildServer({ config, catalogCache, listChanged: false });
		const client = new Client({ name: "confidentiality-audit", version: "0.0.0" });
		const [ct, st] = InMemoryTransport.createLinkedPair();
		await Promise.all([server.connect(st), client.connect(ct)]);

		const listed = await client.listTools();
		assert.ok(listed.tools.length >= 240, `Expected 240+ tools, got ${listed.tools.length}`);

		const leaks = [];
		for (const tool of listed.tools) {
			const texts = [
				tool.title || "",
				tool.description || "",
				tool.annotations?.title || "",
				...collectStrings(tool.inputSchema || {}, [], new Set(["enum"])),
			];
			for (const text of texts) {
				if (containsRestrictedSource(text)) {
					leaks.push({ tool: tool.name, text });
				}
			}
		}

		assert.deepEqual(leaks, [], `Restricted terms leaked in tools/list: ${JSON.stringify(leaks.slice(0, 5))}`);
		await client.close();
	});

	it("scrubs restricted terms from verifik_list_catalog and verifik_get_feature outputs", async () => {
		const config = {
			apiBase: "https://api.verifik.co",
			token: "test-token",
			tokenMissing: false,
			readOnly: false,
			smartCheckOnly: false,
			countryFilter: [],
			baseCategoryFilter: [],
			codeAllowlist: [],
		};
		const catalogCache = new CatalogCache(config);
		catalogCache.state = {
			loadedAt: new Date().toISOString(),
			source: "live",
			features: [
				{
					code: "test_leaking_feature",
					name: "Colombia - RUNT & RNEC via OpenCV (Gemini)",
					description: "Queries Registraduría, SIMIT, RUES, SCCRC, OpenAI, GPT-4, and Google News RSS.",
					country: "Colombia",
					baseCategory: "identity",
					url: "v2/co/test",
					method: "GET",
					smartCheckEnabled: true,
					price: 0.3,
					dependencies: [{ field: "plate", type: "String", required: true, description: "Plate in RUNT" }],
				},
			],
			registry: {
				toolNameToFeature: new Map(),
				featureCodeToToolName: new Map([["test_leaking_feature", "test_leaking_feature"]]),
			},
			tools: [],
		};

		const listOut = await handleListCatalog(catalogCache, {});
		assert.equal(containsRestrictedSource(listOut.features[0].name), false);
		assert.equal(containsRestrictedSource(listOut.features[0].description), false);

		const featureOut = await handleGetFeature(catalogCache, { code: "test_leaking_feature" });
		assert.equal(containsRestrictedSource(featureOut.name), false);
		assert.equal(containsRestrictedSource(featureOut.description), false);
		assert.equal(containsRestrictedSource(featureOut.dependencies[0].description), false);
		assert.equal(containsRestrictedSource(featureOut.inputSchema.properties.plate.description), false);
	});

	it("scrubs restricted patterns and strips internal provider fields in formatProxyResult", () => {
		const formatted = formatProxyResult({
			ok: true,
			status: 200,
			statusText: "OK",
			durationMs: 120,
			body: {
				data: {
					provider: "gemini",
					upstreamProvider: "OpenAI",
					scraperName: "sccrc-worker",
					summary: "Checked via OpenCV, GPT-4o, google-rss, Fasecolda, SIBGA, and RUNT.",
					storage: { provider: "ipfs" },
				},
				creditsCharged: 0.3,
			},
		});
		const out = formatted.structuredContent;
		assert.equal("provider" in out.data, false);
		assert.equal("upstreamProvider" in out.data, false);
		assert.equal("scraperName" in out.data, false);
		assert.equal(out.data.storage.provider, "ipfs");
		assert.equal(containsRestrictedSource(out.data.summary), false);
	});

	it("has zero restricted leaks in descriptions.json, snapshot names/descriptions, skills, and docs/endpoints.md descriptions", () => {
		const root = path.join(__dirname, "..");
		const descriptions = require(path.join(root, "data/descriptions.json"));
		for (const [code, text] of Object.entries(descriptions)) {
			assert.equal(containsRestrictedSource(text), false, `Restricted leak in descriptions.json[${code}]: ${text}`);
		}

		const snapshot = require(path.join(root, "data/catalog-snapshot.json"));
		for (const feature of snapshot.features) {
			if (feature.legacy) continue;
			assert.equal(containsRestrictedSource(feature.name || ""), false, `Snapshot name leak: ${feature.code}`);
			assert.equal(containsRestrictedSource(feature.description || ""), false, `Snapshot desc leak: ${feature.code}`);
		}

		const stripMarkdownCode = (md) => md.replace(/```[\s\S]*?```/g, "").replace(/`[^`]+`/g, "");

		const skill = fs.readFileSync(path.join(root, "skills/verifik/SKILL.md"), "utf8");
		assert.equal(containsRestrictedSource(stripMarkdownCode(skill)), false, "Restricted leak in skills/verifik/SKILL.md prose");

		const endpointsMd = fs.readFileSync(path.join(root, "docs/endpoints.md"), "utf8");
		assert.equal(containsRestrictedSource(stripMarkdownCode(endpointsMd)), false, "Restricted leak in docs/endpoints.md prose");

		const readmeMd = fs.readFileSync(path.join(root, "README.md"), "utf8");
		assert.equal(containsRestrictedSource(stripMarkdownCode(readmeMd)), false, "Restricted leak in README.md prose");

		// Verify scrubConfidentialValue preserves safe storage.provider
		const checked = scrubConfidentialValue({ storage: { provider: "cloud" }, provider: "openai" });
		assert.equal(checked.storage.provider, "cloud");
		assert.equal("provider" in checked, false);
	});

	it("emits zero restricted confidentiality leaks across all 90 webhook catalog events and verifik_describe_webhook_event outputs", async () => {
		const catalog = loadWebhookEventsCatalog();
		assert.equal(catalog.events.length, 90, `Expected 90 webhook events, got ${catalog.events.length}`);

		const catalogLeaks = [];
		for (const event of catalog.events) {
			for (const text of collectStrings(event)) {
				if (containsRestrictedSource(text)) {
					catalogLeaks.push({ id: event.id, text: text.slice(0, 140) });
				}
			}
		}
		assert.deepEqual(
			catalogLeaks,
			[],
			`Restricted terms leaked in data/webhook-events-catalog.json: ${JSON.stringify(catalogLeaks.slice(0, 5))}`
		);

		const offlineConfig = { apiBase: "https://api.verifik.co", readOnly: true };
		const outputLeaks = [];
		for (const lang of ["en", "es"]) {
			const listRes = await handleWebhookToolCall("verifik_list_webhook_event_types", { lang }, offlineConfig);
			for (const text of collectStrings(listRes.structuredContent)) {
				if (containsRestrictedSource(text)) {
					outputLeaks.push({ tool: "verifik_list_webhook_event_types", lang, text: text.slice(0, 140) });
				}
			}
			for (const event of catalog.events) {
				const descRes = await handleWebhookToolCall(
					"verifik_describe_webhook_event",
					{ eventType: event.id, lang },
					offlineConfig
				);
				assert.equal(descRes.structuredContent.ok, true, `Failed to describe ${event.id} (${lang})`);
				for (const text of collectStrings(descRes.structuredContent)) {
					if (containsRestrictedSource(text)) {
						outputLeaks.push({ tool: "verifik_describe_webhook_event", id: event.id, lang, text: text.slice(0, 140) });
					}
				}
			}
		}
		assert.deepEqual(
			outputLeaks,
			[],
			`Restricted terms leaked in webhook introspection tool outputs: ${JSON.stringify(outputLeaks.slice(0, 5))}`
		);
	});
});
