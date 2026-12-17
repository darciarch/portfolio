"""Runs dca_drawdown_backtest.py from dca-sp500-strategy unchanged, with the CSV files next to it."""
import os
import sys

os.chdir(REPO)
sys.path.insert(0, REPO)

import dca_drawdown_backtest as dca

prices = dca.load_price_csv_daily("spx_monthly.csv")
rates = dca.load_fx_csv_any("usdtry_daily.csv", col_name="rate")


def strategy(o):
    return dca.StrategyConfig(
        start_date=o["start"] or None, end_date=o["end"] or None,
        bond_return_pa=float(o["bond"]) / 100, trade_fee_usd=float(o["fee"]),
        initial_invest_total=float(o["total"]), initial_invest_tranches=int(o["tranches"]),
        extra_buy_thresholds=[-abs(float(t)) / 100 for t in o["thresholds"].replace(";", ",").split(",") if t.strip()],
        extra_buy_mode=o["mode"], extra_buy_formula_type=o["formula"])


def backtest(o):
    result = dca.run_backtest(prices, rates, strategy(o))
    curve, stats = result.equity_curve, result.stats
    # The same money, all of it in the index from the first day
    held = stats["total_contributed"] * curve["price"] / curve["price"].iloc[0]
    every = max(1, len(curve) // 900)
    keep = sorted({*range(0, len(curve), every), len(curve) - 1})
    return {
        "dates": [str(d.date()) for d in curve["date"].iloc[keep]],
        "portfolio": curve["portfolio_value"].iloc[keep].astype(float).tolist(),
        "held": held.iloc[keep].astype(float).tolist(),
        "drawdown": (curve["port_dd"].iloc[keep].astype(float) * 100).tolist(),
        "final": float(stats["final_value"]), "held_final": float(held.iloc[-1]),
        "put_in": float(stats["total_contributed"]), "gain": float(stats["pct_gain_total"]) * 100,
        "cagr": float(stats["cagr_vs_contrib"]) * 100, "worst": float(stats["max_drawdown_port"]) * 100,
        "buys": [[f"{abs(level) * 100:g}%", use["count"], use["amount"]]
                 for level, use in sorted(stats["extra_buy_usage"].items(), reverse=True)],
    }


def windows(o):
    """Every five-year stretch, a new one starting every six months"""
    table = dca.evaluate_5y_windows(prices, rates, strategy(o), step_months=6)
    if table.empty:
        raise RuntimeError("No five-year stretch could be calculated with these settings.")
    return {"starts": [f"{start}-01" for start in table["start"]], "ends": table["end"].tolist(),
            "cagr": (table["cagr_vs_contrib"].astype(float) * 100).tolist()}
