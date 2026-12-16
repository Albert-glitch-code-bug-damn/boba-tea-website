/* The gatekeeper: counts messages per visitor and the money spent today.
   A Durable Object is a single small database at Cloudflare, so two requests at the same moment cannot both
   slip past a limit. Visitors are stored only as a scrambled code of their address, deleted the next day. */
import { DurableObject } from "cloudflare:workers";

export class Guard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, spent INTEGER NOT NULL, calls INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, day TEXT NOT NULL, minute INTEGER NOT NULL, inMinute INTEGER NOT NULL, inDay INTEGER NOT NULL)");
  }
  /** Ask to make one call. `reserve` is the most it can cost, in millionths of a dollar: it is booked before the call
      and corrected afterwards, so many calls at once cannot overshoot the budget. Returns null (go ahead) or a refusal. */
  begin({ visitor, day, now, reserve, budget, perMinute, perDay }) {
    const minute = Math.floor(now / 60000);
    const v = this.sql.exec("SELECT * FROM visitors WHERE id = ? AND day = ?", visitor, day).toArray()[0] || { minute, inMinute: 0, inDay: 0 };
    const inMinute = v.minute === minute ? v.inMinute : 0;
    if (v.inDay >= perDay) return { reason: "visitor_day", retry: 1800 };
    if (inMinute >= perMinute) return { reason: "visitor_minute", retry: 60 - Math.floor(now / 1000) % 60 };
    const d = this.sql.exec("SELECT spent FROM days WHERE day = ?", day).toArray()[0];
    if (!d) { this.sql.exec("DELETE FROM visitors WHERE day <> ?", day); this.sql.exec("DELETE FROM days WHERE day <> ?", day); }
    if ((d ? d.spent : 0) + reserve > budget) return { reason: "budget", retry: 1800 };
    this.sql.exec("INSERT INTO days VALUES (?, ?, 1) ON CONFLICT(day) DO UPDATE SET spent = spent + excluded.spent, calls = calls + 1", day, reserve);
    this.sql.exec("INSERT OR REPLACE INTO visitors VALUES (?, ?, ?, ?, ?)", visitor, day, minute, inMinute + 1, v.inDay + 1);
    return null;
  }
  /** Replace the booked amount by the real cost. */
  settle(day, reserve, actual) {
    this.sql.exec("UPDATE days SET spent = MAX(0, spent + ?) WHERE day = ?", actual - reserve, day);
  }
}
