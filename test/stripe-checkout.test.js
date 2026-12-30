"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const {
    AMAZON_UK_URL,
    resolveCheckout,
    parseRuntimeFlag,
    validatePaymentLinkUrl,
} = require("../lib/stripe-checkout");

const ROOT = path.join(__dirname, "..");
const SITE = path.join(ROOT, "_site");
const TEST_LINK = "https://buy.stripe.com/test_launchleadExample123";
const LIVE_LINK = "https://buy.stripe.com/launchleadLiveExample123";
const FLAG_URL = "https://example.com/launchlead-stripe-flag.json";

const STRIPE_ENV_KEYS = [
    "STRIPE_CHECKOUT_ENABLED",
    "STRIPE_CHECKOUT_MODE",
    "STRIPE_PAYMENT_LINK_URL",
    "STRIPE_FLAG_URL",
];

function cleanEnv(overrides = {}) {
    const env = { ...process.env };
    for (const key of STRIPE_ENV_KEYS) {
        delete env[key];
    }
    return { ...env, ...overrides };
}

function run(command, args, env) {
    return spawnSync(command, args, {
        cwd: ROOT,
        env,
        encoding: "utf8",
    });
}

function runEleventy(overrides = {}) {
    return run("npx", ["eleventy"], cleanEnv(overrides));
}

function runBuildProd(overrides = {}) {
    return run("npm", ["run", "build:prod"], cleanEnv(overrides));
}

function readSiteHtml() {
    const files = [
        path.join(SITE, "index.html"),
        path.join(SITE, "about", "index.html"),
        path.join(SITE, "unleash", "index.html"),
    ];
    return files.map((file) => fs.readFileSync(file, "utf8")).join("\n");
}

function assertAmazonOnly(html) {
    assert.match(html, /https:\/\/www\.amazon\.co\.uk\/dp\/B0B5S2DHV3\?th=1/);
    assert.equal(html.includes("buy.stripe.com"), false);
    assert.equal(html.includes("js.stripe.com"), false);
    assert.equal(html.includes("stripeTestBanner"), false);
    assert.equal(html.includes("STRIPE_FLAG_URL"), false);
    assert.equal((html.match(/data-checkout-link/g) || []).length >= 3, true);
    assert.match(html, /id="navAction"/);
}

describe("build-time checkout resolution", () => {
    it("defaults OFF to the Amazon UK URL", () => {
        const checkout = resolveCheckout({});
        assert.equal(checkout.enabled, false);
        assert.equal(checkout.url, AMAZON_UK_URL);
        assert.equal(checkout.showTestBanner, false);
        assert.equal(checkout.runtimeFlagUrl, "");
    });

    it("treats any value other than exact true as OFF", () => {
        for (const value of ["TRUE", "True", "1", "yes", "false", ""]) {
            const checkout = resolveCheckout({ STRIPE_CHECKOUT_ENABLED: value });
            assert.equal(checkout.url, AMAZON_UK_URL);
            assert.equal(checkout.enabled, false);
        }
    });

    it("accepts a valid test Payment Link in test mode", () => {
        const checkout = resolveCheckout({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_PAYMENT_LINK_URL: TEST_LINK,
        });
        assert.equal(checkout.enabled, true);
        assert.equal(checkout.mode, "test");
        assert.equal(checkout.url, TEST_LINK);
        assert.equal(checkout.showTestBanner, true);
    });

    it("rejects missing, non-Stripe, or live URLs in test mode", () => {
        assert.throws(
            () => resolveCheckout({ STRIPE_CHECKOUT_ENABLED: "true" }),
            /STRIPE_PAYMENT_LINK_URL is missing/
        );
        assert.throws(
            () =>
                resolveCheckout({
                    STRIPE_CHECKOUT_ENABLED: "true",
                    STRIPE_CHECKOUT_MODE: "test",
                    STRIPE_PAYMENT_LINK_URL: "https://example.com/pay",
                }),
            /buy\.stripe\.com/
        );
        assert.throws(
            () =>
                resolveCheckout({
                    STRIPE_CHECKOUT_ENABLED: "true",
                    STRIPE_CHECKOUT_MODE: "test",
                    STRIPE_PAYMENT_LINK_URL: LIVE_LINK,
                }),
            /test_/
        );
    });

    it("accepts live Payment Links and rejects test_ URLs in live mode", () => {
        const checkout = resolveCheckout({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "live",
            STRIPE_PAYMENT_LINK_URL: LIVE_LINK,
        });
        assert.equal(checkout.mode, "live");
        assert.equal(checkout.url, LIVE_LINK);
        assert.equal(checkout.showTestBanner, false);

        assert.throws(
            () =>
                resolveCheckout({
                    STRIPE_CHECKOUT_ENABLED: "true",
                    STRIPE_CHECKOUT_MODE: "live",
                    STRIPE_PAYMENT_LINK_URL: TEST_LINK,
                }),
            /test_/
        );
    });
});

describe("runtime flag JSON validation", () => {
    it("accepts a valid test payload", () => {
        const result = parseRuntimeFlag({
            enabled: true,
            mode: "test",
            paymentLinkUrl: TEST_LINK,
        });
        assert.equal(result.ok, true);
        assert.equal(result.url, TEST_LINK);
        assert.equal(result.showTestBanner, true);
    });

    it("accepts enabled false and restores Amazon", () => {
        const result = parseRuntimeFlag({ enabled: false });
        assert.equal(result.ok, true);
        assert.equal(result.enabled, false);
        assert.equal(result.url, AMAZON_UK_URL);
        assert.equal(result.showTestBanner, false);
    });

    it("rejects invalid runtime payloads", () => {
        assert.equal(parseRuntimeFlag(null).ok, false);
        assert.equal(parseRuntimeFlag([]).ok, false);
        assert.equal(parseRuntimeFlag({ enabled: true }).ok, false);
        assert.equal(
            parseRuntimeFlag({
                enabled: true,
                mode: "test",
                paymentLinkUrl: LIVE_LINK,
            }).ok,
            false
        );
        assert.equal(
            parseRuntimeFlag({
                enabled: true,
                mode: "live",
                paymentLinkUrl: TEST_LINK,
            }).ok,
            false
        );
        assert.equal(
            parseRuntimeFlag({
                enabled: true,
                mode: "test",
                paymentLinkUrl: "https://example.com/pay",
            }).ok,
            false
        );
        assert.equal(
            validatePaymentLinkUrl(LIVE_LINK, "live").ok,
            true
        );
    });
});

describe("Eleventy HTML output", () => {
    after(() => {
        fs.rmSync(SITE, { recursive: true, force: true });
    });

    it("emits Amazon URLs and no Stripe markup when checkout is OFF", () => {
        const result = runEleventy();
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const html = readSiteHtml();
        assertAmazonOnly(html);
        assert.equal(html.includes("fetch("), false);
        assert.equal(html.includes(FLAG_URL), false);
    });

    it("emits the Stripe test URL and test-mode notice when enabled", () => {
        const result = runEleventy({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "test",
            STRIPE_PAYMENT_LINK_URL: TEST_LINK,
        });
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const html = readSiteHtml();
        assert.equal(html.includes(TEST_LINK), true);
        assert.equal(html.includes(AMAZON_UK_URL), false);
        assert.match(html, /id="stripeTestBanner"/);
        assert.match(html, /Test mode: Stripe checkout is using a test Payment Link/);
        assert.equal(html.includes("fetch("), false);
        assert.match(html, /id="navAction"/);
    });

    it("fails the Eleventy build for unsafe test-mode URLs", () => {
        const missing = runEleventy({ STRIPE_CHECKOUT_ENABLED: "true" });
        assert.notEqual(missing.status, 0);

        const nonStripe = runEleventy({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_PAYMENT_LINK_URL: "https://example.com/checkout",
        });
        assert.notEqual(nonStripe.status, 0);

        const liveInTest = runEleventy({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "test",
            STRIPE_PAYMENT_LINK_URL: LIVE_LINK,
        });
        assert.notEqual(liveInTest.status, 0);
    });

    it("emits a live Stripe URL without a test banner", () => {
        const result = runEleventy({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "live",
            STRIPE_PAYMENT_LINK_URL: LIVE_LINK,
        });
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const html = readSiteHtml();
        assert.equal(html.includes(LIVE_LINK), true);
        assert.equal(html.includes("buy.stripe.com/test_"), false);
        assert.equal(html.includes("stripeTestBanner"), false);
        assert.equal(html.includes(AMAZON_UK_URL), false);
    });

    it("fails the live build when given a test_ Payment Link", () => {
        const result = runEleventy({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "live",
            STRIPE_PAYMENT_LINK_URL: TEST_LINK,
        });
        assert.notEqual(result.status, 0);
    });

    it("emits the runtime flag script only when STRIPE_FLAG_URL is set", () => {
        const withoutFlag = runEleventy();
        assert.equal(withoutFlag.status, 0, withoutFlag.stderr || withoutFlag.stdout);
        assert.equal(readSiteHtml().includes("cache: \"no-store\""), false);

        const withFlag = runEleventy({ STRIPE_FLAG_URL: FLAG_URL });
        assert.equal(withFlag.status, 0, withFlag.stderr || withFlag.stdout);
        const html = readSiteHtml();
        assert.match(html, /https:\/\/www\.amazon\.co\.uk\/dp\/B0B5S2DHV3\?th=1/);
        assert.equal(html.includes("https://buy.stripe.com/"), false);
        assert.equal(html.includes(FLAG_URL), true);
        assert.equal(html.includes("cache: \"no-store\""), true);
        assert.match(html, /id="stripeTestBanner"/);
        assert.match(html, /hidden/);
    });
});

describe("production build", () => {
    before(() => {
        fs.rmSync(SITE, { recursive: true, force: true });
    });

    it("builds cleanly with checkout OFF", () => {
        const result = runBuildProd();
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const html = readSiteHtml();
        assertAmazonOnly(html);
        assert.equal(fs.existsSync(path.join(SITE, "css", "style.css")), true);
    });

    it("builds cleanly in enabled test mode", () => {
        const result = runBuildProd({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "test",
            STRIPE_PAYMENT_LINK_URL: TEST_LINK,
        });
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const html = readSiteHtml();
        assert.equal(html.includes(TEST_LINK), true);
        assert.match(html, /id="stripeTestBanner"/);
        assert.equal(fs.existsSync(path.join(SITE, "css", "style.css")), true);
    });
});
