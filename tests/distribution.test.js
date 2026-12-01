"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");

const pkg = require("../package.json");
const serverManifest = require("../server.json");
const { createApp, SERVER_NAME } = require("../server");
const { loadIntegrationPrompt, PROMPT_NAME } = require("../lib/integration-prompt");

const jsonResponse = (body) => ({
	ok: true,
	status: 200,
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

describe("distribution metadata", () => {
	it("points package.json at this repository and the registry name", () => {
		assert.equal(pkg.mcpName, "co.verifik/mcp");
		assert.equal(pkg.repository.url, "git+https://github.com/Open-Verifik/verifik-mcp.git");
		assert.match(pkg.homepage, /^https:\/\/github.com\/Open-Verifik\/verifik-mcp/);
		assert.equal(pkg.bugs.url, "https://github.com/Open-Verifik/verifik-mcp/issues");
		assert.equal(pkg.scripts["start:http"], "node http.js");
		assert.ok(pkg.files.includes("http.js"));
		assert.ok(fs.existsSync(path.join(__dirname, "../http.js")));
		assert.ok(fs.existsSync(path.join(__dirname, "../Dockerfile")));
		assert.ok(fs.existsSync(path.join(__dirname, "../docs/hosted.md")));
		assert.equal(serverManifest.name, pkg.mcpName);
		assert.equal(serverManifest.version, pkg.version);
		assert.equal(serverManifest.packages[0].identifier, pkg.name);
		assert.equal(serverManifest.packages[0].version, pkg.version);
		assert.equal(serverManifest.packages[0].transport.type, "stdio");
		assert.ok(serverManifest.description.length <= 100);
		assert.equal(serverManifest.remotes[0].type, "streamable-http");
		assert.equal(serverManifest.remotes[0].url, "https://mcp.verifik.co/mcp");
		assert.equal(serverManifest.remotes[0].headers[0].name, "Authorization");
		assert.equal(serverManifest.remotes[0].headers[0].isSecret, true);
		assert.equal(serverManifest.remotes[0].headers[0].value, undefined);
		assert.equal(SERVER_NAME, "verifik");
	});

	it("ships the skill, security policy, and contributing guide", () => {
		const skill = fs.readFileSync(path.join(__dirname, "../skills/verifik/SKILL.md"), "utf8");
		assert.match(skill, /^---\nname: verifik\n/);
		assert.match(skill, /description: Use when verifying a person/);
		assert.ok(fs.existsSync(path.join(__dirname, "../SECURITY.md")));
		assert.ok(fs.existsSync(path.join(__dirname, "../CONTRIBUTING.md")));
		assert.ok(fs.existsSync(path.join(__dirname, "../LICENSE")));
		assert.equal(fs.readFileSync(path.join(__dirname, "../README.md"), "utf8").includes("staging-api.verifik.co"), false);
	});

	it("serves the versioned integration prompt", async () => {
		const prompt = loadIntegrationPrompt();
		assert.equal(prompt.name, PROMPT_NAME);
		assert.equal(prompt.version, "1");
		assert.match(prompt.body, /AWAITING_HUMAN/);
		assert.match(prompt.body, /Integra Verifik/);
		assert.match(prompt.body, /vk_test_/);

		const originalFetch = global.fetch;
		const previousToken = process.env.VERIFIK_API_TOKEN;
		process.env.VERIFIK_API_TOKEN = "live-token";
		global.fetch = async (url) => {
			if (String(url).includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });
		};

		try {
			const { server } = await createApp({ log: () => {} });
			const client = new Client({ name: "verifik-prompt-test", version: "0.0.0" });
			const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
			await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

			assert.equal(client.getServerVersion().name, "verifik");
			const listed = await client.listPrompts();
			assert.equal(listed.prompts[0].name, PROMPT_NAME);
			assert.match(listed.prompts[0].description, new RegExp(prompt.sha256));

			const result = await client.getPrompt({ name: PROMPT_NAME });
			assert.equal(result.messages[0].content.text, prompt.body);
			await client.close();
		} finally {
			global.fetch = originalFetch;
			if (previousToken === undefined) delete process.env.VERIFIK_API_TOKEN;
			else process.env.VERIFIK_API_TOKEN = previousToken;
		}
	});
});
