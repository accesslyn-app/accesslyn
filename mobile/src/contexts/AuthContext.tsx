import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from "react";
import { AppState, Platform } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { configurationError, supabase } from "@/lib/supabase";
import { loadProfile } from "@/services/profileService";
import type { Profile } from "@/types/auth";

type Snapshot = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  error: string | null;
};
type AuthState = Snapshot & { retry: () => void; refreshProfile: () => Promise<void> };
const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<Snapshot>({
    session: null,
    profile: null,
    loading: !configurationError,
    error: configurationError,
  });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    if (!supabase) return;
    setState((value) => ({
      ...value,
      profile: null,
      loading: true,
      error: null,
    }));
    setAttempt((value) => value + 1);
  }, []);

  const refreshProfile = useCallback(async () => {
    const current = state.session;
    if (!current) return;
    const updated = await loadProfile(current.user.id);
    setState((previous) => previous.session?.user.id === current.user.id && previous.session.access_token === current.access_token
      ? { ...previous, profile: updated } : previous);
  }, [state.session]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    let generation = 0;
    let eventReceived = false;
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    const receive = (session: Session | null) => {
      if (!active) return;
      const request = ++generation;
      clearTimeout(scheduled);
      // Clear all role data synchronously when the SDK changes the session.
      setState({ session, profile: null, loading: !!session, error: null });
      if (!session) return;
      // Run after the SDK releases its auth lock, never await inside its callback.
      scheduled = setTimeout(() => {
        void loadProfile(session.user.id)
          .then((profile) => {
            if (active && request === generation)
              setState({ session, profile, loading: false, error: null });
          })
          .catch((problem) => {
            if (active && request === generation)
              setState({
                session,
                profile: null,
                loading: false,
                error:
                  problem instanceof Error
                    ? problem.message
                    : "Profile unavailable. Please retry.",
              });
          });
      }, 0);
    };
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      eventReceived = true;
      receive(session);
    });
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active || eventReceived) return;
        if (error)
          setState({
            session: null,
            profile: null,
            loading: false,
            error: "Your session could not be restored. Please try again.",
          });
        else receive(data.session);
      })
      .catch(() => {
        if (active)
          setState({
            session: null,
            profile: null,
            loading: false,
            error: "Your session could not be restored. Please try again.",
          });
      });
    const appState =
      Platform.OS !== "web"
        ? AppState.addEventListener("change", (value) => {
            if (value === "active") supabase!.auth.startAutoRefresh();
            else supabase!.auth.stopAutoRefresh();
          })
        : null;
    if (Platform.OS !== "web" && AppState.currentState === "active")
      supabase.auth.startAutoRefresh();
    return () => {
      active = false;
      ++generation;
      clearTimeout(scheduled);
      subscription.unsubscribe();
      appState?.remove();
      if (Platform.OS !== "web") supabase!.auth.stopAutoRefresh();
    };
  }, [attempt]);

  return (
    <AuthContext.Provider value={{ ...state, retry, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
