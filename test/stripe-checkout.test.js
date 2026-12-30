"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const {
    AMAZON_UK_URL,
    PAYMENT_LINKS,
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
    "STRIPE_PAYMENT_LINK_BLUE_URL",
    "STRIPE_PAYMENT_LINK_DARK_BROWN_URL",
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
    assert.equal(html.includes("stripe-checkout"), false);
    assert.equal(html.includes("Choose your LaunchLead"), false);
    assert.equal(html.includes("Dark Brown"), false);
    assert.equal(html.includes("STRIPE_FLAG_URL"), false);
    assert.equal((html.match(/data-checkout-link/g) || []).length >= 3, true);
    assert.match(html, /id="navAction"/);
}

function assertColourCheckout(html, mode) {
    const links = PAYMENT_LINKS[mode];
    assert.equal(html.includes(links.blue), true);
    assert.equal(html.includes(links.dark_brown), true);
    assert.match(html, /id="stripe-checkout"/);
    assert.match(html, /Choose your LaunchLead/);
    assert.match(html, />Blue</);
    assert.match(html, />Dark Brown</);
    assert.match(html, /£14\.99/);
    assert.match(html, /£19\.99/);
    assert.match(html, /£3\.95 UK Tracked 48 postage/);
    assert.match(html, /UK delivery only/);
    assert.match(html, /Or buy on/);
    assert.match(html, /Amazon UK/);
    assert.match(html, /href="#stripe-checkout"/);
    assert.equal((html.match(/data-checkout-open/g) || []).length >= 3, true);
    if (mode === "test") {
        assert.match(html, /id="stripeTestBanner"/);
        assert.match(html, /Test mode/);
        assert.equal(html.includes(PAYMENT_LINKS.live.blue), false);
        assert.equal(html.includes(PAYMENT_LINKS.live.dark_brown), false);
    } else {
        assert.equal(html.includes("buy.stripe.com/test_"), false);
        assert.equal(html.includes('id="stripeTestBanner"'), false);
    }
}

describe("built-in Payment Links", () => {
    it("stores the verified live and test URLs for Blue and Dark Brown", () => {
        assert.equal(PAYMENT_LINKS.live.blue, "https://buy.stripe.com/dRm9AU5VH5if2QN0hs5Rm00");
        assert.equal(PAYMENT_LINKS.live.dark_brown, "https://buy.stripe.com/eVqbJ2abXaCz62Z9S25Rm01");
        assert.equal(PAYMENT_LINKS.test.blue, "https://buy.stripe.com/test_dRm7sN3wReM4d2O4alfMA00");
        assert.equal(PAYMENT_LINKS.test.dark_brown, "https://buy.stripe.com/test_6oUcN75EZ0VefaWayJfMA01");
        assert.equal(validatePaymentLinkUrl(PAYMENT_LINKS.live.blue, "live").ok, true);
        assert.equal(validatePaymentLinkUrl(PAYMENT_LINKS.live.dark_brown, "live").ok, true);
        assert.equal(validatePaymentLinkUrl(PAYMENT_LINKS.test.blue, "test").ok, true);
        assert.equal(validatePaymentLinkUrl(PAYMENT_LINKS.test.dark_brown, "test").ok, true);
    });
});

describe("build-time checkout resolution", () => {
    it("defaults OFF to the Amazon UK URL", () => {
        const checkout = resolveCheckout({});
        assert.equal(checkout.enabled, false);
        assert.equal(checkout.url, AMAZON_UK_URL);
        assert.equal(checkout.showTestBanner, false);
        assert.equal(checkout.runtimeFlagUrl, "");
        assert.equal(checkout.links.blue, "");
        assert.equal(checkout.links.dark_brown, "");
    });

    it("treats any value other than exact true as OFF", () => {
        for (const value of ["TRUE", "True", "1", "yes", "false", ""]) {
            const checkout = resolveCheckout({ STRIPE_CHECKOUT_ENABLED: value });
            assert.equal(checkout.url, AMAZON_UK_URL);
            assert.equal(checkout.enabled, false);
        }
    });

    it("uses built-in test Payment Links when checkout is enabled without URL env vars", () => {
        const checkout = resolveCheckout({
            STRIPE_CHECKOUT_ENABLED: "true",
        });
        assert.equal(checkout.enabled, true);
        assert.equal(checkout.mode, "test");
        assert.equal(checkout.links.blue, PAYMENT_LINKS.test.blue);
        assert.equal(checkout.links.dark_brown, PAYMENT_LINKS.test.dark_brown);
        assert.equal(checkout.showTestBanner, true);
    });

    it("uses built-in live Payment Links in live mode", () => {
        const checkout = resolveCheckout({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "live",
        });
        assert.equal(checkout.mode, "live");
        assert.equal(checkout.links.blue, PAYMENT_LINKS.live.blue);
        assert.equal(checkout.links.dark_brown, PAYMENT_LINKS.live.dark_brown);
        assert.equal(checkout.showTestBanner, false);
    });

    it("lets per-colour env vars override the built-in defaults", () => {
        const checkout = resolveCheckout({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "test",
            STRIPE_PAYMENT_LINK_BLUE_URL: TEST_LINK,
            STRIPE_PAYMENT_LINK_DARK_BROWN_URL: "https://buy.stripe.com/test_launchleadBrownExample",
        });
        assert.equal(checkout.links.blue, TEST_LINK);
        assert.equal(checkout.links.dark_brown, "https://buy.stripe.com/test_launchleadBrownExample");
    });

    it("lets the legacy STRIPE_PAYMENT_LINK_URL override both colours", () => {
        const checkout = resolveCheckout({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "live",
            STRIPE_PAYMENT_LINK_URL: LIVE_LINK,
        });
        assert.equal(checkout.links.blue, LIVE_LINK);
        assert.equal(checkout.links.dark_brown, LIVE_LINK);
    });

    it("rejects non-Stripe or mismatched test_/live override URLs", () => {
        assert.throws(
            () =>
                resolveCheckout({
                    STRIPE_CHECKOUT_ENABLED: "true",
                    STRIPE_CHECKOUT_MODE: "test",
                    STRIPE_PAYMENT_LINK_BLUE_URL: "https://example.com/pay",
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
        assert.throws(
            () =>
                resolveCheckout({
                    STRIPE_CHECKOUT_ENABLED: "true",
                    STRIPE_CHECKOUT_MODE: "live",
                    STRIPE_PAYMENT_LINK_DARK_BROWN_URL: TEST_LINK,
                }),
            /test_/
        );
        assert.equal(validatePaymentLinkUrl("http://buy.stripe.com/liveExample", "live").ok, false);
        assert.equal(validatePaymentLinkUrl("https://checkout.stripe.com/c/pay/cs_test", "live").ok, false);
    });
});

describe("runtime flag JSON validation", () => {
    it("accepts { enabled: true, mode: 'test' } and uses built-in test links", () => {
        const result = parseRuntimeFlag({
            enabled: true,
            mode: "test",
        });
        assert.equal(result.ok, true);
        assert.equal(result.links.blue, PAYMENT_LINKS.test.blue);
        assert.equal(result.links.dark_brown, PAYMENT_LINKS.test.dark_brown);
        assert.equal(result.showTestBanner, true);
    });

    it("accepts { enabled: true, mode: 'live' } and uses built-in live links", () => {
        const result = parseRuntimeFlag({
            enabled: true,
            mode: "live",
        });
        assert.equal(result.ok, true);
        assert.equal(result.links.blue, PAYMENT_LINKS.live.blue);
        assert.equal(result.links.dark_brown, PAYMENT_LINKS.live.dark_brown);
        assert.equal(result.showTestBanner, false);
    });

    it("accepts optional per-colour URL overrides in the JSON", () => {
        const result = parseRuntimeFlag({
            enabled: true,
            mode: "test",
            paymentLinks: {
                blue: TEST_LINK,
                dark_brown: "https://buy.stripe.com/test_launchleadBrownExample",
            },
        });
        assert.equal(result.ok, true);
        assert.equal(result.links.blue, TEST_LINK);
        assert.equal(result.links.dark_brown, "https://buy.stripe.com/test_launchleadBrownExample");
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
        assert.equal(parseRuntimeFlag({ enabled: true, mode: "sandbox" }).ok, false);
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
                blueUrl: TEST_LINK,
            }).ok,
            false
        );
        assert.equal(
            parseRuntimeFlag({
                enabled: true,
                mode: "test",
                darkBrownUrl: "https://example.com/pay",
            }).ok,
            false
        );
        assert.equal(validatePaymentLinkUrl(PAYMENT_LINKS.live.blue, "live").ok, true);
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

    it("emits the colour picker and built-in test Payment Links when enabled", () => {
        const result = runEleventy({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "test",
        });
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const html = readSiteHtml();
        assertColourCheckout(html, "test");
        assert.equal(html.includes("fetch("), false);
        assert.match(html, /id="navAction"/);
        assert.match(html, /<noscript>/);
        assert.match(html, /Buy Blue/);
        assert.match(html, /Buy Dark Brown/);
    });

    it("fails the Eleventy build for unsafe override URLs", () => {
        const nonStripe = runEleventy({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_PAYMENT_LINK_BLUE_URL: "https://example.com/checkout",
        });
        assert.notEqual(nonStripe.status, 0);

        const liveInTest = runEleventy({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "test",
            STRIPE_PAYMENT_LINK_URL: LIVE_LINK,
        });
        assert.notEqual(liveInTest.status, 0);
    });

    it("emits live Payment Links without a test banner", () => {
        const result = runEleventy({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "live",
        });
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const html = readSiteHtml();
        assertColourCheckout(html, "live");
    });

    it("fails the live build when given a test_ Payment Link override", () => {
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
        assert.equal(html.includes(FLAG_URL), true);
        assert.equal(html.includes("cache: \"no-store\""), true);
        assert.match(html, /id="stripeTestBanner"/);
        assert.match(html, /id="stripe-checkout"/);
        assert.match(html, /hidden/);
        assert.equal((html.match(/data-checkout-link/g) || []).length >= 3, true);
        assert.equal(html.includes("href=\"#stripe-checkout\""), false);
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
        });
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const html = readSiteHtml();
        assertColourCheckout(html, "test");
        assert.equal(fs.existsSync(path.join(SITE, "css", "style.css")), true);
    });
});
