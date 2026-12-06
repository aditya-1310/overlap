import { extractFacts } from "../profile/extractFacts";

export type IssueKind =
  | "empty"
  | "unsupported-claim"
  | "ai-tell"
  | "em-dash"
  | "too-long"
  | "no-ask"
  | "multiple-asks";

export interface Issue {
  kind: IssueKind;
  token?: string;
  message: string;
}

export interface AllowedFacts {
  // Every name, number and phrase the draft may state: the user's confirmed facts, the founder's
  // sourced facts, the startup's sourced description, both names.
  terms: string[];
}

export const MAX_WORDS = 120;

// Capitalised words that carry no factual claim.
const NEUTRAL = new Set(
  `hi hey hello dear thanks thank best regards cheers sincerely warmly i i'm i've i'd i'll would could can are is do
   does we you your my the a an and but so if it this that happy also me our us monday tuesday wednesday thursday
   friday saturday sunday ai ml cto ceo coo cpo founder co-founder saas b2b b2c api india indian ps p.s`.split(/\s+/),
);

const AI_TELLS: RegExp[] = [
  /hope (?:this|my) (?:email|message|note) finds you/i,
  /i came across your (?:profile|company)/i,
  /\bleverag(?:e|ing)\b/i,
  /\bsynerg(?:y|ies)\b/i,
  /best[- ]in[- ]class/i,
  /circle back/i,
  /\bgame[- ]changer\b/i,
  /\bunlock(?:ing)?\b/i,
  /\bdelve\b/i,
  /in today's fast[- ]paced/i,
  /here's the thing/i,
  /take (?:it|things) to the next level/i,
  /it's not (?:just )?about/i,
  /\bpassionate about\b/i,
  /quick question/i,
];

const strip = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%]+$/gu, "").replace(/'s$/i, "");

export function validateDraft(body: string, allowed: AllowedFacts): Issue[] {
  if (!body.trim()) return [{ kind: "empty", message: "The draft is empty." }];

  const issues: Issue[] = [];
  const allowedText = allowed.terms.join(" \n ").toLowerCase();
  const allowedWords = new Set(allowedText.split(/[^\p{L}\p{N}%.+#-]+/u).map(strip).filter(Boolean));
  const flagged = new Set<string>();
  const unsupported = (token: string) => {
    const key = token.toLowerCase();
    if (flagged.has(key)) return;
    flagged.add(key);
    issues.push({ kind: "unsupported-claim", token, message: `"${token}" is not in your confirmed facts or the founder's sourced profile.` });
  };

  // 1. Known companies and institutions anywhere, including at the start of a sentence.
  for (const f of extractFacts(body)) {
    if ((f.kind === "company" || f.kind === "education") && !allowedText.includes(f.value.toLowerCase())) unsupported(f.value);
  }

  // 2. Capitalised words in the middle of a sentence: names of people, places and companies.
  for (const sentence of body.split(/[.!?\n]+/)) {
    const words = sentence.trim().split(/\s+/).filter(Boolean);
    words.slice(1).forEach((raw) => {
      const w = strip(raw);
      if (!w || !/^\p{Lu}/u.test(w)) return;
      const lw = w.toLowerCase();
      if (NEUTRAL.has(lw) || allowedWords.has(lw) || allowedText.includes(lw)) return;
      unsupported(w);
    });
  }

  // 3. Numbers, except durations such as "15-minute".
  for (const m of body.matchAll(/\d[\d,.]*%?(?![\d])(?!\s?-?\s?(?:min|minute|minutes)\b)/g)) {
    const n = m[0].replace(/[.,]$/, "");
    if (!allowedText.includes(n.toLowerCase())) unsupported(n);
  }

  for (const re of AI_TELLS) {
    const hit = body.match(re);
    if (hit) issues.push({ kind: "ai-tell", token: hit[0], message: `"${hit[0]}" reads as machine-written.` });
  }
  if (body.includes("\u2014")) issues.push({ kind: "em-dash", message: "Em dashes read as machine-written; use a comma or a full stop." });

  const words = body.trim().split(/\s+/).length;
  if (words > MAX_WORDS) issues.push({ kind: "too-long", message: `${words} words; keep it under ${MAX_WORDS}.` });

  const asks = (body.match(/\?/g) ?? []).length;
  if (asks === 0) issues.push({ kind: "no-ask", message: "End with one clear, easy question." });
  if (asks > 1) issues.push({ kind: "multiple-asks", message: `${asks} questions; keep one ask.` });

  return issues;
}
