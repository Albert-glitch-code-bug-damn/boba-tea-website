/* Saves a full copy of the live database (all tables, as SQL) in a folder NEXT TO the project, never inside it, because it
   holds customers' details:  ../boba-private/backups/pearlie-shop-YYYY-MM-DD.sql  (or the file given as argument).
     In the folder worker/:  npm run db:backup
   To load a backup into an empty database:  npx wrangler d1 execute pearlie-shop --remote --file <backup file>  */
const fs = require("fs"), path = require("path"), { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), WORKER = path.join(ROOT, "worker");
const file = path.resolve(process.argv[2] || path.join(ROOT, "..", "boba-private", "backups", `pearlie-shop-${new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)}.sql`));
if ((file + path.sep).startsWith(ROOT + path.sep)) { console.error("The backup must be saved outside the project folder: it holds customers' details."); process.exit(1); }
fs.mkdirSync(path.dirname(file), { recursive: true });
const r = spawnSync(process.execPath, [path.join(WORKER, "node_modules/wrangler/bin/wrangler.js"), "d1", "export", "pearlie-shop", "--remote", "--output", file], { cwd: WORKER, stdio: "inherit",
  env: Object.assign({}, process.env, { WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" }) });
if (r.status !== 0) { console.error("The backup failed."); process.exit(1); }
console.log("Backup saved: " + file);
