"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { isBlockedIp, assertSafeImageUrl } = require("../lib/image-url-guard");

describe("image URL guard", () => {
	it("blocks private, loopback, link-local, and metadata addresses", () => {
		for (const ip of [
			"127.0.0.1",
			"10.1.2.3",
			"172.16.0.1",
			"192.168.1.9",
			"169.254.169.254",
			"0.0.0.0",
			"100.64.0.1",
			"224.0.0.1",
			"::1",
			"::",
			"fc00::1",
			"fd00:ec2::254",
			"fe80::1",
			"::ffff:127.0.0.1",
			"::ffff:7f00:1",
		]) {
			assert.equal(isBlockedIp(ip), true, ip);
		}

		assert.equal(isBlockedIp("8.8.8.8"), false);
		assert.equal(isBlockedIp("93.184.216.34"), false);
		assert.equal(isBlockedIp("2606:4700:4700::1111"), false);
	});

	it("normalizes decimal and mapped loopback URLs before they are fetched", async () => {
		await assert.rejects(() => assertSafeImageUrl("https://2130706433/latest"), /private, loopback, link-local, or metadata/);
		await assert.rejects(() => assertSafeImageUrl("https://[::ffff:127.0.0.1]/latest"), /private, loopback, link-local, or metadata/);
		await assert.rejects(() => assertSafeImageUrl("http://example.com/a.png"), /http:\/\/ URLs are not allowed/);
		await assert.rejects(() => assertSafeImageUrl("https://user:pass@example.com/a.png"), /credentials/);
		await assert.rejects(() => assertSafeImageUrl("https://metadata.google.internal/computeMetadata/v1/"), /host is not allowed/);
	});
});
