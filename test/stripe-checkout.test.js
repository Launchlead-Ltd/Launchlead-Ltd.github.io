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
    resolveCheckoutQuery,
    isCheckoutTestPreview,
    sandboxPreviewLinks,
} = require("../lib/stripe-checkout");
const checkoutPreview = require("../src/js/checkout-preview");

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

function readHomeHtml() {
    return fs.readFileSync(path.join(SITE, "index.html"), "utf8");
}

function collectSiteFiles(dir) {
    const files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            files.push(...collectSiteFiles(full));
        } else {
            files.push(full);
        }
    }
    return files;
}

function assertBuiltSiteHasNoPatentedClaim() {
    const textExt = new Set([".html", ".htm", ".xml", ".txt", ".json", ".js", ".css", ".svg"]);
    for (const file of collectSiteFiles(SITE)) {
        if (!textExt.has(path.extname(file).toLowerCase())) {
            continue;
        }
        const text = fs.readFileSync(file, "utf8");
        const withoutPending = text.replace(/patent pending/gi, "");
        assert.equal(
            /patented/i.test(withoutPending),
            false,
            `${path.relative(SITE, file)} contains a patented claim`
        );
    }
}

function tagForId(html, id) {
    const match = html.match(new RegExp(`<[^>]*\\sid="${id}"[^>]*>`));
    assert.ok(match, `expected element #${id}`);
    return match[0];
}

function assertOfferHidden(html) {
    const home = html.includes('id="hero-buy"') ? html : readHomeHtml();
    assert.match(tagForId(home, "hero-buy"), /\shidden(\s|>)/);
    assert.match(tagForId(home, "repeat-buy"), /\shidden(\s|>)/);
    assert.match(tagForId(html, "sticky-buy-bar"), /\shidden(\s|>)/);
    assert.equal(/<body[^>]*checkout-enabled/.test(html), false);
}

function assertOfferVisible(html, mode) {
    const home = readHomeHtml();
    const links = PAYMENT_LINKS[mode];
    assert.equal(/\shidden(\s|>)/.test(tagForId(home, "hero-buy")), false);
    assert.equal(/\shidden(\s|>)/.test(tagForId(home, "repeat-buy")), false);
    assert.equal(/\shidden(\s|>)/.test(tagForId(home, "sticky-buy-bar")), false);
    assert.match(html, /<body[^>]*checkout-enabled/);
    assert.match(home, /£14\.99/);
    assert.match(home, /£19\.99/);
    assert.match(home, /Launch sale/);
    assert.match(home, /\+ £3\.95 P&amp;P \(UK Tracked 48\)/);
    assert.match(home, /Total £18\.94 delivered/);
    assert.match(home, /Dispatched within 1–2 working days, then 2–3 working days by Royal Mail Tracked 48\. UK delivery only\./);
    assert.equal((home.match(/checkout-offer__dispatch/g) || []).length, 2);
    assert.equal((home.match(/postage-summary__pp/g) || []).length >= 3, true);
    assert.equal((home.match(/Total £18\.94 delivered/g) || []).length >= 5, true);
    assert.equal(home.includes("checkout-offer__uk-only"), false);
    assert.match(home, /almost black/);
    assert.match(home, /data-checkout-direct-buy/);
    assert.match(home, new RegExp(`data-checkout-direct-buy[\\s\\S]*href="${links.blue}"|href="${links.blue}"[\\s\\S]*data-checkout-direct-buy`));
    assert.equal(home.includes(links.blue), true);
    assert.equal(home.includes(links.dark_brown), true);
    assert.equal(/collection|pickup|pick-up|pick up/i.test(home), false);
    if (mode === "test") {
        assert.equal(home.includes(PAYMENT_LINKS.live.blue), false);
        assert.equal(home.includes(PAYMENT_LINKS.live.dark_brown), false);
    } else {
        assert.equal(home.includes(PAYMENT_LINKS.live.blue), true);
        assert.equal(home.includes(PAYMENT_LINKS.live.dark_brown), true);
    }
}

function assertAmazonOnly(html) {
    assert.match(html, /https:\/\/www\.amazon\.co\.uk\/dp\/B0B5S2DHV3\?th=1/);
    assert.equal(html.includes(PAYMENT_LINKS.live.blue), false);
    assert.equal(html.includes(PAYMENT_LINKS.live.dark_brown), false);
    assert.equal(html.includes("js.stripe.com"), false);
    assert.equal(html.includes("STRIPE_FLAG_URL"), false);
    assert.equal((html.match(/data-checkout-buy data-checkout-link/g) || []).length >= 3, true);
    assert.equal((html.match(/data-checkout-buy data-checkout-open/g) || []).length, 0);
    assert.equal(html.includes('data-checkout-open href="#stripe-checkout"'), false);
    assert.match(html, /id="navAction"/);
    assert.match(html, /id="stripe-checkout"/);
    assert.match(html, /id="stripe-checkout"[\s\S]*hidden/);
    assert.match(html, /id="stripeTestBanner"/);
    assert.match(html, /id="stripeTestBanner"[\s\S]*hidden/);
    assert.match(html, /\/js\/checkout-preview\.js/);
    assert.equal(html.includes(PAYMENT_LINKS.test.blue), true);
    assert.equal(html.includes(PAYMENT_LINKS.test.dark_brown), true);
    assertOfferHidden(html);
}

function assertColourCheckout(html, mode) {
    const links = PAYMENT_LINKS[mode];
    assert.equal(html.includes(links.blue), true);
    assert.equal(html.includes(links.dark_brown), true);
    assert.match(html, /id="stripe-checkout"/);
    assert.match(html, /Choose your LaunchLead/);
    assert.match(html, />Blue</);
    assert.match(html, /Dark Brown/);
    assert.match(html, /£14\.99/);
    assert.match(html, /£19\.99/);
    assert.match(html, /\+ £3\.95 P&amp;P \(UK Tracked 48\)/);
    assert.match(html, /Total £18\.94 delivered/);
    assert.match(html, /UK delivery only/);
    assert.match(html, /qty 1–10/);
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
        assert.match(html, /id="stripeTestBanner"/);
        assert.match(html, /id="stripeTestBanner"[\s\S]*hidden/);
        assert.equal(html.includes(PAYMENT_LINKS.live.blue), true);
        assert.equal(html.includes(PAYMENT_LINKS.live.dark_brown), true);
    }
    assertOfferVisible(html, mode);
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

describe("safe ?checkout=test query preview", () => {
    it("enables sandbox mode with the built-in Sandbox Blue and Dark Brown URLs", () => {
        const result = resolveCheckoutQuery("?checkout=test");
        assert.equal(result.active, true);
        assert.equal(result.enabled, true);
        assert.equal(result.mode, "test");
        assert.equal(result.showTestBanner, true);
        assert.equal(result.links.blue, PAYMENT_LINKS.test.blue);
        assert.equal(result.links.dark_brown, PAYMENT_LINKS.test.dark_brown);
        assert.equal(result.links.blue, "https://buy.stripe.com/test_dRm7sN3wReM4d2O4alfMA00");
        assert.equal(result.links.dark_brown, "https://buy.stripe.com/test_6oUcN75EZ0VefaWayJfMA01");
        assert.deepEqual(sandboxPreviewLinks(), {
            blue: PAYMENT_LINKS.test.blue,
            dark_brown: PAYMENT_LINKS.test.dark_brown,
        });
        assert.equal(isCheckoutTestPreview("checkout=TEST"), true);
        assert.equal(checkoutPreview.isCheckoutTestPreview("?checkout=test"), true);
        assert.deepEqual(checkoutPreview.sandboxPreviewState().links, sandboxPreviewLinks());

        const anchors = [
            { href: "/about", getAttribute() { return this.href; }, setAttribute(_name, value) { this.href = value; } },
            { href: "https://www.amazon.co.uk/dp/B0B5S2DHV3?th=1", getAttribute() { return this.href; }, setAttribute(_name, value) { this.href = value; } },
        ];
        checkoutPreview.persistPreviewQuery(
            { querySelectorAll() { return anchors; } },
            { search: "?checkout=test", href: "https://www.launchlead.uk/", origin: "https://www.launchlead.uk" }
        );
        assert.equal(anchors[0].href, "/about?checkout=test");
        assert.equal(anchors[1].href, "https://www.amazon.co.uk/dp/B0B5S2DHV3?th=1");
    });

    it("ignores ?checkout=live and ?checkout=true so checkout stays OFF", () => {
        for (const search of ["?checkout=live", "?checkout=true", "?checkout=1", "?checkout=sandbox", "?checkout="]) {
            const result = resolveCheckoutQuery(search);
            assert.equal(result.active, false, search);
            assert.equal(result.enabled, false, search);
            assert.equal(result.mode, "off", search);
            assert.equal(result.showTestBanner, false, search);
            assert.equal(checkoutPreview.isCheckoutTestPreview(search), false, search);
        }
        assert.equal(resolveCheckoutQuery("?checkout=live").links.blue, "");
        assert.equal(checkoutPreview.sandboxPreviewState().mode, "test");
        assert.equal(checkoutPreview.isSandboxPaymentLink(PAYMENT_LINKS.live.blue), false);
    });

    it("keeps the default page with no query param OFF", () => {
        const result = resolveCheckoutQuery("");
        assert.equal(result.active, false);
        assert.equal(result.enabled, false);
        assert.equal(result.mode, "off");
        assert.equal(isCheckoutTestPreview(""), false);
        assert.equal(checkoutPreview.isCheckoutTestPreview(""), false);
        assert.equal(resolveCheckout({}).enabled, false);
        assert.equal(resolveCheckout({}).url, AMAZON_UK_URL);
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

    it("emits Amazon URLs and hidden Sandbox preview markup when checkout is OFF", () => {
        const result = runEleventy();
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const html = readSiteHtml();
        assertAmazonOnly(html);
        assert.equal(html.includes("fetch("), false);
        assert.equal(html.includes(FLAG_URL), false);
        assert.equal(fs.existsSync(path.join(SITE, "js", "checkout-preview.js")), true);
        const previewJs = fs.readFileSync(path.join(SITE, "js", "checkout-preview.js"), "utf8");
        assert.equal(previewJs.includes(PAYMENT_LINKS.test.blue), true);
        assert.equal(previewJs.includes(PAYMENT_LINKS.test.dark_brown), true);
        assert.equal(previewJs.includes(PAYMENT_LINKS.live.blue), false);
        assert.equal(previewJs.includes(PAYMENT_LINKS.live.dark_brown), false);
        assert.match(html, /isCheckoutTestPreview/);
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
        assertOfferHidden(html);
    });

    it("keeps default-OFF homepage offer markup hidden and free of live Payment Links", () => {
        const result = runEleventy();
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const home = readHomeHtml();
        assertOfferHidden(home);
        assert.match(home, /id="hero-buy"/);
        assert.match(home, /id="repeat-buy"/);
        assert.match(home, /id="sticky-buy-bar"/);
        assert.match(home, /data-checkout-direct-buy/);
        assert.equal(home.includes(PAYMENT_LINKS.live.blue), false);
        assert.equal(home.includes(PAYMENT_LINKS.live.dark_brown), false);
        assert.match(home, /href="#"/);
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

    it("built site contains no patented claim", () => {
        const result = runBuildProd();
        assert.equal(result.status, 0, result.stderr || result.stdout);
        assertBuiltSiteHasNoPatentedClaim();
        const about = fs.readFileSync(path.join(SITE, "about", "index.html"), "utf8");
        assert.match(about, /patent pending nylon dog leads/);
        assert.match(
            about,
            /A family run business that started during the pandemic, LaunchLead Ltd is a UK based company selling our nylon dog leads with a patent pending design\./
        );
        const home = readHomeHtml();
        assert.match(home, /Our patent pending design allows for the ball to be thrown up to 50 meters/);
    });
});

function readJsonLd(html) {
    const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(match, "expected Product JSON-LD");
    return JSON.parse(match[1]);
}

describe("SEO, share assets, and checkout structured data", () => {
    it("emits Product JSON-LD without offers when checkout is OFF", () => {
        const result = runBuildProd();
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const home = readHomeHtml();
        const product = readJsonLd(home);
        assert.equal(product["@type"], "Product");
        assert.equal(product.name, "LaunchLead");
        assert.equal(product.brand.name, "LaunchLead");
        assert.equal(typeof product.description, "string");
        assert.equal(product.description.includes("patented"), false);
        assert.equal(Object.prototype.hasOwnProperty.call(product, "offers"), false);
        assert.equal(JSON.stringify(product).includes("14.99"), false);
        assert.equal(JSON.stringify(product).includes("3.95"), false);
        assert.match(home, /rel="canonical" href="https:\/\/www\.launchlead\.uk\/"/);
        assert.match(home, /<title>A dog lead that throws a tennis ball \| LaunchLead<\/title>/);
        assert.match(home, /name="description" content="A dog lead that throws a tennis ball\. LaunchLead is a 1\.2 m long nylon lead for dogs up to 30kg\. Throws up to 50 meters and eases shoulder strain while you walk\."/);
        assert.match(home, /property="og:title" content="A dog lead that throws a tennis ball \| LaunchLead"/);
        assert.match(home, /property="og:description" content="A dog lead that throws a tennis ball\. LaunchLead is a 1\.2 m long nylon lead for dogs up to 30kg\. Throws up to 50 meters and eases shoulder strain while you walk\."/);
        assert.match(home, /name="twitter:title" content="A dog lead that throws a tennis ball \| LaunchLead"/);
        assert.match(home, /name="twitter:description" content="A dog lead that throws a tennis ball\. LaunchLead is a 1\.2 m long nylon lead for dogs up to 30kg\. Throws up to 50 meters and eases shoulder strain while you walk\."/);
        assert.match(home, /<h1[^>]*>\s*A dog lead that throws a tennis ball\s*<\/h1>/);
        assert.match(home, /checkout-offer__product-line">A dog lead that throws a tennis ball</);
        assert.equal(product.description.startsWith("A dog lead that throws a tennis ball."), true);
        assert.match(home, /property="og:image" content="https:\/\/www\.launchlead\.uk\/img\/og-share\.jpg"/);
        assert.match(home, /name="twitter:card" content="summary_large_image"/);
        assert.match(home, /rel="manifest" href="\/site\.webmanifest"/);
        assert.match(home, /rel="preload"[^>]*hero-banner-product-400w\.avif/);
        assert.match(home, /checkout-test-preview/);
        assert.equal(fs.existsSync(path.join(SITE, "img", "og-share.jpg")), true);
        assert.equal(fs.existsSync(path.join(SITE, "apple-touch-icon.png")), true);
        assert.equal(fs.existsSync(path.join(SITE, "site.webmanifest")), true);
        assert.equal(fs.existsSync(path.join(SITE, "robots.txt")), true);
        assert.equal(fs.existsSync(path.join(SITE, "sitemap.xml")), true);
        const about = fs.readFileSync(path.join(SITE, "about", "index.html"), "utf8");
        assert.equal(about.includes("application/ld+json"), false);
        const sticky = home.match(/<button[^>]*data-sticky-buy[^>]*>[\s\S]*?<\/button>/);
        assert.ok(sticky);
        assert.equal(sticky[0].includes("aria-label"), false);
        assert.match(sticky[0], />\s*Buy now\s*</);
    });

    it("includes £14.99 GBP offers only when checkout is enabled at build time", () => {
        const result = runBuildProd({
            STRIPE_CHECKOUT_ENABLED: "true",
            STRIPE_CHECKOUT_MODE: "test",
        });
        assert.equal(result.status, 0, result.stderr || result.stdout);
        const product = readJsonLd(readHomeHtml());
        assert.equal(product.offers.price, "14.99");
        assert.equal(product.offers.priceCurrency, "GBP");
        assert.equal(product.offers.availability, "https://schema.org/InStock");
        assert.equal(product.offers.shippingDetails.shippingRate.value, "3.95");
        assert.equal(product.offers.shippingDetails.shippingRate.currency, "GBP");
        assert.equal(product.offers.shippingDetails.shippingDestination.addressCountry, "GB");
        assert.equal(product.description.includes("patented"), false);
    });
});

describe("thank-you page", () => {
    const THANK_YOU_COPY =
        "Thanks for your order! We'll dispatch within 1–2 working days by Royal Mail Tracked 48 and email you when it's posted. Questions: support@launchlead.uk";

    function visibleText(html) {
        return html
            .replace(/<script[\s\S]*?<\/script>/gi, " ")
            .replace(/<style[\s\S]*?<\/style>/gi, " ")
            .replace(/<[^>]+>/g, " ")
            .replace(/&amp;/g, "&")
            .replace(/&#39;/g, "'")
            .replace(/&apos;/g, "'")
            .replace(/\s+/g, " ")
            .trim();
    }

    it("builds /thank-you/ with the order copy, mailto, home link, and noindex", () => {
        const result = runBuildProd();
        assert.equal(result.status, 0, result.stderr || result.stdout);

        const thankYouPath = path.join(SITE, "thank-you", "index.html");
        assert.equal(fs.existsSync(thankYouPath), true);
        const html = fs.readFileSync(thankYouPath, "utf8");

        assert.match(html, /rel="canonical" href="https:\/\/www\.launchlead\.uk\/thank-you\/"/);
        assert.match(html, /<meta name="robots" content="noindex"/);
        assert.match(html, /href="mailto:support@launchlead\.uk"/);
        assert.match(html, /href="\/"/);
        assert.match(html, /Back to the home page/);
        assert.equal(visibleText(html).includes(THANK_YOU_COPY), true);
        assert.equal(html.includes("application/ld+json"), false);
        assert.equal(html.includes("googletagmanager"), false);
        assert.equal(html.includes("google-analytics"), false);
        assert.match(html, /id="header"/);
        assert.match(html, /<footer>/);

        const sitemap = fs.readFileSync(path.join(SITE, "sitemap.xml"), "utf8");
        assert.equal(sitemap.includes("https://www.launchlead.uk/thank-you/"), false);
        assert.equal(sitemap.includes("https://www.launchlead.uk/"), true);
        assert.equal(sitemap.includes("https://www.launchlead.uk/about/"), true);
        assert.equal(sitemap.includes("https://www.launchlead.uk/unleash/"), true);
        assert.equal(sitemap.includes("https://www.launchlead.uk/terms/"), true);

        const home = readHomeHtml();
        assert.equal(home.includes('name="robots" content="noindex"'), false);
        assert.equal(resolveCheckout({}).enabled, false);
        assertAmazonOnly(home);
    });
});

describe("returns information and terms page", () => {
    it("shows product details and cancellation info before purchase, and publishes /terms/", () => {
        const result = runBuildProd();
        assert.equal(result.status, 0, result.stderr || result.stdout);

        const home = readHomeHtml();
        assert.match(home, /Lead length: 1\.2 m\. Tennis ball not included\./);
        assert.match(home, /1\.2 m lead\. Ball not included\. 14-day returns\./);
        assert.match(home, /cancelled or returned within 14 days of delivery/);
        assert.match(home, /href="\/terms\/"/);
        assert.match(home, /\+ £3\.95 P&amp;P \(UK Tracked 48\)/);
        assert.match(home, /Total £18\.94 delivered/);
        assert.match(home, /Dispatched within 1–2 working days, then 2–3 working days by Royal Mail Tracked 48\. UK delivery only\./);
        assert.equal(home.includes("£18.94"), true);
        assert.match(home, /href="\/terms"/);
        assert.equal(resolveCheckout({}).enabled, false);
        assertAmazonOnly(home);

        const termsPath = path.join(SITE, "terms", "index.html");
        assert.equal(fs.existsSync(termsPath), true);
        const terms = fs.readFileSync(termsPath, "utf8");
        assert.match(terms, /rel="canonical" href="https:\/\/www\.launchlead\.uk\/terms\/"/);
        assert.equal(terms.includes('name="robots" content="noindex"'), false);
        assert.match(terms, /Consumer Contracts Regulations/);
        assert.match(terms, /within 14 days of delivery/);
        assert.match(terms, /mailto:support@launchlead\.uk/);
        assert.match(terms, /unused and in its original condition/);
        assert.match(terms, /with your order details first/);
        assert.match(terms, /you are responsible for the cost of returning the item/);
        assert.equal(terms.includes("Contact us to arrange your return"), false);
        assert.match(terms, /30-day short-term right to reject/);
        assert.match(terms, /Consumer Rights Act/);
        assert.match(terms, /does not apply to faulty goods/);
        assert.match(terms, /We cover the cost of returning a faulty item/);
        assert.match(terms, /Amazon's returns policy/);
        assert.match(terms, /tennis ball is not included/);
        assert.match(terms, /1\.2 m/);
        assert.match(terms, /Cancellation &amp; returns/);
        assert.match(terms, /How to return/);
        assert.match(terms, /Faulty goods/);
        assert.match(terms, /Amazon orders/);
        assert.match(terms, />Contact</);
        assert.match(home, /purchase-notes__row/);
        assert.equal(terms.includes("patented"), false);

        const sitemap = fs.readFileSync(path.join(SITE, "sitemap.xml"), "utf8");
        assert.equal(sitemap.includes("https://www.launchlead.uk/terms/"), true);
    });
});
