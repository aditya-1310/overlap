import "fake-indexeddb/auto";
import { createStore } from "./db";
import { fact, makeProfile } from "../../test/fixtures";

describe("IndexedDB persistence store", () => {
  it("round-trips the user's profile and confirmed facts", async () => {
    const store = createStore(`test-db-${Math.random()}`);
    expect(await store.getProfile()).toBeNull();
    const p = makeProfile([fact("education", "IIT Bombay"), fact("skill", "TypeScript")]);
    await store.saveProfile(p);
    expect(await store.getProfile()).toEqual(p);
  });

  it("saves and retrieves per-founder email drafts independently", async () => {
    const store = createStore(`test-db-${Math.random()}`);
    await store.saveDraft("f1", { subject: "iit bombay alum", body: "Hi Priya," });
    await store.saveDraft("f2", { subject: "ex razorpay", body: "Hi Rahul," });
    expect(await store.getDraft("f1")).toMatchObject({ subject: "iit bombay alum", body: "Hi Priya," });
    expect(await store.getDraft("f2")).toMatchObject({ subject: "ex razorpay" });
    expect(await store.getDraft("unknown")).toBeNull();
  });

  it("applies tracker state transitions atomically and rejects invalid transitions without corrupting state", async () => {
    const store = createStore(`test-db-${Math.random()}`);
    const bad = await store.recordEvent("f1", { type: "replied", at: "2026-12-06T10:00:00.000Z" });
    expect(bad.ok).toBe(false);
    expect(await store.listContacts()).toEqual([]);

    const ok1 = await store.recordEvent("f1", { type: "sent", at: "2026-12-06T10:00:00.000Z" });
    expect(ok1.ok).toBe(true);
    const dup = await store.recordEvent("f1", { type: "sent", at: "2026-12-06T11:00:00.000Z" });
    expect(dup.ok).toBe(false);

    const contacts = await store.listContacts();
    expect(contacts).toHaveLength(1);
    expect(contacts[0]!.status).toBe("sent");
    expect(contacts[0]!.events).toHaveLength(1);
  });

  it("wipes profile, drafts and contacts on resetAll", async () => {
    const store = createStore(`test-db-${Math.random()}`);
    await store.saveProfile(makeProfile([]));
    await store.saveDraft("f1", { subject: "s", body: "b" });
    await store.recordEvent("f1", { type: "drafted", at: "2026-12-06T10:00:00.000Z" });
    await store.resetAll();
    expect(await store.getProfile()).toBeNull();
    expect(await store.getDraft("f1")).toBeNull();
    expect(await store.listContacts()).toEqual([]);
  });
});
