# time-log

A personal time tracker. Log what you're working on, see where your time goes.

---

## Architecture (similar to claw-monitor)

- **Backend:** SQLite database, Python or Next.js API routes
- **Frontend:** Next.js web app — view, edit, and log time from the browser
- **CLI scripts:** Quick command-line logging without opening a browser
- **Web accessible:** Available on local network / Tailscale like claw-monitor

---

## Core Concepts

### Entry
A single block of time:
- `start` — timestamp when work began
- `end` — timestamp when work ended (null if active/running)
- `project` — which project (e.g. "claw-monitor", "MA2", "admin")
- `category` — type of work (e.g. "coding", "planning", "meeting", "research")
- `description` — free text note
- `tags` — optional additional labels

### Timer
An active/running entry with no `end` time. Only one timer running at a time (or multiple? TBD).

### Project
A named bucket for grouping entries. Projects can be active or archived.

---

## Key Features (to design)

- [ ] Start/stop a timer from CLI or web
- [ ] Log a completed block retroactively (with start + end or duration)
- [ ] Quick-log: `timelog start "claw-monitor" coding "fixing the proxy"` 
- [ ] View today's entries in a timeline
- [ ] Daily/weekly summary — time per project, time per category
- [ ] Running timer visible at a glance (in web header, or CLI status)
- [ ] Edit/correct past entries
- [ ] Export (CSV? for billing etc.)

---

## Open Design Questions

1. **Multiple simultaneous timers?** Or enforce one active at a time?
2. **Projects — predefined list or freeform?** Predefined keeps reports clean; freeform is faster to log
3. **Rounding?** Some time trackers round to 15-min increments for billing. Needed?
4. **Idle detection?** Auto-pause if no input for X minutes?
5. **Voice input?** Could log via Signal/voice while driving
6. **Integration with claw-monitor?** Could tag claw-monitor activity automatically when OpenClaw is active

---

## Similar to claw-monitor

| claw-monitor | time-log |
|---|---|
| Collector daemon | Timer process / CLI |
| `/api/tags` | `/api/entries` |
| Tag log page | Time log page |
| Metrics charts | Time breakdown charts |
| `tag.sh` | `timelog.sh` |

---

## Schema (draft)

```sql
CREATE TABLE projects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  color TEXT,           -- hex color for UI
  archived INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE entries (
  id INTEGER PRIMARY KEY,
  project_id INTEGER REFERENCES projects(id),
  project TEXT NOT NULL,     -- denormalized for simplicity
  category TEXT,
  description TEXT,
  start INTEGER NOT NULL,    -- unix timestamp
  end INTEGER,               -- null if running
  duration_s INTEGER,        -- computed on close: end - start
  tags TEXT,                 -- comma-separated or JSON
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX idx_entries_start ON entries(start);
CREATE INDEX idx_entries_project ON entries(project);
```

---

## CLI Design (draft)

```bash
# Start a timer
timelog start [project] [category] ["description"]

# Stop the running timer
timelog stop ["optional closing note"]

# Log a completed block
timelog log [project] [category] ["description"] --duration 45m
timelog log [project] [category] ["description"] --from "2:00pm" --to "3:30pm"

# Show status (what's running)
timelog status

# Show today's summary
timelog today

# Show this week
timelog week
```

---

*Design in progress — fill in while driving.*
