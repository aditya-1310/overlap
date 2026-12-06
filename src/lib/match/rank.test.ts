import { bestPerStartup, rankFounders } from "./rank";
import type { Fact, Founder, Profile, Startup } from "../types";

const fact = (kind: Fact["kind"], value: string, confirmed = true): Fact => ({
  id: `${kind}-${value}`,
  kind,
  value,
  evidence: value,
  confirmed,
});

const profile = (facts: Fact[], extra: Partial<Profile> = {}): Profile => ({
  name: "Asha",
  facts,
  targetRoles: ["engineering"],
  sectors: [],
  ...extra,
});

let n = 0;
const founder = (name: string, extra: Partial<Founder> = {}): Founder => ({
  id: `f${++n}`,
  name,
  role: "Co-founder",
  education: [],
  companies: [],
  links: {},
  sources: ["https://example.com/src"],
  email: { candidates: [], best: null, status: "unchecked", confidence: 0 },
  ...extra,
});

const startup = (name: string, founders: Founder[], extra: Partial<Startup> = {}): Startup => ({
  id: name.toLowerCase(),
  name,
  website: `https://${name.toLowerCase()}.in`,
  domain: `${name.toLowerCase()}.in`,
  oneLiner: "",
  description: "",
  industry: "B2B",
  tags: [],
  stage: "early",
  city: "Pune",
  teamSize: 20,
  hiring: null,
  batch: null,
  rubric: { stage: 0, hiring: 0, size: 0, sector: 0, recency: 0, total: 0 },
  sources: [],
  founders,
  ...extra,
});

const iitb = { institution: "IIT Bombay", source: "https://yc.example/a" };

describe("rankFounders", () => {
  it("ranks a founder from your own college above one with nothing in common, and says why", () => {
    const db = [
      startup("Alpha", [founder("No Overlap")]),
      startup("Beta", [founder("Same College", { education: [iitb] })]),
    ];
    const [top] = rankFounders(profile([fact("education", "IIT Bombay")]), db);
    expect(top?.founder.name).toBe("Same College");
    expect(top?.reasons[0]).toMatch(/IIT Bombay/);
  });

  it("ignores facts the user has not confirmed", () => {
    const db = [startup("Beta", [founder("Same College", { education: [iitb] })])];
    const [m] = rankFounders(profile([fact("education", "IIT Bombay", false)]), db);
    expect(m?.overlaps.some((o) => o.kind === "education")).toBe(false);
  });

  it("gives partial credit to two different IITs and names both", () => {
    const db = [startup("Beta", [founder("Other IIT", { education: [iitb] })])];
    const [m] = rankFounders(profile([fact("education", "IIT Delhi")]), db);
    const o = m?.overlaps.find((x) => x.kind === "education-family");
    expect(o?.text).toBe("Both IIT alumni (you: IIT Delhi, them: IIT Bombay)");
  });

  it("finds a shared past company regardless of letter case", () => {
    const db = [startup("Beta", [founder("Ex Razorpay", { companies: [{ name: "Razorpay", source: "s" }] })])];
    const [m] = rankFounders(profile([fact("company", "razorpay")]), db);
    expect(m?.reasons.join(" ")).toMatch(/Razorpay/);
  });

  it("treats Bangalore and Bengaluru as the same city", () => {
    const db = [startup("Beta", [founder("Local")], { city: "Bengaluru" })];
    const [m] = rankFounders(profile([], { city: "Bangalore" }), db);
    expect(m?.overlaps.some((o) => o.kind === "location")).toBe(true);
  });

  it("matches the user's sector to the startup industry without embeddings", () => {
    const db = [startup("Pay", [founder("P")], { industry: "Fintech", oneLiner: "Payments for SMBs" })];
    const [m] = rankFounders(profile([], { sectors: ["fintech"] }), db);
    expect(m?.reasons.join(" ").toLowerCase()).toContain("fintech");
  });

  it("uses semantic scores when they are supplied", () => {
    const db = [startup("Low", [founder("L")]), startup("High", [founder("H")])];
    const sem = new Map([["low", 0.1], ["high", 0.9]]);
    expect(rankFounders(profile([]), db, { semantic: sem })[0]?.startup.name).toBe("High");
  });

  it("prefers the CTO for someone who wants an engineering role", () => {
    const db = [startup("Beta", [founder("Ceo", { role: "CEO" }), founder("Cto", { role: "Co-founder & CTO" })])];
    expect(rankFounders(profile([]), db)[0]?.founder.name).toBe("Cto");
  });

  it("keeps scores between 0 and 100 and never shows more than 3 reasons", () => {
    const f = founder("Everything", { education: [iitb], companies: [{ name: "Razorpay", source: "s" }] });
    const db = [startup("Beta", [f], { city: "Pune", hiring: true, industry: "Fintech" })];
    const p = profile([fact("education", "IIT Bombay"), fact("company", "Razorpay")], { city: "Pune", sectors: ["fintech"] });
    const [m] = rankFounders(p, db, { semantic: new Map([["beta", 5]]) });
    expect(m!.score).toBeLessThanOrEqual(100);
    expect(m!.score).toBeGreaterThanOrEqual(0);
    expect(m!.reasons.length).toBeLessThanOrEqual(3);
  });

  it("works for an empty profile and an empty database", () => {
    expect(rankFounders(profile([]), [])).toEqual([]);
    expect(rankFounders(profile([]), [startup("NoFounders", [])])).toEqual([]);
  });

  it("orders ties alphabetically so the list does not jump around", () => {
    const db = [startup("Zeta", [founder("Zed")]), startup("Acme", [founder("Abe")])];
    expect(rankFounders(profile([]), db).map((m) => m.founder.name)).toEqual(["Abe", "Zed"]);
  });

  it("carries the public source of each founder-side fact, for the email receipts", () => {
    const db = [startup("Beta", [founder("Same College", { education: [iitb] })])];
    const [m] = rankFounders(profile([fact("education", "IIT Bombay")]), db);
    expect(m?.overlaps[0]?.source).toBe("https://yc.example/a");
  });
});

describe("rankFounders: sector matching and calibration", () => {
  it("matches a sector only as a whole word", () => {
    const db = [startup("Evently", [founder("E")], { oneLiner: "Event analytics for every team" })];
    const [m] = rankFounders(profile([], { sectors: ["EV"] }), db);
    expect(m?.overlaps.some((o) => o.kind === "sector")).toBe(false);
  });

  it("names each shared sector once and keeps acronyms readable", () => {
    const db = [startup("Composio", [founder("K")], { tags: ["AI", "Developer Tools"] })];
    const p = profile([fact("interest", "AI"), fact("interest", "Developer Tools")], { sectors: ["AI", "Developer Tools"] });
    const reason = rankFounders(p, db)[0]!.reasons.find((r) => r.includes("which you listed"))!;
    expect(reason).toBe("Composio works in AI and developer tools, which you listed");
  });

  it("never lowers an explicit sector hit when semantic scores are added", () => {
    const db = [startup("Pay", [founder("P")], { industry: "Fintech" }), startup("Other", [founder("O")])];
    const p = profile([], { sectors: ["fintech"] });
    const keyword = rankFounders(p, db).find((m) => m.startup.name === "Pay")!.components.S;
    const sem = new Map([["pay", 0.31], ["other", 0.42]]);
    const withSem = rankFounders(p, db, { semantic: sem }).find((m) => m.startup.name === "Pay")!.components.S;
    expect(withSem).toBeGreaterThanOrEqual(keyword);
  });

  it("spreads raw embedding similarities across the 0..1 range", () => {
    const db = [startup("Low", [founder("L")]), startup("Mid", [founder("M")]), startup("High", [founder("H")])];
    const sem = new Map([["low", 0.2], ["mid", 0.3], ["high", 0.4]]);
    const S = Object.fromEntries(rankFounders(profile([]), db, { semantic: sem }).map((m) => [m.startup.name, m.components.S]));
    expect(S.High).toBeCloseTo(1);
    expect(S.Low).toBeCloseTo(0);
    expect(S.Mid).toBeCloseTo(0.5);
  });

  it("gives no semantic credit or reason when every startup is a weak match", () => {
    const db = [startup("Low", [founder("L")]), startup("Top", [founder("T")])];
    const sem = new Map([["low", 0.05], ["top", 0.18]]);
    const top = rankFounders(profile([]), db, { semantic: sem }).find((m) => m.startup.name === "Top")!;
    expect(top.components.S).toBe(0);
    expect(top.reasons.some((r) => r.includes("close to what you said"))).toBe(false);
  });
});

describe("bestPerStartup", () => {
  it("keeps only the top-ranked founder of each startup, in rank order", () => {
    const db = [
      startup("Beta", [founder("Ceo", { role: "CEO" }), founder("Cto", { role: "Co-founder & CTO" })]),
      startup("Acme", [founder("Abe")]),
    ];
    const best = bestPerStartup(rankFounders(profile([]), db));
    expect(best.map((m) => m.founder.name)).toEqual(["Cto", "Abe"]);
  });
});
