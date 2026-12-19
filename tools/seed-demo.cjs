/* Puts the 687 demo orders of data/demo-orders.json into the shop's database again, with their dates moved forward so the
   newest is from today. Orders placed by visitors, menu changes and promo codes are kept; promo codes of data/menu.js that
   are missing are added. Use it when the demo data got messy, or after rebuilding the demo orders.
     In the folder worker/:  npm run seed-demo                 the live database
     Tests:  node tools/seed-demo.cjs --local --persist-to <folder>   a local copy (wrangler dev) */
const fs = require("fs"), os = require("os"), path = require("path"), vm = require("vm"), { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), WORKER = path.join(ROOT, "worker");
const args = process.argv.slice(2), local = args.includes("--local"), persist = args.includes("--persist-to") ? args[args.indexOf("--persist-to") + 1] : null;

const box = { TextEncoder }; box.window = box; vm.createContext(box);
for (const f of ["data/menu.js", "js/core.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), box);
const { Core, PEARLIE_MENU: MENU } = box, DAY = 86400000;
const demo = JSON.parse(fs.readFileSync(path.join(ROOT, "data/demo-orders.json"), "utf8"));

// The same rule as the Worker's daily move (worker/src/shop.js): whole days, so the newest demo order is less than a day old.
const newest = demo.map(o => o.createdAt).sort().pop(), shift = Math.max(0, Math.floor((Core.nowVN() - Core.parseVN(newest)) / DAY));
const move = s => s ? Core.fmtVN(Core.parseVN(s) + shift * DAY) : "";
const q = v => typeof v === "number" ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
const sql = ["DELETE FROM orders WHERE demo = 1;"];
for (const o of demo) {
  const lines = o.lines.map(l => ({ id: l.id, size: l.size, sugar: l.sugar, ice: l.ice, toppings: l.toppings, qty: l.qty, unit: l.unit, note: "" }));
  sql.push(`INSERT INTO orders (code, created_at, status, demo, mode, payment, promo, subtotal, discount, delivery_fee, total, ready_at, slot, lines, name, phone, address, note) VALUES (${[
    o.code, move(o.createdAt), o.status, 1, o.mode, o.payment, o.promo || "", o.subtotal, o.discount, o.deliveryFee, o.total, move(o.readyAt || ""), move(o.slot || ""), JSON.stringify(lines),
    o.name, o.phone, o.address || "", o.note || ""].map(q).join(", ")});`);
}
sql.push(`INSERT OR REPLACE INTO meta (key, value) VALUES ('demo_newest', ${q(newest)}), ('demo_shift', ${q(String(shift))});`);
const at = Core.fmtVN(Core.nowVN());
for (const p of MENU.promos) sql.push(`INSERT OR IGNORE INTO promos (code, kind, value, min_subtotal, active, updated_at) VALUES (${[p.code, p.kind, p.value, p.min_subtotal || 0, 1, at].map(q).join(", ")});`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pearlie-seed-")), file = path.join(dir, "seed.sql");
fs.writeFileSync(file, sql.join("\n") + "\n");
const r = spawnSync(process.execPath, [path.join(WORKER, "node_modules/wrangler/bin/wrangler.js"), "d1", "execute", "pearlie-shop", local ? "--local" : "--remote", "--file", file, "--yes",
  ...(persist ? ["--persist-to", persist] : [])], { cwd: WORKER, stdio: local ? "pipe" : "inherit", env: Object.assign({}, process.env, { WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" }) });
fs.rmSync(dir, { recursive: true, force: true });
if (r.status !== 0) { if (local) process.stderr.write(String(r.stderr || "") + String(r.stdout || "")); console.error("The demo orders could not be written, so the database is unchanged."); process.exit(1); }
console.log(`${demo.length} demo orders are in the ${local ? "local" : "live"} database, moved forward ${shift} days.`);
