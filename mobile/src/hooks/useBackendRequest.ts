import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

type Result<T> =
  | { kind: "loading" }
  | { kind: "success"; data: T }
  | { kind: "error"; message: string };

export function useBackendRequest<T>(load: (signal: AbortSignal) => Promise<T>) {
  const { session } = useAuth();
  const token = session?.access_token;
  const [attempt, setAttempt] = useState(0);
  const [finished, setFinished] = useState<{
    token: string;
    attempt: number;
    load: (signal: AbortSignal) => Promise<T>;
    result: Result<T>;
  }>();

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const complete = (result: Result<T>) => {
      if (!controller.signal.aborted) setFinished({ token, attempt, load, result });
    };
    void load(controller.signal).then(
      (data) => complete({ kind: "success", data }),
      (error: unknown) => complete({
        kind: "error",
        message: error instanceof Error ? error.message : "The Accesslyn API is unavailable.",
      }),
    );
    return () => controller.abort();
  }, [attempt, load, token]);

  const result: Result<T> = finished && finished.token === token && finished.attempt === attempt && finished.load === load
    ? finished.result
    : { kind: "loading" };
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { result, retry };
}
