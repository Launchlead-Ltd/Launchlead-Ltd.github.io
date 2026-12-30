"use strict";

const AMAZON_UK_URL = "https://www.amazon.co.uk/dp/B0B5S2DHV3?th=1";
const STRIPE_HOST = "buy.stripe.com";
const TEST_PATH_PREFIX = "/test_";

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
            error: "STRIPE_PAYMENT_LINK_URL must be a valid https URL.",
        };
    }

    if (parsed.hostname !== STRIPE_HOST) {
        return {
            ok: false,
            error: "STRIPE_PAYMENT_LINK_URL must be a https://buy.stripe.com/ Payment Link.",
        };
    }

    const path = parsed.pathname || "";
    if (path === "/" || path === "") {
        return {
            ok: false,
            error: "STRIPE_PAYMENT_LINK_URL is missing the Payment Link path.",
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

function resolveCheckout(env = process.env) {
    const rawFlagUrl = trimEnv(env.STRIPE_FLAG_URL);
    const runtimeFlagUrl = rawFlagUrl ? validateFlagUrl(rawFlagUrl) : "";

    if (env.STRIPE_CHECKOUT_ENABLED !== "true") {
        return {
            enabled: false,
            mode: "off",
            url: AMAZON_UK_URL,
            showTestBanner: false,
            runtimeFlagUrl,
            amazonUrl: AMAZON_UK_URL,
        };
    }

    const mode = trimEnv(env.STRIPE_CHECKOUT_MODE) || "test";
    if (mode !== "test" && mode !== "live") {
        throw new Error("STRIPE_CHECKOUT_MODE must be 'test' or 'live'.");
    }

    const paymentLinkUrl = trimEnv(env.STRIPE_PAYMENT_LINK_URL);
    if (!paymentLinkUrl) {
        throw new Error(
            "STRIPE_CHECKOUT_ENABLED is true, but STRIPE_PAYMENT_LINK_URL is missing."
        );
    }

    const validated = validatePaymentLinkUrl(paymentLinkUrl, mode);
    if (!validated.ok) {
        throw new Error(validated.error);
    }

    return {
        enabled: true,
        mode,
        url: validated.url,
        showTestBanner: mode === "test",
        runtimeFlagUrl,
        amazonUrl: AMAZON_UK_URL,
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

    const validated = validatePaymentLinkUrl(payload.paymentLinkUrl, mode);
    if (!validated.ok) {
        return { ok: false, error: validated.error };
    }

    return {
        ok: true,
        enabled: true,
        mode,
        url: validated.url,
        showTestBanner: mode === "test",
    };
}

module.exports = {
    AMAZON_UK_URL,
    resolveCheckout,
    validatePaymentLinkUrl,
    validateFlagUrl,
    parseRuntimeFlag,
};
