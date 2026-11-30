// Edge logic in front of the static site (Cloudflare Workers + static assets).
// 1. One canonical host: www.yifeizhou.com and the workers.dev address 301 to https://yifeizhou.com
// 2. Serve Google's verification file at its exact path (the asset server would strip ".html" with a redirect)
const CANONICAL_HOST = "yifeizhou.com";
const GOOGLE_VERIFICATION = "googlee416cda1c9d92547.html";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.hostname !== CANONICAL_HOST && url.hostname !== "localhost") {
      url.hostname = CANONICAL_HOST;
      url.protocol = "https:";
      url.port = "";
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname === "/" + GOOGLE_VERIFICATION) {
      return new Response("google-site-verification: " + GOOGLE_VERIFICATION, {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600" }
      });
    }

    return env.ASSETS.fetch(request);
  }
};
