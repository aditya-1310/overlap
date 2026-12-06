import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { rankFounders } from "../lib/match/rank";
import type { EmailStatus, Profile } from "../lib/types";

const EMPTY_PROFILE: Profile = {
  name: "Candidate",
  facts: [],
  targetRoles: ["engineering"],
  sectors: [],
};

function emailBadge(status: EmailStatus) {
  if (status === "verified") return <span className="stamp-settled">Verified</span>;
  if (status === "risky") return <span className="tag">Catch-all domain</span>;
  if (status === "invalid") return <span className="tag tag--warn">No mailbox</span>;
  return <span className="tag">Pattern ready</span>;
}

export function MatchesView() {
  const { profile, startups, contacts, semanticScores, semanticBusy, runSemanticMatch } = useApp();
  const [params, setParams] = useSearchParams();

  const q = params.get("q") ?? "";
  const industry = params.get("industry") ?? "all";
  const stage = params.get("stage") ?? "all";
  const hiringOnly = params.get("hiring") === "1";

  const industries = useMemo(
    () => Array.from(new Set(startups.map((s) => s.industry).filter(Boolean))).sort(),
    [startups],
  );

  const ranked = useMemo(
    () => rankFounders(profile ?? EMPTY_PROFILE, startups, { semantic: semanticScores ?? undefined }),
    [profile, startups, semanticScores],
  );

  const contactByFounder = useMemo(() => new Map(contacts.map((c) => [c.founderId, c])), [contacts]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return ranked.filter((m) => {
      if (industry !== "all" && m.startup.industry !== industry) return false;
      if (stage !== "all" && m.startup.stage !== stage) return false;
      if (hiringOnly && m.startup.hiring !== true) return false;
      if (!needle) return true;
      const hay = [
        m.founder.name,
        m.founder.role,
        m.startup.name,
        m.startup.city,
        m.startup.oneLiner,
        ...m.reasons,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [ranked, q, industry, stage, hiringOnly]);

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (!value || value === "all" || value === "0") next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  }

  function clearFilters() {
    setParams(new URLSearchParams(), { replace: true });
  }

  return (
    <section aria-labelledby="matches-heading">
      <div className="page-head">
        <div className="page-head__copy">
          <h1 id="matches-heading">Founder matches</h1>
          <p className="page-sub">
            {profile
              ? `Ranked ${ranked.length} founders across ${startups.length} curated Indian startups against ${profile.facts.filter((f) => f.confirmed).length} confirmed facts.`
              : `Showing ${ranked.length} founders across ${startups.length} Indian startups. Add your CV on the background tab to personalise scores.`}
          </p>
        </div>
        <div className="row-actions">
          {!profile && (
            <Link to="/background" className="btn btn--ink">
              Add your background
            </Link>
          )}
          <button
            type="button"
            className="btn btn--card"
            disabled={semanticBusy}
            aria-busy={semanticBusy}
            onClick={() => void runSemanticMatch()}
          >
            {semanticBusy
              ? "Computing MiniLM embeddings…"
              : semanticScores
                ? "Semantic scores active"
                : "Refine with local embeddings"}
          </button>
        </div>
      </div>

      <div className="toolbar" role="search" aria-label="Filter founder matches">
        <div className="field">
          <label className="field__label" htmlFor="filter-q">
            Search founders or startups
          </label>
          <input
            id="filter-q"
            type="search"
            className="input"
            placeholder="IIT Bombay, Razorpay, voice AI…"
            value={q}
            onChange={(e) => updateParam("q", e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="filter-industry">
            Sector
          </label>
          <div className="select-wrap">
            <select
              id="filter-industry"
              className="select"
              value={industry}
              onChange={(e) => updateParam("industry", e.target.value)}
            >
              <option value="all">All sectors</option>
              {industries.map((ind) => (
                <option key={ind} value={ind}>
                  {ind}
                </option>
              ))}
            </select>
            <svg className="select-wrap__chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="filter-stage">
            Stage
          </label>
          <div className="select-wrap">
            <select
              id="filter-stage"
              className="select"
              value={stage}
              onChange={(e) => updateParam("stage", e.target.value)}
            >
              <option value="all">All stages</option>
              <option value="early">Early stage</option>
              <option value="growth">Growth stage</option>
            </select>
            <svg className="select-wrap__chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="filter-hiring">
            Hiring status
          </label>
          <div className="select-wrap">
            <select
              id="filter-hiring"
              className="select"
              value={hiringOnly ? "1" : "0"}
              onChange={(e) => updateParam("hiring", e.target.value)}
            >
              <option value="0">All startups</option>
              <option value="1">Actively hiring</option>
            </select>
            <svg className="select-wrap__chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>

        <button
          type="button"
          className="btn btn--quiet"
          disabled={!q && industry === "all" && stage === "all" && !hiringOnly}
          onClick={clearFilters}
        >
          Reset
        </button>
      </div>

      <div className="stock">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <h2>No founders match these filters</h2>
            <p className="page-sub">
              Broaden your search query or reset the sector, stage, and hiring filters to see all {ranked.length} founders.
            </p>
            <button type="button" className="btn btn--card" onClick={clearFilters}>
              Clear filters
            </button>
          </div>
        ) : (
          <div className="ledger-wrap">
            <table className="ledger">
              <thead>
                <tr>
                  <th scope="col">Founder</th>
                  <th scope="col">Startup</th>
                  <th scope="col">Overlap</th>
                  <th scope="col">Why relevant</th>
                  <th scope="col">Email check</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((m) => {
                  const tracked = contactByFounder.get(m.founder.id);
                  return (
                    <tr key={m.founder.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          <Link to={`/founders/${m.founder.id}`}>{m.founder.name}</Link>
                        </div>
                        <div style={{ fontSize: "var(--text-xs)", color: "var(--color-muted)" }}>{m.founder.role}</div>
                        {tracked && (
                          <div style={{ marginTop: "var(--space-2xs)" }}>
                            <span className={tracked.status === "sent" || tracked.status === "replied" ? "stamp-settled" : "tag"}>
                              {tracked.status}
                            </span>
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{m.startup.name}</div>
                        <div style={{ fontSize: "var(--text-xs)", color: "var(--color-muted)" }}>
                          {m.startup.city || "India"}, {m.startup.industry}
                          {m.startup.hiring ? ", hiring" : ""}
                        </div>
                      </td>
                      <td>
                        <div className="score-cell">
                          <span className="fig">{m.score}</span>
                          <div className="score-bar" aria-hidden="true">
                            <div
                              className="score-bar__fill"
                              style={{ transform: `scaleX(${Math.max(0.06, m.score / 100)})` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td>
                        {m.reasons.length > 0 ? (
                          <ul className="reasons-list">
                            {m.reasons.map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        ) : (
                          <span style={{ fontSize: "var(--text-xs)", color: "var(--color-muted)" }}>
                            Add confirmed background facts to surface specific shared history
                          </span>
                        )}
                      </td>
                      <td>{emailBadge(m.founder.email.status)}</td>
                      <td>
                        <div className="row-actions">
                          <Link to={`/founders/${m.founder.id}`} className="btn btn--quiet">
                            Profile
                          </Link>
                          <Link to={`/draft/${m.founder.id}`} className="btn btn--card">
                            Draft
                          </Link>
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
