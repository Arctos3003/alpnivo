// Skitag: aufzeichnen, alle Tage, ein Tag im Detail
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { cloud, explain, seasonStart, startSharing, stopSharing, useCloud } from '../cloud';
import { clock, count, date, day as dayName, duration, kmh, metres, num } from '../format';
import { Icon } from '../Icon';
import { describe } from '../nearby';
import { useSync } from '../sync';
import { card, color, font, hero } from '../theme';
import { gpx, type Day, type Stats } from '../track/analyse';
import { places } from '../places';
import { finish, importGpx, remove, resume, start, startTest, useTrack, type Saved } from '../track/store';
import { ask, Avatar, Button, Card, Dialog, Note, Press, Round, Segments, Stat, T, t, toast, Toggle } from '../ui';

const none: Stats = { runs: 0, lifts: 0, dist: 0, down: 0, top: 0, skiing: 0, riding: 0, missing: 0 };
export const season = () => { const y = seasonStart().getFullYear(); return `Saison ${y}/${String(y + 1).slice(2)}`; };

function useClock(on: boolean) {
  const [, tick] = useState(0);
  useEffect(() => { if (!on) return; const i = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(i); }, [on]);
}

// Übersicht ----------------------------------------------------------------------------------------
export function DayHome({ onOpen }: { onOpen: (d: Saved) => void }) {
  const track = useTrack(), { kudos, status } = useCloud(), sync = useSync();
  const [error, setError] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const from = seasonStart().getTime() / 1000, now = track.saved.filter((d) => d.start >= from);
  const sum = (k: keyof Stats) => now.reduce((n, d) => n + d.stats[k], 0);
  const pick = () => {
    const input = document.createElement('input');
    input.type = 'file'; // ohne Filter: iOS graut GPX-Dateien sonst aus
    input.onchange = async () => {
      setError(null);
      try { if (input.files?.[0]) onOpen(await importGpx(await input.files[0].text())); } catch (e) { setError((e as Error).message); }
    };
    input.click();
  };
  return (
    <>
      <View style={[card, hero, s.hero]}>
        <T kind="label" c="rgba(255,255,255,0.8)">{season()}</T>
        <View>
          <Text style={[t.big, { color: '#fff', fontSize: 54, lineHeight: 60 }]} numberOfLines={1} adjustsFontSizeToFit>{num(sum('down'))}</Text>
          <T c="rgba(255,255,255,0.86)">Höhenmeter bergab</T>
        </View>
        <View style={s.stats}>
          <Stat light value={num(now.length)} label={now.length === 1 ? 'Skitag' : 'Skitage'} />
          <Stat light value={num(sum('runs'))} label="Abfahrten" />
          <Stat light value={kmh(Math.max(0, ...now.map((d) => d.stats.top)))} label="Höchsttempo" />
        </View>
        {track.status === 'interrupted' ? (
          <View style={{ gap: 10 }}>
            <T c="#fff">Deine Aufzeichnung von {clock(track.since)} wurde unterbrochen. Bis dahin ist alles gespeichert.</T>
            <Button kind="light" icon="play" label="Fortsetzen" onPress={() => resume()} />
            <Button kind="ghost" label="Tag beenden" style={s.onDark} onPress={async () => { const d = await finish(); if (d) onOpen(d); else setEmpty(true); }} />
          </View>
        ) : <Button kind="light" icon="play" label="Skitag starten" busy={track.status === 'starting' || track.status === 'loading'} onPress={() => { setEmpty(false); start(); }} />}
      </View>
      {track.problem && <Note>{track.problem}</Note>}
      {empty && track.status === 'idle' && <Note>Zu wenig GPS-Punkte, deshalb wurde nichts gespeichert.</Note>}
      {error && <Note tone="bad">{error}</Note>}
      {status === 'in' && sync.failed && <Note>Deine Tage konnten gerade nicht gesichert werden. AlpNivo versucht es beim nächsten Öffnen wieder.</Note>}

      <View style={s.row}><T kind="h2" style={s.grow} accessibilityRole="header">Meine Tage</T>{Platform.OS === 'web' && <Button kind="ghost" icon="plus" label="GPX einlesen" onPress={pick} style={s.small} />}</View>
      {!track.saved.length && (
        <Card>
          <T kind="h3">Noch kein Skitag</T>
          <T kind="small">Tippe am ersten Lift auf „Skitag starten“ und nach der letzten Abfahrt auf „Beenden“. AlpNivo erkennt Lifte und Pisten von selbst.</T>
        </Card>
      )}
      {track.status === 'idle' && (
        <Card>
          <T kind="h3">Daheim ausprobieren</T>
          <T kind="small">Drinnen ist GPS zu ungenau zum Aufzeichnen. Die Testfahrt spielt deshalb zehnmal so schnell eine Runde {places().stars.length ? 'in deinem Lieblingsgebiet' : 'in einem Skigebiet'} nach. Sie wird nicht gespeichert, und deine Freunde sehen sie nicht.</T>
          <Button kind="plain" icon="play" label="Testfahrt starten" onPress={() => { setEmpty(false); const { start: first, stars } = places(); startTest(first ? [first, ...stars] : stars); }} />
        </Card>
      )}
      {track.saved.map((d) => {
        const likes = d.cloud ? kudos.filter((k) => k.day_id === d.cloud).length : 0;
        return (
          <Press key={d.id} style={[card, s.day]} onPress={() => onOpen(d)}>
            <View style={s.row}>
              <View style={s.grow}><T kind="h3" lines={1}>{d.area ?? 'Skitag'}</T><T kind="small">{dayName(d.start)}</T></View>
              {likes > 0 && <View style={s.pill}><Icon name="heart" size={15} color={color.bad} fill /><T kind="label" c={color.ink}>{likes}</T></View>}
              <Icon name="next" size={20} color={color.faint} />
            </View>
            <View style={s.stats}>
              <Stat value={`${num(d.stats.down)} m`} label="Höhenmeter" /><Stat value={num(d.stats.runs)} label={d.stats.runs === 1 ? 'Abfahrt' : 'Abfahrten'} /><Stat value={kmh(d.stats.top)} label="Höchsttempo" />
            </View>
          </Press>
        );
      })}
    </>
  );
}

// Laufende Aufzeichnung ----------------------------------------------------------------------------
export function Recording({ onSaved, bottom }: { onSaved: (d: Saved) => void; bottom: number }) {
  const track = useTrack(), { sharing, status, friends } = useCloud();
  const [pocket, setPocket] = useState(false);
  const [share, setShare] = useState(false);
  useClock(true);
  const stats = track.day?.stats ?? none;
  const stop = () => ask(track.test ? 'Testfahrt beenden?' : 'Skitag beenden?', track.test ? 'Danach siehst du die Auswertung. Gespeichert wird nichts.' : 'Der Tag wird gespeichert.', 'Beenden', async () => {
    if (!track.test) await stopSharing().catch(() => {});
    const saved = await finish();
    if (saved) onSaved(saved); else toast('Zu wenig GPS-Punkte, deshalb wurde nichts gespeichert.');
  });
  return (
    <ScrollView style={s.shrink} contentContainerStyle={[s.body, { paddingBottom: 16 + bottom }]}>
      <View style={s.row}>
        <View style={s.live} /><T kind="strong" style={s.grow}>{track.test ? 'Testfahrt läuft' : track.day ? 'Skitag läuft' : 'Warte auf GPS …'}</T><T kind="strong" c={color.soft}>{duration((track.test ? track.day?.points.at(-1)?.t ?? track.since : Date.now() / 1000) - track.since)}</T>
      </View>
      {track.problem && <Note>{track.problem}</Note>}
      {track.weak !== null && <Note>Dein Standort ist gerade nur auf etwa {track.weak} m genau. Drinnen ist das normal. Aufgezeichnet wird, sobald du draußen GPS hast.</Note>}
      <View><Text style={t.big} numberOfLines={1}>{num(stats.down)} m</Text><T kind="small">Höhenmeter bergab</T></View>
      <View style={s.stats}>
        <Stat value={num(stats.runs)} label={stats.runs === 1 ? 'Abfahrt' : 'Abfahrten'} /><Stat value={metres(stats.dist)} label="Strecke" /><Stat value={kmh(stats.top)} label="Höchsttempo" />
      </View>
      {status === 'in' && friends.length > 0 && !track.test && (
        <Press style={[s.shareRow, !!sharing && { backgroundColor: '#E2F4EC' }]} onPress={() => (sharing ? stopSharing().then(() => toast('Dein Standort ist wieder privat.')).catch((e) => toast(explain(e))) : setShare(true))}>
          <Icon name="locate" size={20} color={sharing ? color.good : color.brand} />
          <T kind="strong" style={s.grow} c={sharing ? color.good : color.ink}>{sharing ? `Standort geteilt bis ${clock(sharing.until / 1000)}` : 'Standort mit Freunden teilen'}</T>
          <T kind="strong" c={sharing ? color.good : color.brand}>{sharing ? 'Beenden' : 'Teilen'}</T>
        </Press>
      )}
      <View style={s.buttons}>
        {!track.background && <Button icon="moon" label="Taschenmodus" style={[s.grow, s.tight, { flex: 1.35 }]} onPress={() => setPocket(true)} />}
        <Button kind="plain" icon="stop" label="Beenden" style={[s.grow, s.tight]} onPress={stop} />
      </View>
      {!track.background && !track.test && <T kind="small">Lass die App offen und sperre das Handy nicht. In der Jackentasche hilft der Taschenmodus.</T>}
      <Pocket open={pocket} stats={stats} onClose={() => setPocket(false)} />
      <ShareDialog open={share} onClose={() => setShare(false)} />
    </ScrollView>
  );
}

/** Schwarzer Bildschirm: spart Akku bei OLED und ignoriert Berührungen in der Tasche. */
function Pocket({ open, stats, onClose }: { open: boolean; stats: Stats; onClose: () => void }) {
  return (
    <Modal visible={open} animationType="fade" onRequestClose={() => {}} supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={s.pocket} delayLongPress={1500} onLongPress={onClose} accessibilityRole="button" accessibilityLabel="Zum Entsperren gedrückt halten">
        <Text style={s.pocketBig}>{num(stats.down)} m</Text>
        <Text style={s.pocketText}>{count(stats.runs, 'Abfahrt', 'Abfahrten')}, {kmh(stats.top)}</Text>
        <Text style={[s.pocketText, { marginTop: 40 }]}>Zum Entsperren gedrückt halten</Text>
      </Pressable>
    </Modal>
  );
}

export function ShareDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { friends } = useCloud();
  const [off, setOff] = useState<string[]>([]);
  const [time, setTime] = useState<'1' | '4' | 'tag'>('tag');
  const [busy, setBusy] = useState(false);
  const chosen = friends.filter((f) => !off.includes(f.id));
  const until = () => {
    if (time !== 'tag') return Date.now() + +time * 3600_000;
    const end = new Date(); end.setHours(18, 0, 0, 0);
    return Math.max(end.getTime(), Date.now() + 3600_000);
  };
  const go = async () => {
    setBusy(true);
    try { await startSharing(until(), chosen.map((f) => f.id)); toast('Deine Freunde sehen dich jetzt auf der Karte.'); onClose(); } catch (e) { await stopSharing().catch(() => {}); toast(explain(e)); }
    setBusy(false);
  };
  return (
    <Dialog open={open} onClose={onClose} title="Standort teilen">
      <T kind="small">Nur die ausgewählten Freunde sehen, wo du bist. Nach der gewählten Zeit endet es von selbst, und dein letzter Punkt wird gelöscht.</T>
      <Segments value={time} onChange={setTime} options={[{ key: '1', label: '1 Stunde' }, { key: '4', label: '4 Stunden' }, { key: 'tag', label: 'Bis Tagesende' }]} />
      <ScrollView style={{ maxHeight: 260 }}>
        {friends.map((f) => <Toggle key={f.id} on={!off.includes(f.id)} title={f.name} onChange={(v) => setOff(v ? off.filter((x) => x !== f.id) : [...off, f.id])} />)}
      </ScrollView>
      <Button label={chosen.length ? `Mit ${count(chosen.length, 'Person', 'Personen')} teilen` : 'Niemand ausgewählt'} disabled={!chosen.length} busy={busy} icon="locate" onPress={go} />
    </Dialog>
  );
}

// Ein Tag im Detail --------------------------------------------------------------------------------
export function DayDetail({ entry, day, failed, picked, onPick, onBack, onReplay, playing, bottom }: {
  entry: Saved; day: Day | null; failed: boolean; picked: number | null; onPick: (i: number | null) => void; onBack: () => void; onReplay: () => void; playing: boolean; bottom: number;
}) {
  const { kudos, friends } = useCloud();
  const [names, setNames] = useState<(string | null)[]>([]);
  useEffect(() => {
    let active = true;
    setNames([]);
    if (day) describe(day).then((d) => active && setNames(d.names)).catch(() => {});
    return () => { active = false; };
  }, [day]);
  const link = useRef<string | null>(null);
  useEffect(() => () => { if (link.current) URL.revokeObjectURL(link.current); }, []);
  const save = () => {
    if (!day) return;
    link.current = URL.createObjectURL(new Blob([gpx(day.points, date(entry.start))], { type: 'application/gpx+xml' }));
    const a = document.createElement('a');
    a.href = link.current;
    a.download = `skitag-${new Date(entry.start * 1000).toISOString().slice(0, 10)}.gpx`;
    a.click();
  };
  const x = entry.stats, likes = kudos.filter((k) => k.day_id === entry.cloud && k.user_id !== cloud().id).map((k) => friends.find((f) => f.id === k.user_id)).filter((f) => !!f);
  let runs = 0, lifts = 0;
  return (
    <ScrollView style={s.shrink} contentContainerStyle={[s.body, { paddingBottom: 18 + bottom }]}>
      <View style={[s.row, { marginLeft: -10 }]}>
        <Round icon="back" label="Alle Tage" onPress={onBack} />
        <View style={s.grow}><T kind="h2" lines={1} accessibilityRole="header">{entry.area ?? 'Skitag'}</T><T kind="small" lines={entry.test ? 2 : 1}>{entry.test ? 'Testfahrt, wird nicht gespeichert' : `${dayName(entry.start)}, ${clock(entry.start)} bis ${clock(entry.end)}`}</T></View>
        {day && day.points.length > 5 && <Button icon={playing ? 'stop' : 'play'} label={playing ? 'Stopp' : 'Abspielen'} onPress={onReplay} style={s.small} />}
      </View>
      {day && <Profile day={day} picked={picked} />}
      <View style={s.stats}>
        <Stat value={`${num(x.down)} m`} label="Höhenmeter" /><Stat value={num(x.runs)} label={x.runs === 1 ? 'Abfahrt' : 'Abfahrten'} /><Stat value={kmh(x.top)} label="Höchsttempo" />
        <Stat value={metres(x.dist)} label="Strecke" /><Stat value={duration(x.skiing)} label="Auf der Piste" /><Stat value={duration(x.riding)} label="Im Lift" />
      </View>
      {likes.length > 0 && <View style={s.row}>{likes.slice(0, 5).map((f) => <Avatar key={f.id} name={f.name} tint={f.color} size={28} />)}<T kind="small" style={s.grow}>{likes.map((f) => f.name).join(', ')} {likes.length === 1 ? 'feiert' : 'feiern'} deinen Tag</T></View>}
      {x.missing > 120 && <Note>{duration(x.missing)} fehlen, weil es kein GPS gab oder die App geschlossen war.</Note>}
      {failed && <Note tone="bad">Der Weg dieses Tages konnte nicht geladen werden. Prüf deine Verbindung und öffne den Tag noch einmal.</Note>}
      {day && !day.segments.length && <T>Keine Lifte oder Abfahrten erkannt. Dafür braucht es Höhendaten, die manche Geräte nicht liefern.</T>}
      <View>
        {day?.segments.map((g, i) => {
          const isLift = g.kind === 'lift', number = isLift ? ++lifts : ++runs;
          return (
            <Press key={i} selected={picked === i} style={[s.segment, picked === i && { backgroundColor: color.warn }]} onPress={() => onPick(picked === i ? null : i)}>
              <View style={[s.mark, { backgroundColor: isLift ? '#E6ECF3' : color.brand }]}>{isLift ? <Icon name="cable" size={18} /> : <T kind="label" c="#fff">{number}</T>}</View>
              <View style={s.grow}>
                <T kind="strong" lines={1}>{names[i] ?? (isLift ? `Lift ${number}` : `Abfahrt ${number}`)}</T>
                <T kind="small" lines={1}>{clock(g.start)} · {num(g.vert)} m · {duration(g.seconds)}{isLift ? '' : ` · ${kmh(g.top)}`}</T>
              </View>
            </Press>
          );
        })}
      </View>
      {!entry.test && <View style={s.buttons}>
        {Platform.OS === 'web' && day && <Button kind="plain" icon="down" label="GPX sichern" style={s.grow} onPress={save} />}
        <Button kind="plain" icon="trash" label="Löschen" style={s.grow} onPress={() => ask('Skitag löschen?', 'Das lässt sich nicht rückgängig machen.', 'Löschen', () => { remove(entry.id).then(onBack); })} />
      </View>}
    </ScrollView>
  );
}

/** Höhenprofil des Tages. Abfahrten sind blau, der ausgewählte Abschnitt ist gelb hinterlegt. */
function Profile({ day, picked }: { day: Day; picked: number | null }) {
  const W = 320, H = 84;
  const d = useMemo(() => {
    const p = day.points.filter((x) => x.alt !== null);
    if (p.length < 10) return null;
    const step = Math.max(1, Math.floor(p.length / 260)), pts = p.filter((_, i) => i % step === 0 || i === p.length - 1);
    const a = p[0].t, b = p[p.length - 1].t, lo = Math.min(...pts.map((x) => x.alt!)), hi = Math.max(...pts.map((x) => x.alt!));
    const X = (t: number) => ((t - a) / (b - a || 1)) * W, Y = (v: number) => 4 + (1 - (v - lo) / (hi - lo || 1)) * (H - 8);
    const line = (list: typeof pts) => list.map((x, i) => `${i ? 'L' : 'M'}${X(x.t).toFixed(1)} ${Y(x.alt!).toFixed(1)}`).join('');
    const all = line(pts);
    const down = day.segments.filter((g) => g.kind === 'run').map((g) => line(pts.filter((x) => x.t >= g.start && x.t <= g.start + g.seconds))).filter((x) => x.includes('L')).join('');
    return { all, area: `${all}L${W} ${H}L0 ${H}Z`, down, lo, hi, X };
  }, [day]);
  if (!d) return null;
  const g = picked === null ? null : day.segments[picked];
  return (
    <View accessible accessibilityLabel={`Höhenprofil von ${num(d.lo)} bis ${num(d.hi)} Meter`} style={{ gap: 4 }}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Defs><LinearGradient id="p" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={color.brand} stopOpacity="0.22" /><Stop offset="1" stopColor={color.brand} stopOpacity="0.02" /></LinearGradient></Defs>
        {g && <Path d={`M${d.X(g.start)} 0H${Math.max(d.X(g.start) + 2, d.X(g.start + g.seconds))}V${H}H${d.X(g.start)}Z`} fill={color.mark} fillOpacity={0.55} />}
        <Path d={d.area} fill="url(#p)" />
        <Path d={d.all} fill="none" stroke="#9BAABC" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
        <Path d={d.down} fill="none" stroke={color.brand} strokeWidth={2.4} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </Svg>
      <View style={s.row}><T kind="small" style={s.grow}>{num(d.lo)} bis {num(d.hi)} m Seehöhe</T><View style={[s.key, { backgroundColor: color.brand }]} /><T kind="small">Abfahrt</T><View style={[s.key, { backgroundColor: '#9BAABC' }]} /><T kind="small">Lift, Pause</T></View>
    </View>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexGrow: 0, flexShrink: 1 },
  hero: { padding: 22, gap: 18, borderRadius: 28 },
  onDark: { backgroundColor: 'rgba(255,255,255,0.92)' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, rowGap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tight: { paddingHorizontal: 10 },
  small: { minHeight: 44, paddingHorizontal: 16 },
  day: { padding: 18, gap: 14 },
  pill: { flexDirection: 'row', gap: 5, alignItems: 'center', backgroundColor: '#FDE8EA', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  body: { padding: 18, paddingTop: 12, gap: 14 },
  live: { width: 11, height: 11, borderRadius: 6, backgroundColor: color.bad },
  shareRow: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 52, paddingHorizontal: 16, borderRadius: 18, backgroundColor: color.ice },
  buttons: { flexDirection: 'row', gap: 10 },
  segment: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 14, minHeight: 56 },
  mark: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  key: { width: 14, height: 3, borderRadius: 2, marginLeft: 6 },
  pocket: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', userSelect: 'none' },
  pocketBig: { fontFamily: font.title, fontSize: 48, color: '#8A8A8A' },
  pocketText: { fontFamily: font.body, fontSize: 16, color: '#767676' },
});
