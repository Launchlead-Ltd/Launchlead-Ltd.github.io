(function (root) {
    "use strict";

    var SANDBOX_BLUE = "https://buy.stripe.com/test_dRm7sN3wReM4d2O4alfMA00";
    var SANDBOX_DARK_BROWN = "https://buy.stripe.com/test_6oUcN75EZ0VefaWayJfMA01";

    function isCheckoutTestPreview(search) {
        if (typeof search !== "string" || search === "") {
            return false;
        }

        try {
            var params = new URLSearchParams(search.charAt(0) === "?" ? search.slice(1) : search);
            var value = params.get("checkout");
            return typeof value === "string" && value.trim().toLowerCase() === "test";
        } catch (err) {
            return false;
        }
    }

    function isSandboxPaymentLink(url) {
        if (typeof url !== "string" || url.trim() === "") {
            return false;
        }

        try {
            var parsed = new URL(url.trim());
            return (
                parsed.protocol === "https:" &&
                parsed.hostname === "buy.stripe.com" &&
                parsed.pathname.indexOf("/test_") === 0 &&
                parsed.pathname.length > 6 &&
                !parsed.username &&
                !parsed.password
            );
        } catch (err) {
            return false;
        }
    }

    function sandboxPreviewLinks() {
        return {
            blue: SANDBOX_BLUE,
            dark_brown: SANDBOX_DARK_BROWN,
        };
    }

    function sandboxPreviewState() {
        var links = sandboxPreviewLinks();
        if (!isSandboxPaymentLink(links.blue) || !isSandboxPaymentLink(links.dark_brown)) {
            return null;
        }

        return {
            enabled: true,
            mode: "test",
            links: links,
            showTestBanner: true,
        };
    }

    function persistPreviewQuery(doc, loc) {
        if (!doc || !loc || !isCheckoutTestPreview(loc.search)) {
            return;
        }

        var anchors = doc.querySelectorAll("a[href]");
        for (var i = 0; i < anchors.length; i++) {
            var href = anchors[i].getAttribute("href");
            if (!href || href.charAt(0) === "#" || href.indexOf("mailto:") === 0 || href.indexOf("tel:") === 0) {
                continue;
            }

            try {
                var url = new URL(href, loc.href);
                if (url.origin !== loc.origin) {
                    continue;
                }
                url.searchParams.set("checkout", "test");
                anchors[i].setAttribute("href", url.pathname + url.search + url.hash);
            } catch (err) {
                /* Keep the original href if it cannot be parsed. */
            }
        }
    }

    var api = {
        isCheckoutTestPreview: isCheckoutTestPreview,
        isSandboxPaymentLink: isSandboxPaymentLink,
        sandboxPreviewLinks: sandboxPreviewLinks,
        sandboxPreviewState: sandboxPreviewState,
        persistPreviewQuery: persistPreviewQuery,
    };

    if (typeof module === "object" && module.exports) {
        module.exports = api;
    }

    root.LaunchLeadCheckoutPreview = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
