/* Stripe calls this after a pre-order is paid (event "checkout.session.completed").
   It checks the call really came from Stripe, then sends the order confirmation through Resend.
   Needs in Netlify → Project configuration → Environment variables:
     RESEND_API_KEY          (already there for the waitlist email)
     STRIPE_WEBHOOK_SECRET   (the "whsec_…" signing secret of the Stripe webhook) */
import { createHmac, timingSafeEqual } from "node:crypto";

const BRANDS = {
  Faceguys: {
    name: "Faceguys", domain: "faceguys.com", from: "Faceguys <hello@faceguys.com>", logo: "logo-faceguys.png", logoW: 272, logoH: 70,
    page: "#0A0A0A", mark: "#FFFFFF", ink: "#FFFFFF", ink2: "#D2D2D2", muted: "#9C9C9C", line: "#2A2A2A",
  },
  Facegals: {
    name: "Facegals", domain: "facegals.com", from: "Facegals <hello@facegals.com>", logo: "logo-facegals.png", logoW: 272, logoH: 72,
    page: "#FBE3EA", mark: "#C9245A", ink: "#2B1E22", ink2: "#56424A", muted: "#75606A", line: "#EFC3D0",
  },
};
const SUBJECT = "Your pre-order is in!";
const HELP = "hello@faceguys.com";
const F = "font-family:'Poppins',Helvetica,Arial,sans-serif;";

export const html = (b, amount) => {
  const SITE = `https://${b.domain}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${SUBJECT}</title>
<style>
  @font-face{font-family:"Poppins";src:url(${SITE}/fonts/poppins-latin-400-normal.woff2) format("woff2");font-weight:400}
  @font-face{font-family:"Poppins";src:url(${SITE}/fonts/poppins-latin-600-normal.woff2) format("woff2");font-weight:600}
  @font-face{font-family:"Poppins";src:url(${SITE}/fonts/poppins-latin-700-normal.woff2) format("woff2");font-weight:700}
  body{margin:0;padding:0;background:${b.page}}
</style>
</head>
<body style="margin:0;padding:0;background:${b.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">We got your ${amount} deposit. Ships by May 2027.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${b.page};">
  <tr>
    <td align="center" style="padding:36px 20px 44px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
        <tr>
          <td align="center" style="padding-bottom:22px;">
            <img src="${SITE}/email/${b.logo}" width="${b.logoW}" height="${b.logoH}" alt="${b.name}" style="display:block;margin:0 auto;border:0;width:${b.logoW}px;height:${b.logoH}px;font-family:'Arial Black',Arial,sans-serif;font-size:32px;line-height:${b.logoH}px;color:${b.mark};text-align:center;">
          </td>
        </tr>
        <tr>
          <td style="padding-bottom:30px;">
            <img src="${SITE}/email/waitlist-photo.jpg" width="480" alt="The ${b.name} team with the boxes and wipe packs" style="display:block;width:100%;max-width:480px;height:auto;border:0;border-radius:28px;">
          </td>
        </tr>
        <tr>
          <td align="center" style="${F}font-weight:700;font-size:34px;line-height:1.08;letter-spacing:-.03em;color:${b.ink};padding:0 6px 14px;">Your pre-order is&nbsp;in!</td>
        </tr>
        <tr>
          <td align="center" style="${F}font-size:19px;line-height:1.5;color:${b.ink2};padding:0 10px 26px;">Thanks for being one of the first.</td>
        </tr>
        <tr>
          <td style="padding:0 0 26px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${b.line};border-bottom:1px solid ${b.line};">
              <tr>
                <td style="${F}font-size:16px;line-height:1.5;color:${b.ink2};padding:16px 4px 4px;">Deposit paid</td>
                <td align="right" style="${F}font-weight:600;font-size:16px;line-height:1.5;color:${b.ink};padding:16px 4px 4px;">${amount}</td>
              </tr>
              <tr>
                <td style="${F}font-size:16px;line-height:1.5;color:${b.ink2};padding:4px 4px 16px;">Ships by</td>
                <td align="right" style="${F}font-weight:600;font-size:16px;line-height:1.5;color:${b.ink};padding:4px 4px 16px;">May 2027</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="${F}font-size:17px;line-height:1.55;color:${b.ink2};padding:0 10px 8px;">We&rsquo;ll email you before your order ships.</td>
        </tr>
        <tr>
          <td align="center" style="${F}font-weight:600;font-size:17px;line-height:1.55;color:${b.ink};padding:0 10px 34px;">Team ${b.name}</td>
        </tr>
        <tr>
          <td align="center" style="border-top:1px solid ${b.line};${F}font-size:12px;line-height:1.6;color:${b.muted};padding:20px 10px 0;">Full refund any time before shipping. Email <a href="mailto:${HELP}" style="color:${b.muted};">${HELP}</a>.</td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
};

const text = (b, amount) => `Your pre-order is in!

Thanks for being one of the first.

Deposit paid: ${amount}
Ships by: May 2027

We'll email you before your order ships.

Team ${b.name}

Full refund any time before shipping. Email ${HELP}.`;

/* Stripe signs each call: header "t=<time>,v1=<hmac of time.body>" */
const signedByStripe = (body, header, secret) => {
  const parts = String(header || "").split(",").map((p) => p.split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const want = createHmac("sha256", secret).update(`${t}.${body}`, "utf8").digest();
  return parts.some(([k, v]) => {
    if (k !== "v1" || !v) return false;
    const got = Buffer.from(v, "hex");
    return got.length === want.length && timingSafeEqual(got, want);
  });
};

export const handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "POST only" };
  const secret = process.env.STRIPE_WEBHOOK_SECRET, key = process.env.RESEND_API_KEY;
  if (!secret || !key) {
    console.error("STRIPE_WEBHOOK_SECRET or RESEND_API_KEY is not set in Netlify");
    return { statusCode: 500, body: "not set up" };
  }
  const body = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : event.body || "";
  if (!signedByStripe(body, event.headers["stripe-signature"], secret)) return { statusCode: 400, body: "bad signature" };

  let ev;
  try { ev = JSON.parse(body); } catch { return { statusCode: 400, body: "bad payload" }; }
  if (!["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(ev.type)) return { statusCode: 200, body: "ignored" };

  const s = ev.data.object;
  if (s.payment_status !== "paid" || !BRANDS[s.metadata?.brand]) return { statusCode: 200, body: "not a paid pre-order" };
  const to = s.customer_details?.email;
  if (!to) return { statusCode: 200, body: "no email" };

  const b = BRANDS[s.metadata.brand];
  const amount = new Intl.NumberFormat("en-US", { style: "currency", currency: (s.currency || "usd").toUpperCase() }).format(s.amount_total / 100);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `order-${s.id}`.slice(0, 256) },   // Stripe may call twice; one order, one email
    body: JSON.stringify({ from: b.from, to: [to], subject: SUBJECT, html: html(b, amount), text: text(b, amount) }),
  });
  if (res.status === 409) return { statusCode: 200, body: "already sent" };
  if (!res.ok) {
    console.error("Resend error", res.status, (await res.text()).slice(0, 500));
    return { statusCode: 502, body: "send failed" };   // Stripe tries again later
  }
  console.log(`Order confirmation sent (${b.name})`);
  return { statusCode: 200, body: "sent" };
};
