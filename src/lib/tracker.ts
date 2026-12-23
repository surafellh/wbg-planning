/* One login. Planning is an app inside the weekly tracker: it opens only on the tracker's own address, with the tracker's session.
   The tracker keeps that session in this browser; Planning reads it, and the function tracker-sign-in turns it into a Planning session for the same email. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sb } from './supabase';

const HOME = 'https://wbg-tracker.vercel.app';
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const FRESH = 12 * 3600e3, STAMP = 'wbg.sso.at', CFG = 'wbg.tracker.cfg', NEXT = 'wbg-next';

/** Any other address (the Planning project's own link, preview links) sends people to the tracker. */
export function wrongAddress(): boolean {
  if (LOCAL || location.origin === HOME) return false;
  location.replace(HOME + location.pathname + location.search + location.hash); return true;
}
// the same two places the tracker uses: localStorage when "stay signed in" is on, otherwise sessionStorage
const store = {
  getItem: (k: string) => { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch { return null; } },
  setItem: (k: string, v: string) => { try { if (localStorage.getItem('wbg_remember') !== '0') { localStorage.setItem(k, v); sessionStorage.removeItem(k); } else { sessionStorage.setItem(k, v); localStorage.removeItem(k); } } catch { /* ignore */ } },
  removeItem: (k: string) => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* ignore */ } },
};
let client: Promise<SupabaseClient | null> | null = null;
async function call(body: object): Promise<any> {
  const { data, error } = await sb.functions.invoke('tracker-sign-in', { body });
  if (!error) return data; try { return await (error as any).context.json(); } catch { return { error: 'offline' }; }
}
function tracker(): Promise<SupabaseClient | null> {
  return client ||= (async () => { let c: any = null; try { c = JSON.parse(localStorage.getItem(CFG) || 'null'); } catch { /* ignore */ }
    if (!c?.url) { c = await call({}); if (!c?.url) { client = null; return null; } try { localStorage.setItem(CFG, JSON.stringify({ url: c.url, key: c.key })); } catch { /* ignore */ } }
    return createClient(c.url, c.key, { auth: { storage: store, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } }); })();
}
export type Door = 'open' | 'signin' | 'not_active' | 'not_ready' | 'not_confirmed' | 'offline';
/** Makes the Planning session match the tracker session. */
export async function enter(): Promise<Door> {
  const t = await tracker(); if (!t) return 'offline';
  const { data: ts } = await t.auth.getSession(); const { data: ps } = await sb.auth.getSession(); const mine = ps.session?.user;
  if (!ts.session) { if (mine) await sb.auth.signOut({ scope: 'local' }); return 'signin'; }
  const email = (ts.session.user.email || '').toLowerCase(); let at = 0; try { at = Number(localStorage.getItem(STAMP)) || 0; } catch { /* ignore */ }
  const known = !!mine && (mine.email || '').toLowerCase() === email; // already in Planning with this email
  const same = !!mine && (mine.email || '').toLowerCase() === email && String(mine.app_metadata?.tracker || '').toLowerCase() === email;
  if (same && Date.now() - at < FRESH) return 'open';
  const r = await call({ token: ts.session.access_token });
  if (r?.token_hash) { const v = await sb.auth.verifyOtp({ token_hash: r.token_hash, type: 'magiclink' }); if (v.error) return known ? 'open' : 'offline'; try { localStorage.setItem(STAMP, String(Date.now())); } catch { /* ignore */ } return 'open'; }
  if (['not_active', 'not_ready', 'not_confirmed', 'expired'].includes(r?.error)) { if (mine) await sb.auth.signOut({ scope: 'local' }); return r.error === 'expired' ? 'signin' : r.error; }
  return known ? 'open' : 'offline'; // the tracker or the network is down: people already in keep working
}
/** Go to the tracker's sign-in and come back to this page. */
export function toTracker() { try { sessionStorage.setItem(NEXT, location.pathname + location.search); } catch { /* ignore */ } location.href = '/'; }
/** One login, so one sign-out. */
export async function signOutBoth() { try { const t = await tracker(); await t?.auth.signOut({ scope: 'local' }); } catch { /* ignore */ } try { localStorage.removeItem(STAMP); } catch { /* ignore */ } await sb.auth.signOut({ scope: 'local' }); location.href = '/'; }
/** Signing out of the tracker in another tab closes Planning too. */
export function watchTracker(fn: () => void) { const h = (e: StorageEvent) => { if (e.key?.startsWith('sb-') && e.key.endsWith('-auth-token') && !e.key.includes('wvvrntgktelzxggmhkiz') && !e.newValue) fn(); }; window.addEventListener('storage', h); return () => window.removeEventListener('storage', h); }
