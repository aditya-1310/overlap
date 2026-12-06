import { candidateEmails, providerOf } from "../lib/emailFinder/emailFinder.js";

export type MxResolver = (domain: string) => Promise<{ exchange: string; priority: number }[]>;

export interface MxResult {
  status: number;
  body: Record<string, unknown>;
}

const PUBLIC_DOMAIN = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*\.([a-z]{2,24})$/i;
const PRIVATE_TLD = /\.(local|internal|localhost|lan|home|arpa|test|invalid)$/i;

export async function handleMx(
  method: string,
  query: { domain?: unknown; name?: unknown },
  resolveMx: MxResolver,
): Promise<MxResult> {
  if (method !== "GET") return { status: 405, body: { error: "Use GET." } };
  const rawDomain = typeof query.domain === "string" ? query.domain.trim().toLowerCase() : "";
  if (!rawDomain || rawDomain.length > 253 || !PUBLIC_DOMAIN.test(rawDomain) || PRIVATE_TLD.test(rawDomain)) {
    return { status: 400, body: { error: "Provide a valid public domain name." } };
  }

  const name = typeof query.name === "string" ? query.name.trim().slice(0, 120) : "";
  const candidates = name ? candidateEmails(name, rawDomain) : [];

  let records: { exchange: string; priority: number }[] = [];
  try {
    records = await resolveMx(rawDomain);
  } catch {
    records = [];
  }

  if (!records.length) {
    return {
      status: 200,
      body: { domain: rawDomain, hasMail: false, provider: null, primaryMx: null, mx: [], candidates },
    };
  }

  const sorted = [...records].sort((a, b) => a.priority - b.priority);
  const primaryMx = sorted[0]!.exchange;
  return {
    status: 200,
    body: {
      domain: rawDomain,
      hasMail: true,
      provider: providerOf(primaryMx),
      primaryMx,
      mx: sorted.map((r) => r.exchange),
      candidates,
    },
  };
}
