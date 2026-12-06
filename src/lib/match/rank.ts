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

function sectorOverlap(p: Profile, s: Startup): Overlap | null {
  const terms = [...p.sectors, ...confirmed(p, "interest")].map((t) => t.trim()).filter(Boolean);
  const hay = [s.industry, s.subindustry, ...s.tags, s.oneLiner, s.description].join(" ").toLowerCase();
  const hit = terms.filter((t) => new RegExp(`(?<![a-z])${t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(hay));
  if (!hit.length) return null;
  return {
    kind: "sector",
    you: hit.join(", "),
    them: s.industry || s.oneLiner,
    text: `${s.name} works in ${hit.map((h) => h.toLowerCase()).join(", ")}, which you listed`,
    source: s.sources[0] ?? s.website,
  };
}

function keywordScore(p: Profile, _s: Startup, sector: Overlap | null): number {
  const n = [...p.sectors, ...confirmed(p, "interest")].length;
  if (!sector || !n) return 0;
  return clamp01(sector.you.split(", ").length / Math.min(3, n));
}

function roleFit(p: Profile, f: Founder): number {
  const wants = p.targetRoles.join(" ");
  if (ENGINEERING.test(wants) && /\bCTO\b|technology|engineering/i.test(f.role)) return 1;
  if (BUSINESS.test(wants) && /\bCEO\b|chief executive/i.test(f.role)) return 1;
  return 0.5;
}

export function rankFounders(p: Profile, db: Startup[], opts: RankOptions = {}): Match[] {
  const matches: Match[] = [];
  for (const s of db) {
    const sector = sectorOverlap(p, s);
    const sem = opts.semantic?.get(s.id);
    const S = sem === undefined ? keywordScore(p, s, sector) : clamp01(sem);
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
      if (sem !== undefined && sem >= 0.5 && !sector) reasons.push(`${s.name}'s product is close to what you said you want to work on`);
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
