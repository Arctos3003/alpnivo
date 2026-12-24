import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, FlatList, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { areaOf, areas, built, find, km, search, title } from './data';
import { metres, num } from './format';
import SkiMap from './SkiMap';
import { color, grade } from './theme';
import type { Day } from './track/analyse';
import { load, useTrack, type Saved } from './track/store';
import { DayDetail, DayList, Recorder } from './TrackPanel';
import type { Area, Box, Item, Track } from './types';

const STARS = 'alpnivo:favoriten';

// Die Nummer steht schon im farbigen Schild daneben.
const label = (i: Item) => (i.kind === 'run' && i.value.name) || title(i);

export default function App() {
  return (
    <SafeAreaProvider>
      <Home />
    </SafeAreaProvider>
  );
}

const boxOf = (p: { lng: number; lat: number }[]): Box => {
  const b: Box = [180, 90, -180, -90];
  for (const { lng, lat } of p) { b[0] = Math.min(b[0], lng); b[1] = Math.min(b[1], lat); b[2] = Math.max(b[2], lng); b[3] = Math.max(b[3], lat); }
  return b;
};
function draw(day: Day, picked: number | null, live: boolean): Track {
  const path = (from: number, to: number) => day.points.slice(from, to + 1).map((p): [number, number] => [p.lng, p.lat]);
  const last = day.points.at(-1);
  return {
    lines: [
      { kind: 'rest', on: false, path: path(0, day.points.length - 1) },
      ...day.segments.map((g, i) => ({ kind: g.kind, on: i === picked, path: path(g.from, g.to) })),
    ],
    me: live && last ? [last.lng, last.lat] : null, dim: !live,
  };
}

function Home() {
  const { width, height } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const wide = width >= 800;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(wide);
  const [item, setItem] = useState<Item | null>(null);
  const [stars, setStars] = useState<string[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(STARS).then((s) => s && setStars(JSON.parse(s))).catch(() => {});
  }, []);
  const star = (id: string) => {
    const next = stars.includes(id) ? stars.filter((x) => x !== id) : [...stars, id];
    setStars(next);
    AsyncStorage.setItem(STARS, JSON.stringify(next)).catch(() => {});
  };

  // Skitage: Liste, ein geöffneter Tag und darin ein ausgewählter Abschnitt
  const rec = useTrack();
  const [days, setDays] = useState(false);
  const [entry, setEntry] = useState<Saved | null>(null);
  const [day, setDay] = useState<Day | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const openDay = useCallback((d: Saved | null) => { setEntry(d); setDay(null); setPicked(null); setItem(null); setOpen(false); }, []);
  useEffect(() => {
    if (!entry) return;
    let active = true;
    load(entry.id).then((d) => active && setDay(d)).catch(() => {});
    return () => { active = false; };
  }, [entry]);
  const track = useMemo(
    () => (entry ? day && draw(day, picked, false) : rec.status === 'recording' && rec.day ? draw(rec.day, null, true) : null),
    [entry, day, picked, rec.status, rec.day],
  );

  const choose = useCallback((next: Item | null) => {
    setItem(next);
    if (next) { setDays(false); setEntry(null); setDay(null); }
    if (next) setOpen(false);
  }, []);
  const onPick = useCallback(async (id: string | null) => { if (!entry) choose(id ? find(id) : null); }, [choose, entry]);

  const sheet = Math.round(height * 0.42);
  // Nur der erste Punkt: Danach bewegst du die Karte selbst.
  const here = rec.status === 'recording' ? rec.day?.points[0] ?? null : null;
  const target = useMemo(() => {
    const pad = wide ? { left: 380, bottom: 0 } : { left: 0, bottom: sheet };
    if (item) return { id: item.value.id, box: item.value.box, pad };
    if (!entry && here) return { id: '', box: boxOf([{ lng: here.lng - 0.012, lat: here.lat - 0.008 }, { lng: here.lng + 0.012, lat: here.lat + 0.008 }]), pad };
    if (!day?.points.length) return null;
    const g = picked === null ? null : day.segments[picked];
    return { id: '', box: boxOf(g ? day.points.slice(g.from, g.to + 1) : day.points), pad };
  }, [item, entry, here, day, picked, wide, sheet]);
  const results = useMemo<Item[]>(() => {
    if (query.trim()) return search(query);
    const fav = areas.filter((a) => stars.includes(a.id));
    return [...fav, ...areas.filter((a) => !stars.includes(a.id))].map((value) => ({ kind: 'area', value }));
  }, [query, stars]);
  const showSearch = () => { setDays(false); setEntry(null); setDay(null); setOpen(true); };
  const listing = !days && !entry && (open || (wide && !item));
  const dayPanel = (days || entry) && (
    <View style={[s.detail, !wide && s.flat]}>
      <View style={s.dayHead}>
        {entry && <Pressable style={s.back} accessibilityRole="button" onPress={() => { openDay(null); setDays(true); }}><Text style={s.linkText}>Alle Tage</Text></Pressable>}
        <Text style={[s.rowTitle, s.grow]}>{entry ? '' : 'Meine Tage'}</Text>
        <Pressable style={s.icon} accessibilityRole="button" accessibilityLabel="Schließen" onPress={() => { openDay(null); setDays(false); }}><Text style={s.iconText}>✕</Text></Pressable>
      </View>
      {entry
        ? <DayDetail entry={entry} day={day} picked={picked} onPick={setPicked} onGone={() => { openDay(null); setDays(true); }} />
        : <DayList onOpen={openDay} />}
    </View>
  );
  const [dock, setDock] = useState(0);
  const covered = wide ? 0 : item || dayPanel ? sheet : dock + 10;
  const recorder = (
    <Recorder
      onDays={() => { openDay(null); setDays(true); }}
      onSaved={openDay}
    />
  );

  return (
    <View style={s.fill}>
      <StatusBar style="dark" />
      <View style={s.fill}>
        <SkiMap dom={{ style: { flex: 1 }, scrollEnabled: false }} target={target} wide={wide} track={track} covered={covered} onPick={onPick} />
      </View>

      <View style={[s.panel, wide ? s.side : s.top, !wide && { top: inset.top + 10 }, !wide && listing && { bottom: inset.bottom + 10 }]} pointerEvents="box-none">
        {wide && (
          <View style={s.brand}>
            <Image source={require('../assets/mark.png')} style={s.mark} accessible={false} />
            <Image source={require('../assets/wordmark.png')} style={s.wordmark} resizeMode="contain" accessibilityLabel="AlpNivo" />
          </View>
        )}
        <View style={s.bar}>
          {!wide && !listing && <Image source={require('../assets/mark.png')} style={[s.mark, s.markInBar]} accessibilityLabel="AlpNivo" />}
          <TextInput
            style={s.input} value={query} placeholder="Skigebiet, Piste oder Lift suchen" placeholderTextColor={color.soft}
            onChangeText={(t) => { setQuery(t); showSearch(); }} onFocus={showSearch}
            accessibilityLabel="Skigebiet, Piste oder Lift suchen" autoCorrect={false} returnKeyType="search"
          />
          {(query !== '' || (open && !wide)) && (
            <Pressable style={s.icon} accessibilityRole="button" accessibilityLabel="Suche schließen" onPress={() => { setQuery(''); setOpen(false); }}>
              <Text style={s.iconText}>✕</Text>
            </Pressable>
          )}
        </View>
        {listing && (
          <FlatList
            style={s.list} data={results} keyExtractor={(i) => i.value.id} keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={s.empty}>Nichts gefunden. Probier den Namen des Skigebiets, zum Beispiel „Ischgl“.</Text>}
            ListFooterComponent={<Text style={s.note}>Pistendaten vom {built.split('-').reverse().join('.')}. Es wird nicht angezeigt, ob Pisten und Lifte gerade offen sind.</Text>}
            renderItem={({ item: i }) => <Row item={i} starred={stars.includes(i.value.id)} onPress={() => choose(i)} />}
          />
        )}
        {wide && item && !listing && <Detail item={item} starred={stars.includes(item.value.id)} onStar={star} onClose={() => setItem(null)} onArea={choose} />}
        {wide && dayPanel}
        {wide && <View style={s.dock}>{recorder}</View>}
      </View>

      {!wide && !item && !open && !dayPanel && <View style={[s.bottom, { bottom: inset.bottom + 10 }]} onLayout={(e) => setDock(e.nativeEvent.layout.height)}>{recorder}</View>}
      {!wide && dayPanel && <View style={[s.sheet, { height: sheet + inset.bottom, paddingBottom: inset.bottom }]}>{dayPanel}</View>}
      {!wide && item && !open && (
        <View style={[s.sheet, { maxHeight: sheet + inset.bottom, paddingBottom: inset.bottom }]}>
          <Detail item={item} starred={stars.includes(item.value.id)} onStar={star} onClose={() => setItem(null)} onArea={choose} />
        </View>
      )}
    </View>
  );
}

function Row({ item, starred, onPress }: { item: Item; starred: boolean; onPress: () => void }) {
  const area = areaOf(item);
  const sub =
    item.kind === 'area' ? [item.value.region, `${num(km(item.value))} km Pisten`, `${item.value.lifts} Lifte`]
    : item.kind === 'run' ? [grade[item.value.grade].label, area?.name]
    : [item.value.type, area?.name];
  return (
    <Pressable style={({ pressed }) => [s.row, pressed && s.pressed]} onPress={onPress} accessibilityRole="button">
      <Badge item={item} />
      <View style={s.grow}>
        <Text style={s.rowTitle} numberOfLines={1}>{label(item)}{starred ? '  ★' : ''}</Text>
        <Text style={s.sub} numberOfLines={1}>{sub.filter(Boolean).join(', ')}</Text>
      </View>
    </Pressable>
  );
}

function Badge({ item }: { item: Item }) {
  if (item.kind === 'area') return null;
  const run = item.kind === 'run';
  return (
    <View style={[s.badge, run ? { backgroundColor: grade[item.value.grade].color } : s.liftBadge]}>
      <Text style={s.badgeText} numberOfLines={1}>{run ? (item.value.ref ?? '').slice(0, 4) : 'Lift'}</Text>
    </View>
  );
}

function Detail({ item, starred, onStar, onClose, onArea }: {
  item: Item; starred: boolean; onStar: (id: string) => void; onClose: () => void; onArea: (i: Item) => void;
}) {
  const area = areaOf(item);
  const v = item.value;
  const facts: [string, string][] = [];
  if (item.kind !== 'area') {
    if (item.value.len) facts.push(['Länge', metres(item.value.len)]);
    if (v.lo !== null && v.hi !== null) facts.push(['Höhenmeter', `${num(v.hi - v.lo)} m`]);
  } else facts.push(['Pisten', `${num(km(item.value), 1)} km`], ['Lifte', String(item.value.lifts)]);
  if (v.lo !== null && v.hi !== null) facts.push(['Höhe', `${num(v.lo)}–${num(v.hi)} m`]);
  if (item.kind === 'run') {
    if (item.value.avg) facts.push(['Gefälle im Schnitt', `${item.value.avg} %`]);
    if (item.value.steep) facts.push(['Steilste 100 m', `${item.value.steep} %`]);
  }
  if (item.kind === 'lift') {
    if (item.value.persons) facts.push(['Personen', String(item.value.persons)]);
    if (item.value.perHour) facts.push(['Pro Stunde', num(item.value.perHour)]);
    if (item.value.seconds) facts.push(['Fahrzeit', `${num(item.value.seconds / 60, 1)} min`]);
  }
  return (
    <ScrollView style={s.detail} contentContainerStyle={s.detailBody}>
      <View style={s.head}>
        <Badge item={item} />
        <Text style={s.h1} accessibilityRole="header">{label(item)}</Text>
        {item.kind === 'area' && (
          <Pressable style={s.icon} onPress={() => onStar(v.id)} accessibilityRole="button" accessibilityLabel={starred ? 'Aus Favoriten entfernen' : 'Zu Favoriten'}>
            <Text style={s.iconText}>{starred ? '★' : '☆'}</Text>
          </Pressable>
        )}
        <Pressable style={s.icon} onPress={onClose} accessibilityRole="button" accessibilityLabel="Schließen"><Text style={s.iconText}>✕</Text></Pressable>
      </View>
      <Text style={s.sub}>{item.kind === 'area' ? item.value.region : item.kind === 'run' ? grade[item.value.grade].label : item.value.type}</Text>
      {area && (
        <Pressable onPress={() => onArea({ kind: 'area', value: area })} accessibilityRole="link" style={s.link}><Text style={s.linkText}>{area.name}</Text></Pressable>
      )}
      {item.kind === 'area' && <Mix area={item.value} />}
      <View style={s.facts}>
        {facts.map(([k, t]) => (
          <View key={k} style={s.fact}><Text style={s.sub}>{k}</Text><Text style={s.value}>{t}</Text></View>
        ))}
      </View>
      {item.kind === 'area' && item.value.web && (
        <Pressable onPress={() => Linking.openURL((item.value as Area).web!)} accessibilityRole="link" style={s.link}><Text style={s.linkText}>Website des Skigebiets</Text></Pressable>
      )}
    </ScrollView>
  );
}

function Mix({ area }: { area: Area }) {
  const parts = (['blau', 'rot', 'schwarz', 'route'] as const).filter((k) => area.km[k] > 0);
  if (!parts.length) return null;
  return (
    <View>
      <View style={s.mix}>{parts.map((k) => <View key={k} style={{ flex: area.km[k], backgroundColor: grade[k].color }} />)}</View>
      <View style={s.legend}>
        {parts.map((k) => (
          <View key={k} style={s.legendItem}>
            <View style={[s.dot, { backgroundColor: grade[k].color }]} />
            <Text style={s.sub}>{grade[k].label} {num(area.km[k], 1)} km</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// flexGrow statt flex: Die Kurzform wird im Web von flexGrow: 0 in „detail“ überschrieben.
const flat = { marginTop: 0, flexGrow: 1, flexShrink: 1, flexBasis: 0 };
const shadow = { boxShadow: '0 2px 14px rgba(20, 36, 58, 0.18)' };
const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.snow },
  grow: { flex: 1, minWidth: 0 },
  panel: { position: 'absolute' },
  side: { left: 16, top: 16, bottom: 16, width: 360 },
  top: { left: 10, right: 10 },
  bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: color.paper, borderRadius: 10, ...shadow },
  input: { flex: 1, minWidth: 0, height: 50, paddingHorizontal: 16, fontSize: 16, color: color.ink },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 20, color: color.ink },
  list: { marginTop: 8, flexShrink: 1, flexGrow: 0, backgroundColor: color.paper, borderRadius: 10, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: color.line },
  pressed: { backgroundColor: color.snow },
  rowTitle: { fontSize: 16, fontWeight: '600', color: color.ink },
  sub: { fontSize: 14, color: color.soft, marginTop: 1 },
  empty: { padding: 16, fontSize: 15, lineHeight: 22, color: color.ink },
  note: { padding: 16, fontSize: 13, lineHeight: 18, color: color.soft },
  badge: { minWidth: 34, height: 26, paddingHorizontal: 5, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  liftBadge: { backgroundColor: '#6B3FA0', borderRadius: 5 },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: color.paper, borderTopLeftRadius: 14, borderTopRightRadius: 14, ...shadow },
  flat,
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8, backgroundColor: color.paper, borderRadius: 10, ...shadow },
  mark: { width: 34, height: 34, borderRadius: 8 },
  markInBar: { marginLeft: 8, marginRight: -6 },
  wordmark: { width: 100, height: 26 },
  dock: { marginTop: 'auto', paddingTop: 8 },
  bottom: { position: 'absolute', left: 10, right: 10 },
  dayHead: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16 },
  back: { minHeight: 44, justifyContent: 'center' },
  detail: { flexGrow: 0, flexShrink: 1, marginTop: 8, backgroundColor: color.paper, borderRadius: 10 },
  detailBody: { padding: 16, paddingTop: 8, gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  h1: { flex: 1, fontSize: 21, lineHeight: 27, fontWeight: '700', color: color.ink },
  link: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontSize: 15, color: '#0A58A8', textDecorationLine: 'underline' },
  mix: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 8 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, marginTop: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, marginTop: 8 },
  fact: { width: '50%', paddingRight: 8 },
  value: { fontSize: 18, fontWeight: '600', color: color.ink, fontVariant: ['tabular-nums'] },
});
