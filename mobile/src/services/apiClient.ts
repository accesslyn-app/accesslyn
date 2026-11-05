import { getSupabase } from "@/lib/supabase";

type ApiProblem = "configuration" | "unauthorized" | "forbidden" | "not_found" | "unavailable";

export class ApiError extends Error {
  constructor(public readonly problem: ApiProblem, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function authenticatedGet<T>(path: string, signal: AbortSignal): Promise<T> {
  let apiUrl: URL;
  try {
    apiUrl = new URL(process.env.EXPO_PUBLIC_API_URL?.trim() ?? "");
    if (
      !["http:", "https:"].includes(apiUrl.protocol) ||
      apiUrl.username || apiUrl.password ||
      apiUrl.pathname !== "/" || apiUrl.search || apiUrl.hash
    ) throw new Error("Invalid API URL");
  } catch {
    throw new ApiError("configuration", "The Accesslyn API address is missing or invalid.");
  }

  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  signal.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(cancel, 12000);
  try {
    const { data, error } = await getSupabase().auth.getSession();
    if (error || !data.session) {
      throw new ApiError("unauthorized", "Your session has expired. Please sign in again.");
    }

    const response = await fetch(`${apiUrl.origin}${path}`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${data.session.access_token}` },
      signal: controller.signal,
      redirect: "error",
    });
    if (response.status === 401) {
      throw new ApiError("unauthorized", "Your session has expired. Please sign in again.");
    }
    if (response.status === 403) {
      throw new ApiError("forbidden", "Your account does not have access to this resource.");
    }
    if (response.status === 404) {
      throw new ApiError("not_found", "This information could not be found.");
    }
    if (!response.ok) {
      throw new ApiError("unavailable", "The Accesslyn API could not load this information. Try again.");
    }
    return await response.json() as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("unavailable", "Could not reach the Accesslyn API. Check your connection and try again.");
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
  }
}
