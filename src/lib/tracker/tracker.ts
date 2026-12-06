// Outreach tracker as a pure state machine: (contact, event) -> new contact or an error.

export type Status = "drafted" | "sent" | "replied" | "meeting" | "closed" | "bounced";
export type EventType = "drafted" | "sent" | "followed-up" | "replied" | "meeting" | "closed" | "bounced" | "note";

export interface TrackerEvent {
  type: EventType;
  at: string; // ISO timestamp
  note?: string;
}

export interface Contact {
  founderId: string;
  status: Status;
  followUps: number;
  followUpAt?: string;
  events: TrackerEvent[];
}

export type Result = { ok: true; contact: Contact } | { ok: false; error: string };

const DAY = 86_400_000;
const FOLLOW_UP_GAPS = [3, 4]; // day 3 after sending, then day 7
const STATUSES: Status[] = ["drafted", "sent", "replied", "meeting", "closed", "bounced"];

const plusDays = (iso: string, n: number) => new Date(new Date(iso).getTime() + n * DAY).toISOString();
const hasSent = (c: Contact | undefined) => Boolean(c && c.status !== "drafted");

export function applyEvent(contact: Contact | undefined, founderId: string, e: TrackerEvent): Result {
  if (Number.isNaN(new Date(e.at).getTime())) return { ok: false, error: "Invalid date." };
  const c: Contact = contact
    ? { ...contact, events: [...contact.events] }
    : { founderId, status: "drafted", followUps: 0, events: [] };
  const done = (patch: Partial<Contact>): Result => ({ ok: true, contact: { ...c, ...patch, events: [...c.events, e] } });

  switch (e.type) {
    case "note":
      return done({});
    case "drafted":
      return hasSent(contact) ? { ok: false, error: "This contact has already been emailed." } : done({ status: "drafted" });
    case "sent":
      if (hasSent(contact)) return { ok: false, error: "Already sent. Log a follow-up instead." };
      return done({ status: "sent", followUps: 0, followUpAt: plusDays(e.at, FOLLOW_UP_GAPS[0]!) });
    case "followed-up": {
      if (c.status !== "sent") return { ok: false, error: "Follow-ups only apply to emails awaiting a reply." };
      const n = c.followUps + 1;
      const gap = FOLLOW_UP_GAPS[n];
      return done({ followUps: n, followUpAt: gap ? plusDays(e.at, gap) : undefined });
    }
    case "replied":
    case "meeting":
    case "closed":
    case "bounced":
      if (!hasSent(contact)) return { ok: false, error: "Mark the email as sent first." };
      return done({ status: e.type, followUpAt: undefined });
  }
}

export function dueFollowUps(contacts: Contact[], now: Date): Contact[] {
  return contacts.filter((c) => c.status === "sent" && c.followUpAt && new Date(c.followUpAt) <= now);
}

export function summarize(contacts: Contact[]): Record<Status, number> {
  const out = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
  for (const c of contacts) out[c.status]++;
  return out;
}
