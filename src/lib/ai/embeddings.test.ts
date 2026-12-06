import { cosineSimilarity, profileQueryText } from "./embeddings";
import { fact, makeProfile } from "../../test/fixtures";

describe("cosineSimilarity", () => {
  it("returns 1 for identical vectors and 0 for orthogonal vectors", () => {
    expect(cosineSimilarity([3, 4], [6, 8])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
  });

  it("returns 0 instead of NaN for zero vectors, mismatched lengths, or non-finite values", () => {
    expect(cosineSimilarity([0, 0], [1, 2])).toBe(0);
    expect(cosineSimilarity([1, 2, 3], [1, 2])).toBe(0);
    expect(cosineSimilarity([], [])).toBe(0);
    expect(cosineSimilarity([Number.NaN, 1], [1, 1])).toBe(0);
  });

  it("clamps negative cosine similarity to 0 for match scoring", () => {
    expect(cosineSimilarity([1, 0], [-1, 0])).toBe(0);
  });
});

describe("profileQueryText", () => {
  it("includes confirmed skills/interests/roles/sectors and excludes unconfirmed facts", () => {
    const p = makeProfile(
      [fact("skill", "TypeScript", true), fact("skill", "Solidity", false), fact("interest", "developer tools", true)],
      { sectors: ["AI", "Fintech"], targetRoles: ["full-stack engineer"] },
    );
    const q = profileQueryText(p);
    expect(q).toContain("TypeScript");
    expect(q).toContain("developer tools");
    expect(q).toContain("Fintech");
    expect(q).not.toContain("Solidity");
  });
});
