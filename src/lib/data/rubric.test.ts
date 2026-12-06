import { scoreRubric, normalizeYcCompany, isIndiaLocation } from "./rubric";

const base = {
  id: 1,
  name: "Acme",
  slug: "acme",
  website: "https://www.acme.in/",
  all_locations: "Bengaluru, KA, India",
  long_description: "Long text",
  one_liner: "Payments for SMBs",
  team_size: 40,
  industry: "Fintech",
  subindustry: "Fintech -> Payments",
  tags: ["Payments", "AI"],
  isHiring: true,
  batch: "Winter 2022",
  status: "Active",
  stage: "Early",
  url: "https://www.ycombinator.com/companies/acme",
};

describe("scoreRubric (would I want to work there)", () => {
  it("gives an early, hiring, 40-person fintech from 2022 a high score", () => {
    // stage 25 + hiring 25 + size 20 + sector 18 + AI tag 5 + recency 10 = 103 -> capped at 100
    expect(scoreRubric(base).total).toBe(100);
  });

  it("scores a large, not-hiring growth company from 2014 low", () => {
    const r = scoreRubric({ ...base, stage: "Growth", isHiring: false, team_size: 900, batch: "Summer 2014", tags: [] });
    // stage 10 + hiring 0 + size 0 + sector 18 + recency 0 = 28
    expect(r.total).toBe(28);
  });

  it("treats a missing team size as unknown, not as zero people", () => {
    const r = scoreRubric({ ...base, team_size: null });
    expect(r.size).toBe(8);
  });

  it("does not crash on missing tags or batch", () => {
    const r = scoreRubric({ ...base, tags: undefined, batch: undefined });
    expect(r.recency).toBe(0);
    expect(r.total).toBeGreaterThan(0);
  });
});

describe("normalizeYcCompany", () => {
  it("extracts a bare domain and the Indian city", () => {
    const s = normalizeYcCompany(base);
    expect(s.domain).toBe("acme.in");
    expect(s.city).toBe("Bengaluru");
    expect(s.stage).toBe("early");
    expect(s.sources).toContain("https://www.ycombinator.com/companies/acme");
  });

  it("picks the Indian location when a company lists several", () => {
    const s = normalizeYcCompany({ ...base, all_locations: "San Francisco, CA, USA; Gurugram, HR, India" });
    expect(s.city).toBe("Gurugram");
  });

  it("does not treat an app-store or social link as the company's email domain", () => {
    expect(normalizeYcCompany({ ...base, website: "https://play.google.com/store/apps/details?id=x" }).domain).toBe("");
    expect(normalizeYcCompany({ ...base, website: "https://www.linkedin.com/company/x" }).domain).toBe("");
  });

  it("returns an empty domain for a missing website instead of throwing", () => {
    const s = normalizeYcCompany({ ...base, website: "" });
    expect(s.domain).toBe("");
  });
});

describe("isIndiaLocation", () => {
  it("matches India as a whole word", () => {
    expect(isIndiaLocation("Bengaluru, KA, India")).toBe(true);
    expect(isIndiaLocation("San Francisco, CA, USA; Mumbai, MH, India")).toBe(true);
    expect(isIndiaLocation("India")).toBe(true);
  });

  it("does not match Indianapolis or other substrings", () => {
    expect(isIndiaLocation("Indianapolis, IN, USA")).toBe(false);
    expect(isIndiaLocation("Indiana, USA")).toBe(false);
    expect(isIndiaLocation(undefined)).toBe(false);
  });

  it("does not pick an Indianapolis part as the Indian city", () => {
    const c = normalizeYcCompany({ ...base, all_locations: "Indianapolis, IN, USA; Pune, MH, India" });
    expect(c.city).toBe("Pune");
  });
});
