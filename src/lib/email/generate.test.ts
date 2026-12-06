import { generateDraft, buildPrompt, type LlmClient } from "./generate";
import { allowedFor } from "./compose";
import { validateDraft } from "./validate";
import { rankFounders } from "../match/rank";
import { IITB, fact, makeFounder, makeProfile, makeStartup } from "../../test/fixtures";

const p = makeProfile([fact("education", "IIT Bombay"), fact("skill", "React"), fact("skill", "Rust", false)]);
const m = rankFounders(p, [makeStartup([makeFounder("Priya Shah", { education: [IITB] })])])[0]!;

const goodBody = `Hi Priya,

We both studied at IIT Bombay, and Bolna AI's voice AI work is what I want to build.

I build with React.

Would you be open to a short chat about engineering roles at Bolna AI?

Thanks,
Asha Rao`;
const json = (body: string, subject = "iit bombay alum") => JSON.stringify({ subject, body });
const hallucinated = goodBody.replace("I build with React.", "I led growth at Google and grew revenue 300%.");

// A scripted stand-in for the in-browser model: returns the given replies in order.
const scripted = (...replies: (string | Error)[]): LlmClient => {
  let i = 0;
  return {
    async complete() {
      const r = replies[Math.min(i++, replies.length - 1)]!;
      if (r instanceof Error) throw r;
      return r;
    },
  };
};

describe("generateDraft", () => {
  it("uses the model's draft when it passes the truth check", async () => {
    const out = await generateDraft(scripted(json(goodBody)), p, m);
    expect(out.origin).toBe("model");
    expect(out.draft.body).toBe(goodBody);
  });

  it("falls back to the fact-only draft when the model keeps inventing claims", async () => {
    const out = await generateDraft(scripted(json(hallucinated)), p, m);
    expect(out.origin).toBe("fallback");
    expect(out.draft.body).not.toContain("Google");
    expect(validateDraft(out.draft.body, allowedFor(p, m))).toEqual([]);
  });

  it("recovers when the first reply is not JSON and the retry is good", async () => {
    const out = await generateDraft(scripted("Sure! Here is your email:", json(goodBody)), p, m);
    expect(out.origin).toBe("model");
  });

  it("accepts JSON wrapped in a markdown code fence", async () => {
    const out = await generateDraft(scripted("```json\n" + json(goodBody) + "\n```"), p, m);
    expect(out.origin).toBe("model");
  });

  it("falls back when the model is unavailable (no WebGPU)", async () => {
    const out = await generateDraft(scripted(new Error("WebGPU not supported")), p, m);
    expect(out.origin).toBe("fallback");
    expect(out.note).toMatch(/WebGPU not supported/);
  });

  it("forces the subject to a short lowercase line even if the model shouts", async () => {
    const out = await generateDraft(scripted(json(goodBody, "AMAZING Opportunity!!! Let's Connect: Now")), p, m);
    expect(out.draft.subject).toBe(out.draft.subject.toLowerCase());
    expect(out.draft.subject.split(" ").length).toBeLessThanOrEqual(4);
    expect(out.draft.subject).not.toMatch(/[!:]/);
  });
});

describe("buildPrompt", () => {
  it("sends the model the shared facts but never an unconfirmed one", () => {
    const prompt = buildPrompt(p, m);
    expect(prompt).toContain("IIT Bombay");
    expect(prompt).toContain("React");
    expect(prompt).not.toContain("Rust");
  });
});
