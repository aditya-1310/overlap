import type { FounderEmail } from "../types";

export type ProbeResult = "accept" | "reject" | "unknown";

// The two network boundaries: DNS and an SMTP RCPT probe (no DATA, so nothing is ever sent).
export interface VerifyDeps {
  resolveMx(domain: string): Promise<{ exchange: string; priority: number }[]>;
  probe(host: string, emails: string[]): Promise<Record<string, ProbeResult>>;
  randomLocalPart(): string;
}

const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "prof", "shri", "smt"]);

function nameParts(fullName: string): { parts: string[]; initialsOnly: boolean } {
  const tokens = fullName
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/\./g, " ")
    .replace(/[^a-z\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((t) => t.length > 0 && !HONORIFICS.has(t));
  const multi = tokens.filter((t) => t.length > 1);
  return multi.length > 0 ? { parts: multi, initialsOnly: false } : { parts: tokens, initialsOnly: true };
}

// Patterns in rough order of how often founders at small Indian startups use them.
export function candidateEmails(fullName: string, domain: string): string[] {
  const d = domain.trim().toLowerCase();
  const { parts, initialsOnly } = nameParts(fullName);
  if (!d || parts.length === 0) return [];
  const f = parts[0]!;
  if (parts.length === 1) return [`${f}@${d}`];
  const l = parts[parts.length - 1]!;
  if (initialsOnly) {
    return [...new Set([`${f}${l}`, `${f}.${l}`, f])].map((x) => `${x}@${d}`);
  }
  const locals = [f, `${f}.${l}`, `${f}${l}`, `${f[0]}${l}`, `${f}${l[0]}`, `${f[0]}.${l}`, l];
  return [...new Set(locals)].map((x) => `${x}@${d}`);
}

export function providerOf(mxHost: string): string {
  const h = mxHost.toLowerCase();
  if (/google(mail)?\.com$/.test(h)) return "Google Workspace";
  if (/outlook\.com$/.test(h)) return "Microsoft 365";
  if (/zoho\./.test(h)) return "Zoho";
  return "Other";
}

export async function verifyFounderEmail(fullName: string, domain: string, deps: VerifyDeps): Promise<FounderEmail> {
  const candidates = candidateEmails(fullName, domain);
  const base = { candidates, checkedAt: new Date().toISOString() };
  if (!candidates.length) return { ...base, best: null, status: "invalid", confidence: 0 };

  let mx: { exchange: string; priority: number }[];
  try {
    mx = await deps.resolveMx(domain);
  } catch {
    mx = [];
  }
  if (!mx.length) return { ...base, best: null, status: "invalid", confidence: 0 };
  const host = [...mx].sort((a, b) => a.priority - b.priority)[0]!.exchange;
  const provider = providerOf(host);

  const random = `${deps.randomLocalPart()}@${domain}`;
  let results: Record<string, ProbeResult>;
  try {
    results = await deps.probe(host, [random, ...candidates]);
  } catch {
    return { ...base, provider, best: candidates[0]!, status: "unknown", confidence: 0.15 };
  }

  if (results[random] === "accept") return { ...base, provider, best: candidates[0]!, status: "risky", confidence: 0.4 };
  // Without an explicit "no" for a random address we cannot tell a real answer from a blocked probe.
  if (results[random] !== "reject") return { ...base, provider, best: candidates[0]!, status: "unknown", confidence: 0.15 };
  const hit = candidates.find((c) => results[c] === "accept");
  if (hit) {
    const strict = provider === "Google Workspace" || provider === "Microsoft 365";
    return { ...base, provider, best: hit, status: "verified", confidence: strict ? 0.95 : 0.9 };
  }
  if (candidates.every((c) => results[c] === "reject")) return { ...base, provider, best: null, status: "invalid", confidence: 0 };
  return { ...base, provider, best: candidates[0]!, status: "unknown", confidence: 0.2 };
}
