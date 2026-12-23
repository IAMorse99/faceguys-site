/* The pre-order form that opens on our own page (Stripe embedded checkout).
   GET  → tells the page whether it is switched on. POST {brand} → starts a checkout.
   Until both keys are in Netlify → Project configuration → Environment variables,
   the page keeps using the ordinary Stripe payment links.
     STRIPE_SECRET_KEY        a restricted key ("rk_live_…") that can only write Checkout Sessions
     STRIPE_PUBLISHABLE_KEY   "pk_live_…" (safe to be public) */
const BRANDS = {
  Faceguys: { site: "https://faceguys.com", button: "#0A0A0A" },
  Facegals: { site: "https://facegals.com", button: "#C9245A" },
};
const OURS = /^https:\/\/(www\.)?face(guys|gals)\.com$/;
const NOTE = "Refundable $5 deposit. Ships by May 2027. Full refund any time before shipping.";
const json = (statusCode, o) => ({ statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(o) });

export const handler = async (event) => {
  const sk = process.env.STRIPE_SECRET_KEY, pk = process.env.STRIPE_PUBLISHABLE_KEY;
  const on = Boolean(sk && pk);
  if (event.httpMethod === "GET") return json(200, on ? { on, pk } : { on });
  if (event.httpMethod !== "POST") return json(405, { error: "not allowed" });
  if (!OURS.test(event.headers.origin || "")) return json(403, { error: "not allowed" });
  if (!on) return json(503, { error: "not set up" });

  let brand;
  try { brand = JSON.parse(event.body || "{}").brand; } catch { /* handled below */ }
  if (!Object.hasOwn(BRANDS, brand ?? "")) return json(400, { error: "unknown brand" });
  const b = BRANDS[brand], name = `${brand} pre-order deposit`;

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${sk}`, "Stripe-Version": "2026-12-16.endive", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      mode: "payment",
      ui_mode: "embedded_page",
      return_url: `${b.site}/thanks`,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": "500",
      "line_items[0][price_data][product_data][name]": name,
      "line_items[0][adjustable_quantity][enabled]": "true",
      "line_items[0][adjustable_quantity][minimum]": "1",
      "line_items[0][adjustable_quantity][maximum]": "99",
      "allowed_payment_method_types[0]": "card",
      "allowed_payment_method_types[1]": "link",
      "shipping_address_collection[allowed_countries][0]": "US",
      customer_creation: "always",
      "metadata[brand]": brand,
      "payment_intent_data[description]": name,
      "payment_intent_data[metadata][brand]": brand,
      "custom_text[submit][message]": NOTE,
      "branding_settings[display_name]": brand,
      "branding_settings[background_color]": "#FFFFFF",
      "branding_settings[button_color]": b.button,
      "branding_settings[border_style]": "pill",
      "branding_settings[font_family]": "be_vietnam_pro",
    }),
  });
  const s = await res.json().catch(() => ({}));
  if (!res.ok || !s.client_secret) {
    console.error("Stripe error", res.status, s.error?.message);
    return json(502, { error: "could not start checkout" });
  }
  return json(200, { clientSecret: s.client_secret });
};
