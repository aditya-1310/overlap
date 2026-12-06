import { handleSend, type MailTransport, type OutgoingMail } from "./send";

const fakeTransport = () => {
  const sent: OutgoingMail[] = [];
  const t: MailTransport = { async send(m) { sent.push(m); } };
  return { t, sent };
};
const env = { OWNER_EMAIL: "me@gmail.com", FROM_EMAIL: "me@gmail.com" };
const good = { to: "priya@bolna.ai", subject: "iit bombay alum", body: "Hi Priya,\n\nShort note.\n\nThanks,\nAsha" };

describe("handleSend", () => {
  it("in safe mode (the default) delivers to the owner, never to the founder", async () => {
    const { t, sent } = fakeTransport();
    const res = await handleSend("POST", good, env, t);
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("me@gmail.com");
    expect(sent[0]!.subject).toBe("[test for priya@bolna.ai] iit bombay alum");
    // The public response never reveals the owner's full inbox address.
    expect(res.body).toMatchObject({ deliveredTo: "m*@gmail.com", intendedFor: "priya@bolna.ai", safeMode: true });
    expect(JSON.stringify(res.body)).not.toContain("me@gmail.com");
  });

  it("stays in safe mode for any SAFE_MODE value other than the exact string 'false'", async () => {
    for (const SAFE_MODE of ["0", "no", "FALSE ", "off", ""]) {
      const { t, sent } = fakeTransport();
      await handleSend("POST", good, { ...env, SAFE_MODE }, t);
      expect(sent[0]!.to).toBe("me@gmail.com");
    }
  });

  it("with safe mode off, still refuses recipients that are not on the allow-list", async () => {
    const { t, sent } = fakeTransport();
    const res = await handleSend("POST", good, { ...env, SAFE_MODE: "false", ALLOWED_RECIPIENTS: "me@gmail.com" }, t);
    expect(res.status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it("rejects anything but POST", async () => {
    const { t } = fakeTransport();
    expect((await handleSend("GET", good, env, t)).status).toBe(405);
  });

  it("refuses to send when the owner address is not configured", async () => {
    const { t, sent } = fakeTransport();
    const res = await handleSend("POST", good, { FROM_EMAIL: "x@y.z" }, t);
    expect(res.status).toBe(500);
    expect(sent).toHaveLength(0);
  });

  it.each([
    ["missing body", { ...good, body: undefined }],
    ["not an email", { ...good, to: "priya at bolna" }],
    ["two recipients", { ...good, to: "a@b.co, c@d.co" }],
    ["number subject", { ...good, subject: 42 }],
    ["empty subject", { ...good, subject: "   " }],
    ["null payload", null],
    ["string payload", "to=me"],
  ])("returns 400 for a bad request (%s)", async (_n, payload) => {
    const { t, sent } = fakeTransport();
    expect((await handleSend("POST", payload, env, t)).status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it("blocks header injection through the subject or recipient", async () => {
    const { t, sent } = fakeTransport();
    expect((await handleSend("POST", { ...good, subject: "hi\r\nBcc: victim@x.com" }, env, t)).status).toBe(400);
    expect((await handleSend("POST", { ...good, to: "a@b.co\nBcc: v@x.com" }, env, t)).status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it("rejects an oversized body", async () => {
    const { t } = fakeTransport();
    expect((await handleSend("POST", { ...good, body: "x".repeat(10_001) }, env, t)).status).toBe(413);
  });

  it("does not leak transport errors (which can contain credentials) to the client", async () => {
    const t: MailTransport = { async send() { throw new Error("535 auth failed for me@gmail.com pass=hunter2"); } };
    const res = await handleSend("POST", good, env, t);
    expect(res.status).toBe(502);
    expect(JSON.stringify(res.body)).not.toContain("hunter2");
  });

  it("sends plain text only", async () => {
    const { t, sent } = fakeTransport();
    await handleSend("POST", { ...good, body: "<b>hi</b>" }, env, t);
    expect(sent[0]).not.toHaveProperty("html");
    expect(sent[0]!.text).toBe("<b>hi</b>");
  });
});
