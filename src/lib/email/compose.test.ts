import { allowedFor, composeDraft, receiptsFor } from "./compose";
import { validateDraft } from "./validate";
import { rankFounders, type Match } from "../match/rank";
import { IITB, fact, makeFounder, makeProfile, makeStartup } from "../../test/fixtures";
import type { Profile } from "../types";

const matchFor = (p: Profile, founderExtra = {}, startupExtra = {}): Match =>
  rankFounders(p, [makeStartup([makeFounder("Priya Shah", founderExtra)], startupExtra)])[0]!;

const scenarios: [string, Profile, object, object][] = [
  ["same college", makeProfile([fact("education", "IIT Bombay"), fact("skill", "React")]), { education: [IITB] }, {}],
  ["same company", makeProfile([fact("company", "Razorpay")]), { companies: [{ name: "Razorpay", source: "https://x.io/a" }] }, {}],
  ["sibling IIT", makeProfile([fact("education", "IIT Delhi")]), { education: [IITB] }, {}],
  ["sector only", makeProfile([], { sectors: ["voice AI"] }), {}, {}],
  ["nothing shared", makeProfile([]), {}, {}],
  ["apostrophe in name", makeProfile([fact("skill", "Python")]), { name: "Neil D'Souza" }, {}],
  ["one-liner with numbers", makeProfile([]), {}, { oneLiner: "Payroll for 10,000 SMBs in 3 states" }],
];

describe("composeDraft", () => {
  it.each(scenarios)("always passes the truth check (%s)", (_name, p, f, s) => {
    const m = matchFor(p, f, s);
    const d = composeDraft(p, m);
    expect(validateDraft(d.body, allowedFor(p, m))).toEqual([]);
  });

  it("greets the founder by first name and signs with the user's name", () => {
    const p = makeProfile([]);
    const d = composeDraft(p, matchFor(p));
    expect(d.body.startsWith("Hi Priya,")).toBe(true);
    expect(d.body.trim().endsWith("Asha Rao")).toBe(true);
  });

  it("opens with the strongest shared fact", () => {
    const p = makeProfile([fact("education", "IIT Bombay")]);
    const d = composeDraft(p, matchFor(p, { education: [IITB] }));
    expect(d.body.split("\n\n")[1]).toContain("IIT Bombay");
  });

  it("writes a short, plain, lowercase subject line", () => {
    for (const [, p, f, s] of scenarios) {
      const subject = composeDraft(p, matchFor(p, f, s)).subject;
      expect(subject).toBe(subject.toLowerCase());
      expect(subject.split(/\s+/).length).toBeGreaterThanOrEqual(2);
      expect(subject.split(/\s+/).length).toBeLessThanOrEqual(4);
      expect(subject).not.toMatch(/[!?:]/);
    }
  });

  it("never mentions a fact the user has not confirmed", () => {
    const p = makeProfile([fact("skill", "Rust", false), fact("skill", "React")]);
    expect(composeDraft(p, matchFor(p)).body).not.toContain("Rust");
  });
});

describe("receiptsFor", () => {
  it("ties the sentence about the shared college to its public source", () => {
    const p = makeProfile([fact("education", "IIT Bombay")]);
    const m = matchFor(p, { education: [IITB] });
    const lines = receiptsFor(composeDraft(p, m).body, p, m);
    const line = lines.find((l) => l.sentence.includes("IIT Bombay"));
    expect(line?.receipts).toContainEqual(expect.objectContaining({ source: IITB.source }));
  });

  it("ties a sentence about the user to the CV line it came from", () => {
    const p = makeProfile([fact("skill", "React")]);
    const m = matchFor(p);
    const line = receiptsFor("I build with React every day.", p, m)[0];
    expect(line?.receipts).toContainEqual(expect.objectContaining({ label: "Your CV", source: "line mentioning React" }));
  });

  it("marks an edited sentence with an invented claim as unsupported", () => {
    const p = makeProfile([]);
    const m = matchFor(p);
    const [line] = receiptsFor("I also spent two years at Google.", p, m);
    expect(line?.unsupported).toContain("Google");
  });
});

describe("receiptsFor: no false receipts", () => {
  it("does not cite the CV for short skills hidden inside other words", () => {
    const p = makeProfile([fact("skill", "Go"), fact("interest", "AI")]);
    const m = matchFor(p);
    const [line] = receiptsFor("It would be good to chat again sometime.", p, m);
    expect(line?.receipts).toEqual([]);
  });
});

describe("composeDraft: sector opener reads naturally", () => {
  it("lists shared sectors once, keeps acronyms, and stays grammatical", () => {
    const p = makeProfile([fact("interest", "AI"), fact("interest", "Fintech")], { sectors: ["AI", "Fintech"] });
    const m = matchFor(p, {}, { oneLiner: "AI-native payments for fintech teams", tags: ["AI", "Fintech"] });
    const opener = composeDraft(p, m).body.split("\n\n")[1]!;
    expect(opener).toContain("AI and fintech");
    expect(opener).not.toMatch(/\bai\b/);
    expect(opener).not.toMatch(/ai, fintech/i);
    expect(validateDraft(composeDraft(p, m).body, allowedFor(p, m))).toEqual([]);
  });
});
