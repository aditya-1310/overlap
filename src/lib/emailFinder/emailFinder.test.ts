import { candidateEmails, providerOf, verifyFounderEmail, type ProbeResult, type VerifyDeps } from "./emailFinder";

describe("candidateEmails", () => {
  it("lists the common founder patterns, most likely first", () => {
    expect(candidateEmails("Prateek Sachan", "bolna.ai")).toEqual([
      "prateek@bolna.ai",
      "prateek.sachan@bolna.ai",
      "prateeksachan@bolna.ai",
      "psachan@bolna.ai",
      "prateeks@bolna.ai",
      "p.sachan@bolna.ai",
      "sachan@bolna.ai",
    ]);
  });

  it("drops initials and honorifics, and uses first and last real names", () => {
    expect(candidateEmails("Dr. K. Ramesh Babu", "x.in").slice(0, 2)).toEqual(["ramesh@x.in", "ramesh.babu@x.in"]);
  });

  it("strips accents and punctuation from names", () => {
    expect(candidateEmails("José D'Souza", "x.in")[1]).toBe("jose.dsouza@x.in");
  });

  it("handles a single-name founder", () => {
    expect(candidateEmails("Ankur", "x.in")).toEqual(["ankur@x.in"]);
  });

  it("falls back to initials when a founder lists only initials (e.g. 'S G')", () => {
    expect(candidateEmails("S G", "apollofirst.xyz")).toEqual([
      "sg@apollofirst.xyz",
      "s.g@apollofirst.xyz",
      "s@apollofirst.xyz",
    ]);
  });

  it("returns nothing for an empty name or a missing domain", () => {
    expect(candidateEmails("", "x.in")).toEqual([]);
    expect(candidateEmails("A B", "")).toEqual([]);
  });
});

describe("providerOf", () => {
  it("recognises the main mail providers from MX hosts", () => {
    expect(providerOf("aspmx.l.google.com")).toBe("Google Workspace");
    expect(providerOf("x-in.mail.protection.outlook.com")).toBe("Microsoft 365");
    expect(providerOf("mx.zoho.in")).toBe("Zoho");
    expect(providerOf("mail.example.net")).toBe("Other");
  });
});

const deps = (mx: string[] | Error, probe: (emails: string[]) => Record<string, ProbeResult> | Error): VerifyDeps => ({
  async resolveMx() {
    if (mx instanceof Error) throw mx;
    return mx.map((exchange, i) => ({ exchange, priority: i }));
  },
  async probe(_host, emails) {
    const r = probe(emails);
    if (r instanceof Error) throw r;
    return r;
  },
  randomLocalPart: () => "zz-not-a-person-91",
});

describe("verifyFounderEmail", () => {
  it("marks the first accepted pattern as verified on a normal domain", async () => {
    const d = deps(["aspmx.l.google.com"], (emails) =>
      Object.fromEntries(emails.map((e) => [e, e === "prateek.sachan@bolna.ai" ? "accept" : "reject"])),
    );
    const r = await verifyFounderEmail("Prateek Sachan", "bolna.ai", d);
    expect(r).toMatchObject({ best: "prateek.sachan@bolna.ai", status: "verified", provider: "Google Workspace" });
    expect(r.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it("calls a domain that accepts a random address catch-all, and the result risky", async () => {
    const d = deps(["mx.zoho.in"], (emails) => Object.fromEntries(emails.map((e) => [e, "accept"])));
    const r = await verifyFounderEmail("Prateek Sachan", "bolna.ai", d);
    expect(r.status).toBe("risky");
    expect(r.best).toBe("prateek@bolna.ai");
    expect(r.confidence).toBeLessThan(0.6);
  });

  it("says invalid when every pattern is rejected", async () => {
    const d = deps(["mx.example.net"], (emails) => Object.fromEntries(emails.map((e) => [e, "reject"])));
    expect(await verifyFounderEmail("Prateek Sachan", "bolna.ai", d)).toMatchObject({ status: "invalid", best: null });
  });

  it("says invalid when the domain has no mail server", async () => {
    expect(await verifyFounderEmail("A B", "nomail.in", deps([], () => ({})))).toMatchObject({ status: "invalid", best: null });
    const nx = await verifyFounderEmail("A B", "nomail.in", deps(new Error("ENOTFOUND"), () => ({})));
    expect(nx.status).toBe("invalid");
  });

  it("says unknown, with a low-confidence best guess, when the server will not answer", async () => {
    const d = deps(["aspmx.l.google.com"], () => new Error("ETIMEDOUT"));
    const r = await verifyFounderEmail("Prateek Sachan", "bolna.ai", d);
    expect(r).toMatchObject({ status: "unknown", best: "prateek@bolna.ai" });
    expect(r.confidence).toBeLessThan(0.3);
  });

  it("says unknown when the server greylists (temporary failures)", async () => {
    const d = deps(["mx.example.net"], (emails) => Object.fromEntries(emails.map((e) => [e, "unknown"])));
    expect((await verifyFounderEmail("Prateek Sachan", "bolna.ai", d)).status).toBe("unknown");
  });

  it("says unknown, never verified, when the random probe was inconclusive but a candidate was accepted", async () => {
    const d = deps(["mx.example.net"], (emails) =>
      Object.fromEntries(emails.map((e) => [e, e.startsWith("zz-") ? "unknown" : e === "prateek@bolna.ai" ? "accept" : "reject"])),
    );
    const r = await verifyFounderEmail("Prateek Sachan", "bolna.ai", d);
    expect(r.status).toBe("unknown");
    expect(r.confidence).toBeLessThan(0.3);
  });

  it("says unknown, not invalid, when the random probe was inconclusive and every candidate was rejected", async () => {
    const d = deps(["mx.example.net"], (emails) => Object.fromEntries(emails.map((e) => [e, e.startsWith("zz-") ? "unknown" : "reject"])));
    expect((await verifyFounderEmail("Prateek Sachan", "bolna.ai", d)).status).toBe("unknown");
  });

  it("says unknown, not invalid, when the random probe was rejected but some candidates were inconclusive", async () => {
    const d = deps(["mx.example.net"], (emails) =>
      Object.fromEntries(emails.map((e) => [e, e.startsWith("zz-") || e === "prateek@bolna.ai" ? (e.startsWith("zz-") ? "reject" : "unknown") : "reject"])),
    );
    expect((await verifyFounderEmail("Prateek Sachan", "bolna.ai", d)).status).toBe("unknown");
  });

  it("says invalid only when the random probe and every candidate were explicitly rejected", async () => {
    const d = deps(["mx.example.net"], (emails) => Object.fromEntries(emails.map((e) => [e, "reject"])));
    expect((await verifyFounderEmail("Prateek Sachan", "bolna.ai", d)).status).toBe("invalid");
  });
});
