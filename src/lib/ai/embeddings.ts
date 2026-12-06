import type { Profile, Startup } from "../types";

export function cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  if (denom === 0 || !Number.isFinite(denom)) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

export function profileQueryText(p: Profile): string {
  const confirmed = p.facts.filter((f) => f.confirmed);
  const skills = confirmed.filter((f) => f.kind === "skill").map((f) => f.value);
  const interests = confirmed.filter((f) => f.kind === "interest").map((f) => f.value);
  return [...p.targetRoles, ...p.sectors, ...skills, ...interests, p.headline ?? ""].filter(Boolean).join(", ");
}

export function startupDocText(s: Startup): string {
  const bios = s.founders.map((f) => `${f.role} ${f.bio ?? ""}`).join(" ");
  return [s.name, s.industry, s.subindustry ?? "", s.tags.join(" "), s.oneLiner, s.description, bios]
    .filter(Boolean)
    .join(". ");
}

let extractorPromise: Promise<(texts: string[]) => Promise<number[][]>> | null = null;

async function getBrowserEmbedder(): Promise<(texts: string[]) => Promise<number[][]>> {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.allowLocalModels = false;
      const pipe = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "q8" });
      return async (texts: string[]) => {
        const out: number[][] = [];
        for (const t of texts) {
          const res = await pipe(t, { pooling: "mean", normalize: true });
          out.push(Array.from(res.data as Float32Array));
        }
        return out;
      };
    })();
  }
  return extractorPromise;
}

const startupVecCache = new Map<string, number[]>();

export async function computeSemanticScores(
  profile: Profile,
  startups: Startup[],
  onProgress?: (done: number, total: number) => void,
): Promise<Map<string, number>> {
  const q = profileQueryText(profile);
  if (!q.trim()) return new Map();
  const embed = await getBrowserEmbedder();
  const [qVec] = await embed([q]);
  if (!qVec) return new Map();

  const scores = new Map<string, number>();
  let done = 0;
  for (const s of startups) {
    let sVec = startupVecCache.get(s.id);
    if (!sVec) {
      const [v] = await embed([startupDocText(s)]);
      if (v) {
        sVec = v;
        startupVecCache.set(s.id, v);
      }
    }
    if (sVec) scores.set(s.id, cosineSimilarity(qVec, sVec));
    done++;
    onProgress?.(done, startups.length);
  }
  return scores;
}
