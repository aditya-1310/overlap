import { validateDraft } from "./validate";

const allowed = {
  terms: ["Priya", "Bolna AI", "IIT Bombay", "Razorpay", "React", "Asha", "Bengaluru", "voice AI"],
};

const ok = `Hi Priya,

We both studied at IIT Bombay, and I have been following what Bolna AI is building in voice AI.

I work with React and spent a summer at Razorpay.

Would you be open to a short chat about engineering roles at Bolna AI?

Thanks,
Asha`;

const kinds = (body: string) => validateDraft(body, allowed).map((i) => i.kind);

describe("validateDraft", () => {
  it("passes a draft that only uses known facts", () => {
    expect(validateDraft(ok, allowed)).toEqual([]);
  });

  it("flags an invented company in the middle of a sentence", () => {
    const issues = validateDraft(ok.replace("spent a summer at Razorpay", "spent a summer at Google"), allowed);
    expect(issues).toContainEqual(expect.objectContaining({ kind: "unsupported-claim", token: "Google" }));
  });

  it("flags an invented company even when it starts a sentence", () => {
    const body = ok.replace("I work with React", "Swiggy taught me React");
    expect(validateDraft(body, allowed)).toContainEqual(expect.objectContaining({ kind: "unsupported-claim", token: "Swiggy" }));
  });

  it("flags an invented person's name", () => {
    const body = ok.replace("I work with React", "I met Rahul last week and I work with React");
    expect(validateDraft(body, allowed)).toContainEqual(expect.objectContaining({ kind: "unsupported-claim", token: "Rahul" }));
  });

  it("flags an invented number", () => {
    const body = ok.replace("I work with React", "I grew signups 40% with React");
    expect(validateDraft(body, allowed)).toContainEqual(expect.objectContaining({ kind: "unsupported-claim", token: "40%" }));
  });

  it("accepts known facts written in a different case", () => {
    expect(kinds(ok.replace("IIT Bombay", "iit bombay"))).toEqual([]);
  });

  it("flags stock AI phrases", () => {
    expect(kinds(ok.replace("Hi Priya,", "Hi Priya, I hope this email finds you well."))).toContain("ai-tell");
  });

  it("flags em dashes", () => {
    expect(kinds(ok.replace("IIT Bombay, and", "IIT Bombay \u2014 and"))).toContain("em-dash");
  });

  it("flags a draft over 120 words", () => {
    expect(kinds(`${ok}\n${"word ".repeat(120)}`)).toContain("too-long");
  });

  it("flags more than one question and a draft with no ask", () => {
    expect(kinds(ok.replace("in voice AI.", "in voice AI. Are you hiring?"))).toContain("multiple-asks");
    expect(kinds(ok.replace("?", "."))).toContain("no-ask");
  });

  it("flags an empty draft", () => {
    expect(kinds("   ")).toEqual(["empty"]);
  });
});

describe("validateDraft: whole-word matching", () => {
  it("flags an invented name even when it is part of an allowed word", () => {
    const body = ok.replace("I work with React", "My friend Ash said I should write, and I work with React");
    expect(validateDraft(body, allowed)).toContainEqual(expect.objectContaining({ kind: "unsupported-claim", token: "Ash" }));
  });

  it("flags an invented number even when its digits appear inside an allowed number", () => {
    const withYear = { terms: [...allowed.terms, "Class of 2026"] };
    const body = ok.replace("I work with React", "I shipped 20 apps with React");
    expect(validateDraft(body, withYear)).toContainEqual(expect.objectContaining({ kind: "unsupported-claim", token: "20" }));
  });

  it("still accepts an allowed multi-word name", () => {
    expect(validateDraft(ok, allowed)).toEqual([]);
  });
});
