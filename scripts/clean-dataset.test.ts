import { cleanStartups, normalizeCompanyName } from "./clean-dataset";
import type { Founder, Startup } from "../src/lib/types";

const SRC = "https://example.com/src";

const founder = (id: string, companies: string[], education: string[] = []): Founder => ({
  id,
  name: id,
  role: "Co-founder",
  education: education.map((institution) => ({ institution, source: SRC })),
  companies: companies.map((name) => ({ name, source: SRC })),
  links: {},
  sources: [SRC],
  email: { candidates: ["a@x.in"], best: "a@x.in", status: "unchecked", confidence: 0.25 },
});

const startup = (name: string, city: string, founders: Founder[]): Startup => ({
  id: name.toLowerCase().replace(/\W+/g, "-"),
  name,
  website: "https://x.in",
  domain: "x.in",
  oneLiner: "",
  description: "",
  industry: "B2B",
  tags: [],
  stage: "early",
  city,
  teamSize: null,
  hiring: null,
  batch: null,
  rubric: { stage: 0, hiring: 0, size: 0, sector: 0, recency: 0, total: 0 },
  sources: [SRC],
  founders,
});

const names = (s: Startup[]) => s.flatMap((x) => x.founders.map((f) => f.companies.map((c) => c.name)));

describe("normalizeCompanyName", () => {
  it("collapses case, punctuation and legal/brand suffix tokens", () => {
    expect(normalizeCompanyName("Peoplebox.ai")).toBe("peoplebox");
    expect(normalizeCompanyName("Peoplebox")).toBe("peoplebox");
    expect(normalizeCompanyName("MedPiper Technologies, Inc")).toBe("medpiper");
    expect(normalizeCompanyName("Medpiper")).toBe("medpiper");
  });
});

describe("cleanStartups", () => {
  it("cuts run-on sentence fragments at the first '. ' but keeps dotted names", () => {
    const out = cleanStartups([
      startup("A", "Pune", [founder("f", ["General Motors. He", "IBM. Started", "SoFi. Berkeley EECS", "Peoplebox.ai", "Vercel"])]),
    ]);
    expect(names(out)[0]).toEqual(["General Motors", "IBM", "SoFi", "Peoplebox.ai", "Vercel"]);
  });

  it("drops the founder's own startup, however it is spelled or truncated", () => {
    const out = cleanStartups([
      startup("MedPiper Technologies, Inc", "Pune", [founder("f", ["Medpiper. Worked", "Google"])]),
      startup("Peoplebox.ai", "Pune", [founder("g", ["Peoplebox. Previously", "Peoplebox"])]),
      startup("Clueso", "Pune", [founder("h", ["Clueso. I&"])]),
    ]);
    expect(names(out)).toEqual([["Google"], [], []]);
  });

  it("drops non-companies and adds Carnegie Mellon once when CMU was listed", () => {
    const out = cleanStartups([startup("RamAIn", "Pune", [founder("f", ["CMU", "ICLR", "Google"]), founder("g", ["cmu"], ["Carnegie Mellon University"])])]);
    const [f, g] = out[0]!.founders;
    expect(f!.companies.map((c) => c.name)).toEqual(["Google"]);
    expect(f!.education).toEqual([{ institution: "Carnegie Mellon University", source: SRC }]);
    expect(g!.companies).toEqual([]);
    expect(g!.education).toHaveLength(1);
  });

  it("de-duplicates companies per founder, case-insensitively", () => {
    const out = cleanStartups([startup("A", "Pune", [founder("f", ["Google", "google", "Google. He"])])]);
    expect(names(out)[0]).toEqual(["Google"]);
  });

  it("removes startups outside India and expands state-code cities", () => {
    const out = cleanStartups([
      startup("Aravolta", "Indianapolis", [founder("f", [])]),
      startup("Kodo", "MH", [founder("g", [])]),
      startup("Zuddl", "TS", [founder("h", [])]),
      startup("Pune Co", "Pune", [founder("i", [])]),
    ]);
    expect(out.map((s) => [s.name, s.city])).toEqual([
      ["Kodo", "Maharashtra"],
      ["Zuddl", "Telangana"],
      ["Pune Co", "Pune"],
    ]);
  });

  it("is idempotent and does not mutate its input", () => {
    const input = [startup("SureBright", "MH", [founder("f", ["SureBright. Led Engineering", "CMU", "Meta. He"])])];
    const snapshot = JSON.stringify(input);
    const once = cleanStartups(input);
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(cleanStartups(once)).toEqual(once);
  });
});

describe("cleanStartups: leftovers from the bio parser", () => {
  it("moves a university listed as an employer into education", () => {
    const out = cleanStartups([startup("Optifye", "Pune", [founder("f", ["Duke", "Google"])])]);
    const f = out[0]!.founders[0]!;
    expect(f.companies.map((c) => c.name)).toEqual(["Google"]);
    expect(f.education.map((e) => e.institution)).toEqual(["Duke University"]);
  });

  it("drops job titles that were read as companies", () => {
    const out = cleanStartups([startup("Clueso", "Pune", [founder("f", ["CTO", "Adobe"])])]);
    expect(names(out)[0]).toEqual(["Adobe"]);
  });

  it("decodes HTML entities left in founder bios and startup copy", () => {
    const s = startup("A", "Pune", [{ ...founder("f", []), bio: "I&#x27;m Prajwal &amp; I build" }]);
    const out = cleanStartups([{ ...s, description: "We&#39;re hiring" }]);
    expect(out[0]!.founders[0]!.bio).toBe("I'm Prajwal & I build");
    expect(out[0]!.description).toBe("We're hiring");
  });
});
