// Bedlah Live2D Studio — Cloudflare Worker
// - With `wrangler deploy` (static assets binding ASSETS): serves ./public directly.
// - Without ASSETS (API/dashboard deploy): serves ./public from the GitHub repo, edge-cached.
const REPO_RAW = "https://raw.githubusercontent.com/windfaller/bedlah-live2d-studio-gemini/main/public";
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", webp: "image/webp", png: "image/png", json: "application/json" };
const CACHE_TTL = 300;

function withHeaders(res, type) {
  const out = new Response(res.body, res);
  if (type) out.headers.set("Content-Type", type);
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  out.headers.set("Cache-Control", `public, max-age=${CACHE_TTL}`);
  out.headers.delete("Content-Security-Policy");
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405 });
    if (env.ASSETS) return withHeaders(await env.ASSETS.fetch(request));

    let path = url.pathname === "/" ? "/index.html" : url.pathname;
    if (!/^\/[\w\-./]+$/.test(path) || path.includes("..")) return new Response("Not Found", { status: 404 });
    const ext = path.split(".").pop().toLowerCase();
    const type = TYPES[ext];
    if (!type) return new Response("Not Found", { status: 404 });

    const cache = caches.default;
    const key = new Request(url.origin + path, { method: "GET" });
    const hit = await cache.match(key);
    if (hit) return hit;

    const upstream = await fetch(REPO_RAW + path, { cf: { cacheTtl: CACHE_TTL, cacheEverything: true } });
    if (!upstream.ok) {
      console.log(JSON.stringify({ event: "upstream_error", path, status: upstream.status }));
      return new Response("Not Found", { status: upstream.status === 404 ? 404 : 502 });
    }
    const res = withHeaders(upstream, type);
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  },
};
