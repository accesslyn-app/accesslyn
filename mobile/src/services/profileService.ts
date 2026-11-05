import { getSupabase } from "@/lib/supabase";
import type { Profile } from "@/types/auth";

export async function loadProfile(userId: string): Promise<Profile> {
  const { data, error } = await getSupabase()
    .from("profiles")
    .select("id,full_name,role,created_at,updated_at")
    .eq("id", userId)
    .single();
  if (error || !data || !["user", "admin"].includes(data.role)) {
    throw new Error(
      "We could not load your profile. Check your connection and try again.",
    );
  }
  return data as Profile;
}
