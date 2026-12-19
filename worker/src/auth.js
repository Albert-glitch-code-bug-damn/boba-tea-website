/* Admin sign-in. Two accounts, both checked here on the server:
     viewer  the public read-only demo (VIEWER_USER / VIEWER_PASSWORD in wrangler.jsonc, shown on the login page).
             It sees the dashboard and uses the admin AI, but changes nothing and never gets customers' personal details.
     admin   the full admin: username ADMIN_USER, password in the Cloudflare secret ADMIN_PASSWORD (npm run admin-password).
   A session is a signed note "role + expiry", made with the secret SESSION_SECRET. The browser keeps it for the tab and
   sends it as "Authorization: Bearer ...". Changing the admin password also changes SESSION_SECRET, which ends every session. */

export const SESSION_HOURS = 8;
const enc = new TextEncoder();
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const sha = s => crypto.subtle.digest("SHA-256", enc.encode(s));

/** Compares two texts in constant time (both are hashed first, so their lengths do not matter). */
export async function same(a, b) {
  return crypto.subtle.timingSafeEqual(await sha(String(a)), await sha(String(b)));
}
const key = env => crypto.subtle.importKey("raw", enc.encode(String(env.SESSION_SECRET)), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
/** Without a long secret no session can be made or accepted, so a missing setup fails closed. */
const ready = env => String(env.SESSION_SECRET || "").length >= 32;

/** The role for a username and password, or null. Both accounts are always checked, so the time taken says nothing. */
export async function checkLogin(env, user, pass) {
  if (typeof user !== "string" || typeof pass !== "string" || user.length > 60 || pass.length > 200) return null;
  const u = user.trim().toLowerCase();
  const admin = String(env.ADMIN_PASSWORD || "").length >= 16 && (await same(u, String(env.ADMIN_USER || "admin"))) & (await same(pass, env.ADMIN_PASSWORD || ""));
  const viewer = !!env.VIEWER_PASSWORD && (await same(u, String(env.VIEWER_USER || "demo"))) & (await same(pass, env.VIEWER_PASSWORD));
  return admin ? "admin" : viewer ? "viewer" : null;
}

/** A new session for a role: { token, role, until }. */
export async function newSession(env, role) {
  if (!ready(env)) throw new Error("SESSION_SECRET is not set");
  const until = Date.now() + SESSION_HOURS * 3600000;
  const body = b64url(enc.encode(JSON.stringify({ r: role, u: until, n: b64url(crypto.getRandomValues(new Uint8Array(9))) })));
  const sig = b64url(await crypto.subtle.sign("HMAC", await key(env), enc.encode(body)));
  return { token: body + "." + sig, role, until };
}

/** The role of a request's session ("admin" or "viewer"), or null when it is missing, changed, signed with another secret or expired. */
export async function sessionRole(request, env) {
  const m = /^Bearer ([A-Za-z0-9_-]{10,300})\.([A-Za-z0-9_-]{43})$/.exec(request.headers.get("Authorization") || "");
  if (!m || !ready(env)) return null;
  let ok = false;
  try { ok = await crypto.subtle.verify("HMAC", await key(env), unb64url(m[2]), enc.encode(m[1])); } catch (e) { return null; } // verify compares in constant time
  if (!ok) return null;
  let s; try { s = JSON.parse(new TextDecoder().decode(unb64url(m[1]))); } catch (e) { return null; }
  return s && (s.r === "admin" || s.r === "viewer") && Number.isFinite(s.u) && s.u > Date.now() && s.u <= Date.now() + SESSION_HOURS * 3600000 ? s.r : null;
}
