const { resolveCheckout } = require("../../lib/stripe-checkout");

const site = require("./site.json");

module.exports = function () {
    const checkout = resolveCheckout(process.env);
    const product = {
        "@context": "https://schema.org",
        "@type": "Product",
        name: "LaunchLead",
        image: [
            "https://www.launchlead.uk/img/og-share.jpg",
            "https://www.launchlead.uk/img/hero-banner-product.png",
        ],
        brand: {
            "@type": "Brand",
            name: "LaunchLead",
        },
        description: site.defaultDescription,
    };

    // Offers are baked in only when checkout is enabled at build time.
    // The ?checkout=test preview never changes this static JSON-LD.
    if (checkout.enabled) {
        product.offers = {
            "@type": "Offer",
            url: "https://www.launchlead.uk/",
            priceCurrency: "GBP",
            price: "14.99",
            availability: "https://schema.org/InStock",
            shippingDetails: {
                "@type": "OfferShippingDetails",
                shippingRate: {
                    "@type": "MonetaryAmount",
                    value: "3.95",
                    currency: "GBP",
                },
                shippingDestination: {
                    "@type": "DefinedRegion",
                    addressCountry: "GB",
                },
            },
        };
    }

    return product;
};
