// Pure, idempotent clean-up of the founder dataset: repairs bio-parser junk in company names,
// drops self-references and non-companies, and removes/repairs bad locations.
// Usage: npx tsx scripts/clean-dataset.ts   (rewrites src/data/startups.json)
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { decodeEntities } from "../src/lib/data/ycPage";
import type { CompanyEntry, EducationEntry, Founder, Startup } from "../src/lib/types";

const DATASET_PATH = "src/data/startups.json";

const TRAILING_TOKENS = new Set(["ai", "inc", "technologies", "labs", "app"]);
const NON_COMPANIES = new Set(["iclr"]);
// Universities the bio parser read as employers, with their education name.
const INSTITUTIONS: Record<string, string> = { cmu: "Carnegie Mellon University", duke: "Duke University" };
const JOB_TITLE = /^(?:ceo|cto|coo|cpo|cfo|founder|co-?founder|engineer|intern)$/i;
const NON_INDIAN_CITIES = new Set(["indianapolis"]);
const STATE_NAMES: Record<string, string> = { MH: "Maharashtra", TS: "Telangana" };

// "Peoplebox.ai" -> "peoplebox", "MedPiper Technologies, Inc" -> "medpiper".
export function normalizeCompanyName(name: string): string {
  const tokens = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  let end = tokens.length;
  while (end > 1 && TRAILING_TOKENS.has(tokens[end - 1]!)) end--;
  return tokens.slice(0, end).join("");
}

// A bio parser let sentences run past a full stop: "IBM. Started" -> "IBM". Dotted names
// such as "Peoplebox.ai" have no space after the dot and are kept.
function cutAtSentence(name: string): string {
  const i = name.indexOf(". ");
  return (i >= 0 ? name.slice(0, i) : name).trim();
}

function cleanFounder(f: Founder, startupName: string): Founder {
  const own = normalizeCompanyName(startupName);
  const seen = new Set<string>();
  const companies: CompanyEntry[] = [];
  const education: EducationEntry[] = [...f.education];
  for (const c of f.companies) {
    const name = cutAtSentence(c.name);
    const key = name.toLowerCase();
    if (!name || NON_COMPANIES.has(key) || JOB_TITLE.test(name)) continue;
    const school = INSTITUTIONS[key];
    if (school) {
      const known = education.some((e) => [school.toLowerCase(), key].includes(e.institution.toLowerCase()));
      if (!known) education.push({ institution: school, source: c.source });
      continue;
    }
    if (normalizeCompanyName(name) === own || seen.has(key)) continue;
    seen.add(key);
    companies.push({ ...c, name });
  }
  const bio = f.bio === undefined ? {} : { bio: decodeEntities(f.bio) };
  return { ...f, ...bio, name: decodeEntities(f.name), education, companies };
}

export function cleanStartups(startups: Startup[]): Startup[] {
  return startups
    .filter((s) => !NON_INDIAN_CITIES.has(s.city.trim().toLowerCase()))
    .map((s) => ({
      ...s,
      city: STATE_NAMES[s.city.trim()] ?? s.city,
      oneLiner: decodeEntities(s.oneLiner),
      description: decodeEntities(s.description),
      founders: s.founders.map((f) => cleanFounder(f, s.name)),
    }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const before = JSON.parse(await readFile(DATASET_PATH, "utf8")) as Startup[];
  const after = cleanStartups(before);
  await writeFile(DATASET_PATH, JSON.stringify(after, null, 2));
  console.log(`startups ${before.length} -> ${after.length}, founders ${after.flatMap((s) => s.founders).length}`);
}
