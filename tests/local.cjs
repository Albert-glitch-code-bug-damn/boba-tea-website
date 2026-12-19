/* Test helper: the website and the real Worker on this computer, each test run with its own new database.
   worker(port, vars) runs "wrangler dev" with a local copy of D1 in a temporary folder: the migrations of worker/migrations
   are applied and the demo orders put in with tools/seed-demo.cjs, exactly as for the live database. Used by e2e.cjs and ai.cjs.
   The passwords here are made up for the tests; the live ones are Cloudflare secrets. */
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), { spawn, spawnSync, execSync } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), W = path.join(ROOT, "worker"), WRANGLER = path.join(W, "node_modules/wrangler/bin/wrangler.js");
const ENV = Object.assign({}, process.env, { WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" });
const TEST = { admin: "admin", adminPassword: "test-admin-password-0123", viewer: "demo", viewerPassword: /"VIEWER_PASSWORD": "([^"]+)"/.exec(fs.readFileSync(path.join(W, "wrangler.jsonc"), "utf8"))[1],
               session: "test-session-secret-0123456789-abcdefghijkl" };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pearlie-test-"));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const running = [];
const kill = p => { try { process.platform === "win32" ? execSync(`taskkill /pid ${p.pid} /T /F`, { stdio: "ignore" }) : process.kill(p.pid); } catch (e) {} };

/** A new local database in its own folder: schema from the migrations, then the demo orders. */
function database(name, seed) {
  const dir = path.join(tmp, name);
  const m = spawnSync(process.execPath, [WRANGLER, "d1", "migrations", "apply", "pearlie-shop", "--local", "--persist-to", dir], { cwd: W, env: ENV, encoding: "utf8" });
  if (m.status !== 0) throw new Error("migrations failed:\n" + m.stdout + m.stderr);
  if (seed !== false) { const s = spawnSync(process.execPath, [path.join(ROOT, "tools/seed-demo.cjs"), "--local", "--persist-to", dir], { cwd: W, env: ENV, encoding: "utf8" }); if (s.status !== 0) throw new Error("seed failed:\n" + s.stdout + s.stderr); }
  return dir;
}
/** Runs SQL on a test database, e.g. to change dates for the housekeeping test. */
function sql(dir, command) {
  // The running Worker uses the same database file, so a query can meet it busy ("internal error"): try up to 4 times.
  let r;
  for (let i = 0; i < 4; i++) {
    r = spawnSync(process.execPath, [WRANGLER, "d1", "execute", "pearlie-shop", "--local", "--persist-to", dir, "--json", "--command", command], { cwd: W, env: ENV, encoding: "utf8" });
    if (r.status === 0) break;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
  }
  if (r.status !== 0) throw new Error("sql failed:\n" + r.stdout + r.stderr);
  return JSON.parse(r.stdout)[0].results;
}
/** The real Worker with a fresh database (or the folder of an earlier one: opts.db). vars override wrangler.jsonc. */
async function worker(port, vars, opts) {
  opts = opts || {};
  const db = opts.db || database(String(port), opts.seed);
  const all = Object.assign({ ADMIN_PASSWORD: TEST.adminPassword, SESSION_SECRET: TEST.session }, vars);
  const p = spawn(process.execPath, [WRANGLER, "dev", "--port", port, "--inspector-port", port + 100, "--ip", "127.0.0.1", "--persist-to", db, "--test-scheduled", "--var", ...Object.entries(all).map(([k, v]) => `${k}:${v}`)], { cwd: W, env: ENV });
  let log = ""; p.stdout.on("data", d => log += d); p.stderr.on("data", d => log += d); running.push(p);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(base + "/health", { signal: AbortSignal.timeout(3000) }); if (r.ok) return { base, db, log: () => log, stop: () => kill(p) }; } catch (e) {}
    if (/Build failed|ERROR/.test(log) && i > 20) break;
    await sleep(500);
  }
  kill(p); throw new Error("Worker did not start:\n" + log);
}
/** The website from this folder, as a web host would serve it. */
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".json": "application/json" };
function site(port) {
  const s = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "text/plain" }); fs.createReadStream(f).pipe(r); });
  return new Promise(r => s.listen(port, () => r(s))); // every address, so both localhost and 127.0.0.1 work
}
/** A call to a Worker as the website would make it. o: { method, origin (null = none), token, key, headers }. */
async function call(w, route, body, o) {
  o = o || {};
  const h = Object.assign({}, body !== undefined && body !== null ? { "Content-Type": "application/json" } : {}, o.origin === null ? {} : { Origin: o.origin || "http://localhost:8123" },
    o.token ? { Authorization: "Bearer " + o.token } : {}, o.key ? { "X-Owner-Key": o.key } : {}, o.headers);
  const r = await fetch(w.base + route, { method: o.method || (body === undefined ? "GET" : "POST"), headers: h, body: body === undefined || body === null ? undefined : typeof body === "string" ? body : JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const t = await r.text(); let json = null; try { json = t ? JSON.parse(t) : null; } catch (e) { json = { raw: t.slice(0, 200) }; }
  return { status: r.status, cors: r.headers.get("access-control-allow-origin"), allow: r.headers.get("access-control-allow-headers"), headers: r.headers, body: json };
}
async function login(w, user, pass) { const r = await call(w, "/api/login", { user, pass }); return r.body && r.body.token; }
function cleanup() { running.forEach(kill); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {} }
module.exports = { TEST, worker, site, call, login, sql, database, cleanup, kill, sleep, ROOT };
