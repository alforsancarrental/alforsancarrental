import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { APP_CONFIG } from './env.js';

const isConfigured =
  APP_CONFIG.SUPABASE_URL.startsWith('https://') &&
  !APP_CONFIG.SUPABASE_URL.includes('YOUR_PROJECT_REF');

export const supabase = isConfigured
  ? createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

export function isSupabaseReady() {
  return Boolean(supabase);
}