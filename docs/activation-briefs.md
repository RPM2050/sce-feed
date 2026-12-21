# Activation briefs (Rob's standing directive, Dec 21 2026)

Preparation is authorized; activation needs Rob's explicit approval. Each brief below answers Rob's seven questions. Nothing here is active.

## W-11 SL-1050K share link (`sce406.com/p/sl-1050k/`)
- **What it does:** one static page holding photo-preview tags. A visitor who opens it is sent straight on to the SL-1050K product page.
- **Trigger:** someone opens or shares the link (Marketplace, Facebook, a text, the QR code).
- **Information accessed:** none. It reads only the `?src=` tag in its own address.
- **What it can change:** nothing. It sends no messages and creates no records.
- **Cost:** $0 (existing Cloudflare Pages hosting).
- **How to disable:** republish without `p/sl-1050k/`, or roll back to the previous main commit. Old links then open the home page.
- **Test results:** test_marketing 11/11. The preview tags name the product, the $15,000 price, the forks and the Kubota engine, with no private data. The link lands on the product page on phone and desktop.

## W-12 Lead-source tracking
- **What it does:** remembers where a visitor came from for that browser session (`?src=` tag, else the referring site, else "direct"). It adds "Lead source: …" at the start of the notes of any request the visitor chooses to send.
- **Trigger:** the visitor opens the site, then submits a form themselves.
- **Information accessed:** the page address and referrer, kept only in the browser session. No cookies, no third-party trackers, no personal data beyond what the visitor types into the form.
- **What it can change:** one extra phrase in the notes of the visitor's own request in RPM.
- **Cost:** $0.
- **How to disable:** roll back main to the previous commit. Requests keep working without the phrase.
- **Test results:** test_marketing 11/11 (qr tag reaches RPM, offer note kept, input cleaned, "direct" default). Product audit 367/367 and full regression green.

## W-13 Page-view counting (Cloudflare Web Analytics)
- **What it does:** counts page views and visits per page, with no cookies and no personal data. Cloudflare's own script is injected on Pages.
- **Trigger:** a page load on sce406.com.
- **Information accessed:** page address, referrer, rough country and device type (Cloudflare's aggregate data).
- **What it can change:** nothing on the site or in RPM.
- **Cost:** $0 (free Cloudflare feature).
- **How to disable:** one switch in the Cloudflare dashboard: Pages project → Metrics → Web Analytics → Disable.
- **Test results:** not testable before it is switched on (dashboard only). After switch-on, verify within 24 h that views appear and the site is unchanged.
