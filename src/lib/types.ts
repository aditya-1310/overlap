// Domain model shared by the app, the API and the data pipeline.

export type Source = string; // a public URL the fact was taken from

export interface EducationEntry {
  institution: string;
  degree?: string;
  field?: string;
  source: Source;
}

export interface CompanyEntry {
  name: string;
  title?: string;
  source: Source;
}

export type EmailStatus = "verified" | "risky" | "invalid" | "unknown" | "unchecked";

export interface FounderEmail {
  candidates: string[];
  best: string | null;
  status: EmailStatus;
  confidence: number; // 0..1
  provider?: string;
  checkedAt?: string;
}

export interface Founder {
  id: string;
  name: string;
  role: string;
  bio?: string;
  location?: string;
  education: EducationEntry[];
  companies: CompanyEntry[];
  links: { linkedin?: string; twitter?: string; github?: string; site?: string };
  sources: Source[];
  email: FounderEmail;
}

export type Stage = "early" | "growth" | "unknown";

export interface Rubric {
  stage: number;
  hiring: number;
  size: number;
  sector: number;
  recency: number;
  total: number;
}

export interface Startup {
  id: string;
  name: string;
  website: string;
  domain: string;
  oneLiner: string;
  description: string;
  industry: string;
  subindustry?: string;
  tags: string[];
  stage: Stage;
  city: string;
  teamSize: number | null;
  hiring: boolean | null;
  batch: string | null;
  rubric: Rubric;
  sources: Source[];
  founders: Founder[];
}

// ---- the user's side ----

export type FactKind = "education" | "company" | "skill" | "interest" | "location" | "role";

export interface Fact {
  id: string;
  kind: FactKind;
  value: string;
  evidence: string; // the CV line or answer this fact came from
  confirmed: boolean;
}

export interface Profile {
  name: string;
  email?: string;
  headline?: string;
  facts: Fact[];
  targetRoles: string[];
  sectors: string[];
  city?: string;
  ask?: string; // what the user wants from the founder
}
