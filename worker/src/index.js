/* Pearlie's server (Cloudflare Worker). The website is static, so everything shared goes through here: the AI chat, the
   admin AI, and the shop's database (D1, see src/shop.js). It exists so that no key, password or other visitor's data ever
   reaches a browser. Settings: ../wrangler.jsonc.

   GET  /health                 -> { on, admin, menu, db }  (menu = short code of the menu this server knows; tests/live.cjs compares it)
   POST /chat                   customer chat     -> { ok: true, reply, drinks, add, order, promo, page }  or  { ok: false, reason }
   POST /admin                  admin AI (signed in) -> { ok: true, reply, owner, left, max }           or  { ok: false, reason }
   GET  /api/shop               menu changes, added drinks and promo codes, for every page
   GET  /api/photo/<id>         a photo uploaded on the admin page
   POST /api/order              place an order: the server works out the prices and gives back the order with its code
   GET  /api/order/<code>       one order for the tracking page, without personal details
   POST /api/login              { user, pass } -> { ok, token, role, until }
   GET  /api/admin/orders       every order (signed in; personal details only for the full admin)
   POST /api/admin/status | item | add-item | promo     changes, full admin only

   The customer chat and the admin AI never mix: /chat has the customer instructions and no access to orders; /admin has its
   own instructions, its own tool, its own budget and limits, and is the only place that reads the owner key (X-Owner-Key). */
import Anthropic from "@anthropic-ai/sdk";
import { LIMITS, SYSTEM, SCHEMA, Core, userText, checkAnswer, menuVersion } from "./prompt.js";
import { ADMIN_LIMITS, ADMIN_SYSTEM, TOOLS, adminRequest, runTool, checkAdminAnswer } from "./admin.js";
import { checkLogin, newSession, sessionRole } from "./auth.js";
import * as Shop from "./shop.js";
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

const HEADERS = { "/chat": "Content-Type", "/admin": "Content-Type, Authorization, X-Owner-Key" }; // what a page may send to each address

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get("Origin") || "";
    const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean).includes(origin);
    const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Vary": "Origin", "X-Content-Type-Options": "nosniff" };
    if (allowed) headers["Access-Control-Allow-Origin"] = origin;
    const send = (status, body, extra) => new Response(body ? JSON.stringify(body) : null, { status, headers: { ...headers, ...extra } });
    const refuse = (status, reason, retry, more) => send(status, { ok: false, reason, retry, ...more }, retry ? { "Retry-After": String(retry) } : {});
    const route = url.pathname, api = route.startsWith("/api/");

    if (route === "/health" && request.method === "GET") {
      const db = await Shop.safely(() => env.DB.prepare("SELECT value FROM meta WHERE key = 'demo_shift'").first()).then(r => !!r, () => false);
      return send(200, { on: env.AI_ON === "yes" && !!env.ANTHROPIC_API_KEY, admin: env.ADMIN_AI_ON === "yes" && !!env.ANTHROPIC_API_KEY, menu: menuVersion(), db });
    }
    if (route.startsWith("/api/photo/") && request.method === "GET") { // a picture for an <img>: no Origin is sent, and it is public anyway
      const bytes = await Shop.safely(() => Shop.photo(env, decodeURIComponent(route.slice(11)))).catch(() => null);
      return bytes ? new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin" } }) : refuse(404, "not_found");
    }
    if (route !== "/chat" && route !== "/admin" && !api) return refuse(404, "not_found");
    if (!allowed) return refuse(403, "origin");
    if (request.method === "OPTIONS") return send(204, null, { "Access-Control-Allow-Methods": api ? "GET, POST" : "POST", "Access-Control-Allow-Headers": HEADERS[route] || "Content-Type, Authorization", "Access-Control-Max-Age": "86400" });
    const guard = env.GUARD.get(env.GUARD.idFromName("all")), now = Core.nowVN(), day = Core.dayKey(now);
    if (api) return shopRoute(request, env, guard, day, route, send, refuse);
    if (request.method !== "POST") return refuse(405, "method");
    return route === "/chat" ? chat(request, env, guard, day, send, refuse) : admin(request, env, guard, now, day, send, refuse);
  },
  /** Once a day (the cron in wrangler.jsonc): move the demo orders forward, erase old personal details, delete old orders. */
  async scheduled(event, env, ctx) {
    ctx.waitUntil(Shop.safely(() => Shop.housekeeping(env, true)).catch(() => {}));
  }
};

/* ---------- /api/...: the shop's database ---------- */
const lim = (env, k, fallback) => num(env[k], fallback);
async function shopRoute(request, env, guard, day, route, send, refuse) {
  const visitor = visitorId(request, day), get = request.method === "GET", post = request.method === "POST";
  /** One more call in a pool of this connection; false (and the refusal is sent) when it is over a limit. */
  const count = (pool, perMinute, perDay, who) => guard.begin({ pool, visitor: who || visitor, day, now: Date.now(), reserve: 0, budget: 1e12, perMinute, perDay });
  const body = async max => { const r = await readJson(request, max); if (r.error) throw new Shop.ShopError(r.error[0], r.error[1]); return r.body; };
  try {
    if (route === "/api/shop" && get) return send(200, { ok: true, ...(await Shop.safely(() => Shop.shopData(env))) });

    if (route.startsWith("/api/order/") && get) {
      const no = await count("track", lim(env, "TRACK_PER_MINUTE", 20), lim(env, "TRACK_PER_DAY", 300));
      if (no.reason) return refuse(429, no.reason, no.retry);
      const o = await Shop.safely(() => Shop.getOrder(env, decodeURIComponent(route.slice(11))));
      return o ? send(200, { ok: true, order: o }) : refuse(404, "not_found");
    }
    if (route === "/api/order" && post) {
      const b = await body(Shop.SHOP_LIMITS.body);
      const no = await count("order", lim(env, "ORDER_PER_MINUTE", 5), lim(env, "ORDER_PER_DAY", 20));
      if (no.reason) return refuse(429, no.reason, no.retry);
      const all = await count("orders_all", 1e6, lim(env, "ORDERS_ALL_PER_DAY", 500), "all"); // all visitors together: caps what the database takes in a day
      if (all.reason) return refuse(503, "shop_day", all.retry);
      return send(201, { ok: true, order: await Shop.safely(() => Shop.createOrder(env, b)) });
    }
    if (route === "/api/login" && post) {
      const b = await body(1000);
      // Per connection: every attempt counts. One home or phone connection can reach Cloudflare from several addresses, and a
      // guesser can use many, so failed attempts from everyone together have a cap too. Only failures count there, so a whole
      // class signing in with the demo login at once is never blocked by it.
      const no = await count("login", lim(env, "LOGIN_PER_MINUTE", 5), lim(env, "LOGIN_PER_DAY", 20));
      if (no.reason) return refuse(429, no.reason, no.retry);
      const fails = { pool: "login_fails", visitor: "all", day, now: Date.now(), perMinute: lim(env, "LOGIN_FAILS_PER_MINUTE", 30), perDay: lim(env, "LOGIN_FAILS_PER_DAY", 1000) };
      const all = await guard.over(fails);
      if (all.reason) return refuse(429, all.reason, all.retry);
      const role = await checkLogin(env, b.user, b.pass);
      if (!role) { await guard.begin(Object.assign({ reserve: 0, budget: 1e12 }, fails)); return refuse(401, "bad_login"); }
      console.log("signed in as " + role); // the role only, never a name or password
      return send(200, { ok: true, ...(await newSession(env, role)) });
    }
    if (route.startsWith("/api/admin/")) {
      const role = await sessionRole(request, env);
      if (!role) return refuse(401, "session");
      if (route === "/api/admin/orders" && get) return send(200, { ok: true, role, orders: await Shop.safely(() => Shop.listOrders(env, role)) });
      const act = { "/api/admin/status": Shop.setStatus, "/api/admin/item": Shop.updateItem, "/api/admin/add-item": Shop.addItem, "/api/admin/promo": Shop.savePromo }[route];
      if (act && post) {
        if (role !== "admin") return refuse(403, "read_only");
        const b = await body(route === "/api/admin/status" || route === "/api/admin/promo" ? 1000 : Shop.SHOP_LIMITS.photoBody);
        return send(200, { ok: true, ...(await Shop.safely(() => act(env, b))) });
      }
    }
    return get || post ? refuse(404, "not_found") : refuse(405, "method");
  } catch (e) {
    if (e instanceof Shop.ShopError) return refuse(e.status, e.reason, e.more && e.more.retry, e.more);
    console.error("Shop route failed:", e && e.name);
    return refuse(500, "error");
  }
}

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
  if (!(await sessionRole(request, env))) return refuse(401, "session"); // signed in, as the read-only demo or the full admin
  const key = request.headers.get("X-Owner-Key"), visitor = visitorId(request, day);
  const owner = key ? await isOwner(key, env) : false;
  if (key && !owner) { // count wrong keys apart, so trying keys is slow and costs no questions
    const no = await guard.begin({ pool: "key", visitor, day, now: Date.now(), reserve: 0, budget: 1e12, perMinute: 3, perDay: 20 });
    return no.reason ? refuse(429, no.reason, no.retry) : refuse(401, "bad_key");
  }
  const { body, error } = await readJson(request, ADMIN_LIMITS.body);
  if (error) return refuse(...error);
  if (!adminRequest(body, now, { orders: [], added: [], promos: [] })) return refuse(400, "bad_request"); // no usable question: nothing is read or booked
  const pr = prices(env, "ADMIN_"), half = s => Math.ceil(s.length / 2); // these texts are mostly English and numbers: under 1 token per 2 characters
  // The most a question can cost: every round reads all earlier text again (booked at the cache-writing price) and writes the most it may.
  // The question's text is booked at its longest (ADMIN_LIMITS.text), so the limits are checked before the database is read.
  const base = half(ADMIN_SYSTEM + JSON.stringify(TOOLS)) + ADMIN_LIMITS.text, perRound = ADMIN_LIMITS.output + 4 * ADMIN_LIMITS.result / 2;
  let reserve = 0; for (let r = 0; r < ADMIN_LIMITS.rounds; r++) reserve += cost({ cache_creation_input_tokens: base + r * perRound, output_tokens: ADMIN_LIMITS.output }, pr);
  const pool = owner ? "owner" : "admin";
  const no = await guard.begin({ pool, visitor: owner ? "owner" : visitor, day, now: Date.now(), reserve, budget: Math.round(num(env[owner ? "OWNER_BUDGET_USD" : "ADMIN_BUDGET_USD"], 0) * 1e6),
    perMinute: num(env[owner ? "OWNER_PER_MINUTE" : "ADMIN_PER_MINUTE"], 5), perDay: owner ? 1e9 : perDay });
  if (no.reason) return refuse(no.reason === "budget" ? 503 : 429, no.reason, no.retry, { max: perDay });
  let req;
  try { // the figures come from the database, never from the browser
    const [orders, shop] = await Shop.safely(() => Promise.all([Shop.ordersForAI(env), Shop.shopData(env)]));
    req = adminRequest(body, now, { orders, added: shop.added, promos: shop.promos });
  } catch (e) {
    await guard.settle(pool, day, reserve, 0);
    return refuse(e.status || 503, e.reason || "db_down", (e.more && e.more.retry) || 60);
  }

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
