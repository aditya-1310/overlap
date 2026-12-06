import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { allowedFor, composeDraft, receiptsFor } from "../lib/email/compose";
import { generateDraft } from "../lib/email/generate";
import { MAX_WORDS, validateDraft } from "../lib/email/validate";
import { rankFounders } from "../lib/match/rank";
import type { ModelStatus } from "../lib/ai/webllm";
import type { Profile } from "../lib/types";

const DEFAULT_PROFILE: Profile = {
  name: "Candidate",
  facts: [],
  targetRoles: ["engineering"],
  sectors: [],
};

export function DraftReviewView() {
  const { founderId } = useParams<{ founderId: string }>();
  const { profile, startups, semanticScores, getDraft, saveDraft, recordEvent, sendApi, loadLlm } = useApp();

  const activeProfile = profile ?? DEFAULT_PROFILE;

  const match = useMemo(() => {
    const ranked = rankFounders(activeProfile, startups, { semantic: semanticScores ?? undefined });
    return ranked.find((m) => m.founder.id === founderId) ?? null;
  }, [activeProfile, startups, semanticScores, founderId]);

  const baseDraft = useMemo(
    () => (match ? composeDraft(activeProfile, match) : { subject: "", body: "" }),
    [activeProfile, match],
  );

  const [subject, setSubject] = useState(baseDraft.subject);
  const [body, setBody] = useState(baseDraft.body);
  const [modelStatus, setModelStatus] = useState<ModelStatus>({
    state: "idle",
    progress: 0,
    detail: "",
  });
  const [genNote, setGenNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!match) return;
    void (async () => {
      const saved = await getDraft(match.founder.id);
      if (cancelled) return;
      if (saved) {
        setSubject(saved.subject);
        setBody(saved.body);
      } else {
        setSubject(baseDraft.subject);
        setBody(baseDraft.body);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [match, baseDraft, getDraft]);

  if (!match) {
    return (
      <div className="stock empty-state">
        <h1>Founder not found</h1>
        <p className="page-sub">Choose a founder from the matches list to draft a cold email.</p>
        <Link to="/matches" className="btn btn--card">
          Return to matches
        </Link>
      </div>
    );
  }

  const { founder, startup } = match;
  const intendedEmail = founder.email.best ?? founder.email.candidates[0] ?? `founder@${startup.domain}`;
  const allowed = allowedFor(activeProfile, match);
  const issues = validateDraft(body, allowed);
  const receipts = receiptsFor(body, activeProfile, match);
  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;

  async function handleSaveDraft(nextSubject: string, nextBody: string) {
    await saveDraft(founder.id, { subject: nextSubject, body: nextBody });
    await recordEvent(founder.id, { type: "drafted", at: new Date().toISOString() });
  }

  async function handleResetFactDraft() {
    setSubject(baseDraft.subject);
    setBody(baseDraft.body);
    setGenNote("Restored deterministic fact-only draft.");
    await handleSaveDraft(baseDraft.subject, baseDraft.body);
  }

  async function handleGenerateModelDraft() {
    setGenNote(null);
    try {
      const llm = await loadLlm((s) => setModelStatus(s));
      const out = await generateDraft(llm, activeProfile, match!);
      setSubject(out.draft.subject);
      setBody(out.draft.body);
      await handleSaveDraft(out.draft.subject, out.draft.body);
      setGenNote(
        out.origin === "model"
          ? "Drafted by local open-source WebGPU model and verified against your confirmed facts."
          : out.note ?? "Used fact-only fallback draft.",
      );
    } catch (e) {
      setSubject(baseDraft.subject);
      setBody(baseDraft.body);
      setGenNote(`Local WebGPU model unavailable (${(e as Error).message}); kept the verified fact-only draft.`);
    }
  }

  async function handleSendTest() {
    setSending(true);
    setSendFeedback(null);
    try {
      await saveDraft(founder.id, { subject, body });
      const res = await sendApi({ to: intendedEmail, subject, body });
      if (res.ok) {
        await recordEvent(founder.id, { type: "sent", at: new Date().toISOString() });
        setSendFeedback({
          ok: true,
          text: `Delivered in safe mode to ${res.deliveredTo} (intended for ${res.intendedFor}, never sent to real founder). Logged to Outreach tracker.`,
        });
      } else {
        setSendFeedback({ ok: false, text: res.error });
      }
    } catch (e) {
      setSendFeedback({ ok: false, text: (e as Error).message });
    } finally {
      setSending(false);
    }
  }

  async function handleLogTestSentLocally() {
    await saveDraft(founder.id, { subject, body });
    const res = await recordEvent(founder.id, { type: "sent", at: new Date().toISOString() });
    if (res.ok) {
      setSendFeedback({
        ok: true,
        text: "Logged as sent in your local Outreach tracker.",
      });
    } else {
      setSendFeedback({ ok: false, text: res.error });
    }
  }

  const selfInbox = activeProfile.email ?? "";
  const mailtoHref = `mailto:${encodeURIComponent(selfInbox)}?subject=${encodeURIComponent(`[test for ${intendedEmail}] ${subject}`)}&body=${encodeURIComponent(body)}`;

  return (
    <section aria-labelledby="draft-heading">
      <div className="page-head">
        <div className="page-head__copy">
          <h1 id="draft-heading">Draft and review</h1>
          <p className="page-sub">
            Every sentence on the left is audited on the right against your confirmed CV facts and {founder.name}’s public sources.
          </p>
        </div>
        <div className="row-actions">
          <Link to={`/founders/${founder.id}`} className="btn btn--quiet">
            View profile
          </Link>
          <button
            type="button"
            className="btn btn--card"
            disabled={modelStatus.state === "loading"}
            aria-busy={modelStatus.state === "loading"}
            onClick={() => void handleGenerateModelDraft()}
          >
            {modelStatus.state === "loading"
              ? `Loading Qwen2.5 (${Math.round(modelStatus.progress * 100)}%)…`
              : "Rewrite with local WebGPU model"}
          </button>
          <button type="button" className="btn btn--quiet" onClick={() => void handleResetFactDraft()}>
            Reset to fact-only draft
          </button>
        </div>
      </div>

      <div className="split">
        <div className="stock">
          <div className="letter-head">
            <dl className="letter-meta">
              <dt>Intended founder</dt>
              <dd>
                {founder.name} (<span className="fig">{intendedEmail}</span>)
              </dd>
              <dt>Safe-mode routing</dt>
              <dd>
                Server rewrites recipient to your own inbox ({activeProfile.email || "OWNER_EMAIL"}); real founders are never emailed.
              </dd>
            </dl>
          </div>

          <div style={{ display: "grid", gap: "var(--space-sm)" }}>
            <div className="field">
              <label className="field__label" htmlFor="draft-subject">
                Subject line (2 to 4 lowercase words)
              </label>
              <input
                id="draft-subject"
                type="text"
                className="input"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  void saveDraft(founder.id, { subject: e.target.value, body });
                }}
              />
            </div>

            <div className="field">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <label className="field__label" htmlFor="draft-body">
                  Email body
                </label>
                <span className="fig" style={{ fontSize: "var(--text-xs)", color: wordCount > MAX_WORDS ? "var(--color-error)" : "var(--color-muted)" }}>
                  {wordCount} / {MAX_WORDS} words
                </span>
              </div>
              <textarea
                id="draft-body"
                rows={11}
                aria-invalid={issues.length > 0}
                className="textarea"
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  void saveDraft(founder.id, { subject, body: e.target.value });
                }}
              />
            </div>

            <div className="row-actions">
              <button
                type="button"
                className="btn btn--ink"
                disabled={sending}
                aria-busy={sending}
                onClick={() => void handleSendTest()}
              >
                {sending ? "Sending test email…" : "Send test email to my inbox"}
              </button>
              <a
                href={mailtoHref}
                className="btn btn--card"
                onClick={() => void handleLogTestSentLocally()}
              >
                Open in mail app
              </a>
            </div>

            <p
              role={sendFeedback && !sendFeedback.ok ? "alert" : "status"}
              className={`field__help ${sendFeedback && !sendFeedback.ok ? "field__help--error" : ""}`}
            >
              {sendFeedback?.text ?? genNote ?? modelStatus.detail ?? ""}
            </p>
          </div>
        </div>

        <aside className="stock" aria-label="Truth and style checks">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-sm)" }}>
            <h2>Source receipt ledger</h2>
            {issues.length === 0 ? (
              <span className="stamp-settled">Every claim verified</span>
            ) : (
              <span className="tag tag--warn">{issues.length} issue{issues.length === 1 ? "" : "s"} flagged</span>
            )}
          </div>

          {issues.length > 0 && (
            <div className="well well--error" style={{ marginTop: "var(--space-sm)" }}>
              <ul className="reasons-list" style={{ color: "var(--color-ink)" }}>
                {issues.map((iss, idx) => (
                  <li key={idx}>{iss.message}</li>
                ))}
              </ul>
            </div>
          )}

          <ul className="receipt-list" style={{ marginTop: "var(--space-md)" }}>
            {receipts.map((line, i) => (
              <li key={i} className="receipt-item">
                <div className="receipt-item__quote">“{line.sentence}”</div>
                <div className="receipt-item__sources">
                  {line.unsupported.map((tok) => (
                    <span key={tok} className="tag tag--warn">
                      Unverified: {tok}
                    </span>
                  ))}
                  {line.receipts.length > 0 ? (
                    line.receipts.map((r, j) =>
                      /^https?:\/\//.test(r.source) ? (
                        <a key={j} href={r.source} target="_blank" rel="noreferrer" className="tag">
                          {r.label}
                        </a>
                      ) : (
                        <span key={j} className="tag" title={r.source}>
                          {r.label}: {r.source}
                        </span>
                      ),
                    )
                  ) : line.unsupported.length === 0 ? (
                    <span>Greeting or sign-off (no factual claim)</span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </section>
  );
}
