/* The gatekeeper: counts questions per visitor and the money spent today, separately for each pool:
     chat   the customer chat on every page
     admin  the admin AI without the owner key (its own budget, so it can never use up the chat's)
     owner  the admin AI with the owner key (no daily question count, but still a daily budget)
     key    wrong owner keys, so nobody can try keys without end
   A Durable Object is a single small database at Cloudflare, so two requests at the same moment cannot both slip past a
   limit. Visitors are stored only as a scrambled code of their address, deleted the next day. */
import { DurableObject } from "cloudflare:workers";

export class Guard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("DROP TABLE IF EXISTS days"); // the tables of the first version, without pools
    this.sql.exec("DROP TABLE IF EXISTS visitors");
    this.sql.exec("CREATE TABLE IF NOT EXISTS pool_days (pool TEXT NOT NULL, day TEXT NOT NULL, spent INTEGER NOT NULL, calls INTEGER NOT NULL, PRIMARY KEY (pool, day))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS pool_visitors (pool TEXT NOT NULL, id TEXT NOT NULL, day TEXT NOT NULL, minute INTEGER NOT NULL, inMinute INTEGER NOT NULL, inDay INTEGER NOT NULL, PRIMARY KEY (pool, id))");
  }
  /** Ask to make one call. `reserve` is the most it can cost, in millionths of a dollar: it is booked before the call and
      corrected afterwards, so many calls at once cannot overshoot the budget.
      Returns { left } (go ahead; questions left today for this visitor) or a refusal { reason, retry }. */
  begin({ pool, visitor, day, now, reserve, budget, perMinute, perDay }) {
    const minute = Math.floor(now / 60000);
    const v = this.sql.exec("SELECT * FROM pool_visitors WHERE pool = ? AND id = ? AND day = ?", pool, visitor, day).toArray()[0] || { minute, inMinute: 0, inDay: 0 };
    const inMinute = v.minute === minute ? v.inMinute : 0;
    if (v.inDay >= perDay) return { reason: "visitor_day", retry: 1800 };
    if (inMinute >= perMinute) return { reason: "visitor_minute", retry: 60 - Math.floor(now / 1000) % 60 };
    const d = this.sql.exec("SELECT spent FROM pool_days WHERE pool = ? AND day = ?", pool, day).toArray()[0];
    if (!d) { this.sql.exec("DELETE FROM pool_visitors WHERE pool = ? AND day <> ?", pool, day); this.sql.exec("DELETE FROM pool_days WHERE pool = ? AND day <> ?", pool, day); }
    if ((d ? d.spent : 0) + reserve > budget) return { reason: "budget", retry: 1800 };
    this.sql.exec("INSERT INTO pool_days VALUES (?, ?, ?, 1) ON CONFLICT(pool, day) DO UPDATE SET spent = spent + excluded.spent, calls = calls + 1", pool, day, reserve);
    this.sql.exec("INSERT OR REPLACE INTO pool_visitors VALUES (?, ?, ?, ?, ?, ?)", pool, visitor, day, minute, inMinute + 1, v.inDay + 1);
    return { left: perDay - v.inDay - 1 };
  }
  /** Would one more call be refused? Like begin, but counts nothing: for limits that count only failures. */
  over({ pool, visitor, day, now, perMinute, perDay }) {
    const v = this.sql.exec("SELECT * FROM pool_visitors WHERE pool = ? AND id = ? AND day = ?", pool, visitor, day).toArray()[0];
    if (!v) return {};
    if (v.inDay >= perDay) return { reason: "visitor_day", retry: 1800 };
    if (v.minute === Math.floor(now / 60000) && v.inMinute >= perMinute) return { reason: "visitor_minute", retry: 60 - Math.floor(now / 1000) % 60 };
    return {};
  }
  /** Replace the booked amount by the real cost. */
  settle(pool, day, reserve, actual) {
    this.sql.exec("UPDATE pool_days SET spent = MAX(0, spent + ?) WHERE pool = ? AND day = ?", actual - reserve, pool, day);
  }
}
