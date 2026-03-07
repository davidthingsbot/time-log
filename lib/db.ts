import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DB_PATH = path.join(process.cwd(), "data", "timelog.db");

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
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
`);

export function roundToHalfHour(ts: number): number {
  const ms = ts * 1000;
  const d = new Date(ms);
  const minutes = d.getMinutes();
  const rounded = minutes < 15 ? 0 : minutes < 45 ? 30 : 60;
  d.setMinutes(rounded, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

export function startSession(client: string = "AETH", adjustMinutes: number = 0): { id: number; client: string; start_rounded: number } {
  const active = getActiveSession();
  if (active) {
    throw new Error("A session is already active. End it before starting a new one.");
  }
  const now = Math.floor(Date.now() / 1000);
  const startRaw = now + adjustMinutes * 60;
  const startRounded = roundToHalfHour(startRaw);
  const stmt = db.prepare(
    "INSERT INTO sessions (client, start_raw, start_rounded, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
  );
  const result = stmt.run(client, startRaw, startRounded, now, now);
  return { id: Number(result.lastInsertRowid), client, start_rounded: startRounded };
}

export function endSession(adjustMinutes: number = 0): { id: number; end_rounded: number } {
  const active = getActiveSession();
  if (!active) {
    throw new Error("No active session to end.");
  }
  const now = Math.floor(Date.now() / 1000);
  const endRaw = now + adjustMinutes * 60;
  const endRounded = roundToHalfHour(endRaw);
  db.prepare(
    "UPDATE sessions SET end_raw = ?, end_rounded = ?, updated_at = ? WHERE id = ?"
  ).run(endRaw, endRounded, now, active.id);
  return { id: active.id, end_rounded: endRounded };
}

export function addWorkItem(description: string): { id: number; session_id: number } {
  const active = getActiveSession();
  if (!active) {
    throw new Error("No active session. Start one first.");
  }
  const now = Math.floor(Date.now() / 1000);
  const result = db.prepare(
    "INSERT INTO work_items (session_id, description, logged_at) VALUES (?, ?, ?)"
  ).run(active.id, description, now);
  return { id: Number(result.lastInsertRowid), session_id: active.id };
}

interface SessionRow {
  id: number;
  client: string;
  start_raw: number;
  end_raw: number | null;
  start_rounded: number;
  end_rounded: number | null;
  created_at: number;
  updated_at: number;
}

interface WorkItemRow {
  id: number;
  session_id: number;
  description: string;
  logged_at: number;
}

export function getActiveSession(): (SessionRow & { work_items: WorkItemRow[] }) | null {
  const session = db.prepare(
    "SELECT * FROM sessions WHERE end_raw IS NULL ORDER BY id DESC LIMIT 1"
  ).get() as SessionRow | undefined;
  if (!session) return null;
  const items = db.prepare(
    "SELECT * FROM work_items WHERE session_id = ? ORDER BY logged_at"
  ).all(session.id) as WorkItemRow[];
  return { ...session, work_items: items };
}

export function getSessionsForPeriod(client: string, sinceTs: number): (SessionRow & { work_items: WorkItemRow[] })[] {
  const sessions = db.prepare(
    "SELECT * FROM sessions WHERE client = ? AND start_raw >= ? AND end_raw IS NOT NULL ORDER BY start_raw"
  ).all(client, sinceTs) as SessionRow[];
  return sessions.map((s) => {
    const items = db.prepare(
      "SELECT * FROM work_items WHERE session_id = ? ORDER BY logged_at"
    ).all(s.id) as WorkItemRow[];
    return { ...s, work_items: items };
  });
}

function formatTime(ts: number): string {
  const d = new Date(ts * 1000);
  return d.toTimeString().slice(0, 5);
}

function formatDate(ts: number): string {
  const d = new Date(ts * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function generateSummary(client: string = "AETH"): { summary_text: string; total_hours: number; period_start: number; period_end: number } {
  const lastPeriod = db.prepare(
    "SELECT * FROM billing_periods WHERE client = ? ORDER BY period_end DESC LIMIT 1"
  ).get(client) as { period_end: number } | undefined;

  const sinceTs = lastPeriod ? lastPeriod.period_end : 0;
  const sessions = getSessionsForPeriod(client, sinceTs);

  if (sessions.length === 0) {
    return { summary_text: `${client} — No sessions found.\n`, total_hours: 0, period_start: sinceTs, period_end: Math.floor(Date.now() / 1000) };
  }

  const periodStart = sessions[0].start_rounded;
  const periodEnd = sessions[sessions.length - 1].end_rounded!;

  // Group by date
  const byDate = new Map<string, (SessionRow & { work_items: WorkItemRow[] })[]>();
  for (const s of sessions) {
    const date = formatDate(s.start_rounded);
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date)!.push(s);
  }

  let totalMinutes = 0;
  let lines: string[] = [];
  lines.push(`${client} — ${formatDate(periodStart)} – ${formatDate(periodEnd)}`);
  lines.push("");

  for (const [date, dateSessions] of byDate) {
    let first = true;
    for (const s of dateSessions) {
      const start = formatTime(s.start_rounded);
      const end = formatTime(s.end_rounded!);
      const items = s.work_items.map((w) => w.description).join(", ");
      const minutes = (s.end_rounded! - s.start_rounded) / 60;
      totalMinutes += minutes;

      if (first) {
        lines.push(`  ${date}   ${start} – ${end}   ${items}`);
        first = false;
      } else {
        lines.push(`               ${start} – ${end}   ${items}`);
      }
    }
    lines.push("");
  }

  const totalHours = totalMinutes / 60;
  lines.push(`  Total: ${totalHours % 1 === 0 ? totalHours.toFixed(0) : totalHours.toFixed(1)} hours`);

  return { summary_text: lines.join("\n"), total_hours: totalHours, period_start: periodStart, period_end: periodEnd };
}

export function saveBillingPeriod(client: string, summaryText: string, totalHours: number, periodStart: number, periodEnd: number): number {
  const now = Math.floor(Date.now() / 1000);
  const result = db.prepare(
    "INSERT INTO billing_periods (client, period_start, period_end, total_hours, summary_text, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(client, periodStart, periodEnd, totalHours, summaryText, now);
  return Number(result.lastInsertRowid);
}

export function getBillingHistory() {
  return db.prepare(
    "SELECT * FROM billing_periods ORDER BY created_at DESC"
  ).all();
}

export default db;
