import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePostHog } from "@posthog/react";
import { currentPerson, initialState, transition, type Action, type State } from "./model";
import { parseState, readState, saveState, type StoragePort } from "./storage";
function browserStorage(): StoragePort | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
function useStore() {
  const [loaded] = useState(() => readState(browserStorage()));
  const [state, setState] = useState(loaded.state);
  const [issue, setIssue] = useState(loaded.issue);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState(loaded.blocked);
  const latest = useRef(state);
  function commit(next: State, replace = false) {
    latest.current = next;
    setState(next);
    setError("");
    if (blocked && !replace) return;
    try {
      saveState(browserStorage(), next);
      setIssue("");
      if (replace) setBlocked(false);
    } catch (e) {
      setIssue((e as Error).message);
      posthog?.logger.warn("prototype state could not be persisted to browser storage");
    }
  }
  function run(action: Action) {
    try {
      const before = latest.current;
      commit(transition(before, action));
      captureAction(before, action);
      return true;
    } catch (e) {
      posthog?.logger.warn("prototype action rejected", { action_type: action.type });
      setError(
        e instanceof Error && e.name !== "ZodError"
          ? e.message
          : "Sprawdź poprawność i długość wprowadzonych danych.",
      );
      return false;
    }
  }
  // Business events are captured once an action has been applied successfully. Properties are ids and enums only.
  function captureAction(before: State, action: Action) {
    if (!posthog) return;
    try {
      switch (action.type) {
        case "toggle_saved": {
          const wasSaved = before.saved.some(
            (x) => x.candidateId === before.activePersonId && x.jobId === action.jobId,
          );
          posthog.capture(wasSaved ? "job_unsaved" : "job_saved", { job_id: action.jobId });
          break;
        }
        case "draft":
          posthog.capture("application_draft_saved", { job_id: action.jobId });
          break;
        case "submit":
          posthog.logger.info("application submitted", { job_id: action.jobId });
          posthog.capture("application_submitted", {
            job_id: action.jobId,
            company_id: before.jobs.find((x) => x.id === action.jobId)?.companyId,
          });
          break;
        case "withdraw": {
          const application = before.applications.find((x) => x.id === action.applicationId);
          posthog.capture("application_withdrawn", {
            application_id: action.applicationId,
            job_id: application?.jobId,
            previous_stage: application?.stage,
          });
          break;
        }
        case "stage": {
          const application = before.applications.find((x) => x.id === action.applicationId);
          posthog.capture("application_stage_changed", {
            application_id: action.applicationId,
            job_id: application?.jobId,
            from_stage: application?.stage,
            to_stage: action.stage,
          });
          break;
        }
        case "publish":
          posthog.capture("job_published", {
            job_id: action.job.id,
            company_id: action.job.companyId,
            category: action.job.category,
            job_function: action.job.function,
            seniority: action.job.seniority,
            remote_status: action.job.remoteStatus,
            contract: action.job.contract,
          });
          break;
        case "profile":
          posthog.capture("candidate_profile_updated");
          break;
        case "company":
          posthog.capture("company_profile_updated");
          break;
      }
    } catch {
      // Analytics must never break the app's own work.
    }
  }
  function importState(raw: string) {
    try {
      const next = parseState(raw);
      commit(next, true);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }
  useEffect(() => {
    document.documentElement.classList.remove("dark");
  }, []);
  // Keep PostHog identity in sync with the active demo person (external system sync). The person id is the
  // stable distinct id; name and role are person properties, never event properties.
  const posthog = usePostHog();
  const identifiedId = useRef<string | null>(null);
  const activePerson = currentPerson(state);
  const activePersonKey = activePerson?.id ?? null;
  useEffect(() => {
    if (!posthog || identifiedId.current === activePersonKey) return;
    // Reset on sign-out and before switching directly between people so the next identity starts clean.
    if (identifiedId.current !== null) posthog.reset();
    identifiedId.current = activePersonKey;
    if (activePerson) {
      posthog.identify(activePerson.id, {
        name: activePerson.name,
        role: activePerson.role,
        ...(activePerson.companyId ? { company_id: activePerson.companyId } : {}),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-run when the active person changes
  }, [posthog, activePersonKey]);
  return {
    state,
    issue,
    error,
    blocked,
    original: loaded.original,
    run,
    importState,
    clearError: () => setError(""),
    reset: () => commit(initialState(), true),
  };
}
type Store = ReturnType<typeof useStore>;
const Context = createContext<Store | null>(null);
export function PrototypeProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  return <Context.Provider value={store}>{children}</Context.Provider>;
}
export function usePrototype() {
  const store = useContext(Context);
  if (!store) throw new Error("PrototypeProvider is required");
  return store;
}
