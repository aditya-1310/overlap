import type { Fact, FactKind } from "../types";
import { COMPANIES, INSTITUTIONS, SKILLS, type DictEntry } from "./dictionaries";

interface CompiledEntry {
  canonical: string;
  re: RegExp;
}

const compile = (entries: DictEntry[]): CompiledEntry[] =>
  entries.map((e) => ({
    canonical: e.canonical,
    // Word-ish boundaries that also work for names ending in symbols (C++, C#, Node.js).
    re: new RegExp(`(?<![\\w])(?:${e.aliases.join("|")})(?![\\w])`, e.caseSensitive ? "g" : "gi"),
  }));

const INST = compile(INSTITUTIONS);
const COMP = compile(COMPANIES);
const SKILL = compile(SKILLS);

const GENERIC_INSTITUTION =
  /((?:[A-Z][A-Za-z.&'-]*\s+){1,5}(?:University|Institute|College)(?:\s+(?:of|and|for|&)\s+[A-Z][A-Za-z.&'-]*(?:\s+(?:and\s+)?[A-Z][A-Za-z.&'-]*){0,4})?)/g;
// A name word may hold a dot only inside it ("Peoplebox.ai"), so a name stops at the end of its
// sentence: "at General Motors. He ..." gives "General Motors".
const NAME_WORD = String.raw`[A-Z][\w&'-]*(?:\.[\w&'-]+)*`;
const AT_COMPANY = new RegExp(String.raw`(?:^|\s)(?:at|@)\s+(${NAME_WORD}(?:\s+${NAME_WORD}){0,3})`, "g");
const EX_COMPANY = new RegExp(String.raw`\bex-(${NAME_WORD})`, "g");
// "Skills: ..." lines list tools, not employers.
const SKILLS_LABEL = /^\s*(?:skills?|tech(?:nical)?\s+stack|stack|technolog(?:y|ies)|tools|languages|frameworks)\b[^:]{0,30}:/i;
const LEGAL_SUFFIX = /\s+(?:Pvt|Private|Ltd|Limited|Inc|LLC|LLP|Corp|Co)\.?$/;
const NOT_A_COMPANY = /^(?:The|A|An|Present|Home|Work|Night|Scale|Least|Once|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\b/;
const EDU_WORDS = /\b(?:University|Institute|College|School|IIT|NIT|IIIT|IIM|BITS)\b/;

interface Hit {
  kind: FactKind;
  value: string;
  evidence: string;
  order: number;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

function evidenceOf(line: string): string {
  const t = line.trim().replace(/\s+/g, " ");
  return t.length > 160 ? `${t.slice(0, 157)}...` : t;
}

function dictHits(line: string, entries: CompiledEntry[]): { value: string; index: number; text: string }[] {
  const out: { value: string; index: number; text: string }[] = [];
  for (const e of entries) {
    e.re.lastIndex = 0;
    for (const m of line.matchAll(e.re)) out.push({ value: e.canonical, index: m.index ?? 0, text: m[0] });
  }
  return out;
}

function looksLikeSkillList(line: string): boolean {
  return /skill|stack|technolog|tools|languages/i.test(line) || (line.match(/,/g)?.length ?? 0) >= 2;
}

function factsFromLine(line: string, lineNo: number): Hit[] {
  const hits: Hit[] = [];
  const evidence = evidenceOf(line);
  const add = (kind: FactKind, value: string, index: number) =>
    hits.push({ kind, value, evidence, order: lineNo * 10_000 + index });

  // Education: known institutions first, then a generic "X University/Institute/College".
  const inst = dictHits(line, INST);
  inst.forEach((h) => add("education", h.value, h.index));
  let rest = line;
  for (const h of inst) rest = rest.replace(h.text, " ".repeat(h.text.length));
  for (const m of rest.matchAll(GENERIC_INSTITUTION)) {
    const name = (m[1] ?? "").trim().replace(/[,.]$/, "");
    if (name.split(/\s+/).length >= 2) add("education", name, m.index ?? 0);
  }

  // Companies: known names, "role at Company", and "ex-Company". Skills are masked first so
  // "AWS" or "Google Cloud" never reads as an employer.
  const skills = dictHits(line, SKILL);
  let noSkills = line;
  for (const h of skills) noSkills = noSkills.replace(h.text, " ".repeat(h.text.length));
  const skillsLine = SKILLS_LABEL.test(line);
  if (!skillsLine) dictHits(noSkills, COMP).forEach((h) => add("company", h.value, h.index));
  for (const re of skillsLine ? [] : [AT_COMPANY, EX_COMPANY]) {
    for (const m of line.matchAll(re)) {
      let name = (m[1] ?? "").replace(/[,.;:)]+$/, "");
      while (LEGAL_SUFFIX.test(name)) name = name.replace(LEGAL_SUFFIX, "");
      if (!name || NOT_A_COMPANY.test(name) || EDU_WORDS.test(name)) continue;
      const known = dictHits(name, COMP)[0];
      add("company", known && known.text.length === name.length ? known.value : name, (m.index ?? 0) + 1);
    }
  }

  // Skills.
  skills.forEach((h) => add("skill", h.value, h.index));
  if (looksLikeSkillList(line)) {
    for (const m of line.matchAll(/(?<![\w])Go(?![\w])/g)) add("skill", "Go", m.index ?? 0);
  }

  // Interests, only when the line says so.
  const interests = line.match(/^\s*interests?\s*[:\-]\s*(.+)$/i)?.[1];
  if (interests) {
    interests.split(/[,;|]/).map((s) => s.trim()).filter(Boolean).forEach((v, i) => add("interest", v, i));
  }
  return hits;
}

// Turns free text (a CV or a founder bio) into canonical, de-duplicated facts.
// Every fact keeps the line it came from, so the UI can show its evidence.
export function extractFacts(text: string): Fact[] {
  // Strip control characters and markup-like noise before matching.
  const clean = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ").replace(/<[^>]{0,200}>/g, " ");
  const lines = clean.split(/\r?\n/);
  const seenLines = new Set<string>();
  const hits: Hit[] = [];
  lines.forEach((line, i) => {
    const key = line.trim();
    if (!key || seenLines.has(key)) return;
    seenLines.add(key);
    hits.push(...factsFromLine(line, i));
  });

  hits.sort((a, b) => a.order - b.order);
  const seen = new Set<string>();
  const facts: Fact[] = [];
  for (const h of hits) {
    const key = `${h.kind}:${h.value.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    facts.push({ id: `${h.kind}-${slug(h.value)}`, kind: h.kind, value: h.value, evidence: h.evidence, confirmed: false });
  }
  return facts;
}
