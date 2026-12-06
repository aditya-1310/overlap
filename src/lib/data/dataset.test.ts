import { existsSync, readFileSync } from "node:fs";
import type { Startup } from "../types";

const DATASET_PATH = "src/data/startups.json";

describe("curated Indian startup dataset (src/data/startups.json)", () => {
  it("exists and parses as an array of at least 80 Indian startups (YC + non-YC)", () => {
    expect(existsSync(DATASET_PATH)).toBe(true);
    const db = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as Startup[];
    expect(db.length).toBeGreaterThanOrEqual(80);
    expect(db.filter((s) => s.batch !== null).length).toBeGreaterThanOrEqual(65);
    expect(db.filter((s) => s.batch === null).length).toBeGreaterThanOrEqual(10);
  });

  it("gives every startup a clean domain, rubric score in 0..100, and real public source URLs", () => {
    const db = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as Startup[];
    const ids = new Set<string>();
    for (const s of db) {
      expect(ids.has(s.id)).toBe(false);
      ids.add(s.id);
      expect(s.domain).toMatch(/^[a-z0-9.-]+\.[a-z]{2,}$/);
      expect(s.domain).not.toMatch(/^www\.|google\.com|apple\.com|linkedin\.com/);
      expect(s.rubric.total).toBeGreaterThanOrEqual(0);
      expect(s.rubric.total).toBeLessThanOrEqual(100);
      expect(s.sources.length).toBeGreaterThan(0);
      for (const u of s.sources) {
        expect(u).toMatch(/^https?:\/\//);
        expect(u).not.toContain("vertexaisearch.cloud.google.com");
      }
    }
  });

  it("includes 150+ founders with unique IDs, candidate emails, and sourced background facts", () => {
    const db = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as Startup[];
    const founders = db.flatMap((s) => s.founders);
    expect(founders.length).toBeGreaterThanOrEqual(150);
    const ids = new Set<string>();
    let withFacts = 0;
    for (const f of founders) {
      expect(ids.has(f.id)).toBe(false);
      ids.add(f.id);
      expect(f.name.trim().length).toBeGreaterThan(1);
      expect(f.email.candidates.length).toBeGreaterThan(0);
      if (f.education.length > 0 || f.companies.length > 0) withFacts++;
      for (const e of f.education) {
        expect(e.source).toMatch(/^https?:\/\//);
        expect(e.source).not.toContain("vertexaisearch.cloud.google.com");
        expect(e.source).not.toMatch(/linkedin\.com/i);
      }
      for (const c of f.companies) {
        expect(c.source).toMatch(/^https?:\/\//);
        expect(c.source).not.toContain("vertexaisearch.cloud.google.com");
        expect(c.source).not.toMatch(/linkedin\.com/i);
      }
    }
    expect(withFacts).toBeGreaterThanOrEqual(95);
  });

  it("includes live SMTP verification results on a real sample of at least 25 founders", () => {
    const db = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as Startup[];
    const checked = db.flatMap((s) => s.founders).filter((f) => f.email.status !== "unchecked");
    expect(checked.length).toBeGreaterThanOrEqual(25);
    for (const f of checked) {
      expect(["verified", "risky", "invalid", "unknown"]).toContain(f.email.status);
      expect(f.email.checkedAt).toBeTruthy();
    }
  });
});
