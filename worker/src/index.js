/* Pearlie chat server (Cloudflare Worker): the website sends a customer's message here, this asks Claude, checks the
   answer and sends it back. It exists so that the API key never reaches a browser. Settings: ../wrangler.jsonc.

   POST /chat    -> { ok: true, reply, drinks, add, order, promo, page }  or  { ok: false, reason }
   GET  /health  -> { on, menu }  (menu = short code of the menu this server knows; tests/live.cjs compares it)  */
import Anthropic from "@anthropic-ai/sdk";
import { LIMITS, SYSTEM, SCHEMA, Core, userText, checkAnswer, menuVersion } from "./prompt.js";
export { Guard } from "./guard.js";

const MAX_OUTPUT = 1500; // tokens, thinking included
const num = (v, fallback) => { const n = parseFloat(v); return n >= 0 ? n : fallback; };

/** Cost in millionths of a dollar: price per million tokens × tokens. Cache: writing costs 1.25 ×, reading 0.1 ×. */
const cost = (u, env) => Math.ceil(num(env.PRICE_IN, 0.1) * ((u.input_tokens || 0) + 1.25 * (u.cache_creation_input_tokens || 0) + 0.1 * (u.cache_read_input_tokens || 0)) + num(env.PRICE_OUT, 0.5) * (u.output_tokens || 0));

/** One home connection often owns many IPv6 addresses, so those count by their first half. Stored only as a code that changes daily. */
function visitorId(request, day) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  return Core.sha256Hex(new TextEncoder().encode(day + "|" + (ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip))).slice(0, 24);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get("Origin") || "";
    const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean).includes(origin);
    const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Vary": "Origin", "X-Content-Type-Options": "nosniff" };
    if (allowed) headers["Access-Control-Allow-Origin"] = origin;
    const send = (status, body, extra) => new Response(body ? JSON.stringify(body) : null, { status, headers: { ...headers, ...extra } });
    const refuse = (status, reason, retry) => send(status, { ok: false, reason, retry }, retry ? { "Retry-After": String(retry) } : {});

    if (url.pathname === "/health" && request.method === "GET") return send(200, { on: env.AI_ON === "yes" && !!env.ANTHROPIC_API_KEY, menu: menuVersion() });
    if (url.pathname !== "/chat") return refuse(404, "not_found");
    if (!allowed) return refuse(403, "origin");
    if (request.method === "OPTIONS") return send(204, null, { "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" });
    if (request.method !== "POST") return refuse(405, "method");
    if (env.AI_ON !== "yes" || !env.ANTHROPIC_API_KEY) return refuse(503, "off", 1800);

    if (Number(request.headers.get("Content-Length") || 0) > LIMITS.body * 3) return refuse(413, "too_long");
    const raw = await request.text();
    if (raw.length > LIMITS.body) return refuse(413, "too_long");
    let body; try { body = JSON.parse(raw); } catch (e) { return refuse(400, "bad_request"); }
    const text = body && typeof body === "object" ? userText(body) : null;
    if (!text) return refuse(400, "bad_request");

    const guard = env.GUARD.get(env.GUARD.idFromName("all")), day = Core.dayKey(Core.nowVN());
    // The most this call can cost: one token per character is more than any text needs.
    const reserve = cost({ cache_creation_input_tokens: SYSTEM.length + JSON.stringify(SCHEMA).length, input_tokens: text.length, output_tokens: MAX_OUTPUT }, env);
    const no = await guard.begin({ visitor: visitorId(request, day), day, now: Date.now(), reserve, budget: Math.round(num(env.DAILY_BUDGET_USD, 0) * 1e6), perMinute: num(env.PER_MINUTE, 6), perDay: num(env.PER_DAY, 40) });
    if (no) return refuse(no.reason === "budget" ? 503 : 429, no.reason, no.retry);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.CLAUDE_URL || "https://api.anthropic.com", timeout: 9000, maxRetries: 1 }); // CLAUDE_URL is only set by tests/ai.cjs
    let msg;
    try {
      msg = await client.messages.create({
        model: env.MODEL, max_tokens: MAX_OUTPUT,
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }], // the same for everyone, so it is mostly read from the cheap cache
        output_config: { effort: env.EFFORT || "low", format: { type: "json_schema", schema: SCHEMA } },
        messages: [{ role: "user", content: text }]
      });
    } catch (e) {
      // Log what kind of error, never the message of a customer or the key. A refused call costs nothing; after a timeout the booked amount stays, to be safe.
      console.error("Claude call failed:", e instanceof Anthropic.APIError ? `${e.status || "no answer"} ${e.type || e.name}` : e.name);
      if (e instanceof Anthropic.APIError && e.status) await guard.settle(day, reserve, 0);
      return refuse(502, "down", 60);
    }
    const spent = cost(msg.usage, env);
    await guard.settle(day, reserve, spent);
    console.log(`answered, $${(spent / 1e6).toFixed(6)}`); // only the cost, never the message
    if (msg.stop_reason === "refusal") return send(200, { ok: false, reason: "refused" });
    const block = msg.content.find(b => b.type === "text"), answer = msg.stop_reason === "end_turn" && block ? checkAnswer(block.text) : null;
    return answer ? send(200, { ok: true, ...answer }) : send(200, { ok: false, reason: "refused" });
  }
};
