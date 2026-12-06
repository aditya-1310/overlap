import type { Fact, Founder, Profile, Startup } from "../types";

export type OverlapKind = "education" | "education-family" | "company" | "sector" | "location";

// One piece of shared ground between the user and a founder. `source` is the public URL
// for the founder-side fact; the email draft shows it as the receipt for a sentence.
export interface Overlap {
  kind: OverlapKind;
  you: string;
  them: string;
  text: string;
  source: string;
}

export interface Match {
  founder: Founder;
  startup: Startup;
  score: number; // 0..100
  components: { E: number; C: number; S: number; L: number; H: number; R: number };
  reasons: string[]; // at most 3, plain English
  overlaps: Overlap[];
}

export interface RankOptions {
  semantic?: Map<string, number>; // startup id -> similarity 0..1 (from embeddings)
}

const WEIGHTS = { E: 0.3, C: 0.2, S: 0.25, L: 0.1, H: 0.1, R: 0.05 };

const CITY_ALIASES: Record<string, string> = {
  bangalore: "bengaluru",
  gurgaon: "gurugram",
  bombay: "mumbai",
  "new delhi": "delhi",
  calcutta: "kolkata",
  madras: "chennai",
};
const city = (s: string | undefined) => {
  const c = (s ?? "").trim().toLowerCase();
  return CITY_ALIASES[c] ?? c;
};

const FAMILY = /^(IIIT|IIT|NIT|IIM|BITS)\b/;
const familyOf = (inst: string) => inst.match(FAMILY)?.[1];

const ENGINEERING = /engineer|developer|software|full[- ]?stack|backend|frontend|ml|data|tech/i;
const BUSINESS = /product|business|growth|sales|marketing|operations|founder'?s office|strategy/i;

const clamp01 = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
const confirmed = (p: Profile, kind: Fact["kind"]) =>
  p.facts.filter((f) => f.confirmed && f.kind === kind).map((f) => f.value);

function educationOverlaps(p: Profile, f: Founder): Overlap[] {
  const mine = confirmed(p, "education");
  const out: Overlap[] = [];
  for (const e of f.education) {
    const same = mine.find((m) => m.toLowerCase() === e.institution.toLowerCase());
    if (same) {
      out.push({ kind: "education", you: same, them: e.institution, text: `Both studied at ${e.institution}`, source: e.source });
      continue;
    }
    const fam = familyOf(e.institution);
    const sib = fam && mine.find((m) => familyOf(m) === fam);
    if (sib) {
      out.push({
        kind: "education-family",
        you: sib,
        them: e.institution,
        text: `Both ${fam} alumni (you: ${sib}, them: ${e.institution})`,
        source: e.source,
      });
    }
  }
  return out;
}

function companyOverlaps(p: Profile, f: Founder): Overlap[] {
  const mine = confirmed(p, "company");
  return f.companies.flatMap((c) => {
    const same = mine.find((m) => m.toLowerCase() === c.name.toLowerCase());
    return same ? [{ kind: "company" as const, you: same, them: c.name, text: `You both worked at ${c.name}`, source: c.source }] : [];
  });
}

// The user's sectors and confirmed interests, once each (case-insensitive).
function sectorTerms(p: Profile): string[] {
  const seen = new Set<string>();
  return [...p.sectors, ...confirmed(p, "interest")]
    .map((t) => t.trim())
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
}

// Acronyms and brand casing ("AI", "SaaS", "EdTech") stay; plain words read lower-case mid-sentence.
const readable = (t: string) =>
  t.replace(/\S+/g, (w) => ((w.match(/\p{Lu}/gu)?.length ?? 0) >= 2 ? w : w.toLowerCase()));
export const listPhrase = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

function sectorHits(p: Profile, s: Startup): string[] {
  const hay = [s.industry, s.subindustry, ...s.tags, s.oneLiner, s.description].join(" ").toLowerCase();
  const esc = (t: string) => t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return sectorTerms(p).filter((t) => new RegExp(`(?<![a-z0-9])${esc(t)}s?(?![a-z0-9])`).test(hay));
}

function sectorOverlap(s: Startup, hits: string[]): Overlap | null {
  if (!hits.length) return null;
  const phrase = listPhrase(hits.map(readable));
  return {
    kind: "sector",
    you: phrase,
    them: s.industry || s.oneLiner,
    text: `${s.name} works in ${phrase}, which you listed`,
    source: s.sources[0] ?? s.website,
  };
}

const keywordScore = (p: Profile, hits: string[]) => {
  const n = sectorTerms(p).length;
  return n ? clamp01(hits.length / Math.min(3, n)) : 0;
};

// Raw MiniLM cosines bunch up (about 0.1 to 0.5), so rescale them across this set of startups:
// the closest startup gets 1 and the furthest 0. Rescaling is relative, so a startup below an
// absolute floor gets nothing: otherwise a vague profile would still crown some startup "close".
const SEMANTIC_FLOOR = 0.25;

function normalise(semantic: Map<string, number> | undefined): Map<string, number> | undefined {
  if (!semantic?.size) return undefined;
  const vals = [...semantic.values()].map(clamp01);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const scale = (v: number) => (v < SEMANTIC_FLOOR ? 0 : hi > lo ? (v - lo) / (hi - lo) : v);
  return new Map([...semantic].map(([id, v]) => [id, scale(clamp01(v))]));
}

function roleFit(p: Profile, f: Founder): number {
  const wants = p.targetRoles.join(" ");
  if (ENGINEERING.test(wants) && /\bCTO\b|technology|engineering/i.test(f.role)) return 1;
  if (BUSINESS.test(wants) && /\bCEO\b|chief executive/i.test(f.role)) return 1;
  return 0.5;
}

export function rankFounders(p: Profile, db: Startup[], opts: RankOptions = {}): Match[] {
  const matches: Match[] = [];
  const semantic = normalise(opts.semantic);
  for (const s of db) {
    const hits = sectorHits(p, s);
    const sector = sectorOverlap(s, hits);
    const sem = semantic?.get(s.id);
    // Embeddings can add relevance the keywords missed, but never erase an explicit sector match.
    const S = Math.max(keywordScore(p, hits), sem ?? 0);
    const sameCity = Boolean(p.city) && city(p.city) === city(s.city);
    const L = sameCity ? 1 : 0;
    const H = s.hiring === true ? 1 : s.hiring === null ? 0.5 : 0;

    for (const f of s.founders) {
      const edu = educationOverlaps(p, f);
      const comp = companyOverlaps(p, f);
      const E = edu.some((o) => o.kind === "education") ? 1 : edu.length ? 0.4 : 0;
      const C = comp.length ? 1 : 0;
      const R = roleFit(p, f);
      const raw = WEIGHTS.E * E + WEIGHTS.C * C + WEIGHTS.S * S + WEIGHTS.L * L + WEIGHTS.H * H + WEIGHTS.R * R;

      const overlaps: Overlap[] = [
        ...edu.filter((o) => o.kind === "education"),
        ...comp,
        ...edu.filter((o) => o.kind === "education-family"),
      ];
      if (sector) overlaps.push(sector);
      if (sameCity) {
        overlaps.push({ kind: "location", you: p.city!, them: s.city, text: `Based in ${s.city}, like you`, source: s.sources[0] ?? s.website });
      }
      const reasons = overlaps.map((o) => o.text);
      if (sem !== undefined && sem >= 0.7 && !sector) reasons.push(`${s.name}'s product is close to what you said you want to work on`);
      if (s.hiring) reasons.push(`${s.name} is hiring now`);

      matches.push({
        founder: f,
        startup: s,
        score: Math.round(100 * clamp01(raw)),
        components: { E, C, S, L, H, R },
        reasons: reasons.slice(0, 3),
        overlaps,
      });
    }
  }
  return matches.sort((a, b) => b.score - a.score || a.founder.name.localeCompare(b.founder.name));
}

// One founder per startup (the best-ranked), so a list does not invite emailing every co-founder.
export function bestPerStartup(ranked: Match[]): Match[] {
  const seen = new Set<string>();
  return ranked.filter((m) => !seen.has(m.startup.id) && seen.add(m.startup.id));
}
