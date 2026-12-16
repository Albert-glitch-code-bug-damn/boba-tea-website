/* Rebuilds data/demo-orders.js and .json after the menu changed:  node tools/make-demo-orders-v2.cjs
   Keeps each order's code, time, name, pickup/delivery, payment and number of cups. Picks drinks again from the
   whole current menu (favourites more often, coffee mostly in the morning) and recalculates every price.
   Same menu in = same file out. Then raise DEMO_VERSION in js/store.js so browsers fetch the new orders. */
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, ".."), box = { console };
box.window = box; vm.createContext(box);
for (const f of ["data/menu.js", "js/core.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), box);
const menu = box.PEARLIE_MENU, Core = box.Core;
const old = JSON.parse(fs.readFileSync(path.join(ROOT, "data/demo-orders.json"), "utf8"));
let seed = 20261216;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list, weight) => { let r = rnd() * list.reduce((s, x) => s + weight(x), 0); for (const x of list) if ((r -= weight(x)) < 0) return x; return list[list.length - 1]; };
const drinks = menu.items.filter(i => i.category !== "topping"), tops = menu.items.filter(i => i.category === "topping");
const BASE = { "milk-tea": 3, "fruit-tea": 2.2, "fresh-milk": 2, "cheese-foam": 1.4, coffee: 1.4, smoothie: 1.3, juice: 1 };
const promos = menu.promos.map(p => Object.assign({ active: true, min_subtotal: 0 }, p));

const out = old.map((o, n) => {
  const hour = +o.createdAt.slice(11, 13);
  const weight = i => BASE[i.category] * (i.badge ? 2.6 : 1) * (i.category === "coffee" ? (hour < 11 ? 4 : hour > 17 ? 0.4 : 1) : 1);
  const lines = [];
  for (const l of o.lines) {
    const left = drinks.filter(d => !lines.some(x => x.id === d.id)), d = pick(left, weight);
    const canTop = !["juice", "coffee"].includes(d.category), toppings = [];
    if (canTop && rnd() < 0.42) toppings.push(pick(tops, t => t.id === "black-pearls" ? 4 : t.id === "cream-cheese-foam" ? 2 : 1).id);
    if (toppings.length && rnd() < 0.2) { const t2 = pick(tops, () => 1).id; if (!toppings.includes(t2)) toppings.push(t2); }
    const line = { id: d.id, size: rnd() < 0.4 ? "L" : "M", sugar: pick([100, 70, 50, 30, 0], s => ({ 100: 3, 70: 4, 50: 4, 30: 2, 0: 1 }[s])),
      ice: d.serve === "Hot" ? (rnd() < 0.75 ? "Hot" : "100%") : d.hot_ok !== false && rnd() < 0.06 ? "Hot" : pick(["100%", "70%", "50%", "30%", "0%"], s => ({ "100%": 5, "70%": 3, "50%": 3, "30%": 1, "0%": 1 }[s])), toppings, qty: l.qty };
    line.unit = Core.unitPrice(menu, line);
    lines.push(line);
  }
  const tot = Core.totals(menu, promos, lines, o.promo, o.mode === "delivery");
  return { code: o.code, createdAt: o.createdAt, name: o.name, phone: "0900000" + String(n % 1000).padStart(3, "0"), mode: o.mode, address: o.address, slot: o.slot, payment: o.payment, note: o.note,
    subtotal: tot.subtotal, discount: tot.discount, deliveryFee: tot.deliveryFee, total: tot.total, promo: tot.discount ? o.promo : "", status: o.status, demo: true, lines };
});
// The three newest orders are still open and about 1 in 45 was cancelled, so every status filter on the admin page has something to show.
out.forEach((o, n) => { o.status = n % 45 === 20 && o.code !== "PL1500" ? "cancelled" : "done"; });
out.slice().sort((a, b) => a.createdAt < b.createdAt ? 1 : -1).slice(0, 3).forEach((o, n) => { o.status = ["new", "preparing", "ready"][n]; });
const sold = new Set(out.flatMap(o => o.lines.map(l => l.id))), never = drinks.filter(d => !sold.has(d.id)).map(d => d.id);
if (never.length) throw new Error("never ordered: " + never.join(", "));
const json = JSON.stringify(out);
fs.writeFileSync(path.join(ROOT, "data/demo-orders.json"), json);
fs.writeFileSync(path.join(ROOT, "data/demo-orders.js"), "/* Made-up demo orders for the dashboard. Built by tools/make-demo-orders-v2.cjs, do not edit by hand. */\nwindow.PEARLIE_DEMO_ORDERS = " + json + ";\n");
const rank = {}; out.forEach(o => o.lines.forEach(l => { rank[l.id] = (rank[l.id] || 0) + l.qty; }));
console.log(out.length, "orders,", sold.size, "different drinks. Top:", Object.entries(rank).sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x.join(" ")).join(", "));
