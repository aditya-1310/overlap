import sendHandler from "../../api/send";
import mxHandler from "../../api/mx";
import type { VercelRequest, VercelResponse } from "@vercel/node";

function mockRes() {
  let statusCode = 200;
  let jsonBody: unknown = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      jsonBody = payload;
      return res;
    },
  } as unknown as VercelResponse;
  return { res, getStatus: () => statusCode, getJson: () => jsonBody as Record<string, unknown> };
}

describe("Vercel serverless API handlers (rate limit, unconfigured SMTP, MX)", () => {
  const origEnv = { ...process.env };
  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("returns 503 SMTP_UNCONFIGURED cleanly when SMTP credentials are absent", async () => {
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    const { res, getStatus, getJson } = mockRes();
    const req = {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.10" },
      body: { to: "vivek@sarvam.ai", subject: "iit delhi alum", body: "Hi Vivek?" },
    } as unknown as VercelRequest;
    await sendHandler(req, res);
    expect(getStatus()).toBe(503);
    expect(getJson().code).toBe("SMTP_UNCONFIGURED");
  });

  it("enforces per-IP rate limiting (429 after 10 requests in 60 seconds)", async () => {
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    const ip = "198.51.100.77";
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const { res, getStatus } = mockRes();
      await sendHandler({ method: "POST", headers: { "x-forwarded-for": ip }, body: {} } as unknown as VercelRequest, res);
      statuses.push(getStatus());
    }
    expect(statuses.slice(0, 10).every((s) => s === 503)).toBe(true);
    expect(statuses[10]).toBe(429);
    expect(statuses[11]).toBe(429);
  });

  it("resolves live DNS MX records through /api/mx and rejects SSRF targets", async () => {
    const bad = mockRes();
    await mxHandler({ method: "GET", query: { domain: "127.0.0.1" } } as unknown as VercelRequest, bad.res);
    expect(bad.getStatus()).toBe(400);

    const good = mockRes();
    await mxHandler(
      { method: "GET", query: { domain: "sarvam.ai", name: "Vivek Raghavan" } } as unknown as VercelRequest,
      good.res,
    );
    expect(good.getStatus()).toBe(200);
    expect(good.getJson().domain).toBe("sarvam.ai");
    expect((good.getJson().candidates as string[])[0]).toBe("vivek@sarvam.ai");
  });
});
