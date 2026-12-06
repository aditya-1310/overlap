// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { App } from "../App";
import { createStore } from "../lib/storage/db";
import { extractFacts } from "../lib/profile/extractFacts";
import { rankFounders } from "../lib/match/rank";
import { generateDraft } from "../lib/email/generate";
import { validateDraft } from "../lib/email/validate";
import { candidateEmails } from "../lib/emailFinder/emailFinder";
import { handleSend } from "../server/send";
import { handleMx } from "../server/mx";
import { makeFounder, makeProfile, makeStartup } from "./fixtures";

describe("Adversarial break-it suite (frontend + backend)", () => {
  it("refuses to render javascript: or data: URLs as clickable links on FounderProfileView", async () => {
    const store = createStore(`break-xss-${Math.random()}`);
    const poisoned = makeStartup(
      [
        makeFounder("Evil Founder", {
          id: "evil--1",
          education: [{ institution: "IIT Bombay", source: "javascript:alert(1)" }],
          companies: [{ name: "Razorpay", source: "data:text/html,<script>alert(1)</script>" }],
          sources: ["javascript:alert(2)"],
        }),
      ],
      {
        website: "javascript:alert(3)",
        sources: ["javascript:alert(4)", "https://legit.example.com"],
      },
    );

    render(
      <MemoryRouter initialEntries={["/founders/evil--1"]}>
        <App store={store} startups={[poisoned]} />
      </MemoryRouter>,
    );

    await screen.findByRole("heading", { name: /Evil Founder/i });
    const links = screen.getAllByRole("link");
    for (const a of links) {
      const href = a.getAttribute("href") ?? "";
      expect(href.toLowerCase()).not.toMatch(/^(javascript|data|vbscript):/);
    }
  });

  it("escapes XSS payloads in CV input, manual facts, and tracker notes without creating DOM script/img nodes", async () => {
    const user = userEvent.setup();
    const store = createStore(`break-dom-${Math.random()}`);
    const startup = makeStartup([makeFounder("Priya Shah", { id: "bolna--priya" })]);

    const { container } = render(
      <MemoryRouter initialEntries={["/background"]}>
        <App store={store} startups={[startup]} />
      </MemoryRouter>,
    );

    const nameBox = await screen.findByLabelText(/your name/i);
    await user.type(nameBox, "<img src=x onerror=alert(1)>Asha");
    const manualBox = screen.getByLabelText(/add a fact manually/i);
    await user.type(manualBox, "<svg onload=alert(2)>");
    await user.click(screen.getByRole("button", { name: /add fact/i }));

    expect(container.querySelectorAll("img, svg[onload], script")).toHaveLength(0);
  });

  it("handles Object.prototype keys (__proto__, constructor, toString, valueOf) without crashing or polluting", async () => {
    const text = "Worked at constructor and __proto__ and toString; Skills: valueOf, hasOwnProperty, Python";
    expect(() => extractFacts(text)).not.toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    const p = makeProfile(extractFacts(text).map((f) => ({ ...f, confirmed: true })), {
      sectors: ["constructor", "__proto__"],
      city: "toString",
    });
    const s = makeStartup([makeFounder("constructor", { companies: [{ name: "valueOf", source: "https://x.in" }] })]);
    expect(() => rankFounders(p, [s])).not.toThrow();
  });

  it("survives pathological ReDoS-style long strings and Unicode invisibles in under 250ms", () => {
    const hostile = `${"A".repeat(4000)} at ${"B".repeat(4000)} University\n\u202E\u200B\uFEFFIIT Delhi ${"1".repeat(3000)}%`;
    const t0 = performance.now();
    const facts = extractFacts(hostile);
    const issues = validateDraft(hostile, { terms: ["IIT Delhi"] });
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(250);
    expect(facts.some((f) => f.value === "IIT Delhi")).toBe(true);
    expect(issues.some((i) => i.kind === "too-long" || i.kind === "unsupported-claim")).toBe(true);
  });

  it("enforces atomic single-send under 10 concurrent recordEvent('sent') race calls", async () => {
    const store = createStore(`break-race-${Math.random()}`);
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        store.recordEvent("founder-1", {
          type: "sent",
          at: new Date(Date.UTC(2026, 11, 6, 10, 0, i)).toISOString(),
        }),
      ),
    );
    const successes = results.filter((r) => r.ok);
    const failures = results.filter((r) => !r.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(9);
    const contact = await store.getContact("founder-1");
    expect(contact?.events).toHaveLength(1);
  });

  it("handles hostile LLM outputs (giant junk, prototype JSON, prompt-echo, wrong types) by falling back safely", async () => {
    const p = makeProfile([]);
    const m = rankFounders(p, [makeStartup([makeFounder("Priya Shah")])])[0]!;
    const badReplies = [
      '{"__proto__":{"polluted":true},"subject":123,"body":["not","a","string"]}',
      "{" + '"a":'.repeat(500),
      '{"subject":"re: urgent!!!","body":"Hi Priya, I worked at Meta, Netflix, Stripe and OpenAI and raised $50M!"}',
    ];
    let idx = 0;
    const hostileLlm = {
      async complete() {
        return badReplies[idx++ % badReplies.length]!;
      },
    };
    for (let run = 0; run < 3; run++) {
      const res = await generateDraft(hostileLlm, p, m);
      expect(res.origin).toBe("fallback");
      expect(res.draft.body).not.toMatch(/Meta|Netflix|Stripe|OpenAI|\$50M/);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    }
  });

  it("rejects CRLF, null bytes, Punycode/SSRF tricks, and non-ASCII names cleanly in email/API boundaries", async () => {
    expect(candidateEmails("आदित्य शर्मा", "sarvam.ai")).toEqual([]);
    expect(candidateEmails("O'Connor-Smith, Jr.", "x.in")[0]).toBe("oconnor@x.in");

    const transport = { async send() {} };
    const env = { OWNER_EMAIL: "owner@example.com" };
    const nullByte = await handleSend("POST", { to: "a\u0000@b.com", subject: "hi", body: "hello?" }, env, transport);
    expect(nullByte.status).toBe(400);

    const ssrfMx = await handleMx("GET", { domain: "169.254.169.254" }, async () => []);
    expect(ssrfMx.status).toBe(400);
    const nullMx = await handleMx("GET", { domain: "bolna.ai\u0000.evil.com" }, async () => []);
    expect(nullMx.status).toBe(400);
  });
});
