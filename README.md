# time-log

A personal time tracker designed for billing — log what you're working on via Signal, get a clean billing table at the end of the day.

---

## The Core Workflow

You talk to me (DavidBot via Signal) throughout the day. I track everything and generate a billing table on demand.

**During the day:**
- "Starting on the AETH firmware spec" → opens a session
- "Now working on the investor deck" → adds task to current session
- "Now doing code review with Jake" → adds another task
- "Done for today" → closes session
- "I stopped about 30 minutes ago" → closes session with adjusted time

**If you go quiet for 1-2 hours:** I check in — "Hey, are you still working?"

**On demand:** "Give me today's time log" → I generate the billing table.

---

## Default Client

**Default: AETH** — all sessions are billed to AETH unless you say otherwise.

To bill to a different client: "Starting work for Acme on their dashboard" → logged under Acme.

---

## Output Format (Billing Table)

One row per work session per client per day:

| Date | Client | Start | End | Work Done |
|------|--------|-------|-----|-----------|
| 2026-03-06 | AETH | 09:00 | 12:30 | Firmware spec, investor deck, code review with Jake |
| 2026-03-06 | Acme | 14:00 | 15:30 | Dashboard design review |

**Rounding rules:**
- Start time: rounded to nearest half hour
- End time: rounded to nearest half hour
- "Work Done": aggregated from everything mentioned during that session

---

## Retrospective Logging

You can always adjust times retroactively:
- "I actually started at 8:30" → adjusts session start
- "I stopped working about an hour ago" → closes session backdated
- "Log 2 hours of AETH work this morning, I was working on the spec" → creates a completed entry

---

## Idle Check-in

If no "working on X" message is received for **30 minutes** during an active session:
- I send: "Hey — still working, or have you wrapped up?"
- You reply: "Done" / "Stopped an hour ago" / "Still going, now doing email"

Check-in fires any time of day — David works at unpredictable hours.

---

## Data Model

```sql
-- A work session (one per client per continuous block of work)
CREATE TABLE sessions (
  id INTEGER PRIMARY KEY,
  client TEXT NOT NULL DEFAULT 'AETH',
  start_raw INTEGER NOT NULL,        -- exact timestamp when started
  end_raw INTEGER,                   -- exact timestamp when ended (null = active)
  start_rounded INTEGER,             -- computed: rounded to nearest 30min
  end_rounded INTEGER,               -- computed: rounded to nearest 30min
  notes TEXT,                        -- free text summary (generated from work_items)
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Individual task mentions within a session
CREATE TABLE work_items (
  id INTEGER PRIMARY KEY,
  session_id INTEGER REFERENCES sessions(id),
  description TEXT NOT NULL,         -- "firmware spec", "investor deck", etc.
  logged_at INTEGER NOT NULL,        -- when it was mentioned
  adjusted_at INTEGER                -- if retroactively backdated
);

CREATE INDEX idx_sessions_start ON sessions(start_raw);
CREATE INDEX idx_sessions_client ON sessions(client);
CREATE INDEX idx_work_items_session ON work_items(session_id);
```

---

## Natural Language Patterns (Signal input)

| What you say | What happens |
|---|---|
| "Starting on X" / "Starting work on X" | Opens new session (client=AETH), logs work item X |
| "Starting work for [Client] on X" | Opens new session for named client |
| "Now working on X" / "Switching to X" | Adds work item X to current session |
| "Done" / "Stopping" / "Finished for now" | Closes current session at now |
| "I stopped X minutes/hours ago" | Closes session backdated by X |
| "Started an hour ago actually" | Adjusts session start time back |
| "Log X hours on Y for AETH" | Creates completed entry retroactively |
| "Time log" / "Show today" | Generates billing table for today |
| "Show this week" | Generates billing table for the week |

---

## Implementation Plan (future)

### Phase 1 — Signal-only (no UI needed)
- DavidBot handles all input/output via Signal messages
- SQLite DB on the server
- Simple Python script: `timelog.py` with functions for open/close/add_item/query
- DavidBot calls it directly, no web server needed

### Phase 2 — Web dashboard
Next.js app (same pattern as claw-monitor). The web UI is the structured entry point; Signal is the quick/conversational entry point. Both write to the same DB.

**Active session panel (top of page):**
- Client selector (dropdown, defaults to AETH)
- "Start billing" button — starts session at current half-hour
- Retrospective start adjustment: buttons for "−30 min", "−1 hr", "−1.5 hr", "−2 hr"
- Work description text field — what are you working on right now?
- "Add more" button — appends another work item to the running session (for when you switch tasks)
- "End billing" button — closes session at current half-hour
- Retrospective end adjustment: same buttons "−30 min", "−1 hr", "−1.5 hr", "−2 hr"

**Rounding — always to nearest half hour:**
- Times snap to :00 or :30 only — never to the minute
- Retrospective adjustments step in 30-minute increments
- e.g. if it's 3:47pm and you click "−1 hr", end time = 2:30pm (not 2:47pm)

**Summary panel:**
- "Generate Summary" button — produces a text block for the current billing period:

```
AETH — 2026-02-24 – 2026-03-06

  2026-02-24   09:00 – 12:30   Firmware spec review, investor deck
               14:00 – 15:30   Architecture planning

  2026-02-25   10:00 – 13:00   Code review with Jake, PR feedback

  2026-02-27   08:30 – 11:00   Client call prep, slide deck revisions

  2026-03-02   09:00 – 17:00   Sprint planning, feature work

  ─────────────────────────────────
  Total: 18.5 hours
```

- "Finish & Save" button — saves the summary, resets for the next billing period
- Saved summary is stored as a record (date, client, text block, total hours)

**Billing history panel:**
- Browseable list of all saved billing periods
- Click any to view the full saved text block
- Each record: client, date range, total hours, summary text
- Copy-to-clipboard button on each (for pasting into invoices/email)

---

## Open Questions

1. **Multiple simultaneous sessions?** No — one active session at a time. Switching clients closes the current session and opens a new one.
2. **Business hours for idle check-in?** None — David works at unpredictable hours, check-in fires any time of day.
3. **Idle check-in threshold?** **30 minutes** of silence during an active session.
4. **Billing period** — ~2 weeks, manually closed via "Finish & Save". No fixed calendar alignment.
5. **Integration with billing?** Could auto-format for specific invoice templates

---

## Notes

- Keep it simple — the value is in the billing table, not the app
- Signal is the primary interface — no need to open a browser during the workday
- Retrospective adjustment is essential — David doesn't always log in real time
- AETH is the primary client; others are occasional
