// Fetches the public YC company page for each shortlisted startup (allowed by YC's robots.txt),
// reads the founders, and pulls education and prior companies out of each founder's own bio.
// Polite: one request every 1.5 s, identifies itself. Usage: npx tsx scripts/fetch-founders.ts
import { readFile, writeFile } from "node:fs/promises";
import { parseYcCompanyPage } from "../src/lib/data/ycPage";
import { extractFacts } from "../src/lib/profile/extractFacts";
import type { Founder, Startup } from "../src/lib/types";

const UA = "OverlapResearchBot/0.1 (student assignment; one request per 1.5s)";
const shortlist = JSON.parse(await readFile("data/raw/shortlist.json", "utf8")) as Omit<Startup, "founders">[];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const out: Startup[] = [];
for (const s of shortlist) {
  const ycUrl = s.sources[0]!;
  let founders: Founder[] = [];
  try {
    const res = await fetch(ycUrl, { headers: { "User-Agent": UA } });
    const page = parseYcCompanyPage(await res.text());
    if (page.city && !s.city) s.city = page.city;
    founders = page.founders.map((f) => {
      const facts = extractFacts(f.bio);
      const notSelf = (v: string) => v.toLowerCase() !== s.name.toLowerCase();
      return {
        id: `${s.id}--${slug(f.name)}`,
        name: f.name,
        role: f.title || "Founder",
        bio: f.bio,
        education: facts.filter((x) => x.kind === "education").map((x) => ({ institution: x.value, source: ycUrl })),
        companies: facts
          .filter((x) => x.kind === "company" && notSelf(x.value))
          .map((x) => ({ name: x.value, source: ycUrl })),
        links: { linkedin: f.linkedin, twitter: f.twitter },
        sources: [ycUrl],
        email: { candidates: [], best: null, status: "unchecked", confidence: 0 },
      } satisfies Founder;
    });
  } catch (e) {
    console.warn(`failed ${s.name}: ${(e as Error).message}`);
  }
  out.push({ ...s, founders });
  console.log(`${s.name}: ${founders.length} founders`);
  await sleep(1500);
}

await writeFile("data/raw/startups-yc.json", JSON.stringify(out, null, 2));
const n = out.reduce((a, s) => a + s.founders.length, 0);
const withEdu = out.flatMap((s) => s.founders).filter((f) => f.education.length).length;
const withCo = out.flatMap((s) => s.founders).filter((f) => f.companies.length).length;
console.log(`startups ${out.length}, founders ${n}, with education ${withEdu}, with prior companies ${withCo}`);
