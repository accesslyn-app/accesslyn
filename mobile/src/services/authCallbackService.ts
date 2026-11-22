import { getSupabase } from "@/lib/supabase";

export type EmailLink = {
  code?: string; token_hash?: string; type?: string; next?: string;
  access_token?: string; refresh_token?: string; error?: string;
};
export type LinkResult = { kind: "complete"; recovery: boolean } | { kind: "signin" } | { kind: "invalid" };

export function parseEmailLink(url: string | null, params: EmailLink): EmailLink {
  let parsed: URL | undefined;
  try { if (url) parsed = new URL(url); } catch { /* An incomplete native URL is not an auth response. */ }
  const hash = new URLSearchParams(parsed?.hash.slice(1));
  const read = (key: keyof EmailLink) => params[key] || parsed?.searchParams.get(key) || hash.get(key) || undefined;
  return Object.fromEntries(["code", "token_hash", "type", "next", "access_token", "refresh_token", "error"].map(key => [key, read(key as keyof EmailLink)]));
}

// A one-time link must have one exchange, including Strict Mode and route remounts.
// Keep only the latest promise, in memory; never persist codes or tokens.
let last: { key: string; promise: Promise<LinkResult> } | undefined;
export function completeEmailLink(link: EmailLink): Promise<LinkResult> {
  const key = JSON.stringify(link);
  if (last?.key === key) return last.promise;
  const promise = processLink(link);
  last = { key, promise };
  return promise;
}

async function processLink(link: EmailLink): Promise<LinkResult> {
  const auth = getSupabase().auth;
  try {
    if (!link.error && link.code) {
      let recovery = false;
      const { data: { subscription } } = auth.onAuthStateChange(event => { if (event === "PASSWORD_RECOVERY") recovery = true; });
      try {
        const { data, error } = await auth.exchangeCodeForSession(link.code);
        if (!error && data.session) return { kind: "complete", recovery };
      } finally { subscription.unsubscribe(); }
    } else if (!link.error && link.token_hash && ["signup", "email", "email_change", "recovery"].includes(link.type ?? "")) {
      const { data, error } = await auth.verifyOtp({ token_hash: link.token_hash, type: link.type as "signup" | "email" | "email_change" | "recovery" });
      if (!error && data.session) return { kind: "complete", recovery: link.type === "recovery" };
      // Secure email change can need a second confirmation without issuing a session.
      if (!error && link.type === "email_change") return { kind: "signin" };
    } else if (!link.error && link.access_token && link.refresh_token) {
      const { data, error } = await auth.setSession({ access_token: link.access_token, refresh_token: link.refresh_token });
      if (!error && data.session) return { kind: "complete", recovery: link.type === "recovery" };
    }
    // A consumed link may still accompany a valid session. Verify with the server;
    // never grant recovery access based on an arbitrary `next` URL parameter.
    const { data, error } = await auth.getUser();
    if (!error && data.user) return { kind: "complete", recovery: false };
    return link.next === "recovery" || link.type === "recovery" ? { kind: "invalid" } : { kind: "signin" };
  } catch {
    return { kind: "invalid" };
  }
}
