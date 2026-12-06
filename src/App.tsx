import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import curatedStartups from "./data/startups.json";
import {
  AppContext,
  type LlmLoader,
  type MxApi,
  type SendApi,
} from "./context/AppContext";
import { computeSemanticScores } from "./lib/ai/embeddings";
import { loadWebLlmClient } from "./lib/ai/webllm";
import { defaultStore, type Store } from "./lib/storage/db";
import type { Contact, TrackerEvent } from "./lib/tracker/tracker";
import type { Profile, Startup } from "./lib/types";
import { BackgroundView } from "./views/BackgroundView";
import { DraftReviewView } from "./views/DraftReviewView";
import { FounderProfileView } from "./views/FounderProfileView";
import { MatchesView } from "./views/MatchesView";
import { TrackerView } from "./views/TrackerView";

const defaultSendApi: SendApi = async (payload) => {
  const res = await fetch("/api/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    return {
      ok: false,
      error: typeof data.error === "string" ? data.error : `Send failed (${res.status})`,
      code: typeof data.code === "string" ? data.code : undefined,
    };
  }
  return {
    ok: true,
    deliveredTo: String(data.deliveredTo ?? ""),
    intendedFor: String(data.intendedFor ?? payload.to),
    safeMode: Boolean(data.safeMode ?? true),
  };
};

const defaultMxApi: MxApi = async (domain, name) => {
  const res = await fetch(`/api/mx?domain=${encodeURIComponent(domain)}&name=${encodeURIComponent(name)}`);
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : `MX lookup failed (${res.status})`);
  return {
    domain: String(data.domain ?? domain),
    hasMail: Boolean(data.hasMail),
    provider: typeof data.provider === "string" ? data.provider : null,
    primaryMx: typeof data.primaryMx === "string" ? data.primaryMx : null,
    candidates: Array.isArray(data.candidates) ? (data.candidates as string[]) : [],
  };
};

// Each screen opens at its top, not at the previous screen's scroll position.
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (typeof window.scrollTo === "function") window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export interface AppProps {
  store?: Store;
  startups?: Startup[];
  sendApi?: SendApi;
  mxApi?: MxApi;
  loadLlm?: LlmLoader;
}

export function App({
  store = defaultStore,
  startups = curatedStartups as Startup[],
  sendApi = defaultSendApi,
  mxApi = defaultMxApi,
  loadLlm = (onStatus) => loadWebLlmClient(onStatus),
}: AppProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [semanticScores, setSemanticScores] = useState<Map<string, number> | null>(null);
  const [semanticBusy, setSemanticBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [p, c] = await Promise.all([store.getProfile(), store.listContacts()]);
        if (cancelled) return;
        setProfile(p);
        setContacts(c);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store]);

  const saveProfile = useCallback(
    async (p: Profile) => {
      await store.saveProfile(p);
      setProfile(p);
      setSemanticScores(null);
    },
    [store],
  );

  const recordEvent = useCallback(
    async (founderId: string, event: TrackerEvent) => {
      const res = await store.recordEvent(founderId, event);
      if (res.ok) {
        setContacts(await store.listContacts());
      }
      return res;
    },
    [store],
  );

  const runSemanticMatch = useCallback(async () => {
    if (!profile) return;
    setSemanticBusy(true);
    try {
      const scores = await computeSemanticScores(profile, startups);
      setSemanticScores(scores);
    } catch (e) {
      setError(`Could not run local embedding model: ${(e as Error).message}`);
    } finally {
      setSemanticBusy(false);
    }
  }, [profile, startups]);

  const resetAll = useCallback(async () => {
    await store.resetAll();
    setProfile(null);
    setContacts([]);
    setSemanticScores(null);
  }, [store]);

  const founderCount = startups.reduce((sum, s) => sum + s.founders.length, 0);

  return (
    <AppContext.Provider
      value={{
        loading,
        error,
        profile,
        startups,
        contacts,
        semanticScores,
        semanticBusy,
        saveProfile,
        getDraft: (id) => store.getDraft(id),
        saveDraft: (id, d) => store.saveDraft(id, d),
        recordEvent,
        runSemanticMatch,
        resetAll,
        sendApi,
        mxApi,
        loadLlm,
      }}
    >
      <ScrollToTop />
      <div className="desk-shell">
        <header className="topbar">
          <div className="container topbar__inner">
            <Link to="/" className="brand" aria-label="Overlap home">
              <span>Overlap</span>
              <span className="brand__sub">Indian startup outreach</span>
            </Link>

            <nav className="topnav" aria-label="Primary">
              <NavLink to="/background" className="topnav__link">
                Background
              </NavLink>
              <NavLink to="/matches" className="topnav__link">
                <span>Matches</span>
                <span className="topnav__count">{founderCount}</span>
              </NavLink>
              <NavLink to="/tracker" className="topnav__link">
                <span>Tracker</span>
                <span className="topnav__count">{contacts.length}</span>
              </NavLink>
            </nav>

            <div className="row-actions">
              {profile ? (
                <span className="tag">{profile.name}</span>
              ) : (
                <span className="tag">No CV loaded</span>
              )}
            </div>
          </div>
        </header>

        <main id="main" className="container workspace">
          {error && (
            <div className="well well--error" role="alert" style={{ marginBottom: "var(--space-md)" }}>
              {error}
            </div>
          )}

          {loading ? (
            <div className="stock" aria-busy="true" aria-label="Loading workspace">
              <div style={{ display: "grid", gap: "var(--space-sm)" }}>
                <div className="skeleton" style={{ width: "35%" }} />
                <div className="skeleton" style={{ width: "80%" }} />
                <div className="skeleton" style={{ width: "65%" }} />
              </div>
            </div>
          ) : (
            <Routes>
              <Route
                path="/"
                element={<Navigate to={profile ? "/matches" : "/background"} replace />}
              />
              <Route path="/background" element={<BackgroundView />} />
              <Route path="/matches" element={<MatchesView />} />
              <Route path="/founders/:founderId" element={<FounderProfileView />} />
              <Route path="/draft/:founderId" element={<DraftReviewView />} />
              <Route path="/tracker" element={<TrackerView />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          )}
        </main>
      </div>
    </AppContext.Provider>
  );
}
