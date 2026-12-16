"""Dashboard numbers. Net sales = subtotal - discount (delivery fees are excluded)."""
from __future__ import annotations

from datetime import date, timedelta

import pandas as pd


def orders_frame(orders: list[dict], start: date, end: date) -> pd.DataFrame:
    """Orders created between start and end (inclusive) with net sales, date and hour columns."""
    df = pd.DataFrame(orders, columns=["order_no", "created_at", "subtotal", "discount", "total", "status"])
    df["created_at"] = pd.to_datetime(df["created_at"])
    df = df[(df["created_at"].dt.date >= start) & (df["created_at"].dt.date <= end)].copy()
    df["net"] = df["subtotal"] - df["discount"]
    df["day"] = df["created_at"].dt.date
    df["hour"] = df["created_at"].dt.hour
    return df


def kpis(df: pd.DataFrame) -> dict:
    n = len(df)
    net = int(df["net"].sum()) if n else 0
    return {"orders": n, "net_sales": net, "aov": round(net / n) if n else 0}


def per_day(df: pd.DataFrame, start: date, end: date) -> pd.DataFrame:
    """Orders and net sales per calendar day, including days with zero orders."""
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    g = df.groupby("day").agg(orders=("order_no", "count"), net_sales=("net", "sum"))
    out = g.reindex(days, fill_value=0).rename_axis("day").reset_index()
    out["day"] = pd.to_datetime(out["day"])
    return out


def peak_hours(df: pd.DataFrame, n_days: int) -> pd.DataFrame:
    """Average number of orders per day in each opening hour (08:00-21:00)."""
    counts = df.groupby("hour").size().reindex(range(8, 22), fill_value=0)
    return pd.DataFrame({"hour": [f"{h:02d}:00" for h in counts.index],
                         "avg_orders": (counts / max(n_days, 1)).round(2).values})


def best_sellers(lines: list[dict], start: date, end: date, top: int = 8) -> pd.DataFrame:
    """Cups sold and line revenue per drink (before order-level discounts)."""
    df = pd.DataFrame(lines, columns=["name", "qty", "total", "created_at"])
    d = pd.to_datetime(df["created_at"]).dt.date
    df = df[(d >= start) & (d <= end)]
    g = df.groupby("name").agg(cups=("qty", "sum"), revenue=("total", "sum")).reset_index()
    return g.sort_values(["cups", "revenue"], ascending=False).head(top)
