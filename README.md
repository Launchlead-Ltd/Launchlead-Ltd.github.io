# LaunchLead

Static Eleventy site for [www.launchlead.uk](https://www.launchlead.uk).

## Local development

```bash
npm ci
npm run tw
```

Production build:

```bash
npm run build:prod
```

## Stripe Payment Link checkout

Checkout stays **off** by default. Buy buttons keep the existing Amazon UK URL:

`https://www.amazon.co.uk/dp/B0B5S2DHV3?th=1`

A Stripe-hosted Payment Link needs no backend and no secret keys. **Never commit Stripe API keys or secrets.** Payment Link URLs are public.

### Build-time env vars

These are read when Eleventy builds the site:

| Variable | Default | Meaning |
| --- | --- | --- |
| `STRIPE_CHECKOUT_ENABLED` | unset / off | Set to the exact string `true` to bake Stripe checkout into the HTML. Any other value keeps Amazon. |
| `STRIPE_CHECKOUT_MODE` | `test` | `test` or `live`. Used only when checkout is enabled. |
| `STRIPE_PAYMENT_LINK_URL` | unset | Stripe Payment Link. Required when checkout is enabled. |
| `STRIPE_FLAG_URL` | unset | Optional public `https` JSON URL for a runtime on/off switch. See below. |

Safety checks when checkout is enabled:

- **Test mode** (the default) requires `https://buy.stripe.com/test_...`. Missing, non-Stripe, or live `buy.stripe.com` URLs fail the build. Test builds also show a clear test-mode banner.
- **Live mode** requires `https://buy.stripe.com/...` and rejects `test_` URLs.

### Preview locally in test mode

Create a test Payment Link in the Stripe Dashboard (test mode), then:

```bash
STRIPE_CHECKOUT_ENABLED=true \
STRIPE_CHECKOUT_MODE=test \
STRIPE_PAYMENT_LINK_URL='https://buy.stripe.com/test_...' \
npm run tw
```

Confirm every **Buy now** button opens the Stripe test Payment Link and that the test-mode banner is visible.

To preview the default Amazon checkout, run `npm run tw` with those variables unset.

### Enable later with GitHub Actions repository variables

Production deploys from `.github/workflows/gh-pages.yml` and leaves checkout **off** unless you set repository variables. Do not hard-code `STRIPE_CHECKOUT_ENABLED=true` in the workflow.

1. In GitHub: **Settings → Secrets and variables → Actions → Variables**.
2. Add:
   - `STRIPE_CHECKOUT_ENABLED` = `true`
   - `STRIPE_CHECKOUT_MODE` = `test` first, then `live` when ready
   - `STRIPE_PAYMENT_LINK_URL` = the matching Payment Link
3. Re-run the GitHub Pages workflow, or push to `main`.

These are repository **variables**, not secrets. The Payment Link URL is public in the built HTML.

To turn checkout off again, set `STRIPE_CHECKOUT_ENABLED` to anything other than `true` (or delete it) and rebuild.

### Optional zero-redeploy JSON flag

If you want to toggle checkout **without rebuilding**, set the repository variable `STRIPE_FLAG_URL` to a public JSON file, for example a GitHub Gist raw URL.

The JSON must look like:

```json
{
  "enabled": false,
  "mode": "test",
  "paymentLinkUrl": "https://buy.stripe.com/test_..."
}
```

When `STRIPE_FLAG_URL` is set, the built pages include a tiny client-side script. It fetches that JSON with a 2 second timeout and `cache: 'no-store'`, applies the same test/live URL rules, and updates the three Buy now links plus the test-mode banner.

- `enabled: false` switches the buttons back to Amazon UK.
- `enabled: true` with `mode: "test"` requires `https://buy.stripe.com/test_...`.
- `enabled: true` with `mode: "live"` requires `https://buy.stripe.com/...` and rejects `test_` URLs.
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
