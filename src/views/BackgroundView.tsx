import { useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { extractFacts } from "../lib/profile/extractFacts";
import { extractPdfText } from "../lib/profile/pdf";
import type { Fact, FactKind, Profile } from "../lib/types";

const SAMPLE_CV = `Aarav Sharma
B.Tech Computer Science, IIT Bombay (2022 - 2026)
Bengaluru, India

Experience
Software Engineering Intern at Razorpay (May 2025 - Jul 2025)
Built webhook retry queues and merchant payout dashboards in TypeScript, React, and Go.

Product Engineering Intern at Freshworks (May 2024 - Jul 2024)
Shipped workflow automation APIs in Node.js and PostgreSQL.

Skills: TypeScript, React, Node.js, Python, PostgreSQL, Docker, AWS, LLMs
Interests: AI, Developer Tools, Fintech`;

const FACT_KINDS: FactKind[] = ["education", "company", "skill", "interest"];
// Spelled out so a false "worked at" is easy to spot before confirming it.
const KIND_LABEL: Record<FactKind, string> = {
  education: "studied at",
  company: "worked at",
  skill: "skill",
  interest: "interest",
  location: "location",
  role: "role",
};

function ChevronIcon() {
  return (
    <svg className="select-wrap__chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BackgroundView() {
  const { profile, saveProfile } = useApp();
  const navigate = useNavigate();

  const [name, setName] = useState(profile?.name ?? "");
  const [email, setEmail] = useState(profile?.email ?? "");
  const [city, setCity] = useState(profile?.city ?? "Bengaluru");
  const [rolesInput, setRolesInput] = useState(profile?.targetRoles.join(", ") || "Full-stack engineer, Founding engineer");
  const [sectorsInput, setSectorsInput] = useState(profile?.sectors.join(", ") || "AI, Developer Tools, Fintech");
  const [ask, setAsk] = useState(profile?.ask ?? "");
  const [cvText, setCvText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [facts, setFacts] = useState<Fact[]>(profile?.facts ?? []);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [newKind, setNewKind] = useState<FactKind>("skill");
  const [newValue, setNewValue] = useState("");

  async function handlePdfUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setPdfBusy(true);
    setPdfStatus("Reading PDF locally in your browser…");
    setFormError(null);
    try {
      const buf = await file.arrayBuffer();
      const text = await extractPdfText(file.name, new Uint8Array(buf));
      setCvText(text);
      const extracted = extractFacts(text);
      setFacts(extracted);
      setPdfStatus(`Read ${file.name} and found ${extracted.length} background facts. Confirm the ones we may cite.`);
    } catch (err) {
      setPdfStatus(null);
      setFormError((err as Error).message);
    } finally {
      setPdfBusy(false);
    }
  }

  function handleExtractFromText() {
    setFormError(null);
    const extracted = extractFacts(cvText);
    setFacts(extracted);
    setPdfStatus(
      extracted.length > 0
        ? `Extracted ${extracted.length} facts. Check each one you want used in matching and emails.`
        : "No known schools, companies, or skills matched that text. You can add facts directly on the right.",
    );
  }

  function handleLoadSample() {
    setName("Aarav Sharma");
    setEmail((prev) => prev || "aarav@example.com");
    setCity("Bengaluru");
    setRolesInput("Founding engineer, Full-stack engineer");
    setSectorsInput("AI, Developer Tools, Fintech");
    setFileName(null);
    setCvText(SAMPLE_CV);
    const extracted = extractFacts(SAMPLE_CV).map((f) => ({ ...f, confirmed: true }));
    setFacts(extracted);
    setFormError(null);
    setPdfStatus(`Loaded sample CV with ${extracted.length} confirmed facts.`);
  }

  function toggleFact(id: string) {
    setFacts((prev) => prev.map((f) => (f.id === id ? { ...f, confirmed: !f.confirmed } : f)));
  }

  function setAllConfirmed(confirmed: boolean) {
    setFacts((prev) => prev.map((f) => ({ ...f, confirmed })));
  }

  function handleAddFact() {
    const v = newValue.trim();
    if (!v) return;
    const id = `${newKind}-${v.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    setFacts((prev) => {
      if (prev.some((f) => f.id === id)) return prev;
      return [...prev, { id, kind: newKind, value: v, evidence: "Added manually in profile", confirmed: true }];
    });
    setNewValue("");
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError("Enter your name so every email draft can be signed accurately.");
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email.trim())) {
      setFormError("Write your test inbox address in the format name@example.com.");
      return;
    }
    const next: Profile = {
      name: name.trim(),
      email: email.trim() || undefined,
      city: city.trim() || undefined,
      targetRoles: rolesInput.split(",").map((s) => s.trim()).filter(Boolean),
      sectors: sectorsInput.split(",").map((s) => s.trim()).filter(Boolean),
      ask: ask.trim() || undefined,
      facts,
    };
    await saveProfile(next);
    navigate("/matches");
  }

  const confirmedCount = facts.filter((f) => f.confirmed).length;

  return (
    <section aria-labelledby="bg-heading">
      <div className="page-head">
        <div className="page-head__copy">
          <h1 id="bg-heading">Your background</h1>
          <p className="page-sub">
            Upload a PDF CV or paste your background. Everything runs in your browser, and only facts you confirm can appear in an email.
          </p>
        </div>
        <div className="row-actions">
          <button type="button" className="btn btn--card" onClick={handleLoadSample}>
            Load sample student CV
          </button>
        </div>
      </div>

      <form className="split" onSubmit={handleSave} noValidate>
        <div className="stock">
          <h2>Profile and CV input</h2>
          <div className="form-stack">
            <div className="field">
              <label className="field__label" htmlFor="profile-name">
                Your name <span className="field__req">(required)</span>
              </label>
              <input
                id="profile-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                aria-required="true"
                aria-invalid={Boolean(formError && !name.trim())}
                aria-describedby="profile-help"
                className="input"
                placeholder="Aarav Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="profile-email">
                Your email for test sends
              </label>
              <input
                id="profile-email"
                name="email"
                type="email"
                autoComplete="email"
                className="input"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <p className="field__help">Test sends are routed only to your own inbox, never to real founders.</p>
            </div>

            <div className="field">
              <span className="field__label" id="cv-pdf-label">
                Upload PDF CV (parsed in browser, max 5 MB)
              </span>
              <label className="file-picker" htmlFor="cv-pdf">
                <input
                  id="cv-pdf"
                  name="cvPdf"
                  type="file"
                  accept=".pdf,application/pdf"
                  aria-labelledby="cv-pdf-label"
                  disabled={pdfBusy}
                  className="visually-hidden"
                  onChange={handlePdfUpload}
                />
                <span className="file-picker__action">{pdfBusy ? "Reading PDF…" : "Choose PDF"}</span>
                <span className="file-picker__name">{fileName ?? "No file selected"}</span>
              </label>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="cv-text">
                CV or background text
              </label>
              <textarea
                id="cv-text"
                name="cvText"
                className="textarea"
                rows={6}
                placeholder="B.Tech CSE, IIT Bombay… Intern at Razorpay…"
                value={cvText}
                onChange={(e) => setCvText(e.target.value)}
              />
              <div className="row-actions">
                <button type="button" className="btn btn--card" onClick={handleExtractFromText}>
                  Extract facts
                </button>
              </div>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="target-roles">
                Roles you want
              </label>
              <input
                id="target-roles"
                name="targetRoles"
                type="text"
                className="input"
                value={rolesInput}
                onChange={(e) => setRolesInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="target-sectors">
                Sectors and problem spaces
              </label>
              <input
                id="target-sectors"
                name="sectors"
                type="text"
                className="input"
                value={sectorsInput}
                onChange={(e) => setSectorsInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="target-city">
                Preferred Indian city
              </label>
              <input
                id="target-city"
                name="city"
                type="text"
                className="input"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="custom-ask">
                Optional specific ask
              </label>
              <input
                id="custom-ask"
                name="ask"
                type="text"
                className="input"
                placeholder="summer 2027 full-stack internship"
                value={ask}
                onChange={(e) => setAsk(e.target.value)}
              />
            </div>

            <p
              id="profile-help"
              role={formError ? "alert" : "status"}
              className={`field__help ${formError ? "field__help--error" : ""}`}
            >
              {formError ?? pdfStatus ?? ""}
            </p>
          </div>
        </div>

        <div className="stock">
          <div className="page-head" style={{ marginBottom: "var(--space-sm)" }}>
            <div className="page-head__copy">
              <h2>Confirmed facts ({confirmedCount} of {facts.length})</h2>
              <p className="page-sub">
                Unchecked facts are ignored by both the ranking engine and the email generator.
              </p>
            </div>
            {facts.length > 0 && (
              <div className="row-actions">
                <button type="button" className="btn btn--quiet" onClick={() => setAllConfirmed(true)}>
                  Confirm all
                </button>
                <button type="button" className="btn btn--quiet" onClick={() => setAllConfirmed(false)}>
                  Clear checks
                </button>
              </div>
            )}
          </div>

          {facts.length === 0 ? (
            <div className="well">
              <p>No facts extracted yet.</p>
              <p className="page-sub" style={{ marginTop: "var(--space-2xs)" }}>
                Upload a PDF, paste your resume text and click Extract facts, or load the sample CV above to test immediately.
              </p>
            </div>
          ) : (
            <ul className="fact-list" aria-label="Extracted background facts">
              {facts.map((f) => (
                <li key={f.id} className="fact-row">
                  <input
                    id={`fact-${f.id}`}
                    type="checkbox"
                    className="checkbox"
                    checked={f.confirmed}
                    onChange={() => toggleFact(f.id)}
                    aria-label={`${f.value} (${f.kind})`}
                  />
                  <div>
                    <label htmlFor={`fact-${f.id}`} style={{ fontWeight: 500, cursor: "pointer" }}>
                      {f.value}
                    </label>
                    <div className="fact-row__evidence" title={f.evidence}>
                      Source line: {f.evidence}
                    </div>
                  </div>
                  <span className="tag">{KIND_LABEL[f.kind]}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="well" style={{ marginTop: "var(--space-md)", display: "grid", gap: "var(--space-xs)" }}>
            <label className="field__label" htmlFor="manual-fact-value">
              Add a fact manually
            </label>
            <div className="add-fact-row">
              <div className="select-wrap">
                <select
                  aria-label="Fact category"
                  className="select"
                  value={newKind}
                  onChange={(e) => setNewKind(e.target.value as FactKind)}
                >
                  {FACT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
                <ChevronIcon />
              </div>
              <input
                id="manual-fact-value"
                type="text"
                className="input"
                placeholder="IIIT Hyderabad"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
              />
              <button type="button" className="btn btn--card" onClick={handleAddFact}>
                Add fact
              </button>
            </div>
          </div>

          <div className="row-actions" style={{ marginTop: "var(--space-lg)" }}>
            <button type="submit" className="btn btn--ink">
              Save and view matches
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
