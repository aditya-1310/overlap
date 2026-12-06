import type { Rubric, Stage, Startup } from "../types";

// Shape of one company in the public yc-oss dataset (https://github.com/yc-oss/api).
export interface YcCompany {
  name: string;
  slug: string;
  website?: string;
  all_locations?: string;
  long_description?: string;
  one_liner?: string;
  team_size?: number | null;
  industry?: string;
  subindustry?: string;
  tags?: string[];
  isHiring?: boolean;
  batch?: string;
  status?: string;
  stage?: string;
  url?: string;
}

const SECTOR_POINTS: Record<string, number> = {
  B2B: 20,
  Fintech: 18,
  Consumer: 15,
  Education: 12,
  Healthcare: 12,
};

const BONUS_TAGS = /\b(ai|artificial intelligence|developer tools|machine learning|generative ai|saas)\b/i;

// "Would I want to work there", from the point of view of an early-career full-stack engineer.
export function scoreRubric(c: YcCompany): Rubric {
  const stage = c.stage === "Early" ? 25 : c.stage === "Growth" ? 10 : 5;
  const hiring = c.isHiring ? 25 : 0;
  const n = c.team_size;
  const size = n == null ? 8 : n < 10 ? 8 : n <= 100 ? 20 : n <= 300 ? 12 : 0;
  const tagBonus = (c.tags ?? []).some((t) => BONUS_TAGS.test(t)) ? 5 : 0;
  const sector = (SECTOR_POINTS[c.industry ?? ""] ?? 5) + tagBonus;
  const year = Number((c.batch ?? "").match(/\d{4}/)?.[0] ?? 0);
  const recency = year >= 2021 ? 10 : year >= 2018 ? 5 : 0;
  const total = Math.min(100, stage + hiring + size + sector + recency);
  return { stage, hiring, size, sector, recency, total };
}

// Hosts that can appear as a "website" but are never the company's own mail domain.
const NOT_COMPANY_HOSTS = /(^|\.)(google\.com|apple\.com|linkedin\.com|facebook\.com|instagram\.com|twitter\.com|x\.com|medium\.com|notion\.site|github\.io)$/;

export function domainOf(url: string | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url.includes("://") ? url : `https://${url}`);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    return NOT_COMPANY_HOSTS.test(host) ? "" : host;
  } catch {
    return "";
  }
}

// "India" as a whole word, so "Indianapolis" and "Indiana" never pass.
export function isIndiaLocation(locations: string | undefined): boolean {
  return /\bIndia\b/i.test(locations ?? "");
}

function indianCity(locations: string | undefined): string {
  const parts = (locations ?? "").split(";").map((s) => s.trim());
  const india = parts.find((p) => isIndiaLocation(p)) ?? parts[0] ?? "";
  return india.split(",")[0]?.trim() ?? "";
}

function stageOf(s: string | undefined): Stage {
  return s === "Early" ? "early" : s === "Growth" ? "growth" : "unknown";
}

export function normalizeYcCompany(c: YcCompany): Omit<Startup, "founders"> {
  return {
    id: c.slug,
    name: c.name,
    website: c.website ?? "",
    domain: domainOf(c.website),
    oneLiner: c.one_liner ?? "",
    description: c.long_description ?? "",
    industry: c.industry ?? "",
    subindustry: c.subindustry,
    tags: c.tags ?? [],
    stage: stageOf(c.stage),
    city: indianCity(c.all_locations),
    teamSize: c.team_size ?? null,
    hiring: c.isHiring ?? null,
    batch: c.batch ?? null,
    rubric: scoreRubric(c),
    sources: [c.url, c.website].filter((x): x is string => Boolean(x)),
  };
}
