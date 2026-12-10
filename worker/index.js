// Cloudflare Worker entrypoint for KanKan Korea (칸칸대한민국).
// Serves /api/chat via functions/api/chat.js (runWorkerFirst: ["/api/chat"]);
// all other requests are served directly by Workers Static Assets.
import { onRequestGet, onRequestPost } from "../functions/api/chat.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/chat") {
      if (request.method === "GET") return onRequestGet({ request, env });
      if (request.method === "POST") return onRequestPost({ request, env });
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "GET, POST" },
      });
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not Found", { status: 404 });
  },
};
