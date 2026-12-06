// Pulls India-based, active YC companies from the public yc-oss dataset,
// scores each with the "would I want to work there" rubric and writes a shortlist.
// Usage: npx tsx scripts/seed-yc.ts [limit]
import { mkdir, writeFile } from "node:fs/promises";
import { isIndiaLocation, normalizeYcCompany, type YcCompany } from "../src/lib/data/rubric";

const SOURCE = "https://yc-oss.github.io/api/companies/all.json";
const limit = Number(process.argv[2] ?? 70);

const res = await fetch(SOURCE);
if (!res.ok) throw new Error(`yc-oss fetch failed: ${res.status}`);
const all = (await res.json()) as YcCompany[];

const india = all
  .filter((c) => isIndiaLocation(c.all_locations) && c.status === "Active")
  .map(normalizeYcCompany)
  .filter((s) => s.domain)
  .sort((a, b) => b.rubric.total - a.rubric.total || a.name.localeCompare(b.name));

await mkdir("data/raw", { recursive: true });
await writeFile("data/raw/yc-india.json", JSON.stringify(india, null, 2));
await writeFile("data/raw/shortlist.json", JSON.stringify(india.slice(0, limit), null, 2));
console.log(`yc-oss total ${all.length}, India active with a website ${india.length}, shortlisted ${Math.min(limit, india.length)}`);
console.log(`cut-off rubric score: ${india[Math.min(limit, india.length) - 1]?.rubric.total}`);
