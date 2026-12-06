import { applyEvent, dueFollowUps, summarize, type Contact } from "./tracker";

const t0 = new Date("2026-12-06T10:00:00Z");
const days = (n: number) => new Date(t0.getTime() + n * 86_400_000);

const run = (...steps: [string, Date][]): Contact => {
  let c: Contact | undefined;
  for (const [type, at] of steps) {
    const r = applyEvent(c, "f1", { type: type as never, at: at.toISOString() });
    if (!r.ok) throw new Error(r.error);
    c = r.contact;
  }
  return c!;
};

describe("tracker", () => {
  it("schedules the first follow-up three days after sending", () => {
    expect(run(["drafted", t0], ["sent", t0]).followUpAt).toBe(days(3).toISOString());
  });

  it("schedules the second follow-up at day seven, and none after that", () => {
    const c = run(["sent", t0], ["followed-up", days(3)]);
    expect(c.followUpAt).toBe(days(7).toISOString());
    expect(run(["sent", t0], ["followed-up", days(3)], ["followed-up", days(7)]).followUpAt).toBeUndefined();
  });

  it("stops follow-ups once the founder replies", () => {
    const c = run(["sent", t0], ["replied", days(1)]);
    expect(c.status).toBe("replied");
    expect(c.followUpAt).toBeUndefined();
  });

  it("refuses a reply before anything was sent", () => {
    const r = applyEvent(undefined, "f1", { type: "replied", at: t0.toISOString() });
    expect(r.ok).toBe(false);
  });

  it("refuses to mark the same email sent twice", () => {
    const c = run(["sent", t0]);
    expect(applyEvent(c, "f1", { type: "sent", at: days(1).toISOString() }).ok).toBe(false);
  });

  it("keeps the status when a note is added, and records the note", () => {
    const c = run(["sent", t0]);
    const r = applyEvent(c, "f1", { type: "note", at: days(1).toISOString(), note: "Asked to ping after Diwali" });
    expect(r.ok && r.contact.status).toBe("sent");
    expect(r.ok && r.contact.events.at(-1)?.note).toBe("Asked to ping after Diwali");
  });

  it("treats a bounce as final and clears the follow-up", () => {
    const c = run(["sent", t0], ["bounced", t0]);
    expect(c.status).toBe("bounced");
    expect(c.followUpAt).toBeUndefined();
  });

  it("does not mutate the contact it was given", () => {
    const c = run(["sent", t0]);
    const before = JSON.stringify(c);
    applyEvent(c, "f1", { type: "replied", at: days(1).toISOString() });
    expect(JSON.stringify(c)).toBe(before);
  });

  it("rejects an invalid timestamp", () => {
    expect(applyEvent(undefined, "f1", { type: "drafted", at: "yesterday" }).ok).toBe(false);
  });

  it("lists only contacts whose follow-up is due", () => {
    const due = run(["sent", t0]);
    const replied = run(["sent", t0], ["replied", days(1)]);
    const fresh = { ...run(["sent", days(2)]), founderId: "f3" };
    expect(dueFollowUps([due, replied, fresh], days(3)).map((c) => c.founderId)).toEqual(["f1"]);
  });

  it("counts contacts by status", () => {
    const a = run(["sent", t0]);
    const b = { ...run(["sent", t0], ["replied", days(1)]), founderId: "f2" };
    const c = { ...run(["drafted", t0]), founderId: "f3" };
    expect(summarize([a, b, c])).toEqual({ drafted: 1, sent: 1, replied: 1, meeting: 0, closed: 0, bounced: 0 });
  });
});
