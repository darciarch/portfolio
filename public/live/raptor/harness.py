"""Runs the Flask app of Raptor-DCA-Engine unchanged inside the page.

Three things around it are different from a computer of your own: prices come through the
site (yfinance cannot open connections in a browser), SQLite keeps its journal in memory,
and "shut down" only says how to stop the app."""
import json
import os
import sqlite3
import sys
import types
from urllib.parse import quote

import pandas as pd
from pyodide.http import open_url

os.chdir(REPO)
sys.path.insert(0, REPO)
os.makedirs("db_data", exist_ok=True)


def download(ticker, period="1mo", interval="1d", **_):
    """yfinance.download for one ticker, as far as Raptor uses it"""
    columns = ["Open", "High", "Low", "Close", "Volume"]
    try:
        answer = json.loads(open_url(f"{ORIGIN}/api/candles?symbol={quote(str(ticker).strip())}"
                                     f"&range={period}&interval={interval}").read())
        rows = answer["candles"]
    except Exception as error:
        print(f"No prices for {ticker}: {error}")
        return pd.DataFrame(columns=columns)
    index = pd.to_datetime([row[0] for row in rows], unit="s", utc=True)
    if interval == "1d":
        index = index.tz_localize(None).normalize()
    frame = pd.DataFrame([row[1:6] for row in rows], columns=columns,
                         index=index.rename("Date" if interval == "1d" else "Datetime"))
    return frame[~frame.index.duplicated(keep="last")]


yfinance = types.ModuleType("yfinance")
yfinance.download = download
sys.modules["yfinance"] = yfinance


class Connection(sqlite3.Connection):
    def execute(self, sql, *args):
        if "journal_mode" in sql.lower():
            sql = "PRAGMA journal_mode=MEMORY"  # WAL needs memory shared between processes
        return super().execute(sql, *args)


connect = sqlite3.connect
sqlite3.connect = lambda *args, **kwargs: connect(*args, **{"factory": Connection, **kwargs})

from app.web import app as raptor

raptor.view_functions["shutdown"] = lambda: "Raptor runs in this browser tab. Close the tab to stop it."
client = raptor.test_client()


def handle(method, path, content_type, body, base):
    if body is not None:
        body = bytes(body.to_py() if hasattr(body, "to_py") else body)
    answer = client.open(path, method=method, base_url=base, content_type=content_type or None, data=body or None)
    return {"status": answer.status_code, "type": answer.headers.get("Content-Type", "text/plain"),
            "location": answer.headers.get("Location"), "body": answer.get_data()}
