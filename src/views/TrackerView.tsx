import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { toOutreachCsv } from "../lib/tracker/csv";
import { dueFollowUps, summarize, type Status } from "../lib/tracker/tracker";

const TABS: { id: "all" | Status; label: string }[] = [
  { id: "all", label: "All" },
  { id: "drafted", label: "Drafted" },
  { id: "sent", label: "Sent" },
  { id: "replied", label: "Replied" },
  { id: "meeting", label: "Meeting" },
  { id: "closed", label: "Closed" },
  { id: "bounced", label: "Bounced" },
];

export function TrackerView() {
  const { contacts, startups, recordEvent } = useApp();
  const [params, setParams] = useSearchParams();
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeTab = (params.get("status") as "all" | Status) || "all";

  const lookup = useMemo(() => {
    const m = new Map<string, { founderName: string; role: string; startupName: string; email: string }>();
    for (const s of startups) {
      for (const f of s.founders) {
        m.set(f.id, {
          founderName: f.name,
          role: f.role,
          startupName: s.name,
          email: f.email.best ?? f.email.candidates[0] ?? "",
        });
      }
    }
    return m;
  }, [startups]);

  const counts = useMemo(() => summarize(contacts), [contacts]);
  const due = useMemo(() => dueFollowUps(contacts, new Date()), [contacts]);
  const dueIds = useMemo(() => new Set(due.map((c) => c.founderId)), [due]);

  const visible = useMemo(
    () => (activeTab === "all" ? contacts : contacts.filter((c) => c.status === activeTab)),
    [contacts, activeTab],
  );

  async function applyAction(founderId: string, type: "followed-up" | "replied" | "meeting" | "bounced" | "closed") {
    const res = await recordEvent(founderId, { type, at: new Date().toISOString() });
    setFeedback(res.ok ? null : res.error);
  }

  async function addNote(founderId: string) {
    const note = (noteInputs[founderId] ?? "").trim();
    if (!note) return;
    const res = await recordEvent(founderId, { type: "note", at: new Date().toISOString(), note });
    if (res.ok) {
      setNoteInputs((prev) => ({ ...prev, [founderId]: "" }));
      setFeedback(null);
    } else {
      setFeedback(res.error);
    }
  }

  function handleExportCsv() {
    const rows = contacts.map((contact) => {
      const info = lookup.get(contact.founderId);
      return {
        contact,
        founderName: info?.founderName ?? contact.founderId,
        startupName: info?.startupName ?? "",
        email: info?.email ?? "",
      };
    });
    const csv = toOutreachCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "overlap-outreach-tracker.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-labelledby="tracker-heading">
      <div className="page-head">
        <div className="page-head__copy">
          <h1 id="tracker-heading">Outreach tracker</h1>
          <p className="page-sub">
            Follow-ups schedule automatically at day 3 and day 7 after sending, and stop immediately when a founder replies.
          </p>
        </div>
        <div className="row-actions">
          <button
            type="button"
            className="btn btn--card"
            disabled={contacts.length === 0}
            onClick={handleExportCsv}
          >
            Export CSV
          </button>
        </div>
      </div>

      <div className="stats-row" aria-label="Outreach pipeline counts">
        <div className="stats-row__item">
          <span className="stats-row__num">{counts.drafted}</span>
          <span className="stats-row__label">Drafted</span>
        </div>
        <div className="stats-row__item">
          <span className="stats-row__num">{counts.sent}</span>
          <span className="stats-row__label">Sent, awaiting reply</span>
        </div>
        <div className="stats-row__item">
          <span className="stats-row__num">{counts.replied}</span>
          <span className="stats-row__label">Replied</span>
        </div>
        <div className="stats-row__item">
          <span className="stats-row__num">{counts.meeting}</span>
          <span className="stats-row__label">Meetings</span>
        </div>
        <div className="stats-row__item">
          <span className="stats-row__num">{due.length}</span>
          <span className="stats-row__label">Follow-ups due now</span>
        </div>
      </div>

      <div style={{ marginBottom: "var(--space-md)" }}>
        <div className="groove" role="tablist" aria-label="Filter tracker by status">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className="groove__tab"
              onClick={() => {
                const next = new URLSearchParams(params);
                if (t.id === "all") next.delete("status");
                else next.set("status", t.id);
                setParams(next, { replace: true });
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <p role="alert" className="field__help field__help--error" style={{ marginBottom: "var(--space-sm)" }}>
          {feedback}
        </p>
      )}

      <div className="stock">
        {visible.length === 0 ? (
          <div className="empty-state">
            <h2>No outreach records in this stage yet</h2>
            <p className="page-sub">
              Pick a matched founder, review the source receipts on your draft, and send a test email to start tracking replies and follow-ups.
            </p>
            <Link to="/matches" className="btn btn--card">
              Browse matched founders
            </Link>
          </div>
        ) : (
          <div className="ledger-wrap">
            <table className="ledger">
              <thead>
                <tr>
                  <th scope="col">Founder</th>
                  <th scope="col">Status</th>
                  <th scope="col">Next follow-up</th>
                  <th scope="col">Notes and timeline</th>
                  <th scope="col">Update stage</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((c) => {
                  const info = lookup.get(c.founderId);
                  const notes = c.events.filter((e) => e.note);
                  return (
                    <tr key={c.founderId}>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          <Link to={`/draft/${c.founderId}`}>{info?.founderName ?? c.founderId}</Link>
                        </div>
                        <div style={{ fontSize: "var(--text-xs)", color: "var(--color-muted)" }}>
                          {info?.startupName ?? ""}
                        </div>
                      </td>
                      <td>
                        <span className={c.status === "sent" || c.status === "replied" || c.status === "meeting" ? "stamp-settled" : "tag"}>
                          {TABS.find((t) => t.id === c.status)?.label ?? c.status}
                        </span>
                      </td>
                      <td className="fig">
                        {c.followUpAt
                          ? new Date(c.followUpAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
                          : "None"}
                        {dueIds.has(c.founderId) && (
                          <>
                            {" "}
                            <span className="tag tag--warn">Due</span>
                          </>
                        )}
                      </td>
                      <td>
                        {notes.length > 0 && (
                          <ul className="reasons-list" style={{ marginBottom: "var(--space-xs)" }}>
                            {notes.map((n, idx) => (
                              <li key={idx}>{n.note}</li>
                            ))}
                          </ul>
                        )}
                        <div className="note-row">
                          <input
                            type="text"
                            aria-label={`Add note for ${info?.founderName ?? c.founderId}`}
                            className="input"
                            placeholder="Spoke about backend role"
                            value={noteInputs[c.founderId] ?? ""}
                            onChange={(e) => setNoteInputs((prev) => ({ ...prev, [c.founderId]: e.target.value }))}
                          />
                          <button type="button" className="btn btn--quiet" onClick={() => void addNote(c.founderId)}>
                            Save note
                          </button>
                        </div>
                      </td>
                      <td>
                        <div className="row-actions">
                          {c.status === "sent" && (
                            <>
                              <button
                                type="button"
                                className="btn btn--card"
                                onClick={() => void applyAction(c.founderId, "replied")}
                              >
                                Mark replied
                              </button>
                              <button
                                type="button"
                                className="btn btn--quiet"
                                onClick={() => void applyAction(c.founderId, "followed-up")}
                              >
                                Log follow-up
                              </button>
                              <button
                                type="button"
                                className="btn btn--quiet"
                                onClick={() => void applyAction(c.founderId, "bounced")}
                              >
                                Bounced
                              </button>
                            </>
                          )}
                          {(c.status === "sent" || c.status === "replied") && (
                            <button
                              type="button"
                              className="btn btn--quiet"
                              onClick={() => void applyAction(c.founderId, "meeting")}
                            >
                              Meeting set
                            </button>
                          )}
                          {c.status !== "drafted" && c.status !== "closed" && (
                            <button
                              type="button"
                              className="btn btn--quiet"
                              onClick={() => void applyAction(c.founderId, "closed")}
                            >
                              Close
                            </button>
                          )}
                          {c.status === "drafted" && (
                            <Link to={`/draft/${c.founderId}`} className="btn btn--card">
                              Open draft
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
