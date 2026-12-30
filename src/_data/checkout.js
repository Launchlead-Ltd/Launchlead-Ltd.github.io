const {
    resolveCheckout,
    clientCheckoutConfig,
} = require("../../lib/stripe-checkout");

module.exports = function () {
    const checkout = resolveCheckout(process.env);
    const clientConfig = clientCheckoutConfig(checkout);
    return {
        ...checkout,
        runtimeFlagUrlJson: JSON.stringify(checkout.runtimeFlagUrl || ""),
        amazonUrlJson: JSON.stringify(checkout.amazonUrl),
        clientConfigJson: JSON.stringify(clientConfig),
        showCheckoutUi: Boolean(checkout.enabled || checkout.runtimeFlagUrl),
    };
};
