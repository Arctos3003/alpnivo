import { useEffect, useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { clock, date, duration, kmh, metres, num } from './format';
import { color, grade } from './theme';
import { gpx, type Day, type Segment, type Stats } from './track/analyse';
import { finish, importGpx, remove, resume, start, useTrack, type Saved } from './track/store';

const ask = (title: string, text: string, action: string, yes: () => void) =>
  Platform.OS === 'web'
    ? window.confirm(`${title}\n${text}`) && yes()
    : Alert.alert(title, text, [{ text: 'Abbrechen', style: 'cancel' }, { text: action, style: 'destructive', onPress: yes }]);

export function Button({ label, onPress, kind = 'plain' }: { label: string; onPress: () => void; kind?: 'main' | 'plain' | 'stop' }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.button, s[kind], pressed && { opacity: 0.75 }]}>
      <Text style={[s.buttonText, kind !== 'plain' && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

function Numbers({ stats, since }: { stats: Stats; since?: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => tick((n) => n + 1), 10_000);
    return () => clearInterval(t);
  }, [since]);
  const facts = [
    ['Abfahrten', num(stats.runs)], ['Höhenmeter bergab', `${num(stats.down)} m`],
    ['Strecke', metres(stats.dist)], ['Höchsttempo', kmh(stats.top)],
    ['Auf der Piste', duration(stats.skiing)], since ? ['Seit Start', duration(Date.now() / 1000 - since)] : ['Im Lift', duration(stats.riding)],
  ];
  return (
    <View style={s.facts}>
      {facts.map(([k, v]) => <View key={k} style={s.fact}><Text style={s.sub}>{k}</Text><Text style={s.value}>{v}</Text></View>)}
    </View>
  );
}

const none: Stats = { runs: 0, lifts: 0, dist: 0, down: 0, top: 0, skiing: 0, riding: 0, missing: 0 };

/** Leiste am unteren Rand: Start, laufende Aufzeichnung oder unterbrochener Tag. */
export function Recorder({ onDays, onSaved }: { onDays: () => void; onSaved: (d: Saved) => void }) {
  const t = useTrack();
  const [pocket, setPocket] = useState(false);
  const [empty, setEmpty] = useState(false);
  const stop = () => ask('Skitag beenden?', 'Der Tag wird auf diesem Gerät gespeichert.', 'Beenden', async () => {
    const saved = await finish();
    if (saved) onSaved(saved); else setEmpty(true);
  });
  const stats = t.day?.stats ?? none;
  if (t.status === 'loading') return null;
  return (
    <View style={s.recorder}>
      {t.problem && <Text style={s.problem} accessibilityRole="alert">{t.problem}</Text>}
      {empty && t.status === 'idle' && <Text style={s.problem}>Zu wenig GPS-Punkte, deshalb wurde nichts gespeichert.</Text>}
      {(t.status === 'idle' || t.status === 'starting') && (
        <View style={s.buttons}>
          <Button kind="main" label={t.status === 'starting' ? 'Startet …' : 'Skitag starten'} onPress={() => { setEmpty(false); start(); }} />
          <Button label="Meine Tage" onPress={onDays} />
        </View>
      )}
      {t.status === 'interrupted' && (
        <>
          <Text style={s.text}>Deine Aufzeichnung von {clock(t.since)} wurde unterbrochen. Bis dahin ist alles gespeichert.</Text>
          <View style={s.buttons}><Button kind="main" label="Fortsetzen" onPress={() => resume()} /><Button label="Beenden" onPress={stop} /></View>
        </>
      )}
      {t.status === 'recording' && (
        <>
          <Numbers stats={stats} since={t.since} />
          {!t.day && <Text style={s.text}>Warte auf GPS …</Text>}
          {!t.background && <Text style={s.sub}>Lass die App offen und sperre das Handy nicht. Für die Jackentasche gibt es den Taschenmodus.</Text>}
          <View style={s.buttons}>
            {!t.background && <Button kind="main" label="Taschenmodus" onPress={() => setPocket(true)} />}
            <Button kind="stop" label="Beenden" onPress={stop} />
          </View>
        </>
      )}
      <Pocket open={pocket && t.status === 'recording'} stats={stats} onClose={() => setPocket(false)} />
    </View>
  );
}

/** Schwarzer Bildschirm: spart Akku bei OLED und ignoriert Berührungen in der Tasche. */
function Pocket({ open, stats, onClose }: { open: boolean; stats: Stats; onClose: () => void }) {
  return (
    <Modal visible={open} animationType="fade" onRequestClose={() => {}} supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={s.pocket} delayLongPress={1500} onLongPress={onClose} accessibilityRole="button" accessibilityLabel="Zum Entsperren gedrückt halten">
        <Text style={s.pocketBig}>{num(stats.down)} m</Text>
        <Text style={s.pocketText}>{num(stats.runs)} Abfahrten, {kmh(stats.top)}</Text>
        <Text style={[s.pocketText, { marginTop: 40 }]}>Zum Entsperren gedrückt halten</Text>
      </Pressable>
    </Modal>
  );
}

export function DayList({ onOpen }: { onOpen: (d: Saved) => void }) {
  const { saved } = useTrack();
  const [error, setError] = useState<string | null>(null);
  const pick = () => {
    const input = document.createElement('input');
    input.type = 'file'; // ohne Filter: iOS graut GPX-Dateien sonst aus
    input.onchange = async () => {
      setError(null);
      try { if (input.files?.[0]) onOpen(await importGpx(await input.files[0].text())); }
      catch (e) { setError((e as Error).message); }
    };
    input.click();
  };
  const importer = Platform.OS === 'web' && (
    <View style={s.importer}>
      {error && <Text style={s.problem} accessibilityRole="alert">{error}</Text>}
      <View style={s.buttons}><Button label="GPX-Datei einlesen" onPress={pick} /></View>
    </View>
  );
  if (!saved.length) return <View><Text style={s.pad}>Noch keine Skitage. Starte die Aufzeichnung am Lift und beende sie nach der letzten Abfahrt, oder lies eine Aufzeichnung aus einer anderen App ein.</Text>{importer}</View>;
  const total = saved.reduce((x, d) => x + d.stats.down, 0);
  return (
    <ScrollView>
      <Text style={s.pad}>{saved.length === 1 ? '1 Skitag' : `${saved.length} Skitage`}, zusammen {num(total)} Höhenmeter</Text>
      {saved.map((d) => (
        <Pressable key={d.id} accessibilityRole="button" style={s.row} onPress={() => onOpen(d)}>
          <Text style={s.rowTitle}>{date(d.start)}</Text>
          <Text style={s.sub}>{d.stats.runs === 1 ? '1 Abfahrt' : `${d.stats.runs} Abfahrten`}, {num(d.stats.down)} Höhenmeter, {kmh(d.stats.top)}</Text>
        </Pressable>
      ))}
      {importer}
    </ScrollView>
  );
}

export function DayDetail({ entry, day, picked, onPick, onGone }: {
  entry: Saved; day: Day | null; picked: number | null; onPick: (i: number | null) => void; onGone: () => void;
}) {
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
  let runs = 0, lifts = 0;
  return (
    <ScrollView contentContainerStyle={s.body}>
      <Text style={s.h1} accessibilityRole="header">{date(entry.start)}</Text>
      <Text style={s.sub}>{clock(entry.start)} bis {clock(entry.end)}</Text>
      <Numbers stats={entry.stats} />
      {entry.stats.missing > 120 && <Text style={s.problem}>{duration(entry.stats.missing)} fehlen, weil es kein GPS gab oder die App geschlossen war.</Text>}
      {day && !day.segments.length && <Text style={s.text}>Keine Lifte oder Abfahrten erkannt. Dafür braucht es Höhendaten, die manche Geräte nicht liefern.</Text>}
      {day?.segments.map((g: Segment, i) => {
        const lift = g.kind === 'lift';
        const name = lift ? `Lift ${++lifts}` : `Abfahrt ${++runs}`;
        return (
          <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: picked === i }} style={[s.segment, picked === i && s.picked]} onPress={() => onPick(picked === i ? null : i)}>
            <View style={[s.stripe, { backgroundColor: lift ? '#6B3FA0' : grade.rot.color }]} />
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>{name}<Text style={s.sub}>  {clock(g.start)}</Text></Text>
              <Text style={s.sub}>{num(g.vert)} Höhenmeter, {duration(g.seconds)}{lift ? '' : `, ${metres(g.dist)}, ${kmh(g.top)}`}</Text>
            </View>
          </Pressable>
        );
      })}
      <View style={s.buttons}>
        {Platform.OS === 'web' && <Button label="Als GPX sichern" onPress={save} />}
        <Button label="Löschen" onPress={() => ask('Skitag löschen?', 'Das lässt sich nicht rückgängig machen.', 'Löschen', () => remove(entry.id).then(onGone))} />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  recorder: { backgroundColor: color.paper, borderRadius: 10, padding: 10, gap: 8, boxShadow: '0 2px 14px rgba(20, 36, 58, 0.18)' },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 2 },
  button: { flex: 1, minHeight: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  main: { backgroundColor: color.brand }, plain: { backgroundColor: color.snow }, stop: { backgroundColor: color.ink },
  buttonText: { fontSize: 16, fontWeight: '600', color: color.ink },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, paddingHorizontal: 6 },
  fact: { width: '50%' },
  sub: { fontSize: 14, color: color.soft, fontWeight: '400' },
  text: { fontSize: 15, lineHeight: 21, color: color.ink },
  value: { fontSize: 19, fontWeight: '600', color: color.ink, fontVariant: ['tabular-nums'] },
  problem: { fontSize: 14, lineHeight: 20, color: color.ink, backgroundColor: '#FFF3C2', padding: 10, borderRadius: 8 },
  importer: { padding: 16, paddingTop: 4, gap: 8 },
  pad: { padding: 16, fontSize: 15, lineHeight: 22, color: color.ink },
  row: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: color.line },
  rowTitle: { fontSize: 16, fontWeight: '600', color: color.ink },
  body: { padding: 16, paddingTop: 4, gap: 8 },
  h1: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: color.ink },
  segment: { flexDirection: 'row', gap: 10, paddingVertical: 8, paddingRight: 8, borderRadius: 6 },
  picked: { backgroundColor: '#FFF3C2' },
  stripe: { width: 5, borderRadius: 3 },
  pocket: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', userSelect: 'none' },
  pocketBig: { fontSize: 44, color: '#8A8A8A', fontVariant: ['tabular-nums'] },
  pocketText: { fontSize: 16, color: '#767676' },
});
