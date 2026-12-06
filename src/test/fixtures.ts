import type { Fact, Founder, Profile, Startup } from "../lib/types";

export const fact = (kind: Fact["kind"], value: string, confirmed = true): Fact => ({
  id: `${kind}-${value}`,
  kind,
  value,
  evidence: `line mentioning ${value}`,
  confirmed,
});

export const makeProfile = (facts: Fact[], extra: Partial<Profile> = {}): Profile => ({
  name: "Asha Rao",
  facts,
  targetRoles: ["engineering"],
  sectors: [],
  ...extra,
});

export const makeFounder = (name: string, extra: Partial<Founder> = {}): Founder => ({
  id: `f-${name}`,
  name,
  role: "Co-founder & CTO",
  education: [],
  companies: [],
  links: {},
  sources: ["https://www.ycombinator.com/companies/bolna-ai"],
  email: { candidates: [], best: null, status: "unchecked", confidence: 0 },
  ...extra,
});

export const makeStartup = (founders: Founder[], extra: Partial<Startup> = {}): Startup => ({
  id: "bolna-ai",
  name: "Bolna AI",
  website: "https://bolna.ai",
  domain: "bolna.ai",
  oneLiner: "Voice AI agents for Indian businesses",
  description: "",
  industry: "B2B",
  tags: ["AI"],
  stage: "early",
  city: "Bengaluru",
  teamSize: 15,
  hiring: true,
  batch: "Fall 2024",
  rubric: { stage: 25, hiring: 25, size: 20, sector: 25, recency: 10, total: 100 },
  sources: ["https://www.ycombinator.com/companies/bolna-ai"],
  founders,
  ...extra,
});

export const IITB = { institution: "IIT Bombay", source: "https://www.ycombinator.com/companies/bolna-ai" };
