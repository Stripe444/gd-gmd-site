/**
 * Optional Cloudflare Worker proxy for the GD → .gmd site.
 * Browsers can't call the Geometry Dash servers directly (no CORS, and the
 * servers reject requests that carry a User-Agent), so this tiny worker does it.
 *
 * Deploy: dash.cloudflare.com → Workers & Pages → Create → "Hello World" worker
 * → Edit code → paste this file → Deploy. Then paste the worker URL into the
 * site's "Advanced: use your own proxy" box.
 *
 * Usage: GET https://<your-worker>.workers.dev/?id=128
 */
export default {
  async fetch(request) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Content-Type": "text/plain; charset=utf-8",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });

    const id = new URL(request.url).searchParams.get("id") || "";
    if (!/^\d{1,12}$/.test(id)) return new Response("-1", { status: 400, headers: cors });

    const res = await fetch("https://www.boomlings.com/database/downloadGJLevel22.php", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "" },
      body: `levelID=${id}&secret=Wmfd2893gb7`,
    });
    return new Response(await res.text(), { status: res.ok ? 200 : 502, headers: cors });
  },
};
