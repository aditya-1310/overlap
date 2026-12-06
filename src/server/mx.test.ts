import { handleMx } from "./mx";

const okResolve = async () => [
  { exchange: "alt1.aspmx.l.google.com", priority: 5 },
  { exchange: "aspmx.l.google.com", priority: 1 },
];

describe("handleMx", () => {
  it("returns sorted MX records, detected mail provider, and candidate emails", async () => {
    const res = await handleMx("GET", { domain: "bolna.ai", name: "Prateek Sachan" }, okResolve);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      domain: "bolna.ai",
      hasMail: true,
      provider: "Google Workspace",
      primaryMx: "aspmx.l.google.com",
    });
    expect((res.body.candidates as string[])[0]).toBe("prateek@bolna.ai");
  });

  it("reports hasMail=false when DNS returns no MX records or ENOTFOUND", async () => {
    const empty = await handleMx("GET", { domain: "deadstartup.in", name: "A B" }, async () => []);
    expect(empty.status).toBe(200);
    expect(empty.body).toMatchObject({ hasMail: false, primaryMx: null });

    const err = await handleMx("GET", { domain: "deadstartup.in" }, async () => {
      throw new Error("queryMx ENOTFOUND");
    });
    expect(err.status).toBe(200);
    expect(err.body).toMatchObject({ hasMail: false, primaryMx: null });
  });

  it("rejects non-GET requests", async () => {
    expect((await handleMx("POST", { domain: "bolna.ai" }, okResolve)).status).toBe(405);
  });

  it.each([
    ["missing", {}],
    ["localhost", { domain: "localhost" }],
    ["ipv4", { domain: "127.0.0.1" }],
    ["internal", { domain: "corp.local" }],
    ["url instead of domain", { domain: "https://bolna.ai/path" }],
    ["command chars", { domain: "bolna.ai;rm -rf" }],
    ["overlong", { domain: `${"a".repeat(250)}.com` }],
  ])("rejects invalid or internal domains (%s)", async (_label, query) => {
    const res = await handleMx("GET", query, okResolve);
    expect(res.status).toBe(400);
  });
});
