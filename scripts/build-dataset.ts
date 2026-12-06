// Merges YC + enriched founder facts + curated non-YC Indian startups, populates candidate
// founder email patterns, and runs live DNS MX + SMTP RCPT probes (no DATA ever sent) on a
// real sample of 30 founders across 30 distinct Indian startup domains.
// Usage: npx tsx scripts/build-dataset.ts
import { resolveMx } from "node:dns/promises";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { domainOf, scoreRubric } from "../src/lib/data/rubric";
import { candidateEmails, verifyFounderEmail } from "../src/lib/emailFinder/emailFinder";
import { smtpProbe } from "../src/server/smtpProbe";
import { cleanStartups } from "./clean-dataset";
import type { CompanyEntry, EducationEntry, Founder, Startup } from "../src/lib/types";

interface Enrichment {
  education?: EducationEntry[];
  companies?: CompanyEntry[];
  location?: string;
}

const SAMPLE_SIZE = 30;
const HELO = "verify.overlap.local";
const MAIL_FROM = "verify@overlap.local";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function dedupeEdu(list: EducationEntry[]): EducationEntry[] {
  const seen = new Set<string>();
  return list.filter((e) => {
    const k = e.institution.trim().toLowerCase();
    if (!k || seen.has(k) || !/^https?:\/\//.test(e.source) || /linkedin\.com/i.test(e.source)) return false;
    seen.add(k);
    return true;
  });
}

function dedupeCo(list: CompanyEntry[], selfName: string): CompanyEntry[] {
  const seen = new Set<string>([selfName.trim().toLowerCase()]);
  return list.filter((c) => {
    const k = c.name.trim().toLowerCase();
    if (!k || seen.has(k) || !/^https?:\/\//.test(c.source) || /linkedin\.com/i.test(c.source)) return false;
    seen.add(k);
    return true;
  });
}

const yc = JSON.parse(await readFile("data/raw/startups-yc.json", "utf8")) as Startup[];
const e1 = JSON.parse(await readFile("data/raw/enrich-1-clean.json", "utf8")) as Record<string, Enrichment>;
const e2 = JSON.parse(await readFile("data/raw/enrich-2-clean.json", "utf8")) as Record<string, Enrichment>;
const nonYcRaw = JSON.parse(await readFile("data/raw/non-yc.json", "utf8")) as Startup[];
const enrich = { ...e1, ...e2 };

const mergedYc: Startup[] = yc
  .map((s) => ({
    ...s,
    domain: domainOf(s.website),
    founders: s.founders.map((f) => {
      const ex = enrich[f.id];
      const edu = dedupeEdu([...f.education, ...(ex?.education ?? [])]);
      const co = dedupeCo([...f.companies, ...(ex?.companies ?? [])], s.name);
      const sources = [...new Set([...f.sources, ...edu.map((x) => x.source), ...co.map((x) => x.source)])];
      return { ...f, location: f.location ?? ex?.location, education: edu, companies: co, sources };
    }),
  }))
  .filter((s) => s.domain && s.founders.length > 0);

const mergedNonYc: Startup[] = nonYcRaw.map((s) => ({
  ...s,
  domain: domainOf(s.website),
  rubric: scoreRubric({
    name: s.name,
    slug: s.id,
    stage: s.stage === "early" ? "Early" : "Growth",
    isHiring: s.hiring ?? false,
    team_size: s.teamSize,
    industry: s.industry,
    tags: s.tags,
    batch: "2021",
  }),
  founders: s.founders.map((f): Founder => ({
    ...f,
    education: dedupeEdu(f.education),
    companies: dedupeCo(f.companies, s.name),
    email: { candidates: [], best: null, status: "unchecked", confidence: 0 },
  })),
}));

const all: Startup[] = [...mergedYc, ...mergedNonYc].sort(
  (a, b) => b.rubric.total - a.rubric.total || a.name.localeCompare(b.name),
);

for (const s of all) {
  for (const f of s.founders) {
    const candidates = candidateEmails(f.name, s.domain);
    f.email = { candidates, best: candidates[0] ?? null, status: "unchecked", confidence: 0.25 };
  }
}

// Pick 30 founders across 30 distinct startup domains (preferring founders with background facts).
const samplePairs: { startup: Startup; founder: Founder }[] = [];
const seenDomains = new Set<string>();
for (const s of all) {
  if (samplePairs.length >= SAMPLE_SIZE || seenDomains.has(s.domain)) continue;
  const pick = s.founders.find((f) => f.education.length || f.companies.length) ?? s.founders[0];
  if (!pick) continue;
  seenDomains.add(s.domain);
  samplePairs.push({ startup: s, founder: pick });
}

console.log(`Probing live MX + SMTP RCPT (no DATA) on ${samplePairs.length} founders across distinct domains...`);
const csvRows = ["startup,domain,founder,role,provider,status,best_email,confidence,candidates_count,checked_at"];

for (const [idx, { startup, founder }] of samplePairs.entries()) {
  const res = await verifyFounderEmail(founder.name, startup.domain, {
    resolveMx: (d) => resolveMx(d),
    probe: (host, emails) => smtpProbe(host, emails, { heloName: HELO, mailFrom: MAIL_FROM, timeoutMs: 6000 }),
    randomLocalPart: () => `zz-overlap-check-${randomBytes(4).toString("hex")}`,
  });
  founder.email = res;
  console.log(`[${idx + 1}/${samplePairs.length}] ${founder.name} @ ${startup.domain} -> ${res.status} (${res.provider ?? "no-mx"}) best=${res.best}`);
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  csvRows.push(
    [startup.name, startup.domain, founder.name, founder.role, res.provider ?? "", res.status, res.best ?? "", res.confidence, res.candidates.length, res.checkedAt]
      .map(esc)
      .join(","),
  );
  await sleep(800);
}

await mkdir("src/data", { recursive: true });
await writeFile("src/data/startups.json", JSON.stringify(cleanStartups(all), null, 2));
await writeFile("data/verification-sample.csv", csvRows.join("\n") + "\n");

const founders = all.flatMap((s) => s.founders);
const withFacts = founders.filter((f) => f.education.length || f.companies.length).length;
const counts = samplePairs.reduce<Record<string, number>>((acc, p) => {
  acc[p.founder.email.status] = (acc[p.founder.email.status] ?? 0) + 1;
  return acc;
}, {});
console.log(`Summary: startups=${all.length}, founders=${founders.length}, foundersWithFacts=${withFacts}, sampleCounts=${JSON.stringify(counts)}`);
