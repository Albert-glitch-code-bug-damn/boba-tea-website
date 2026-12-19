/* Makes a new owner key for the admin AI, stores it at Cloudflare as the secret OWNER_KEY and saves the one copy in a
   folder NEXT TO the project, never inside it:  ../boba-private/admin-ai-owner-key.txt  (or the file given as argument).
   The key is never printed. The old key stops working at once.
     In the folder worker/:  npm run owner-key          Needs "npm install" and "npm run login" there first. */
const crypto = require("crypto"), fs = require("fs"), path = require("path"), { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), WORKER = path.join(ROOT, "worker");
const file = path.resolve(process.argv[2] || path.join(ROOT, "..", "boba-private", "admin-ai-owner-key.txt"));
if ((file + path.sep).startsWith(ROOT + path.sep)) { console.error("The copy must be saved outside the project folder, or it could end up on GitHub."); process.exit(1); }

const key = crypto.randomBytes(32).toString("base64url"); // 256 random bits, 43 characters
fs.mkdirSync(path.dirname(file), { recursive: true });
const draft = file + ".new";
fs.writeFileSync(draft, `Owner key of the Pearlie admin AI, made ${new Date().toISOString().slice(0, 10)}. Type it into "Owner key" on the AI assistant tab of the admin page.\nKeep it private. To replace it, run "npm run owner-key" in the folder worker/.\n\n${key}\n`, { mode: 0o600 });

const r = spawnSync(process.execPath, [path.join(WORKER, "node_modules/wrangler/bin/wrangler.js"), "secret", "put", "OWNER_KEY"], { cwd: WORKER, input: key, stdio: ["pipe", "inherit", "inherit"] });
if (r.status !== 0) { fs.rmSync(draft, { force: true }); console.error("Cloudflare did not take the key, so nothing changed."); process.exit(1); }
fs.renameSync(draft, file);
console.log("New owner key stored at Cloudflare. The copy is in " + file);
