import type { LlmClient } from "../email/generate";

// Open-source 1.5B instruction model (Apache-2.0) quantized for 4 GB VRAM WebGPU devices.
export const DEFAULT_WEBLLM_MODEL = "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";

export interface ModelStatus {
  state: "idle" | "loading" | "ready" | "unsupported" | "error";
  progress: number; // 0..1
  detail: string;
}

export function hasWebGpu(): boolean {
  return typeof navigator !== "undefined" && "gpu" in navigator;
}

let engineInstance: { chat: { completions: { create: (req: unknown) => Promise<{ choices?: { message?: { content?: string } }[] }> } } } | null = null;
let loadingPromise: Promise<typeof engineInstance> | null = null;

export async function loadWebLlmClient(
  onStatus?: (s: ModelStatus) => void,
  modelId = DEFAULT_WEBLLM_MODEL,
): Promise<LlmClient> {
  if (!hasWebGpu()) {
    onStatus?.({ state: "unsupported", progress: 0, detail: "WebGPU is not available in this browser; using the verified fact-only composer." });
    throw new Error("WebGPU is not available in this browser");
  }
  if (!engineInstance) {
    if (!loadingPromise) {
      loadingPromise = (async () => {
        onStatus?.({ state: "loading", progress: 0.02, detail: `Loading ${modelId} in WebGPU…` });
        const webllm = await import("@mlc-ai/web-llm");
        const engine = await webllm.CreateMLCEngine(modelId, {
          initProgressCallback: (report) => {
            onStatus?.({ state: "loading", progress: report.progress, detail: report.text });
          },
        });
        engineInstance = engine as unknown as typeof engineInstance;
        onStatus?.({ state: "ready", progress: 1, detail: `${modelId} ready on your GPU` });
        return engineInstance;
      })().catch((e) => {
        loadingPromise = null;
        onStatus?.({ state: "error", progress: 0, detail: (e as Error).message });
        throw e;
      });
    }
    await loadingPromise;
  }

  return {
    async complete(prompt: string): Promise<string> {
      if (!engineInstance) throw new Error("Model engine not loaded");
      const res = await engineInstance.chat.completions.create({
        messages: [
          { role: "system", content: "You write concise, factual plain-text cold emails and reply strictly in JSON." },
          { role: "user", content: prompt },
        ],
        temperature: 0.25,
        max_tokens: 280,
      });
      return res.choices?.[0]?.message?.content ?? "";
    },
  };
}
