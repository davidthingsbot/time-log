#!/usr/bin/env python3
"""Time-log CLI — personal billing tracker backed by SQLite."""

import os
import sys
import time
import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).parent / "data" / "timelog.db"


def get_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS sessions (
            id INTEGER PRIMARY KEY,
            client TEXT NOT NULL DEFAULT 'AETH',
            start_raw INTEGER NOT NULL,
            end_raw INTEGER,
            start_rounded INTEGER,
            end_rounded INTEGER,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS work_items (
            id INTEGER PRIMARY KEY,
            session_id INTEGER REFERENCES sessions(id),
            description TEXT NOT NULL,
            logged_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS billing_periods (
            id INTEGER PRIMARY KEY,
            client TEXT NOT NULL,
            period_start INTEGER NOT NULL,
            period_end INTEGER NOT NULL,
            total_hours REAL NOT NULL,
            summary_text TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
    """)
    return conn


def round_to_half_hour(ts):
    """Round unix timestamp to nearest 30-minute boundary."""
    from datetime import datetime
    dt = datetime.fromtimestamp(ts)
    m = dt.minute
    if m < 15:
        rounded = 0
    elif m < 45:
        rounded = 30
    else:
        rounded = 60
    dt = dt.replace(minute=0, second=0, microsecond=0)
    from datetime import timedelta
    dt += timedelta(minutes=rounded)
    return int(dt.timestamp())


def get_active_session(conn=None):
    """Return the active session with its work items, or None."""
    if conn is None:
        conn = get_db()
    row = conn.execute(
        "SELECT * FROM sessions WHERE end_raw IS NULL ORDER BY id DESC LIMIT 1"
    ).fetchone()
    if not row:
        return None
    items = conn.execute(
        "SELECT * FROM work_items WHERE session_id = ? ORDER BY logged_at", (row["id"],)
    ).fetchall()
    return {"session": dict(row), "work_items": [dict(i) for i in items]}


def start_session(client="AETH", adjust_minutes=0):
    """Open a new session."""
    conn = get_db()
    active = get_active_session(conn)
    if active:
        raise RuntimeError("A session is already active. End it first.")
    now = int(time.time())
    start_raw = now + adjust_minutes * 60
    start_rounded = round_to_half_hour(start_raw)
    conn.execute(
        "INSERT INTO sessions (client, start_raw, start_rounded, created_at, updated_at) VALUES (?,?,?,?,?)",
        (client, start_raw, start_rounded, now, now),
    )
    conn.commit()
    from datetime import datetime
    t = datetime.fromtimestamp(start_rounded).strftime("%H:%M")
    print(f"Session started for {client} at {t}")


def end_session(adjust_minutes=0):
    """Close the active session."""
    conn = get_db()
    active = get_active_session(conn)
    if not active:
        raise RuntimeError("No active session to end.")
    now = int(time.time())
    end_raw = now + adjust_minutes * 60
    end_rounded = round_to_half_hour(end_raw)
    conn.execute(
        "UPDATE sessions SET end_raw=?, end_rounded=?, updated_at=? WHERE id=?",
        (end_raw, end_rounded, now, active["session"]["id"]),
    )
    conn.commit()
    from datetime import datetime
    t = datetime.fromtimestamp(end_rounded).strftime("%H:%M")
    print(f"Session ended at {t}")


def add_work_item(description):
    """Add a work item to the active session."""
    conn = get_db()
    active = get_active_session(conn)
    if not active:
        raise RuntimeError("No active session. Start one first.")
    now = int(time.time())
    conn.execute(
        "INSERT INTO work_items (session_id, description, logged_at) VALUES (?,?,?)",
        (active["session"]["id"], description, now),
    )
    conn.commit()
    print(f"Added: {description}")


def get_sessions_for_period(client, since_ts, conn=None):
    """Return all completed sessions for a client since a timestamp."""
    if conn is None:
        conn = get_db()
    rows = conn.execute(
        "SELECT * FROM sessions WHERE client=? AND start_raw>=? AND end_raw IS NOT NULL ORDER BY start_raw",
        (client, since_ts),
    ).fetchall()
    sessions = []
    for row in rows:
        items = conn.execute(
            "SELECT * FROM work_items WHERE session_id=? ORDER BY logged_at", (row["id"],)
        ).fetchall()
        sessions.append({"session": dict(row), "work_items": [dict(i) for i in items]})
    return sessions


def format_time(ts):
    from datetime import datetime
    return datetime.fromtimestamp(ts).strftime("%H:%M")


def format_date(ts):
    from datetime import datetime
    return datetime.fromtimestamp(ts).strftime("%Y-%m-%d")


def generate_summary(client="AETH"):
    """Produce the formatted billing summary text block."""
    conn = get_db()
    last = conn.execute(
        "SELECT * FROM billing_periods WHERE client=? ORDER BY period_end DESC LIMIT 1",
        (client,),
    ).fetchone()
    since_ts = last["period_end"] if last else 0
    sessions = get_sessions_for_period(client, since_ts, conn)

    if not sessions:
        print(f"{client} — No sessions found.")
        return

    period_start = sessions[0]["session"]["start_rounded"]
    period_end = sessions[-1]["session"]["end_rounded"]

    # Group by date
    by_date = {}
    total_minutes = 0
    for s in sessions:
        sr = s["session"]["start_rounded"]
        er = s["session"]["end_rounded"]
        date = format_date(sr)
        if date not in by_date:
            by_date[date] = []
        by_date[date].append(s)
        total_minutes += (er - sr) / 60

    lines = [f"{client} — {format_date(period_start)} – {format_date(period_end)}", ""]
    for date, day_sessions in by_date.items():
        first = True
        for s in day_sessions:
            start = format_time(s["session"]["start_rounded"])
            end = format_time(s["session"]["end_rounded"])
            items = ", ".join(w["description"] for w in s["work_items"])
            if first:
                lines.append(f"  {date}   {start} – {end}   {items}")
                first = False
            else:
                lines.append(f"               {start} – {end}   {items}")
        lines.append("")

    total_hours = total_minutes / 60
    if total_hours == int(total_hours):
        lines.append(f"  Total: {int(total_hours)} hours")
    else:
        lines.append(f"  Total: {total_hours:.1f} hours")

    summary = "\n".join(lines)
    print(summary)
    return summary


def save_billing_period(client, summary_text, total_hours, period_start, period_end):
    """Save a billing period record."""
    conn = get_db()
    now = int(time.time())
    conn.execute(
        "INSERT INTO billing_periods (client, period_start, period_end, total_hours, summary_text, created_at) VALUES (?,?,?,?,?,?)",
        (client, period_start, period_end, total_hours, summary_text, now),
    )
    conn.commit()
    print("Billing period saved.")


def get_billing_history():
    """Return all saved billing periods."""
    conn = get_db()
    return [dict(r) for r in conn.execute("SELECT * FROM billing_periods ORDER BY created_at DESC").fetchall()]


def status():
    """Show current session status."""
    active = get_active_session()
    if not active:
        print("No active session.")
        return
    s = active["session"]
    from datetime import datetime
    start = datetime.fromtimestamp(s["start_rounded"]).strftime("%H:%M")
    elapsed = (int(time.time()) - s["start_rounded"]) / 3600
    print(f"Active session: {s['client']} | Started: {start} | Duration: {elapsed:.1f}h")
    if active["work_items"]:
        print("Work items:")
        for item in active["work_items"]:
            print(f"  - {item['description']}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python timelog.py <command> [args]")
        print("Commands: status, start, stop, add, summary")
        sys.exit(1)

    cmd = sys.argv[1]
    if cmd == "status":
        status()
    elif cmd == "start":
        client = sys.argv[2] if len(sys.argv) > 2 else "AETH"
        start_session(client)
    elif cmd == "stop":
        end_session()
    elif cmd == "add":
        if len(sys.argv) < 3:
            print("Usage: python timelog.py add \"description\"")
            sys.exit(1)
        add_work_item(sys.argv[2])
    elif cmd == "summary":
        client = sys.argv[2] if len(sys.argv) > 2 else "AETH"
        generate_summary(client)
    else:
        print(f"Unknown command: {cmd}")
        sys.exit(1)
