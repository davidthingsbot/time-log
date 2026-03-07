"use client";

import { useState, useEffect, useCallback } from "react";

interface WorkItem {
  id: number;
  description: string;
  logged_at: number;
}

interface Session {
  id: number;
  client: string;
  start_raw: number;
  start_rounded: number;
  end_raw: number | null;
  end_rounded: number | null;
  work_items: WorkItem[];
}

interface BillingPeriod {
  id: number;
  client: string;
  period_start: number;
  period_end: number;
  total_hours: number;
  summary_text: string;
  created_at: number;
}

function formatMilitary(ts: number): string {
  const d = new Date(ts * 1000);
  return d.toTimeString().slice(0, 5);
}

function formatDate(ts: number): string {
  const d = new Date(ts * 1000);
  return d.toISOString().slice(0, 10);
}

function formatDuration(startTs: number): string {
  const now = Math.floor(Date.now() / 1000);
  const diff = now - startTs;
  const hours = Math.floor(diff / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  return `${hours}h ${mins}m`;
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [client, setClient] = useState("AETH");
  const [customClient, setCustomClient] = useState("");
  const [taskInput, setTaskInput] = useState("");
  const [summary, setSummary] = useState<{ summary_text: string; total_hours: number; period_start: number; period_end: number } | null>(null);
  const [history, setHistory] = useState<BillingPeriod[]>([]);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  const fetchSession = useCallback(async () => {
    const res = await fetch("/api/session");
    const data = await res.json();
    setSession(data.session);
    setLoading(false);
  }, []);

  const fetchHistory = useCallback(async () => {
    const res = await fetch("/api/billing/history");
    const data = await res.json();
    setHistory(data.history);
  }, []);

  useEffect(() => {
    fetchSession();
    fetchHistory();
  }, [fetchSession, fetchHistory]);

  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(interval);
  }, []);

  const startSession = async (adjustMinutes: number = 0) => {
    const c = client === "Other" ? customClient : client;
    if (!c) return;
    await fetch("/api/session/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client: c, adjust_minutes: adjustMinutes }),
    });
    fetchSession();
  };

  const endSessionAction = async (adjustMinutes: number = 0) => {
    await fetch("/api/session/end", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ adjust_minutes: adjustMinutes }),
    });
    fetchSession();
    setSummary(null);
  };

  const addTask = async () => {
    if (!taskInput.trim()) return;
    await fetch("/api/session/add-item", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: taskInput.trim() }),
    });
    setTaskInput("");
    fetchSession();
  };

  const genSummary = async () => {
    const c = session?.client || "AETH";
    const res = await fetch(`/api/summary?client=${encodeURIComponent(c)}`);
    const data = await res.json();
    setSummary(data);
  };

  const saveBilling = async () => {
    if (!summary) return;
    await fetch("/api/billing/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client: session?.client || "AETH",
        summary_text: summary.summary_text,
        total_hours: summary.total_hours,
        period_start: summary.period_start,
        period_end: summary.period_end,
      }),
    });
    setSummary(null);
    fetchHistory();
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  const retroButtons = (handler: (mins: number) => void) => (
    <div className="flex gap-2">
      {[
        { label: "\u221230m", mins: -30 },
        { label: "\u22121h", mins: -60 },
        { label: "\u22121.5h", mins: -90 },
        { label: "\u22122h", mins: -120 },
      ].map((b) => (
        <button
          key={b.label}
          onClick={() => handler(b.mins)}
          className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded text-sm text-zinc-300 transition-colors"
        >
          {b.label}
        </button>
      ))}
    </div>
  );

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-zinc-500">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] p-6 max-w-2xl mx-auto">
      <h1 className="text-xl font-semibold text-zinc-100 mb-6">Time Log</h1>

      {/* Active Session Panel */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-5 mb-6">
        <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4">
          {session ? "Active Session" : "Start Session"}
        </h2>

        {!session ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <select
                value={client}
                onChange={(e) => setClient(e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded px-3 py-2 text-zinc-200 text-sm"
              >
                <option value="AETH">AETH</option>
                <option value="Other">Other</option>
              </select>
              {client === "Other" && (
                <input
                  type="text"
                  value={customClient}
                  onChange={(e) => setCustomClient(e.target.value)}
                  placeholder="Client name"
                  className="bg-zinc-800 border border-zinc-700 rounded px-3 py-2 text-zinc-200 text-sm flex-1"
                />
              )}
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => startSession(0)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded text-sm font-medium transition-colors"
              >
                Start Billing
              </button>
              {retroButtons((mins) => startSession(mins))}
            </div>
          </div>
        ) : (
          <div className="space-y-4" key={tick}>
            <div className="flex items-center gap-6 text-sm">
              <span className="text-emerald-400 font-medium">{session.client}</span>
              <span className="text-zinc-300">Started {formatMilitary(session.start_rounded)}</span>
              <span className="text-zinc-400">{formatDuration(session.start_rounded)}</span>
            </div>

            {session.work_items.length > 0 && (
              <ul className="space-y-1 text-sm text-zinc-300">
                {session.work_items.map((item) => (
                  <li key={item.id} className="flex items-center gap-2">
                    <span className="text-zinc-600">&bull;</span>
                    {item.description}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={taskInput}
                onChange={(e) => setTaskInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addTask()}
                placeholder="What are you working on?"
                className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-3 py-2 text-zinc-200 text-sm"
              />
              <button
                onClick={addTask}
                className="px-4 py-2 bg-zinc-700 hover:bg-zinc-600 rounded text-sm transition-colors"
              >
                Add Task
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => endSessionAction(0)}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 rounded text-sm font-medium transition-colors"
              >
                End Billing
              </button>
              {retroButtons((mins) => endSessionAction(mins))}
            </div>
          </div>
        )}
      </div>

      {/* Summary Panel */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-5 mb-6">
        <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4">Summary</h2>
        <div className="flex gap-3 mb-4">
          <button
            onClick={genSummary}
            className="px-4 py-2 bg-zinc-700 hover:bg-zinc-600 rounded text-sm transition-colors"
          >
            Generate Summary
          </button>
          {summary && (
            <button
              onClick={saveBilling}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded text-sm font-medium transition-colors"
            >
              Finish & Save
            </button>
          )}
        </div>
        {summary && (
          <pre className="bg-zinc-950 border border-zinc-800 rounded p-4 text-sm text-zinc-300 overflow-x-auto whitespace-pre-wrap font-mono">
            {summary.summary_text}
          </pre>
        )}
      </div>

      {/* Billing History Panel */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-5">
        <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-wider mb-4">Billing History</h2>
        {history.length === 0 ? (
          <p className="text-sm text-zinc-600">No billing periods saved yet.</p>
        ) : (
          <div className="space-y-2">
            {history.map((period) => (
              <div key={period.id} className="border border-zinc-800 rounded">
                <button
                  onClick={() => setExpandedId(expandedId === period.id ? null : period.id)}
                  className="w-full flex items-center justify-between px-4 py-3 text-sm hover:bg-zinc-800/50 transition-colors text-left"
                >
                  <div className="flex items-center gap-4">
                    <span className="text-emerald-400 font-medium">{period.client}</span>
                    <span className="text-zinc-400">
                      {formatDate(period.period_start)} – {formatDate(period.period_end)}
                    </span>
                    <span className="text-zinc-300">{period.total_hours}h</span>
                  </div>
                  <span className="text-zinc-600">{expandedId === period.id ? "−" : "+"}</span>
                </button>
                {expandedId === period.id && (
                  <div className="px-4 pb-4">
                    <pre className="bg-zinc-950 border border-zinc-800 rounded p-4 text-sm text-zinc-300 overflow-x-auto whitespace-pre-wrap font-mono mb-2">
                      {period.summary_text}
                    </pre>
                    <button
                      onClick={() => copyToClipboard(period.summary_text)}
                      className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded text-xs text-zinc-400 transition-colors"
                    >
                      Copy
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
