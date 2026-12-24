// Profil, Rekorde, Einstellungen, Konto
import { useMemo, useState, type ReactNode } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { deleteAccount, explain, renewCode, saveProfile, signOut, useCloud } from '../cloud';
import { APP_URL } from '../config';
import { areas, built, skiDistricts } from '../data';
import { count, day as dayName, kmh, metres, num } from '../format';
import { Icon, type IconName } from '../Icon';
import { forgetPlaces, openPlaces, syncPlaces, usePlaces } from '../places';
import { change, useSettings } from '../settings';
import { detach, forget, sync, unsynced, useSync } from '../sync';
import { color, people, tour } from '../theme';
import { useTrack } from '../track/store';
import { ask, Avatar, Button, Card, Dialog, Field, Note, Press, T, toast, Toggle } from '../ui';
import { AuthForm, PasswordDialog } from './Auth';

export function Me() {
  const c = useCloud();
  const [edit, setEdit] = useState(false);
  return (
    <>
      {c.status === 'in' && c.me && (
        <Card>
          <View style={s.row}>
            <Avatar name={c.me.name} tint={c.me.color} size={60} />
            <View style={s.grow}><T kind="h2" lines={1}>{c.me.name}</T><T kind="small" lines={1}>{c.email}</T></View>
            <Button kind="plain" label="Ändern" onPress={() => setEdit(true)} style={{ minHeight: 44 }} />
          </View>
          <EditDialog key={String(edit)} open={edit} onClose={() => setEdit(false)} />
        </Card>
      )}
      {c.status === 'out' && <Card><T kind="h2" accessibilityRole="header">Dein Konto</T><T kind="small">Damit sind deine Skitage gesichert, und du kannst dich mit Freunden verbinden. Kostenlos und ohne Werbung.</T><AuthForm /></Card>}
      <Records />
      <MapSettings />
      {c.status === 'in' && c.me && <Account />}
      <Card>
        <T kind="h2" accessibilityRole="header">Über AlpNivo</T>
        <Line icon="lock" label="Datenschutz" onPress={() => Linking.openURL(`${APP_URL}datenschutz.html`)} />
        <Line icon="map" label="Pisten: OpenSkiData, OpenStreetMap" onPress={() => Linking.openURL('https://openskidata.org')} />
        <T kind="small">Pistendaten vom {built.split('-').reverse().join('.')}. AlpNivo ist privat, kostenlos und gehört zu keinem Skigebiet.</T>
      </Card>
    </>
  );
}

const Line = ({ icon, label, text, onPress, tint = color.ink }: { icon: IconName; label: string; text?: string; onPress: () => void; tint?: string }) => (
  <Press onPress={onPress} style={s.line}><Icon name={icon} size={21} color={tint} /><View style={s.grow}><T kind="strong" c={tint} lines={1}>{label}</T>{text && <T kind="small" lines={1}>{text}</T>}</View><Icon name="next" size={18} color={color.faint} /></Press>
);

function Records() {
  const { saved } = useTrack();
  const list = useMemo(() => {
    const best = (f: (d: (typeof saved)[number]) => number) => saved.reduce<(typeof saved)[number] | null>((a, d) => (f(d) > 0 && (!a || f(d) > f(a)) ? d : a), null);
    const down = best((d) => d.stats.down), top = best((d) => d.stats.top), runs = best((d) => d.stats.runs), dist = best((d) => d.stats.dist);
    return [
      down && { icon: 'mountain' as const, label: 'Meiste Höhenmeter', value: `${num(down.stats.down)} m`, d: down },
      runs && { icon: 'route' as const, label: 'Meiste Abfahrten', value: num(runs.stats.runs), d: runs },
      top && { icon: 'clock' as const, label: 'Höchsttempo', value: kmh(top.stats.top), d: top },
      dist && { icon: 'map' as const, label: 'Längste Strecke', value: metres(dist.stats.dist), d: dist },
    ].filter((x) => !!x);
  }, [saved]);
  if (!list.length) return null;
  return (
    <Card>
      <T kind="h2" accessibilityRole="header">Deine Rekorde</T>
      <View style={s.records}>
        {list.map((r) => <View key={r.label} style={s.record}><Icon name={r.icon} size={20} color={color.brand} /><T kind="h2" lines={1}>{r.value}</T><T kind="small" c={color.ink}>{r.label}</T><T kind="small" lines={1}>{dayName(r.d.start)}</T></View>)}
      </View>
    </Card>
  );
}

const SLOPES = [['#FAD632', '30–35°'], ['#F58220', '35–40°'], ['#DB2830', '40–45°'], ['#7E3AAC', 'über 45°']] as const;
export function MapSettings({ bare, onLeave }: { bare?: boolean; onLeave?: () => void }) {
  const x = useSettings(), p = usePlaces(), first = p.start && areas.find((a) => a.id === p.start)?.name;
  const go = (what: 'stars' | 'districts') => { onLeave?.(); openPlaces(what); };
  const body: ReactNode = (
    <>
      <Line icon="star" label="Meine Skigebiete" text={`${p.stars.length ? count(p.stars.length, 'Favorit', 'Favoriten') : 'Noch keine gewählt'} · Start: ${first ?? (p.stars.length ? 'alle Favoriten' : 'ganz Österreich')}`} onPress={() => go('stars')} />
      <Line icon="map" label="Bundesländer und Bezirke" text={p.off.length ? `${p.off.length} von ${skiDistricts.length} Bezirken ausgeblendet` : 'Alle eingeblendet'} onPress={() => go('districts')} />
      <Toggle icon="route" tint={tour} title="Skitouren anzeigen" text="Aufstiege und Touren abseits der Pisten" on={x.tours} onChange={(tours) => change({ tours })} />
      {x.tours && <Note>Skitouren sind nicht gesichert. Der Verlauf kann ungenau sein. Prüf vorher immer den Lawinenbericht auf lawinen.at.</Note>}
      <Toggle icon="mountain" title="Hangneigung einfärben" text="Zeigt, wo das Gelände steil ist" on={x.steep} onChange={(steep) => change({ steep })} />
      {x.steep && (
        <View style={{ gap: 8 }}>
          <View style={s.legend}>{SLOPES.map(([c, l]) => <View key={l} style={s.slope}><View style={[s.swatch, { backgroundColor: c }]} /><T kind="small" c={color.ink}>{l}</T></View>)}</View>
          <T kind="small">Berechnet aus groben Höhendaten und nur aus der Nähe sichtbar. Für die Tourenplanung reicht das allein nicht.</T>
        </View>
      )}
      <Toggle icon="cable" title="Lifte fahren lassen" text="Ausschalten spart Akku" on={!x.still} onChange={(on) => change({ still: !on })} />
    </>
  );
  return bare ? <View style={{ gap: 12 }}>{body}</View> : <Card><T kind="h2" accessibilityRole="header">Karte</T>{body}</Card>;
}

function EditDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { me } = useCloud();
  const [name, setName] = useState(me!.name);
  const [tint, setTint] = useState(me!.color);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const n = name.trim();
    if (n.length < 2) return setError('Mindestens 2 Zeichen.');
    if (/[<>]/.test(n)) return setError('Die Zeichen < und > gehen nicht.');
    setBusy(true);
    try { await saveProfile({ name: n, color: tint }); toast('Gespeichert'); onClose(); } catch (e) { setError(explain(e)); setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Profil">
      <Field label="Name" value={name} onChangeText={setName} maxLength={24} error={error} />
      <T kind="label">Farbe</T>
      <View style={s.colors}>
        {people.map((c, i) => <Press key={c} label={`Farbe ${i + 1}`} selected={c === tint} onPress={() => setTint(c)} style={[s.color, { backgroundColor: c }]}>{c === tint ? <Icon name="check" color="#fff" size={22} width={3} /> : null}</Press>)}
      </View>
      <Button label="Speichern" busy={busy} onPress={save} />
    </Dialog>
  );
}

function Account() {
  const c = useCloud(), state = useSync();
  const [pw, setPw] = useState(false);
  const [del, setDel] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = (job: Promise<unknown>, done: string) => job.then(() => toast(done)).catch((e) => toast(explain(e)));
  const leave = async () => {
    await Promise.all([sync(), syncPlaces()]);
    const open = unsynced();
    ask('Abmelden?', open ? `${open} Skitage sind noch nicht gesichert und bleiben auf diesem Gerät. Die gesicherten verschwinden hier und kommen beim Anmelden zurück.` : 'Deine Skitage sind im Konto gesichert und kommen beim nächsten Anmelden zurück.', 'Abmelden', () => { signOut().then(forget).then(forgetPlaces).catch((e) => toast(explain(e))); });
  };
  const wipe = async () => {
    setBusy(true); setError(null);
    try { await deleteAccount(password); await detach(); setDel(false); toast('Dein Konto ist gelöscht.'); } catch (e) { setError(explain(e)); }
    setBusy(false);
  };
  return (
    <Card>
      <T kind="h2" accessibilityRole="header">Konto und Privatsphäre</T>
      <Toggle icon="people" title="Freunde sehen meine Skitage" text="Nur Zahlen und Skigebiet, nie deinen Weg" on={c.me!.share_days} onChange={(share_days) => run(saveProfile({ share_days }), share_days ? 'Freunde sehen deine Skitage.' : 'Deine Skitage sind privat.')} />
      <Line icon="check" label={state.busy ? 'Skitage werden gesichert …' : state.failed ? 'Noch nicht alles gesichert, erneut versuchen' : 'Skitage sind gesichert'} onPress={() => { sync(); }} tint={state.failed ? color.bad : color.ink} />
      <Line icon="copy" label="Neuen Freundescode erstellen" onPress={() => ask('Neuer Code?', 'Dein alter Code und alte Einladungslinks funktionieren danach nicht mehr. Deine Freunde bleiben.', 'Neuer Code', () => { run(renewCode(), 'Dein Code ist neu.'); })} />
      <Line icon="lock" label="Passwort ändern" onPress={() => setPw(true)} />
      <Line icon="exit" label="Abmelden" onPress={leave} />
      <Line icon="trash" label="Konto löschen" tint={color.bad} onPress={() => { setPassword(''); setError(null); setDel(true); }} />
      {pw && <PasswordDialog open onClose={() => setPw(false)} />}
      <Dialog open={del} onClose={() => setDel(false)} title="Konto löschen?">
        <T>Dein Konto, deine Freundschaften und alle gesicherten Skitage werden endgültig gelöscht. Was auf diesem Gerät liegt, bleibt hier.</T>
        <Field label="Dein Passwort zur Bestätigung" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
        {error && <Note tone="bad">{error}</Note>}
        <Button kind="danger" label="Endgültig löschen" busy={busy} disabled={!password} onPress={wipe} />
      </Dialog>
    </Card>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 48 },
  records: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  record: { flexBasis: '46%', flexGrow: 1, backgroundColor: color.snow, borderRadius: 18, padding: 14, gap: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 },
  slope: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  color: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
});
