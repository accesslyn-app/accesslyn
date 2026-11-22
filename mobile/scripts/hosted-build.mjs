// Only public configuration reaches the static bundle. Runtime secrets belong
// on the API/worker services and must never be copied into this environment.
import { spawnSync } from 'node:child_process';

function publicOrigin(value, name) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${name} must be an HTTPS origin.`); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash || url.hostname === 'localhost' ||
      url.hostname.endsWith('.local') || /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) ||
      url.hostname.includes(':')) {
    throw new Error(`${name} must be a public HTTPS origin without credentials or a path.`);
  }
  return url.origin;
}

const env = { ...process.env, CI: '1', EXPO_NO_DOTENV: '1' };
const host = env.EXPO_PUBLIC_API_HOST?.trim();
env.EXPO_PUBLIC_API_URL = publicOrigin(
  env.EXPO_PUBLIC_API_URL?.trim() || (host ? `https://${host}` : ''), 'Accesslyn API URL');
env.EXPO_PUBLIC_SUPABASE_URL = publicOrigin(env.EXPO_PUBLIC_SUPABASE_URL, 'Supabase URL');
if (!env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')) {
  throw new Error('Set a Supabase publishable key. Secret and worker keys cannot be used in the website.');
}
const result = spawnSync(process.execPath,
  ['node_modules/expo/bin/cli', 'export', '--platform', 'web'], { env, stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
