# LaunchLead

Static Eleventy site for [www.launchlead.uk](https://www.launchlead.uk).

## Local development

```bash
npm ci
npm run tw
```

Production build:

```bash
npm run build
```

## Stripe Payment Link checkout

Checkout stays **off** by default. Buy buttons keep the existing Amazon UK URL:

`https://www.amazon.co.uk/dp/B0B5S2DHV3?th=1`

When checkout is on, the homepage shows the launch price next to the product image, an inline Blue / Dark Brown choice, and a Buy now button that opens the matching Stripe Payment Link. Other **Buy now** buttons still open the colour picker. A sticky buy bar appears on small screens, and the price block is repeated further down the homepage. In-stock colours are Blue and Dark Brown only. The launch offer is **£14.99** (from **£19.99** RRP) plus **£3.95 P&P (UK Tracked 48)**, with a **Total £18.94 delivered** shown in the buy area. Price blocks note: Dispatched within 1–2 working days, then 2–3 working days by Royal Mail Tracked 48. UK delivery only.

A Stripe-hosted Payment Link needs no backend and no secret keys. **Never commit Stripe API keys or secrets.** Payment Link URLs are public.

### Flip checkout on or off

GitHub repo **Variables** (not secrets), then rebuild:

1. **Test / Sandbox:** `STRIPE_CHECKOUT_ENABLED=true` and `STRIPE_CHECKOUT_MODE=test`
2. **Live:** `STRIPE_CHECKOUT_ENABLED=true` and `STRIPE_CHECKOUT_MODE=live`
3. **Off:** unset `STRIPE_CHECKOUT_ENABLED`, or set it to anything other than `true`

The four verified Payment Links are already built into `lib/stripe-checkout.js`, so you do not need to paste URLs to turn checkout on.

### Built-in Payment Links

| Mode | Blue | Dark Brown |
| --- | --- | --- |
| `live` | `https://buy.stripe.com/dRm9AU5VH5if2QN0hs5Rm00` | `https://buy.stripe.com/eVqbJ2abXaCz62Z9S25Rm01` |
| `test` | `https://buy.stripe.com/test_dRm7sN3wReM4d2O4alfMA00` | `https://buy.stripe.com/test_6oUcN75EZ0VefaWayJfMA01` |

### Build-time env vars

These are read when Eleventy builds the site:

| Variable | Default | Meaning |
| --- | --- | --- |
| `STRIPE_CHECKOUT_ENABLED` | unset / off | Set to the exact string `true` to bake Stripe checkout into the HTML. Any other value keeps Amazon. |
| `STRIPE_CHECKOUT_MODE` | `test` | `test` or `live`. Used only when checkout is enabled. |
| `STRIPE_PAYMENT_LINK_BLUE_URL` | built-in for the mode | Optional Blue Payment Link override. |
| `STRIPE_PAYMENT_LINK_DARK_BROWN_URL` | built-in for the mode | Optional Dark Brown Payment Link override. |
| `STRIPE_PAYMENT_LINK_URL` | unset | Optional legacy override applied to both colours when a per-colour URL is not set. |
| `STRIPE_FLAG_URL` | unset | Optional public `https` JSON URL for a runtime on/off switch. See below. |

Safety checks when checkout is enabled:

- **Test mode** (the default) requires `https://buy.stripe.com/test_...`. Non-Stripe or live `buy.stripe.com` URLs fail the build. Test builds also show a clear test-mode banner.
- **Live mode** requires `https://buy.stripe.com/...` and rejects `test_` URLs.

### Preview locally in test mode

```bash
STRIPE_CHECKOUT_ENABLED=true \
STRIPE_CHECKOUT_MODE=test \
npm run tw
```

Confirm every **Buy now** button opens the Blue / Dark Brown picker, each colour continues to the matching Stripe test Payment Link, and the test-mode banner is visible.

To preview the default Amazon checkout, run `npm run tw` with those variables unset.

### Sandbox testing on the live site

Checkout stays off for normal visitors. To click through the Sandbox Blue / Dark Brown flow on a phone or desktop without turning checkout on for everyone, open:

`https://www.launchlead.uk/?checkout=test`

That query parameter is test-only:

- It enables the Test Mode banner, homepage price and Buy blocks, sticky buy bar, and the Blue / Dark Brown colour picker.
- It uses only the built-in Sandbox Payment Links.
- `?checkout=live`, `?checkout=true`, and any other value are ignored.
- Query parameters never turn on live checkout and never override Payment Link URLs.

Internal links keep `?checkout=test` while you move between pages.

### Enable later with GitHub Actions repository variables

Production deploys from `.github/workflows/gh-pages.yml` and leaves checkout **off** unless you set repository variables. Do not hard-code `STRIPE_CHECKOUT_ENABLED=true` in the workflow.

1. In GitHub: **Settings → Secrets and variables → Actions → Variables**.
2. Add `STRIPE_CHECKOUT_ENABLED=true` and `STRIPE_CHECKOUT_MODE=test` first, then `live` when ready.
3. Re-run the GitHub Pages workflow, or push to `main`.

These are repository **variables**, not secrets. The Payment Link URLs are public in the built HTML.

To turn checkout off again, set `STRIPE_CHECKOUT_ENABLED` to anything other than `true` (or delete it) and rebuild.

### Optional zero-redeploy JSON flag

If you want to toggle checkout **without rebuilding**, set the repository variable `STRIPE_FLAG_URL` to a public JSON file, for example a GitHub Gist raw URL.

The JSON can be as small as:

```json
{ "enabled": true, "mode": "test" }
```

or:

```json
{ "enabled": true, "mode": "live" }
```

Optional per-colour overrides are still validated as `https://buy.stripe.com/...`, and `test_` must match `"mode": "test"`:

```json
{
  "enabled": true,
  "mode": "test",
  "paymentLinks": {
    "blue": "https://buy.stripe.com/test_...",
    "dark_brown": "https://buy.stripe.com/test_..."
  }
}
```

When `STRIPE_FLAG_URL` is set, the built pages include a tiny client-side script. It fetches that JSON with a 2 second timeout and `cache: 'no-store'`, applies the same test/live URL rules, and updates the Buy now buttons, homepage price blocks, sticky buy bar, colour picker, and test-mode banner.

- `enabled: false` switches the buttons back to Amazon UK.
- `enabled: true` with `mode: "test"` uses the built-in test links unless valid overrides are supplied.
- `enabled: true` with `mode: "live"` uses the built-in live links and rejects `test_` URLs.
- If the fetch fails, times out, or the JSON is invalid, the page stays on the build-time default (Amazon UK, unless you also enabled checkout at build time).

Leave `STRIPE_CHECKOUT_ENABLED` unset when you only want the runtime flag. The first paint then stays on Amazon until a valid enabled JSON payload arrives.

When `STRIPE_FLAG_URL` is unset, the site emits no flag-fetch script.

The JSON host must allow browser `GET` requests (CORS). GitHub Gist raw URLs usually do.

Local preview of the runtime flag:

```bash
STRIPE_FLAG_URL='https://gist.githubusercontent.com/.../raw/stripe-flag.json' \
npm run tw
```

## Tests

```bash
npm test
```

CI runs `npm test` before publishing `_site`.
