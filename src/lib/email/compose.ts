import type { Match, Overlap } from "../match/rank";
import type { Profile } from "../types";
import { validateDraft, type AllowedFacts } from "./validate";

export interface Draft {
  subject: string;
  body: string;
}

export interface Receipt {
  label: string;
  source: string; // a public URL for founder-side facts, the CV line for the user's own facts
}

export interface SentenceReceipt {
  sentence: string;
  receipts: Receipt[];
  unsupported: string[];
}

const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const confirmedValues = (p: Profile, kind?: string) =>
  p.facts.filter((f) => f.confirmed && (!kind || f.kind === kind)).map((f) => f.value);

// Everything a draft may state as fact.
export function allowedFor(p: Profile, m: Match): AllowedFacts {
  const { founder: f, startup: s } = m;
  return {
    terms: [
      p.name,
      first(p.name),
      p.city ?? "",
      p.ask ?? "",
      ...p.targetRoles,
      ...p.sectors,
      ...confirmedValues(p),
      f.name,
      first(f.name),
      f.role,
      ...f.education.map((e) => e.institution),
      ...f.companies.map((c) => c.name),
      s.name,
      s.city,
      s.industry,
      s.subindustry ?? "",
      s.oneLiner,
      ...s.tags,
      ...m.overlaps.flatMap((o) => [o.you, o.them]),
    ].filter(Boolean),
  };
}

function productPhrase(oneLiner: string): string {
  const t = oneLiner.trim().replace(/[.!]+$/, "");
  if (!t) return "";
  // Lower-case the first letter so it reads mid-sentence, unless it starts an acronym ("AI", "API").
  return /^\p{Lu}{2}/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);
}

function opener(o: Overlap | undefined, m: Match): string {
  const s = m.startup;
  const product = productPhrase(s.oneLiner);
  switch (o?.kind) {
    case "education":
      return `We both studied at ${o.them}, so I wanted to write to you directly.`;
    case "company":
      return `You were at ${o.them} before ${s.name}, and I worked there too.`;
    case "education-family":
      return `You studied at ${o.them} and I'm from ${o.you}, so we share some background.`;
    case "sector":
      return product
        ? `${s.name} is building ${product}, and ${o.you.toLowerCase()} is the space I want to work in.`
        : `${s.name} works in ${o.you.toLowerCase()}, and that is the space I want to work in.`;
    case "location":
      return product ? `${s.name} is building ${product} in ${s.city}, where I'm based too.` : `${s.name} is in ${s.city}, where I'm based too.`;
    default:
      return product
        ? `${s.name} is building ${product}, and that is the kind of product I want to work on.`
        : `I'd like to help build what ${s.name} is working on.`;
  }
}

function aboutMe(p: Profile, m: Match): string {
  const skills = confirmedValues(p, "skill").slice(0, 3);
  const shared = new Set(m.overlaps.map((o) => o.you.toLowerCase()));
  const company = confirmedValues(p, "company").find((c) => !shared.has(c.toLowerCase()));
  const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
  if (skills.length && company) return `I build with ${list(skills)}, and I've worked at ${company}.`;
  if (skills.length) return `I build with ${list(skills)}.`;
  if (company) return `I've worked at ${company}.`;
  return "I'm early in my career and looking for a team where I can ship real work.";
}

function ask(p: Profile, m: Match): string {
  if (p.ask?.trim()) return `Would you be open to a short chat about ${p.ask.trim().replace(/[?.!]+$/, "")}?`;
  const eng = /engineer|developer|software|stack|backend|frontend|tech/i.test(p.targetRoles.join(" "));
  return eng
    ? `Would you be open to a short chat about engineering roles at ${m.startup.name}?`
    : `Would you be open to a short chat about joining ${m.startup.name}?`;
}

function subject(o: Overlap | undefined, m: Match): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();
  const startup = clean(m.startup.name).split(" ").slice(0, 2).join(" ");
  let raw: string;
  if (o?.kind === "education") raw = `${clean(o.them)} alum`;
  else if (o?.kind === "company") raw = `ex ${clean(o.them)}`;
  else if (o?.kind === "education-family") raw = `fellow ${clean(o.them.split(" ")[0] ?? "")} grad`;
  else raw = `engineering at ${startup}`;
  const words = raw.split(" ").filter(Boolean).slice(0, 4);
  return words.length >= 2 ? words.join(" ") : `${words.join(" ")} hello`.trim();
}

// A deterministic draft built only from verified facts. Used when no local model is available
// and as the fallback when a model's draft fails the truth check.
export function composeDraft(p: Profile, m: Match): Draft {
  const top = m.overlaps[0];
  const body = [`Hi ${first(m.founder.name)},`, opener(top, m), aboutMe(p, m), ask(p, m), `Thanks,\n${p.name}`].join("\n\n");
  return { subject: subject(top, m), body };
}

// Splits a draft into sentences and attaches the evidence behind each one.
export function receiptsFor(body: string, p: Profile, m: Match): SentenceReceipt[] {
  const allowed = allowedFor(p, m);
  const sentences = body
    .split(/(?<=[.?!])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return sentences.map((sentence) => {
    const lower = sentence.toLowerCase();
    const receipts: Receipt[] = [];
    const push = (r: Receipt) => {
      if (!receipts.some((x) => x.source === r.source && x.label === r.label)) receipts.push(r);
    };
    for (const o of m.overlaps) {
      if (lower.includes(o.them.toLowerCase())) push({ label: `${first(m.founder.name)}'s public profile`, source: o.source });
    }
    for (const f of p.facts.filter((x) => x.confirmed)) {
      if (lower.includes(f.value.toLowerCase())) push({ label: "Your CV", source: f.evidence });
    }
    if (lower.includes(m.startup.name.toLowerCase()) && m.startup.sources[0]) {
      push({ label: `${m.startup.name} public page`, source: m.startup.sources[0] });
    }
    const unsupported = validateDraft(sentence, allowed)
      .filter((i) => i.kind === "unsupported-claim" && i.token)
      .map((i) => i.token!);
    return { sentence, receipts, unsupported };
  });
}
