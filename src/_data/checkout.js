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
        // Hidden checkout UI stays in the default-OFF HTML so ?checkout=test
        // can open the Sandbox colour picker without a rebuild.
        showCheckoutUi: true,
    };
};
