import Dexie, { type Table } from "dexie";
import type { Profile } from "../types";
import type { Draft } from "../email/compose";
import { applyEvent, type Contact, type Result, type TrackerEvent } from "../tracker/tracker";

interface StoredProfile {
  key: "current";
  profile: Profile;
}

export interface StoredDraft {
  founderId: string;
  subject: string;
  body: string;
  updatedAt: string;
}

class OverlapDb extends Dexie {
  profiles!: Table<StoredProfile, "current">;
  drafts!: Table<StoredDraft, string>;
  contacts!: Table<Contact, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      profiles: "key",
      drafts: "founderId",
      contacts: "founderId, status, followUpAt",
    });
  }
}

export interface Store {
  getProfile(): Promise<Profile | null>;
  saveProfile(profile: Profile): Promise<void>;
  getDraft(founderId: string): Promise<StoredDraft | null>;
  saveDraft(founderId: string, draft: Draft): Promise<void>;
  listContacts(): Promise<Contact[]>;
  getContact(founderId: string): Promise<Contact | null>;
  recordEvent(founderId: string, event: TrackerEvent): Promise<Result>;
  resetAll(): Promise<void>;
}

export function createStore(dbName = "overlap-store-v1"): Store {
  const db = new OverlapDb(dbName);
  return {
    async getProfile() {
      const row = await db.profiles.get("current");
      return row?.profile ?? null;
    },
    async saveProfile(profile) {
      await db.profiles.put({ key: "current", profile });
    },
    async getDraft(founderId) {
      return (await db.drafts.get(founderId)) ?? null;
    },
    async saveDraft(founderId, draft) {
      await db.drafts.put({ founderId, subject: draft.subject, body: draft.body, updatedAt: new Date().toISOString() });
    },
    async listContacts() {
      return db.contacts.toArray();
    },
    async getContact(founderId) {
      return (await db.contacts.get(founderId)) ?? null;
    },
    async recordEvent(founderId, event) {
      return db.transaction("rw", db.contacts, async () => {
        const current = await db.contacts.get(founderId);
        const res = applyEvent(current, founderId, event);
        if (res.ok) await db.contacts.put(res.contact);
        return res;
      });
    },
    async resetAll() {
      await db.transaction("rw", db.profiles, db.drafts, db.contacts, async () => {
        await db.profiles.clear();
        await db.drafts.clear();
        await db.contacts.clear();
      });
    },
  };
}

export const defaultStore = createStore();
