/* Pearlie chat server (Cloudflare Worker). The website sends a message here, this asks Claude, checks the answer and sends it
   back. It exists so that the API key never reaches a browser. Settings: ../wrangler.jsonc.

   POST /chat    customer chat     -> { ok: true, reply, drinks, add, order, promo, page }  or  { ok: false, reason }
   POST /admin   admin AI          -> { ok: true, reply, owner, left, max }                  or  { ok: false, reason }
   GET  /health  -> { on, admin, menu }  (menu = short code of the menu this server knows; tests/live.cjs compares it)

   The two never mix: /chat has the customer instructions and no access to orders; /admin has its own instructions, its own
   tool, its own budget and limits, and is the only place that reads the owner key (header X-Owner-Key). */
import Anthropic from "@anthropic-ai/sdk";
import { LIMITS, SYSTEM, SCHEMA, Core, userText, checkAnswer, menuVersion } from "./prompt.js";
import { ADMIN_LIMITS, ADMIN_SYSTEM, TOOLS, adminRequest, runTool, checkAdminAnswer } from "./admin.js";
export { Guard } from "./guard.js";

const MAX_OUTPUT = 1500; // tokens of a chat answer, thinking included
const num = (v, fallback) => { const n = parseFloat(v); return n >= 0 ? n : fallback; };

/** Prices in US dollars per million tokens. Without a cache price: writing costs 1.25 x the input price, reading 0.1 x. */
const prices = (env, p) => { const i = num(env[p + "PRICE_IN"], 0.1); return { in: i, out: num(env[p + "PRICE_OUT"], 0.5), read: num(env[p + "PRICE_CACHE_READ"], i * 0.1), write: num(env[p + "PRICE_CACHE_WRITE"], i * 1.25) }; };
/** Cost in millionths of a dollar. */
const cost = (u, pr) => Math.ceil(pr.in * (u.input_tokens || 0) + pr.write * (u.cache_creation_input_tokens || 0) + pr.read * (u.cache_read_input_tokens || 0) + pr.out * (u.output_tokens || 0));

/** One home connection often owns many IPv6 addresses, so those count by their first half. Stored only as a code that changes daily. */
function visitorId(request, day) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  return Core.sha256Hex(new TextEncoder().encode(day + "|" + (ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip))).slice(0, 24);
}
/** The owner key is a secret at Cloudflare (npm run owner-key). Compared as hashes in constant time; a short or missing key turns owner mode off. */
async function isOwner(given, env) {
  const real = String(env.OWNER_KEY || "");
  if (real.length < 32 || !given || given.length > 200) return false;
  const hash = async s => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return crypto.subtle.timingSafeEqual(await hash(given), await hash(real));
}
/** Reads the body as JSON, refusing anything over `max` characters. */
async function readJson(request, max) {
  if (Number(request.headers.get("Content-Length") || 0) > max * 3) return { error: [413, "too_long"] };
  const raw = await request.text();
  if (raw.length > max) return { error: [413, "too_long"] };
  try { const body = JSON.parse(raw); return body && typeof body === "object" && !Array.isArray(body) ? { body } : { error: [400, "bad_request"] }; } catch (e) { return { error: [400, "bad_request"] }; }
}
const client = env => new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.CLAUDE_URL || "https://api.anthropic.com", timeout: 25000, maxRetries: 1 }); // CLAUDE_URL is only set by tests/ai.cjs
const logError = (where, e) => console.error(where + " call failed:", e instanceof Anthropic.APIError ? `${e.status || "no answer"} ${e.type || e.name}` : e.name); // the kind of error, never a message or the key

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get("Origin") || "";
    const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean).includes(origin);
    const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Vary": "Origin", "X-Content-Type-Options": "nosniff" };
    if (allowed) headers["Access-Control-Allow-Origin"] = origin;
    const send = (status, body, extra) => new Response(body ? JSON.stringify(body) : null, { status, headers: { ...headers, ...extra } });
    const refuse = (status, reason, retry, more) => send(status, { ok: false, reason, retry, ...more }, retry ? { "Retry-After": String(retry) } : {});
    const route = url.pathname;

    if (route === "/health" && request.method === "GET") return send(200, { on: env.AI_ON === "yes" && !!env.ANTHROPIC_API_KEY, admin: env.ADMIN_AI_ON === "yes" && !!env.ANTHROPIC_API_KEY, menu: menuVersion() });
    if (route !== "/chat" && route !== "/admin") return refuse(404, "not_found");
    if (!allowed) return refuse(403, "origin");
    if (request.method === "OPTIONS") return send(204, null, { "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": route === "/admin" ? "Content-Type, X-Owner-Key" : "Content-Type", "Access-Control-Max-Age": "86400" });
    if (request.method !== "POST") return refuse(405, "method");
    const guard = env.GUARD.get(env.GUARD.idFromName("all")), now = Core.nowVN(), day = Core.dayKey(now);
    return route === "/chat" ? chat(request, env, guard, day, send, refuse) : admin(request, env, guard, now, day, send, refuse);
  }
};

/* ---------- POST /chat: the customer chat ---------- */
async function chat(request, env, guard, day, send, refuse) {
  if (env.AI_ON !== "yes" || !env.ANTHROPIC_API_KEY) return refuse(503, "off", 1800);
  const { body, error } = await readJson(request, LIMITS.body);
  if (error) return refuse(...error);
  const text = userText(body);
  if (!text) return refuse(400, "bad_request");
  const pr = prices(env, "");
  // The most this call can cost: one token per character is more than any text needs.
  const reserve = cost({ cache_creation_input_tokens: SYSTEM.length + JSON.stringify(SCHEMA).length, input_tokens: text.length, output_tokens: MAX_OUTPUT }, pr);
  const no = await guard.begin({ pool: "chat", visitor: visitorId(request, day), day, now: Date.now(), reserve, budget: Math.round(num(env.DAILY_BUDGET_USD, 0) * 1e6), perMinute: num(env.PER_MINUTE, 6), perDay: num(env.PER_DAY, 40) });
  if (no.reason) return refuse(no.reason === "budget" ? 503 : 429, no.reason, no.retry);
  let msg;
  try {
    msg = await client(env).messages.create({
      model: env.MODEL, max_tokens: MAX_OUTPUT,
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }], // the same for everyone, so it is mostly read from the cheap cache
      output_config: { effort: env.EFFORT || "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: text }]
    });
  } catch (e) {
    logError("Chat", e); // a refused call costs nothing; after a timeout the booked amount stays, to be safe
    if (e instanceof Anthropic.APIError && e.status) await guard.settle("chat", day, reserve, 0);
    return refuse(502, "down", 60);
  }
  const spent = cost(msg.usage, pr);
  await guard.settle("chat", day, reserve, spent);
  console.log(`chat answered, $${(spent / 1e6).toFixed(6)}`); // only the cost, never the message
  if (msg.stop_reason === "refusal") return send(200, { ok: false, reason: "refused" });
  const block = msg.content.find(b => b.type === "text"), answer = msg.stop_reason === "end_turn" && block ? checkAnswer(block.text) : null;
  return answer ? send(200, { ok: true, ...answer }) : send(200, { ok: false, reason: "refused" });
}

/* ---------- POST /admin: the admin AI ---------- */
async function admin(request, env, guard, now, day, send, refuse) {
  const perDay = num(env.ADMIN_PER_DAY, 25);
  if (env.ADMIN_AI_ON !== "yes" || !env.ANTHROPIC_API_KEY) return refuse(503, "off", 1800);
  const key = request.headers.get("X-Owner-Key"), visitor = visitorId(request, day);
  const owner = key ? await isOwner(key, env) : false;
  if (key && !owner) { // count wrong keys apart, so trying keys is slow and costs no questions
    const no = await guard.begin({ pool: "key", visitor, day, now: Date.now(), reserve: 0, budget: 1e12, perMinute: 3, perDay: 20 });
    return no.reason ? refuse(429, no.reason, no.retry) : refuse(401, "bad_key");
  }
  const { body, error } = await readJson(request, ADMIN_LIMITS.body);
  if (error) return refuse(...error);
  const req = adminRequest(body, now);
  if (!req) return refuse(400, "bad_request");
  const pr = prices(env, "ADMIN_"), half = s => Math.ceil(s.length / 2); // these texts are mostly English and numbers: under 1 token per 2 characters
  // The most a question can cost: every round reads all earlier text again (booked at the cache-writing price) and writes the most it may.
  const base = half(ADMIN_SYSTEM + JSON.stringify(TOOLS)) + req.text.length, perRound = ADMIN_LIMITS.output + 4 * ADMIN_LIMITS.result / 2;
  let reserve = 0; for (let r = 0; r < ADMIN_LIMITS.rounds; r++) reserve += cost({ cache_creation_input_tokens: base + r * perRound, output_tokens: ADMIN_LIMITS.output }, pr);
  const pool = owner ? "owner" : "admin";
  const no = await guard.begin({ pool, visitor: owner ? "owner" : visitor, day, now: Date.now(), reserve, budget: Math.round(num(env[owner ? "OWNER_BUDGET_USD" : "ADMIN_BUDGET_USD"], 0) * 1e6),
    perMinute: num(env[owner ? "OWNER_PER_MINUTE" : "ADMIN_PER_MINUTE"], 5), perDay: owner ? 1e9 : perDay });
  if (no.reason) return refuse(no.reason === "budget" ? 503 : 429, no.reason, no.retry, { max: perDay });

  const messages = [{ role: "user", content: req.text }], ai = client(env);
  let spent = 0, msg;
  try {
    for (let round = 0; round < ADMIN_LIMITS.rounds; round++) {
      const params = {
        model: env.ADMIN_MODEL, max_tokens: ADMIN_LIMITS.output, tools: TOOLS, messages,
        system: [{ type: "text", text: ADMIN_SYSTEM, cache_control: { type: "ephemeral" } }], // tools and instructions are the same for every question: cached
        output_config: { effort: env.ADMIN_EFFORT || "medium" },
        ...(round === ADMIN_LIMITS.rounds - 1 ? { tool_choice: { type: "none" } } : {}) // the last round must answer
      };
      if (env.ADMIN_FALLBACK) Object.assign(params, { betas: ["server-side-fallback-2026-07-01"], fallbacks: [{ model: env.ADMIN_FALLBACK }] }); // a model at the same price answers if the first declines
      msg = await ai.beta.messages.create(params);
      spent += cost(msg.usage, pr);
      if (msg.stop_reason !== "tool_use") break;
      messages.push({ role: "assistant", content: msg.content });
      // Every call gets an answer (the API needs one per call); past 4 at once the answer is a short "ask again".
      messages.push({ role: "user", content: msg.content.filter(b => b.type === "tool_use").map((b, n) => { const r = n < 4 ? runTool(b.name, b.input, req) : { content: "Too many calls at once. Ask for fewer.", error: true }; return { type: "tool_result", tool_use_id: b.id, content: r.content, is_error: r.error }; }) });
    }
  } catch (e) {
    logError("Admin", e); // a refused call costs nothing; after a timeout the booked amount stays, to be safe
    await guard.settle(pool, day, reserve, e instanceof Anthropic.APIError && e.status ? spent : reserve);
    return refuse(502, "down", 60);
  }
  await guard.settle(pool, day, reserve, spent);
  console.log(`admin answered${owner ? " (owner)" : ""}, $${(spent / 1e6).toFixed(6)}`); // only the cost, never the question
  if (msg.stop_reason === "refusal") return send(200, { ok: false, reason: "refused" });
  const reply = msg.stop_reason === "end_turn" ? checkAdminAnswer(msg.content.filter(b => b.type === "text").map(b => b.text).join("\n")) : null;
  return reply ? send(200, { ok: true, reply, owner, left: owner ? null : no.left, max: perDay }) : send(200, { ok: false, reason: "refused" });
}
