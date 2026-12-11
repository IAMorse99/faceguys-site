/* Runs on its own each time Netlify saves a new form signup ("submission-created").
   For the "waitlist" form it sends the welcome email through Resend.
   Needs RESEND_API_KEY in Netlify → Project configuration → Environment variables. */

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

const SUBJECT = "You're on the waitlist!";

const html = (b) => {
  const SITE = `https://${b.domain}`;   // images and fonts load from the brand's own domain (better for inbox filters)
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
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">We'll email you the day ${b.name} launches.</div>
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
          <td align="center" style="font-family:'Poppins',Helvetica,Arial,sans-serif;font-weight:700;font-size:34px;line-height:1.08;letter-spacing:-.03em;color:${b.ink};padding:0 6px 14px;">You&rsquo;re on the waitlist!</td>
        </tr>
        <tr>
          <td align="center" style="font-family:'Poppins',Helvetica,Arial,sans-serif;font-size:19px;line-height:1.5;color:${b.ink2};padding:0 10px 30px;">3 step skincare routine in&nbsp;under&nbsp;1&nbsp;minute.</td>
        </tr>
        <tr>
          <td align="center" style="font-family:'Poppins',Helvetica,Arial,sans-serif;font-size:17px;line-height:1.55;color:${b.ink2};padding:0 10px 8px;">We&rsquo;ll email you the day we launch. That&rsquo;s it. No spam.</td>
        </tr>
        <tr>
          <td align="center" style="font-family:'Poppins',Helvetica,Arial,sans-serif;font-weight:600;font-size:17px;line-height:1.55;color:${b.ink};padding:0 10px 34px;">Team ${b.name}</td>
        </tr>
        <tr>
          <td align="center" style="border-top:1px solid ${b.line};font-family:'Poppins',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:${b.muted};padding:20px 10px 0;">You got this because you joined the waitlist at ${b.domain}.</td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
};

const text = (b) => `You're on the waitlist!

3 step skincare routine in under 1 minute.

We'll email you the day we launch. That's it. No spam.

Team ${b.name}

You got this because you joined the waitlist at ${b.domain}.`;

const EMAIL_RE = /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]{2,}$/;

export const handler = async (event) => {
  let payload;
  try {
    payload = JSON.parse(event.body || "{}").payload;
  } catch {
    return { statusCode: 400, body: "bad payload" };
  }
  if (!payload || payload.form_name !== "waitlist") return { statusCode: 200, body: "not the waitlist" };

  const data = payload.data || {};
  if (data.company) return { statusCode: 200, body: "honeypot" };          // a bot filled the hidden field

  const to = String(data.email || payload.email || "").trim();
  if (to.length > 254 || !EMAIL_RE.test(to)) return { statusCode: 200, body: "no valid email" };

  const b = BRANDS[data.brand === "Facegals" ? "Facegals" : "Faceguys"];
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.error("RESEND_API_KEY is not set in Netlify");
    return { statusCode: 500, body: "missing key" };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      // the same person signing up twice in a day gets one email, not two
      "Idempotency-Key": `waitlist-${b.name}-${to.toLowerCase()}`.slice(0, 256),
    },
    body: JSON.stringify({ from: b.from, to: [to], subject: SUBJECT, html: html(b), text: text(b) }),
  });

  if (res.status === 409) {                                                   // same person + brand already got it in the last 24 hours
    console.log(`Already sent today (${b.name}); skipped`);
    return { statusCode: 200, body: "already sent" };
  }
  if (!res.ok) {
    console.error("Resend error", res.status, (await res.text()).slice(0, 500));
    return { statusCode: 502, body: "send failed" };
  }
  console.log(`Welcome email sent (${b.name})`);
  return { statusCode: 200, body: "sent" };
};
