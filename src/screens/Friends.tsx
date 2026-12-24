// Freunde: wer gerade fährt, Rangliste, neueste Skitage, hinzufügen
import { useEffect, useMemo, useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { acceptFriend, addFriend, cloud, dropInvite, explain, inviteLink, refresh, removeFriend, seasonStart, showCode, toggleKudos, useCloud, type Live, type Profile } from '../cloud';
import { ago, count, day as dayName, kmh, metres, num } from '../format';
import { Icon } from '../Icon';
import { useLocate } from '../locate';
import { card, color, font, hero } from '../theme';
import { useTrack } from '../track/store';
import { ask, Avatar, Button, Card, Dialog, Field, Note, Press, Round, Segments, Stat, T, toast } from '../ui';
import { AuthForm } from './Auth';

const attempt = (job: Promise<unknown>, done?: string) => job.then(() => { if (done) toast(done); }).catch((e) => toast(explain(e)));

export function Friends({ onShow }: { onShow: (l: Live, p: Profile) => void }) {
  const c = useCloud();
  useEffect(() => { if (c.status === 'in') refresh(); }, [c.status]);
  if (c.status === 'out') return (
    <>
      <View style={[card, hero, s.hero]}>
        <T kind="h1" c="#fff">Fahrt gemeinsam</T>
        <T c="rgba(255,255,255,0.86)">Vergleicht Höhenmeter und Abfahrten, seht euch auf der Karte und sichert eure Skitage im Konto.</T>
        {c.invite && <T kind="strong" c="#fff">Du wurdest eingeladen. Nach der Anmeldung schickst du die Anfrage mit einem Tipp ab.</T>}
      </View>
      <Card><AuthForm /></Card>
    </>
  );
  return (
    <>
      {c.offline && <Note>Keine Verbindung. Du siehst den letzten Stand.</Note>}
      {c.incoming.map((p) => (
        <Card key={p.id}>
          <View style={s.row}><Avatar name={p.name} tint={p.color} /><View style={s.grow}><T kind="h3" lines={1}>{p.name}</T><T kind="small">möchte mit dir befreundet sein</T></View></View>
          <View style={s.row}>
            <Button label="Annehmen" icon="check" style={s.grow} onPress={() => attempt(acceptFriend(p.id), `Du und ${p.name} seid jetzt befreundet.`)} />
            <Button kind="plain" label="Ablehnen" style={s.grow} onPress={() => attempt(removeFriend(p.id))} />
          </View>
        </Card>
      ))}
      <LiveList onShow={onShow} />
      {c.friends.length > 0 && <Ranking />}
      <Add first={!c.friends.length} />
      {c.friends.length > 0 && <Feed />}
      {(c.friends.length > 0 || c.outgoing.length > 0) && <People />}
    </>
  );
}

function LiveList({ onShow }: { onShow: (l: Live, p: Profile) => void }) {
  const { live, friends } = useCloud(), { here } = useLocate();
  const list = live.flatMap((l) => { const p = friends.find((f) => f.id === l.user_id); return p ? [{ l, p }] : []; });
  if (!list.length) return null;
  const far = (l: Live) => here && Math.hypot((l.lng - here.at[0]) * Math.cos((l.lat * Math.PI) / 180), l.lat - here.at[1]) * 111195;
  return (
    <Card>
      <T kind="h2" accessibilityRole="header">Gerade unterwegs</T>
      {list.map(({ l, p }) => {
        const d = far(l);
        return (
          <Press key={p.id} style={s.row} onPress={() => onShow(l, p)}>
            <View><Avatar name={p.name} tint={p.color} /><View style={s.online} /></View>
            <View style={s.grow}><T kind="strong" lines={1}>{p.name}</T><T kind="small" lines={1}>{[l.activity ?? 'Auf der Karte ansehen', d ? `${metres(d)} entfernt` : null, ago(l.updated_at)].filter(Boolean).join(' · ')}</T></View>
            <Icon name="next" size={20} color={color.faint} />
          </Press>
        );
      })}
    </Card>
  );
}

type Metric = 'down' | 'runs' | 'top' | 'days';
const METRICS: { key: Metric; label: string; show: (n: number) => string }[] = [
  { key: 'down', label: 'Höhenmeter', show: (n) => `${num(n)} m` }, { key: 'runs', label: 'Abfahrten', show: (n) => num(n) },
  { key: 'top', label: 'Tempo', show: kmh }, { key: 'days', label: 'Tage', show: (n) => num(n) },
];
function Ranking() {
  const c = useCloud(), { saved } = useTrack();
  const [span, setSpan] = useState<'heute' | 'woche' | 'saison'>('saison');
  const [metric, setMetric] = useState<Metric>('down');
  const list = useMemo(() => {
    const now = new Date(), from = span === 'saison' ? seasonStart().getTime() : span === 'heute' ? new Date(now.toDateString()).getTime() : now.getTime() - 7 * 864e5;
    const mine = saved.map((d) => ({ user_id: c.id!, t: d.start * 1000, down: d.stats.down, runs: d.stats.runs, top: d.stats.top }));
    const all = [...mine, ...c.days.map((d) => ({ ...d, t: Date.parse(d.started_at) }))].filter((d) => d.t >= from);
    return [...(c.me ? [c.me] : []), ...c.friends].map((p) => {
      const own = all.filter((d) => d.user_id === p.id);
      return { p, n: metric === 'days' ? own.length : metric === 'top' ? Math.max(0, ...own.map((d) => d.top)) : own.reduce((x, d) => x + d[metric], 0) };
    }).sort((a, b) => b.n - a.n);
  }, [saved, c.days, c.friends, c.me, c.id, span, metric]);
  const show = METRICS.find((m) => m.key === metric)!.show, most = Math.max(1e-6, list[0]?.n ?? 0);
  return (
    <Card>
      <T kind="h2" accessibilityRole="header">Rangliste</T>
      <Segments value={span} onChange={setSpan} options={[{ key: 'heute', label: 'Heute' }, { key: 'woche', label: '7 Tage' }, { key: 'saison', label: 'Saison' }]} />
      <View style={s.chips}>
        {METRICS.map((m) => <Press key={m.key} selected={m.key === metric} onPress={() => setMetric(m.key)} style={[s.chip, m.key === metric && s.chipOn]}><T kind="label" c={m.key === metric ? '#fff' : color.ink}>{m.label}</T></Press>)}
      </View>
      <View style={{ gap: 14 }}>
        {list.map(({ p, n }, i) => (
          <View key={p.id} style={s.row}>
            <Text style={[s.place, i === 0 && n > 0 && { color: '#A87400' }]}>{i + 1}</Text>
            <Avatar name={p.name} tint={p.color} size={38} />
            <View style={[s.grow, { gap: 5 }]}>
              <View style={s.row}><T kind="strong" style={s.grow} lines={1}>{p.id === c.id ? `${p.name} (du)` : p.name}</T><T kind="h3">{show(n)}</T></View>
              <View style={s.bar}><View style={{ width: `${Math.max(n > 0 ? 3 : 0, (n / most) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: p.color }} /></View>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

function Feed() {
  const { days, friends, kudos, id } = useCloud();
  const [all, setAll] = useState(false);
  if (!days.length) return <Card><T kind="h3">Noch keine Skitage</T><T kind="small">Sobald deine Freunde einen Skitag beenden, steht er hier.</T></Card>;
  return (
    <>
      <T kind="h2" accessibilityRole="header">Neueste Skitage</T>
      {days.slice(0, all ? 60 : 6).map((d) => {
        const p = friends.find((f) => f.id === d.user_id);
        if (!p) return null;
        const own = kudos.filter((k) => k.day_id === d.id), mine = own.some((k) => k.user_id === id);
        return (
          <Card key={d.id}>
            <View style={s.row}>
              <Avatar name={p.name} tint={p.color} size={40} />
              <View style={s.grow}><T kind="h3" lines={1}>{p.name}</T><T kind="small" lines={1}>{[d.area, dayName(Date.parse(d.started_at) / 1000)].filter(Boolean).join(' · ')}</T></View>
              <Press label={mine ? 'Kudos zurücknehmen' : `Kudos für ${p.name}`} selected={mine} onPress={() => attempt(toggleKudos(d.id))} style={[s.heart, mine && { backgroundColor: '#FDE8EA' }]}>
                <Icon name="heart" size={20} color={mine ? color.bad : color.soft} fill={mine} />{own.length > 0 && <T kind="label" c={mine ? color.bad : color.soft}>{own.length}</T>}
              </Press>
            </View>
            <View style={s.stats}><Stat value={`${num(d.down)} m`} label="Höhenmeter" /><Stat value={num(d.runs)} label={d.runs === 1 ? 'Abfahrt' : 'Abfahrten'} /><Stat value={kmh(d.top)} label="Höchsttempo" /></View>
          </Card>
        );
      })}
      {!all && days.length > 6 && <Button kind="plain" label="Mehr anzeigen" onPress={() => setAll(true)} />}
    </>
  );
}

function Add({ first }: { first: boolean }) {
  const c = useCloud();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (value: string) => {
    if (value.replace(/[^0-9A-Za-z]/g, '').length !== 8) return setError('Ein Code hat 8 Zeichen, zum Beispiel K7PM-3XQA.');
    setBusy(true); setError(null);
    try { const a = await addFriend(value); if (a.ok) { toast(a.text); setCode(''); } else setError(a.text); } catch (e) { setError(explain(e)); }
    setBusy(false);
  };
  const invite = async () => {
    const text = `Fahr mit mir auf AlpNivo! Öffne den Link oder gib meinen Code ${showCode(c.code!)} ein:`;
    try {
      if (Platform.OS !== 'web') await Share.share({ message: `${text} ${inviteLink()}` });
      else if (navigator.share) await navigator.share({ title: 'AlpNivo', text, url: inviteLink() });
      else { await navigator.clipboard.writeText(inviteLink()); toast('Link kopiert'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') toast('Teilen hat nicht geklappt. Schick stattdessen deinen Code.'); }
  };
  return (
    <Card>
      <T kind="h2" accessibilityRole="header">{first ? 'Hol deine Leute dazu' : 'Freunde hinzufügen'}</T>
      {c.invite && (
        <Note tone="info">Einladung mit dem Code {showCode(c.invite)} geöffnet.</Note>
      )}
      {c.invite && <View style={s.row}><Button label="Anfrage schicken" busy={busy} style={s.grow} onPress={() => send(c.invite!)} /><Button kind="plain" label="Verwerfen" onPress={dropInvite} /></View>}
      {c.code && (
        <View style={s.code}>
          <View style={s.grow}><T kind="label">Dein Code</T><Text style={s.codeText} selectable accessibilityLabel={`Dein Code ${c.code.split('').join(' ')}`}>{showCode(c.code)}</Text></View>
          <Button icon="share" label="Einladen" onPress={invite} style={{ minHeight: 48 }} />
        </View>
      )}
      <Field label="Code von Freunden" value={code} onChangeText={(v) => { setCode(v.toUpperCase()); setError(null); }} placeholder="K7PM-3XQA" autoCapitalize="characters" autoCorrect={false} maxLength={12} error={error} onSubmitEditing={() => send(code)} />
      <Button kind="plain" label="Anfrage schicken" busy={busy} disabled={!code.trim()} onPress={() => send(code)} />
    </Card>
  );
}

function People() {
  const { friends, outgoing } = useCloud();
  const [open, setOpen] = useState<Profile | null>(null);
  return (
    <Card>
      <T kind="h2" accessibilityRole="header">{count(friends.length, 'Freund', 'Freunde')}</T>
      {friends.map((p) => <View key={p.id} style={s.row}><Avatar name={p.name} tint={p.color} size={38} /><T kind="strong" style={s.grow} lines={1}>{p.name}</T><Round icon="gear" label={`${p.name} verwalten`} onPress={() => setOpen(p)} /></View>)}
      {outgoing.map((p) => <View key={p.id} style={s.row}><Avatar name={p.name} tint={p.color} size={38} /><View style={s.grow}><T kind="strong" lines={1}>{p.name}</T><T kind="small">Anfrage noch offen</T></View><Round icon="close" label={`Anfrage an ${p.name} zurückziehen`} onPress={() => attempt(removeFriend(p.id))} /></View>)}
      <Dialog open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''}>
        <T>Nach dem Entfernen seht ihr gegenseitig keine Skitage und Standorte mehr.</T>
        <Button kind="danger" label="Als Freund entfernen" onPress={() => { const p = open!; setOpen(null); ask(`${p.name} entfernen?`, 'Ihr könnt euch später wieder mit dem Code hinzufügen.', 'Entfernen', () => { attempt(removeFriend(p.id)); }); }} />
      </Dialog>
    </Card>
  );
}
export const waiting = () => cloud().incoming.length;

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  hero: { padding: 22, gap: 10, borderRadius: 28 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  online: { position: 'absolute', right: -1, bottom: -1, width: 14, height: 14, borderRadius: 7, backgroundColor: '#17A86B', borderWidth: 2.5, borderColor: '#fff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minHeight: 40, paddingHorizontal: 11, borderRadius: 19, backgroundColor: color.snow, justifyContent: 'center' },
  chipOn: { backgroundColor: color.ink },
  place: { fontFamily: font.title, fontSize: 18, color: color.soft, width: 22, textAlign: 'center' },
  bar: { height: 6, borderRadius: 3, backgroundColor: color.snow, overflow: 'hidden' },
  heart: { flexDirection: 'row', gap: 5, minWidth: 44, height: 44, borderRadius: 22, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: color.snow },
  code: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: color.ice, borderRadius: 18, padding: 14 },
  codeText: { fontFamily: font.title, fontSize: 25, letterSpacing: 1.5, color: color.ink },
});
