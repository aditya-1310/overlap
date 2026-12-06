import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useApp, type MxApiResponse } from "../context/AppContext";
import { rankFounders } from "../lib/match/rank";
import { safeHttpUrl } from "../lib/safeUrl";
import type { EmailStatus, Profile } from "../lib/types";

const FALLBACK_PROFILE: Profile = {
  name: "Candidate",
  facts: [],
  targetRoles: ["engineering"],
  sectors: [],
};

const STATUS_LABEL: Record<EmailStatus, string> = {
  verified: "Mailbox confirmed",
  risky: "Catch-all domain, best guess",
  invalid: "Rejected by mail server",
  unknown: "Server would not confirm",
  unchecked: "Not checked yet",
};

function ExternalCite({ url, label }: { url: string; label?: string }) {
  const safe = safeHttpUrl(url);
  if (!safe) return <span>{label ?? "Unverified URL"}</span>;
  return (
    <a href={safe} target="_blank" rel="noreferrer">
      {label ?? safe}
    </a>
  );
}

export function FounderProfileView() {
  const { founderId } = useParams<{ founderId: string }>();
  const { profile, startups, semanticScores, mxApi } = useApp();
  const [mxCheck, setMxCheck] = useState<MxApiResponse | null>(null);
  const [mxBusy, setMxBusy] = useState(false);
  const [mxError, setMxError] = useState<string | null>(null);

  const match = useMemo(() => {
    const ranked = rankFounders(profile ?? FALLBACK_PROFILE, startups, { semantic: semanticScores ?? undefined });
    return ranked.find((m) => m.founder.id === founderId) ?? null;
  }, [profile, startups, semanticScores, founderId]);

  if (!match) {
    return (
      <div className="stock empty-state">
        <h1>Founder not found</h1>
        <p className="page-sub">That founder record is not in the active startup database.</p>
        <Link to="/matches" className="btn btn--card">
          Return to matches
        </Link>
      </div>
    );
  }

  const { founder, startup, overlaps, score, components } = match;

  async function handleMxCheck() {
    setMxBusy(true);
    setMxError(null);
    try {
      const res = await mxApi(startup.domain, founder.name);
      setMxCheck(res);
    } catch (e) {
      setMxError((e as Error).message);
    } finally {
      setMxBusy(false);
    }
  }

  return (
    <section aria-labelledby="founder-heading">
      <div className="page-head">
        <div className="page-head__copy">
          <h1 id="founder-heading">{founder.name}</h1>
          <p className="page-sub">
            {founder.role} at {startup.name}, {startup.city || "India"}
          </p>
        </div>
        <div className="row-actions">
          <Link to="/matches" className="btn btn--quiet">
            Back to matches
          </Link>
          <Link to={`/draft/${founder.id}`} className="btn btn--ink">
            Draft email to {founder.name.split(" ")[0]}
          </Link>
        </div>
      </div>

      <div className="split">
        <div className="stock" style={{ display: "grid", gap: "var(--space-lg)" }}>
          <div>
            <h2>What you share (score <span className="fig">{score}</span> of 100)</h2>
            {overlaps.length === 0 ? (
              <p className="page-sub" style={{ marginTop: "var(--space-xs)" }}>
                No direct school, past-company, or sector overlap is confirmed yet. Add or confirm facts on your background tab to surface shared history.
              </p>
            ) : (
              <ul className="receipt-list" style={{ marginTop: "var(--space-sm)" }}>
                {overlaps.map((o, i) => (
                  <li key={i} className="receipt-item">
                    <div className="receipt-item__quote">{o.text}</div>
                    <div className="receipt-item__sources">
                      <span>Public source:</span>
                      <ExternalCite url={o.source} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h2>Founder background</h2>
            {founder.bio && (
              <p className="page-sub" style={{ marginTop: "var(--space-xs)" }}>
                {founder.bio}
              </p>
            )}
            <dl className="meta-dl" style={{ marginTop: "var(--space-md)" }}>
              <div>
                <dt>Education</dt>
                <dd>
                  {founder.education.length === 0 ? (
                    "Not listed on public pages"
                  ) : (
                    <ul className="reasons-list">
                      {founder.education.map((e, i) => (
                        <li key={i}>
                          <ExternalCite url={e.source} label={e.institution} />
                          {e.degree ? `, ${e.degree}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
              <div>
                <dt>Prior companies</dt>
                <dd>
                  {founder.companies.length === 0 ? (
                    "Not listed on public pages"
                  ) : (
                    <ul className="reasons-list">
                      {founder.companies.map((c, i) => (
                        <li key={i}>
                          <ExternalCite url={c.source} label={c.name} />
                          {c.title ? `, ${c.title}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
            </dl>
          </div>

          <div>
            <h2>Founder email pattern and verification</h2>
            <div className="well" style={{ marginTop: "var(--space-xs)", display: "grid", gap: "var(--space-xs)" }}>
              <div className="row-actions">
                <span className="fig" style={{ fontWeight: 500 }}>
                  {founder.email.status === "invalid"
                    ? "No working address found"
                    : (founder.email.best ?? founder.email.candidates[0] ?? "No candidate")}
                </span>
                <span className={founder.email.status === "verified" ? "stamp-settled" : founder.email.status === "invalid" ? "tag tag--warn" : "tag"}>
                  {STATUS_LABEL[founder.email.status]}
                  {founder.email.provider ? ` (${founder.email.provider})` : ""}
                </span>
              </div>
              <p className="page-sub">
                {founder.email.status === "invalid"
                  ? `The mail server rejected every pattern we tried: ${founder.email.candidates.join(", ")}`
                  : `Patterns for ${startup.domain}, most likely first: ${founder.email.candidates.join(", ")}`}
              </p>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn--card"
                  disabled={mxBusy}
                  aria-busy={mxBusy}
                  onClick={() => void handleMxCheck()}
                >
                  {mxBusy ? "Checking DNS MX…" : "Check live DNS MX"}
                </button>
                {mxCheck && (
                  <span style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-2)" }}>
                    {mxCheck.hasMail
                      ? `${mxCheck.provider} (${mxCheck.primaryMx})`
                      : "No MX records published on this domain"}
                  </span>
                )}
                {mxError && (
                  <span style={{ fontSize: "var(--text-xs)", color: "var(--color-error)" }}>{mxError}</span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="stock" style={{ display: "grid", gap: "var(--space-lg)" }}>
          <div>
            <h2>{startup.name}</h2>
            <p className="page-sub" style={{ marginTop: "var(--space-xs)" }}>
              {startup.oneLiner}
            </p>
            {startup.description && (
              <p style={{ marginTop: "var(--space-sm)", fontSize: "var(--text-sm)", color: "var(--color-ink-2)" }}>
                {startup.description}
              </p>
            )}
          </div>

          <dl className="meta-dl">
            <div>
              <dt>Sector</dt>
              <dd>{(startup.subindustry ?? startup.industry).replaceAll(" -> ", " / ")}</dd>
            </div>
            <div>
              <dt>Stage and batch</dt>
              <dd>
                {startup.stage}
                {startup.batch ? `, YC ${startup.batch}` : ", independent"}
              </dd>
            </div>
            <div>
              <dt>Team size</dt>
              <dd className="fig">{startup.teamSize ?? "Unknown"}</dd>
            </div>
            <div>
              <dt>Hiring</dt>
              <dd>{startup.hiring === true ? "Actively hiring" : startup.hiring === false ? "Not listed" : "Unknown"}</dd>
            </div>
            <div>
              <dt>Startup rubric score</dt>
              <dd className="fig">{startup.rubric.total} / 100</dd>
            </div>
            <div>
              <dt>Website</dt>
              <dd>
                <ExternalCite url={startup.website} label={startup.domain} />
              </dd>
            </div>
          </dl>

          <div>
            <h3>Score breakdown</h3>
            <dl className="meta-dl" style={{ marginTop: "var(--space-xs)" }}>
              <div>
                <dt>Education (30%)</dt>
                <dd className="fig">{Math.round(components.E * 100)}%</dd>
              </div>
              <div>
                <dt>Past company (20%)</dt>
                <dd className="fig">{Math.round(components.C * 100)}%</dd>
              </div>
              <div>
                <dt>Sector &amp; skills (25%)</dt>
                <dd className="fig">{Math.round(components.S * 100)}%</dd>
              </div>
              <div>
                <dt>Role fit (5%)</dt>
                <dd className="fig">{Math.round(components.R * 100)}%</dd>
              </div>
              <div>
                <dt>City &amp; hiring (20%)</dt>
                <dd className="fig">{Math.round(((components.L + components.H) / 2) * 100)}%</dd>
              </div>
            </dl>
          </div>

          <div>
            <h3>Public sources</h3>
            <ul className="reasons-list" style={{ marginTop: "var(--space-xs)" }}>
              {startup.sources.map((src, i) => (
                <li key={i}>
                  <ExternalCite url={src} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
