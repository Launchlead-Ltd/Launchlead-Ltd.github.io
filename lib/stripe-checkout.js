"use strict";

const AMAZON_UK_URL = "https://www.amazon.co.uk/dp/B0B5S2DHV3?th=1";
const STRIPE_HOST = "buy.stripe.com";
const TEST_PATH_PREFIX = "/test_";
const COLOURS = ["blue", "dark_brown"];

const PAYMENT_LINKS = {
    live: {
        blue: "https://buy.stripe.com/dRm9AU5VH5if2QN0hs5Rm00",
        dark_brown: "https://buy.stripe.com/eVqbJ2abXaCz62Z9S25Rm01",
    },
    test: {
        blue: "https://buy.stripe.com/test_dRm7sN3wReM4d2O4alfMA00",
        dark_brown: "https://buy.stripe.com/test_6oUcN75EZ0VefaWayJfMA01",
    },
};

function trimEnv(value) {
    return typeof value === "string" ? value.trim() : "";
}

function parseHttpsUrl(value) {
    if (typeof value !== "string" || value.trim() === "") {
        return null;
    }

    try {
        const parsed = new URL(value.trim());
        if (parsed.protocol !== "https:") {
            return null;
        }
        if (parsed.username || parsed.password) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

function validatePaymentLinkUrl(url, mode) {
    const parsed = parseHttpsUrl(url);
    if (!parsed) {
        return {
            ok: false,
            error: "Payment Link must be a valid https URL.",
        };
    }

    if (parsed.hostname !== STRIPE_HOST) {
        return {
            ok: false,
            error: "Payment Link must be a https://buy.stripe.com/ URL.",
        };
    }

    const path = parsed.pathname || "";
    if (path === "/" || path === "") {
        return {
            ok: false,
            error: "Payment Link is missing the Payment Link path.",
        };
    }

    const isTestLink = path.startsWith(TEST_PATH_PREFIX) && path.length > TEST_PATH_PREFIX.length;

    if (mode === "test") {
        if (!isTestLink) {
            return {
                ok: false,
                error: "Test mode requires a https://buy.stripe.com/test_... Payment Link. Live buy.stripe.com URLs are rejected.",
            };
        }
    } else if (mode === "live") {
        if (path.startsWith(TEST_PATH_PREFIX)) {
            return {
                ok: false,
                error: "Live mode rejects test_ Payment Links. Use a live https://buy.stripe.com/... URL.",
            };
        }
    } else {
        return {
            ok: false,
            error: "Checkout mode must be 'test' or 'live'.",
        };
    }

    return { ok: true, url: parsed.toString() };
}

function validateFlagUrl(url) {
    const parsed = parseHttpsUrl(url);
    if (!parsed) {
        throw new Error("STRIPE_FLAG_URL must be a valid https URL.");
    }
    return parsed.toString();
}

function defaultLinksForMode(mode) {
    const defaults = PAYMENT_LINKS[mode];
    if (!defaults) {
        throw new Error("Checkout mode must be 'test' or 'live'.");
    }
    return { blue: defaults.blue, dark_brown: defaults.dark_brown };
}

function readOverride(value) {
    const trimmed = trimEnv(value);
    return trimmed === "" ? "" : trimmed;
}

function resolvePaymentLinks(mode, overrides = {}) {
    const defaults = defaultLinksForMode(mode);
    const legacy = readOverride(overrides.paymentLinkUrl);
    const links = {};

    for (const colour of COLOURS) {
        const colourOverride = readOverride(overrides[colour]);
        const candidate = colourOverride || legacy || defaults[colour];
        const validated = validatePaymentLinkUrl(candidate, mode);
        if (!validated.ok) {
            throw new Error(`Invalid ${colour} Payment Link: ${validated.error}`);
        }
        links[colour] = validated.url;
    }

    return links;
}

function checkoutState({ enabled, mode, links, runtimeFlagUrl }) {
    if (!enabled) {
        return {
            enabled: false,
            mode: "off",
            url: AMAZON_UK_URL,
            links: { blue: "", dark_brown: "" },
            showTestBanner: false,
            runtimeFlagUrl,
            amazonUrl: AMAZON_UK_URL,
        };
    }

    return {
        enabled: true,
        mode,
        url: links.blue,
        links,
        showTestBanner: mode === "test",
        runtimeFlagUrl,
        amazonUrl: AMAZON_UK_URL,
    };
}

function resolveCheckout(env = process.env) {
    const rawFlagUrl = trimEnv(env.STRIPE_FLAG_URL);
    const runtimeFlagUrl = rawFlagUrl ? validateFlagUrl(rawFlagUrl) : "";

    if (env.STRIPE_CHECKOUT_ENABLED !== "true") {
        return checkoutState({
            enabled: false,
            runtimeFlagUrl,
        });
    }

    const mode = trimEnv(env.STRIPE_CHECKOUT_MODE) || "test";
    if (mode !== "test" && mode !== "live") {
        throw new Error("STRIPE_CHECKOUT_MODE must be 'test' or 'live'.");
    }

    const links = resolvePaymentLinks(mode, {
        blue: env.STRIPE_PAYMENT_LINK_BLUE_URL,
        dark_brown: env.STRIPE_PAYMENT_LINK_DARK_BROWN_URL,
        paymentLinkUrl: env.STRIPE_PAYMENT_LINK_URL,
    });

    return checkoutState({
        enabled: true,
        mode,
        links,
        runtimeFlagUrl,
    });
}

function readRuntimeOverrides(payload) {
    const nested = payload.paymentLinks && typeof payload.paymentLinks === "object" && !Array.isArray(payload.paymentLinks)
        ? payload.paymentLinks
        : {};

    return {
        blue: payload.blueUrl || payload.bluePaymentLinkUrl || nested.blue,
        dark_brown: payload.darkBrownUrl || payload.dark_brown || nested.dark_brown || nested.darkBrown,
        paymentLinkUrl: payload.paymentLinkUrl,
    };
}

function parseRuntimeFlag(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return { ok: false, error: "Runtime flag JSON must be an object." };
    }

    if (payload.enabled === false) {
        return {
            ok: true,
            enabled: false,
            mode: "off",
            url: AMAZON_UK_URL,
            links: { blue: "", dark_brown: "" },
            showTestBanner: false,
        };
    }

    if (payload.enabled !== true) {
        return { ok: false, error: "Runtime flag JSON must set enabled to true or false." };
    }

    const mode = payload.mode == null || payload.mode === "" ? "test" : payload.mode;
    if (mode !== "test" && mode !== "live") {
        return { ok: false, error: "Runtime flag mode must be 'test' or 'live'." };
    }

    try {
        const links = resolvePaymentLinks(mode, readRuntimeOverrides(payload));
        return {
            ok: true,
            enabled: true,
            mode,
            url: links.blue,
            links,
            showTestBanner: mode === "test",
        };
    } catch (error) {
        return { ok: false, error: error.message };
    }
}

function sandboxPreviewLinks() {
    return {
        blue: PAYMENT_LINKS.test.blue,
        dark_brown: PAYMENT_LINKS.test.dark_brown,
    };
}

function isCheckoutTestPreview(search) {
    if (typeof search !== "string" || search === "") {
        return false;
    }

    try {
        const params = new URLSearchParams(search.charAt(0) === "?" ? search.slice(1) : search);
        const value = params.get("checkout");
        return typeof value === "string" && value.trim().toLowerCase() === "test";
    } catch {
        return false;
    }
}

function resolveCheckoutQuery(search) {
    if (!isCheckoutTestPreview(search)) {
        return {
            active: false,
            enabled: false,
            mode: "off",
            links: { blue: "", dark_brown: "" },
            showTestBanner: false,
        };
    }

    const links = sandboxPreviewLinks();
    return {
        active: true,
        enabled: true,
        mode: "test",
        links,
        url: links.blue,
        showTestBanner: true,
    };
}

function clientCheckoutConfig(checkout) {
    return {
        enabled: Boolean(checkout.enabled),
        mode: checkout.enabled ? checkout.mode : "off",
        links: checkout.enabled ? checkout.links : { blue: "", dark_brown: "" },
        defaults: checkout.runtimeFlagUrl ? PAYMENT_LINKS : null,
        sandboxPreview: sandboxPreviewLinks(),
        amazonUrl: AMAZON_UK_URL,
        colours: COLOURS,
    };
}

module.exports = {
    AMAZON_UK_URL,
    COLOURS,
    PAYMENT_LINKS,
    resolveCheckout,
    resolvePaymentLinks,
    validatePaymentLinkUrl,
    validateFlagUrl,
    parseRuntimeFlag,
    clientCheckoutConfig,
    sandboxPreviewLinks,
    isCheckoutTestPreview,
    resolveCheckoutQuery,
};
