// Konto, Freunde und Live-Standort über Supabase. Was jemand darf, entscheidet allein die Datenbank (supabase/migrations).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type AuthError, type PostgrestError } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { APP_URL, SUPABASE_KEY, SUPABASE_URL } from './config';
import { locate, useLocate, where } from './locate';
import { placeAt } from './nearby';
import { createStore } from './store';
import { current } from './track/store';

export const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: AsyncStorage, storageKey: 'alpnivo:konto', persistSession: true, autoRefreshToken: true, detectSessionInUrl: Platform.OS === 'web', flowType: 'implicit' },
});

export type Profile = { id: string; name: string; color: string; share_days: boolean };
export type FriendDay = { id: string; user_id: string; started_at: string; area: string | null; runs: number; dist: number; down: number; top: number; skiing: number };
export type Live = { user_id: string; lng: number; lat: number; alt: number | null; activity: string | null; runs: number; down: number; updated_at: string; expires_at: string };
type State = {
  status: 'loading' | 'out' | 'in';
  id: string | null; email: string | null; me: Profile | null; code: string | null;
  recovery: boolean; // Link aus der Passwort-Mail geöffnet
  invite: string | null; // Code aus einem Einladungslink
  friends: Profile[]; incoming: Profile[]; outgoing: Profile[];
  days: FriendDay[]; kudos: { day_id: string; user_id: string }[]; live: Live[];
  loaded: boolean; offline: boolean;
  sharing: { until: number; viewers: string[] } | null;
};
const empty = { me: null, code: null, friends: [], incoming: [], outgoing: [], days: [], kudos: [], live: [], loaded: false, sharing: null };
const store = createStore<State>({ status: 'loading', id: null, email: null, recovery: false, invite: null, offline: false, ...empty });
export const useCloud = store.use;
export const cloud = store.get;

const TEXT: Record<string, string> = {
  invalid_credentials: 'E-Mail oder Passwort stimmt nicht.',
  email_not_confirmed: 'Bestätige zuerst den Link in deiner E-Mail.',
  user_already_exists: 'Mit dieser E-Mail gibt es schon ein Konto. Melde dich an.',
  email_exists: 'Mit dieser E-Mail gibt es schon ein Konto. Melde dich an.',
  signup_disabled: 'Neue Konten sind gerade nicht möglich. Frag die Person, die dir AlpNivo geschickt hat.',
  email_provider_disabled: 'Neue Konten sind gerade nicht möglich. Frag die Person, die dir AlpNivo geschickt hat.',
  weak_password: 'Dieses Passwort ist zu leicht zu erraten. Nimm ein längeres.',
  same_password: 'Das ist dein bisheriges Passwort. Wähle ein neues.',
  email_address_invalid: 'Diese E-Mail-Adresse ist ungültig.',
  email_address_not_authorized: 'An diese Adresse kann AlpNivo keine E-Mail schicken. Frag die Person, die dir AlpNivo geschickt hat.',
  over_email_send_rate_limit: 'Gerade wurden zu viele E-Mails verschickt. Versuch es in einer Stunde wieder.',
  over_request_rate_limit: 'Zu viele Versuche. Warte ein paar Minuten.',
  too_many: 'Das war für heute zu oft. Morgen geht es wieder.',
  login_again: 'Melde dich zur Sicherheit noch einmal an.',
  no_viewers: 'Wähle mindestens eine Person aus.',
};
export function explain(e: unknown): string {
  const { code, message = '', status } = (e ?? {}) as Partial<AuthError & PostgrestError> & { message?: string };
  if (code && TEXT[code]) return TEXT[code];
  if (TEXT[message]) return TEXT[message];
  if (/fetch|network|load failed/i.test(message) || status === 0) return 'Keine Verbindung. Prüf dein Internet und versuch es noch einmal.';
  if (status === 429) return TEXT.over_request_rate_limit;
  return 'Das hat nicht geklappt. Versuch es noch einmal.';
}
const check = (r: { data: unknown; error: unknown }): any => { if (r.error) throw r.error; return r.data; };

// Konto ------------------------------------------------------------------------------------------
export const signIn = async (email: string, password: string) => { check(await db.auth.signInWithPassword({ email: email.trim(), password })); };
/** true = sofort angemeldet, false = zuerst die E-Mail bestätigen */
export async function signUp(email: string, password: string, name: string) {
  const d = check(await db.auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim() }, emailRedirectTo: APP_URL } }));
  // Supabase verrät absichtlich nicht, dass es die Adresse schon gibt: Dann fehlt die Liste der Anmeldearten.
  if (d.user && !d.session && d.user.identities?.length === 0) throw { code: 'user_already_exists' };
  return !!d.session;
}
export const forgot = async (email: string) => { check(await db.auth.resetPasswordForEmail(email.trim(), { redirectTo: APP_URL })); };
export const setPassword = async (password: string) => { check(await db.auth.updateUser({ password })); store.set({ recovery: false }); };
export const endRecovery = () => store.set({ recovery: false });
export async function signOut() {
  await stopSharing().catch(() => {});
  await db.auth.signOut({ scope: 'local' });
}
export async function deleteAccount(password: string) {
  await signIn(cloud().email!, password); // die Datenbank verlangt eine frische Anmeldung
  check(await db.rpc('delete_account'));
  await db.auth.signOut({ scope: 'local' });
}
export async function saveProfile(next: Partial<Pick<Profile, 'name' | 'color' | 'share_days'>>) {
  const me = cloud().me!;
  check(await db.from('profiles').update(next).eq('id', me.id));
  store.set({ me: { ...me, ...next } });
}
export const renewCode = async () => { store.set({ code: check(await db.rpc('renew_code')) as string }); };

// Freunde ----------------------------------------------------------------------------------------
export const seasonStart = (now = new Date()) => new Date(now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1, 8, 1);
let running: Promise<void> | null = null;
export const refresh = () => (running ??= load().catch(() => store.set({ offline: true })).finally(() => { running = null; }));
/** Nach einer eigenen Änderung: Eine Abfrage, die schon läuft, kennt sie vielleicht noch nicht. Deshalb danach frisch laden. */
const renew = async () => { await running; await refresh(); };
async function load() {
  const id = cloud().id;
  if (!id) return;
  const [people, links, code, days, live] = await Promise.all([
    db.from('profiles').select('id,name,color,share_days'),
    db.from('friendships').select('sender,receiver,accepted_at'),
    db.from('friend_codes').select('code').eq('user_id', id).maybeSingle(),
    db.from('days').select('id,user_id,started_at,area,runs,dist,down,top,skiing').neq('user_id', id).gte('started_at', seasonStart().toISOString()).order('started_at', { ascending: false }).limit(1000),
    db.from('live').select('user_id,lng,lat,alt,activity,runs,down,updated_at,expires_at').neq('user_id', id),
  ]);
  const all = new Map((check(people) as Profile[]).map((p) => [p.id, p]));
  const pairs = check(links) as { sender: string; receiver: string; accepted_at: string | null }[], list = check(days) as FriendDay[];
  const pick = (ids: string[]) => ids.map((x) => all.get(x)).filter((p): p is Profile => !!p).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  // Kudos nur für die Tage holen, die auch angezeigt werden: eigene und die neuesten der Freunde
  const shown = [...list.slice(0, 60).map((d) => d.id), ...current().saved.slice(0, 60).flatMap((d) => (d.cloud ? [d.cloud] : []))];
  const kudos = shown.length ? check(await db.from('kudos').select('day_id,user_id').in('day_id', shown)) as State['kudos'] : [];
  if (cloud().id !== id) return; // inzwischen abgemeldet
  store.set({
    me: all.get(id) ?? cloud().me, code: (check(code) as { code: string } | null)?.code ?? null,
    friends: pick(pairs.filter((p) => p.accepted_at).map((p) => (p.sender === id ? p.receiver : p.sender))),
    incoming: pick(pairs.filter((p) => !p.accepted_at && p.receiver === id).map((p) => p.sender)),
    outgoing: pick(pairs.filter((p) => !p.accepted_at && p.sender === id).map((p) => p.receiver)),
    days: list, kudos, live: check(live) as Live[], loaded: true, offline: false,
  });
}
const ANSWER: Record<string, string> = {
  sent: 'Anfrage geschickt. Sobald sie bestätigt ist, seht ihr euch.', friends: 'Ihr seid jetzt befreundet.', already: 'Ihr seid schon befreundet.',
  waiting: 'Die Anfrage läuft schon.', self: 'Das ist dein eigener Code.', unknown: 'Diesen Code gibt es nicht. Prüf die Schreibweise.', full: 'Mehr als 60 Freunde gehen nicht.',
};
export async function addFriend(code: string) {
  const answer = check(await db.rpc('add_friend', { friend_code: code })) as string;
  store.set({ invite: null });
  await renew();
  return { ok: ['sent', 'friends', 'already', 'waiting'].includes(answer), text: ANSWER[answer] ?? explain(null) };
}
export const acceptFriend = async (id: string) => { check(await db.rpc('accept_friend', { other: id })); await renew(); };
export const removeFriend = async (id: string) => { check(await db.rpc('remove_friend', { other: id })); await renew(); };
export async function toggleKudos(day: string) {
  const id = cloud().id!, had = cloud().kudos.some((k) => k.day_id === day && k.user_id === id), before = cloud().kudos;
  store.set({ kudos: had ? before.filter((k) => !(k.day_id === day && k.user_id === id)) : [...before, { day_id: day, user_id: id }] });
  const { error } = had ? await db.from('kudos').delete().eq('day_id', day).eq('user_id', id) : await db.from('kudos').insert({ day_id: day });
  if (error && error.code !== '23505') { store.set({ kudos: before }); throw error; }
}
export const inviteLink = () => `${APP_URL}?freund=${cloud().code}`;
export const showCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
export const dropInvite = () => store.set({ invite: null });

// Live-Standort ----------------------------------------------------------------------------------
let beat: ReturnType<typeof setInterval> | null = null;
async function send() {
  const s = cloud().sharing;
  if (!s || current().test) return; // eine Testfahrt darf nie als echter Standort hinausgehen
  if (Date.now() > s.until) { await stopSharing().catch(() => {}); return; }
  const rec = current(), last = rec.status === 'recording' ? rec.day?.points.at(-1) : null, here = where();
  const at: [number, number] | null = last && Date.now() / 1000 - last.t < 120 ? [last.lng, last.lat] : here && Date.now() - here.t < 300_000 ? here.at : null;
  if (!at) return;
  const alt = last?.alt ?? here?.alt ?? null;
  const activity = await placeAt(at[0], at[1]).catch(() => null);
  if (cloud().sharing !== s) return; // in der Zwischenzeit beendet
  const row = {
    viewers: s.viewers, lng: +at[0].toFixed(5), lat: +at[1].toFixed(5), alt: alt === null ? null : Math.round(alt),
    activity: activity?.slice(0, 80) ?? null, runs: rec.day?.stats.runs ?? 0, down: Math.round(rec.day?.stats.down ?? 0), expires_at: new Date(s.until).toISOString(),
  };
  // Kein upsert: Dafür müsste „viewers“ lesbar sein, und dann sähen Freunde, wer sonst noch zuschaut.
  const old = check(await db.from('live').update(row).eq('user_id', cloud().id).select('user_id'));
  if (!old.length) check(await db.from('live').insert({ user_id: cloud().id, ...row }));
}
export async function startSharing(until: number, viewers: string[]) {
  if (!viewers.length) throw { code: 'no_viewers' };
  store.set({ sharing: { until, viewers } });
  if (current().status !== 'recording' && !where()) await locate();
  if (beat) clearInterval(beat);
  beat = setInterval(() => { send().catch(() => {}); }, 30_000);
  setTimeout(() => { send().catch(() => {}); }, 2500);
  await send();
}
export async function stopSharing() {
  if (beat) { clearInterval(beat); beat = null; }
  const was = cloud().sharing;
  store.set({ sharing: null });
  if (was && cloud().id) check(await db.from('live').delete().eq('user_id', cloud().id!));
}
export { useLocate };

// Start ------------------------------------------------------------------------------------------
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  const code = new URLSearchParams(window.location.search).get('freund');
  if (code) {
    store.set({ invite: code.replace(/[^0-9A-Za-z]/g, '').slice(0, 8).toUpperCase() || null });
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  }
}
db.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY') store.set({ recovery: true });
  const id = session?.user.id ?? null;
  if (id === cloud().id && cloud().status !== 'loading') return;
  if (beat) { clearInterval(beat); beat = null; }
  store.set({ ...empty, status: id ? 'in' : 'out', id, email: session?.user.email ?? null });
  if (id) setTimeout(() => { refresh(); listeners.forEach((f) => f()); }, 0); // erst nach diesem Rückruf, sonst blockiert sich die Bibliothek selbst
});
/** Läuft nach jeder Anmeldung */
export const listeners = new Set<() => void>();
AppState.addEventListener('change', (s) => {
  if (s === 'active') { db.auth.startAutoRefresh(); if (cloud().id) refresh(); } else if (!cloud().sharing) db.auth.stopAutoRefresh();
});
