import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { allowedFor, composeDraft, receiptsFor } from "../lib/email/compose";
import { generateDraft } from "../lib/email/generate";
import { MAX_WORDS, validateDraft } from "../lib/email/validate";
import { rankFounders } from "../lib/match/rank";
import type { ModelStatus } from "../lib/ai/webllm";
import type { FounderEmail, Profile } from "../lib/types";

const NO_PROFILE: Profile = { name: "", facts: [], targetRoles: [], sectors: [] };

// The address to write to, or null when the mail server rejected every pattern we tried.
const addressOf = (e: FounderEmail) => (e.status === "invalid" ? null : (e.best ?? e.candidates[0] ?? null));

function addressNote(e: FounderEmail): string {
  switch (e.status) {
    case "verified":
      return `Mail server confirmed this mailbox${e.provider ? ` (${e.provider})` : ""}.`;
    case "risky":
      return "Best guess: this domain accepts any address, so the mailbox could not be confirmed.";
    case "invalid":
      return "No working address found: the mail server rejected every common pattern.";
    case "unknown":
      return "Best guess: the mail server would not confirm or deny this mailbox.";
    default:
      return "Best guess from the most common founder pattern; not checked yet.";
  }
}

const gmailHref = (to: string, subject: string, body: string) =>
  `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

export function DraftReviewView() {
  const { founderId } = useParams<{ founderId: string }>();
  const { profile, startups, contacts, semanticScores, getDraft, saveDraft, recordEvent, sendApi, loadLlm } = useApp();

  const activeProfile = profile ?? NO_PROFILE;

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

  if (!profile) {
    return (
      <div className="stock empty-state">
        <h1>Add your background first</h1>
        <p className="page-sub">Drafts only use facts you have confirmed, so Overlap needs your CV before it can write one.</p>
        <Link to="/background" className="btn btn--ink">
          Add your background
        </Link>
      </div>
    );
  }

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
  const address = addressOf(founder.email);
  const contact = contacts.find((c) => c.founderId === founder.id);
  const alreadySent = Boolean(contact && contact.status !== "drafted");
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
      setGenNote(`The local model could not load (${(e as Error).message}), so your draft is unchanged.`);
    }
  }

  // A test copy goes to the inbox configured on the server (safe mode); the founder is never emailed
  // and the tracker is not touched.
  async function handleSendTest() {
    setSending(true);
    setSendFeedback(null);
    try {
      await saveDraft(founder.id, { subject, body });
      const res = await sendApi({ to: address ?? `unknown@${startup.domain}`, subject, body });
      setSendFeedback(
        res.ok
          ? { ok: true, text: `Test copy delivered to ${res.deliveredTo} in safe mode. ${founder.name} was not emailed.` }
          : { ok: false, text: res.error },
      );
    } catch (e) {
      setSendFeedback({ ok: false, text: (e as Error).message });
    } finally {
      setSending(false);
    }
  }

  async function handleMarkSent() {
    await saveDraft(founder.id, { subject, body });
    const res = await recordEvent(founder.id, { type: "sent", at: new Date().toISOString() });
    setSendFeedback(
      res.ok ? { ok: true, text: "Marked as sent. Follow-ups are scheduled in the tracker." } : { ok: false, text: res.error },
    );
  }

  // Per the assignment rules, real founders are never emailed: the test goes to the user's own inbox,
  // tagged with who it is meant for.
  const selfInbox = activeProfile.email ?? "";
  const testSubject = `[test for ${address ?? founder.name}] ${subject}`;
  const mailtoHref = `mailto:${encodeURIComponent(selfInbox)}?subject=${encodeURIComponent(testSubject)}&body=${encodeURIComponent(body)}`;

  return (
    <section aria-labelledby="draft-heading">
      <div className="page-head">
        <div className="page-head__copy">
          <h1 id="draft-heading">Draft and review</h1>
          <p className="page-sub">
            Each sentence is checked on the right: names, schools, companies and numbers must come from your confirmed facts or {founder.name}’s public sources.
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
              <dt>To</dt>
              <dd>
                {founder.name}
                {address && (
                  <>
                    {" "}
                    (<span className="fig">{address}</span>)
                  </>
                )}
              </dd>
              <dt>Address</dt>
              <dd>{addressNote(founder.email)}</dd>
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

            {issues.length > 0 && (
              <p className="field__help field__help--error">Resolve the flagged claims on the right before you send this.</p>
            )}
            <div className="row-actions">
              <a href={gmailHref(selfInbox, testSubject, body)} target="_blank" rel="noreferrer" className="btn btn--ink">
                Send test in Gmail
              </a>
              <a href={mailtoHref} className="btn btn--card">
                Test in mail app
              </a>
              <button type="button" className="btn btn--card" disabled={alreadySent} onClick={() => void handleMarkSent()}>
                {alreadySent ? "Marked as sent" : "Mark as sent"}
              </button>
            </div>
            <p className="field__help">
              {selfInbox
                ? `The test is addressed to you (${selfInbox}), never to ${founder.name}. Mark it as sent so the tracker schedules follow-ups.`
                : `Add your email on the background tab to prefill the test. ${founder.name} is never emailed.`}
            </p>
            <div className="row-actions">
              <button
                type="button"
                className="btn btn--quiet"
                disabled={sending}
                aria-busy={sending}
                onClick={() => void handleSendTest()}
              >
                {sending ? "Sending test copy…" : "Send test copy (safe mode)"}
              </button>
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
              <span className="stamp-settled">No unsupported names or numbers</span>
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
