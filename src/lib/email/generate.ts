import type { Match } from "../match/rank";
import type { Profile } from "../types";
import { allowedFor, composeDraft, type Draft } from "./compose";
import { MAX_WORDS, validateDraft, type Issue } from "./validate";

// The boundary to the language model (WebLLM in the browser, or any local model server).
export interface LlmClient {
  complete(prompt: string): Promise<string>;
}

export interface GenerateResult {
  draft: Draft;
  origin: "model" | "fallback";
  issues: Issue[]; // issues in the last model attempt, if it was rejected
  note?: string;
}

const MAX_ATTEMPTS = 2;

export function buildPrompt(p: Profile, m: Match): string {
  const confirmed = p.facts.filter((f) => f.confirmed);
  const lines = (xs: string[]) => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : "- (none)");
  return `Write a short cold email from a job seeker to a startup founder.

RULES
- Use ONLY the facts listed below. Do not add any company, school, person, number or achievement that is not listed.
- Under ${MAX_WORDS} words. Plain text. Start with "Hi ${m.founder.name.split(" ")[0]}," and end with "Thanks," then the sender's name.
- Open with the strongest shared fact. Write like a peer, not a salesperson. Use contractions.
- Exactly one question, at the end: a low-pressure ask for a short chat.
- Never use em dashes, "I hope this email finds you well", "I came across your profile", "leverage", "passionate", "synergy".
- Subject: 2 to 4 lowercase words, no punctuation.

SHARED GROUND (true, verified)
${lines(m.overlaps.map((o) => o.text))}

SENDER: ${p.name}
${lines(confirmed.map((f) => `${f.kind}: ${f.value}`))}
Wants: ${p.targetRoles.join(", ") || "a role at an early-stage startup"}${p.ask ? `\nAsk: ${p.ask}` : ""}

FOUNDER: ${m.founder.name}, ${m.founder.role} at ${m.startup.name}
STARTUP: ${m.startup.name}: ${m.startup.oneLiner} (${m.startup.industry}, ${m.startup.city})

Reply with JSON only: {"subject": "...", "body": "..."}`;
}

function parseReply(reply: string): Draft | null {
  const unfenced = reply.replace(/```(?:json)?/gi, "").trim();
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const o = JSON.parse(unfenced.slice(start, end + 1)) as Partial<Draft>;
    if (typeof o.body !== "string" || typeof o.subject !== "string") return null;
    return { subject: o.subject, body: o.body.trim() };
  } catch {
    return null;
  }
}

function tidySubject(s: string, fallback: string): string {
  const words = s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 4);
  return words.length >= 2 ? words.join(" ") : fallback;
}

// Asks the model for a draft, checks every claim against the verified facts, retries once,
// and falls back to the deterministic composer so the user always gets a true draft.
export async function generateDraft(llm: LlmClient, p: Profile, m: Match): Promise<GenerateResult> {
  const allowed = allowedFor(p, m);
  const fallback = composeDraft(p, m);
  const prompt = buildPrompt(p, m);
  let lastIssues: Issue[] = [];
  let note: string | undefined;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let reply: string;
    try {
      reply = await llm.complete(prompt);
    } catch (e) {
      note = `Local model unavailable: ${(e as Error).message}`;
      break;
    }
    const draft = parseReply(reply);
    if (!draft) {
      note = "The model did not return a usable draft.";
      continue;
    }
    lastIssues = validateDraft(draft.body, allowed);
    if (lastIssues.length === 0) {
      return { draft: { subject: tidySubject(draft.subject, fallback.subject), body: draft.body }, origin: "model", issues: [] };
    }
    note = "The model's draft made claims we could not verify, so we used the fact-only draft.";
  }
  return { draft: fallback, origin: "fallback", issues: lastIssues, note };
}
