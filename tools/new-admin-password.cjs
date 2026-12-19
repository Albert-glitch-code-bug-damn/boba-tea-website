/* Makes a new password for the full admin login, stores it at Cloudflare as the secret ADMIN_PASSWORD together with a new
   SESSION_SECRET (so everyone who is signed in is signed out), and saves the one copy in a folder NEXT TO the project,
   never inside it:  ../boba-private/admin-password.txt  (or the file given as argument). The password is never printed.
     In the folder worker/:  npm run admin-password          Needs "npm install" and "npm run login" there first. */
const crypto = require("crypto"), fs = require("fs"), path = require("path"), { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), WORKER = path.join(ROOT, "worker");
const file = path.resolve(process.argv[2] || path.join(ROOT, "..", "boba-private", "admin-password.txt"));
if ((file + path.sep).startsWith(ROOT + path.sep)) { console.error("The copy must be saved outside the project folder, or it could end up on GitHub."); process.exit(1); }

// 4 groups of 5 characters without look-alikes (no 0, 1, i, l, o): about 99 random bits, and easy to type.
const CHARS = "23456789abcdefghjkmnpqrstuvwxyz", pick = n => Array.from(crypto.randomBytes(n), b => CHARS[b % CHARS.length]).join("");
let password; do { password = [pick(5), pick(5), pick(5), pick(5)].join("-"); } while (!/\d/.test(password) || !/[a-z]/.test(password));
const secrets = JSON.stringify({ ADMIN_PASSWORD: password, SESSION_SECRET: crypto.randomBytes(32).toString("base64url") });

fs.mkdirSync(path.dirname(file), { recursive: true });
const draft = file + ".new";
fs.writeFileSync(draft, `Full admin login of the Pearlie website, made ${new Date().toISOString().slice(0, 10)}. Use it on admin.html.\nKeep it private: it can change orders, the menu and promo codes and see customers' details.\nTo replace it, run "npm run admin-password" in the folder worker/.\n\nUsername: admin\nPassword: ${password}\n`, { mode: 0o600 });

const r = spawnSync(process.execPath, [path.join(WORKER, "node_modules/wrangler/bin/wrangler.js"), "secret", "bulk"], { cwd: WORKER, input: secrets, stdio: ["pipe", "inherit", "inherit"],
  env: Object.assign({}, process.env, { WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" }) });
if (r.status !== 0) { fs.rmSync(draft, { force: true }); console.error("Cloudflare did not take the password, so nothing changed."); process.exit(1); }
fs.renameSync(draft, file);
console.log("New admin password stored at Cloudflare. Everyone who was signed in is signed out. The copy is in " + file);
