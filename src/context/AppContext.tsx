import { createContext, useContext } from "react";
import type { LlmClient } from "../lib/email/generate";
import type { ModelStatus } from "../lib/ai/webllm";
import type { Contact, Result, TrackerEvent } from "../lib/tracker/tracker";
import type { Profile, Startup } from "../lib/types";
import type { Draft } from "../lib/email/compose";
import type { StoredDraft } from "../lib/storage/db";

export type SendApiResponse =
  | { ok: true; deliveredTo: string; intendedFor: string; safeMode: boolean }
  | { ok: false; error: string; code?: string };

export type SendApi = (payload: { to: string; subject: string; body: string }) => Promise<SendApiResponse>;

export type MxApiResponse = {
  domain: string;
  hasMail: boolean;
  provider: string | null;
  primaryMx: string | null;
  candidates: string[];
};

export type MxApi = (domain: string, name: string) => Promise<MxApiResponse>;

export type LlmLoader = (onStatus: (s: ModelStatus) => void) => Promise<LlmClient>;

export interface AppState {
  loading: boolean;
  error: string | null;
  profile: Profile | null;
  startups: Startup[];
  contacts: Contact[];
  semanticScores: Map<string, number> | null;
  semanticBusy: boolean;
  saveProfile(p: Profile): Promise<void>;
  getDraft(founderId: string): Promise<StoredDraft | null>;
  saveDraft(founderId: string, draft: Draft): Promise<void>;
  recordEvent(founderId: string, event: TrackerEvent): Promise<Result>;
  runSemanticMatch(): Promise<void>;
  resetAll(): Promise<void>;
  sendApi: SendApi;
  mxApi: MxApi;
  loadLlm: LlmLoader;
}

export const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppContext.Provider");
  return ctx;
}
