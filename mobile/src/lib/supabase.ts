import "react-native-url-polyfill/auto";
import "./pkce-crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { Platform } from "react-native";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configurationError =
  !url || !key
    ? "Accesslyn is not connected yet. Add the public Supabase settings to mobile/.env and restart Expo."
    : null;

// A missing configuration produces a visible setup state, never a fake login.
export const supabase = !configurationError
  ? createClient(url!, key!, {
      auth: {
        storage: Platform.OS === "web" ? undefined : AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: "pkce",
      },
    })
  : null;

export function getSupabase() {
  if (!supabase) throw new Error(configurationError!);
  return supabase;
}
