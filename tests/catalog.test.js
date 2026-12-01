"use strict";

const { describe, it, mock } = require("node:test");
const assert = require("node:assert/strict");

const { normalizeCatalogResponse, loadCatalogState } = require("../lib/catalog");

describe("catalog", () => {
	it("normalizes paginated and flat catalog responses", () => {
		const paginated = normalizeCatalogResponse({
			data: [{ code: "a" }],
			page: 1,
			pages: 2,
			total: 2,
		});

		assert.equal(paginated.features.length, 1);
		assert.equal(paginated.pages, 2);

		const flat = normalizeCatalogResponse({
			data: {
				docs: [{ code: "b" }],
			},
		});

		assert.deepEqual(flat.features, [{ code: "b" }]);
	});

	it("loads catalog state from mocked HTTP responses", async () => {
		const originalFetch = global.fetch;

		global.fetch = mock.fn(async (url) => {
			const target = String(url);

			if (target.includes("/v2/app-features/my-list")) {
				return {
					ok: true,
					headers: { get: () => "application/json" },
					json: async () => ({
						data: [
							{
								code: "world_api_dea",
								name: "DEA",
								description: "DEA check",
								url: "v2/dea",
								method: "GET",
								smartCheckEnabled: true,
								country: "world",
								baseCategory: "background_check",
								dependencies: [{ field: "name", type: "String", required: true }],
							},
						],
						page: 1,
						pages: 1,
						total: 1,
					}),
				};
			}

			if (target.includes("/v2/client-features")) {
				return {
					ok: true,
					headers: { get: () => "application/json" },
					json: async () => ({ data: [], page: 1, pages: 1, total: 0 }),
				};
			}

			throw new Error(`unexpected fetch: ${target}`);
		});

		const state = await loadCatalogState({
			apiBase: "https://api.verifik.co",
			token: "test-token",
			smartCheckOnly: true,
			countryFilter: [],
			baseCategoryFilter: [],
			codeAllowlist: [],
			catalogRefreshMs: 0,
			requestTimeoutMs: 90000,
		});

		assert.equal(state.tools.length, 1);
		assert.equal(state.tools[0].name, "world_api_dea");
		assert.equal(state.registry.featureCodeToToolName.get("world_api_dea"), "world_api_dea");

		global.fetch = originalFetch;
	});
});
