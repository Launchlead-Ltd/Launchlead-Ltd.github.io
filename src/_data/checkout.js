const { resolveCheckout } = require("../../lib/stripe-checkout");

module.exports = function () {
    const checkout = resolveCheckout(process.env);
    return {
        ...checkout,
        runtimeFlagUrlJson: JSON.stringify(checkout.runtimeFlagUrl || ""),
        amazonUrlJson: JSON.stringify(checkout.amazonUrl),
    };
};
