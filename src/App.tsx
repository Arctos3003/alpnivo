import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { Image, Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { refresh, useCloud, type Live, type Profile } from './cloud';
import { areas, find, loadTours, search, visible } from './data';
import { ago, num } from './format';
import { Icon, type IconName } from './Icon';
import { Intro, introDone } from './Intro';
import { autoLocate, clearProblem, locate, pickLocate, unfollow, useLocate } from './locate';
import { usePlaces } from './places';
import { AuthForm, PasswordDialog } from './screens/Auth';
import { DayDetail, DayHome, Recording } from './screens/Day';
import { Friends } from './screens/Friends';
import { Detail, FriendCard, Results } from './screens/MapPanel';
import { MapSettings, Me } from './screens/Me';
import { PlacesDialogs, Strip } from './screens/Places';
import { useSettings } from './settings';
import SkiMap from './SkiMap';
import './sync';
import { color, font, glass, lift } from './theme';
import type { Day } from './track/analyse';
import { load, useTrack, type Saved } from './track/store';
import type { Box, Item, Pin, Target, Track } from './types';
import { Appear, Asker, Button, Dialog, Press, Round, T, toast, Toaster } from './ui';

const GUEST = 'alpnivo:ohne-konto';
type Tab = 'karte' | 'tag' | 'freunde' | 'ich';
const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: 'karte', label: 'Karte', icon: 'map' }, { key: 'tag', label: 'Skitag', icon: 'mountain' },
  { key: 'freunde', label: 'Freunde', icon: 'people' }, { key: 'ich', label: 'Ich', icon: 'person' },
];
const TITLES: Record<Tab, string> = { karte: 'Karte', tag: 'Skitag', freunde: 'Freunde', ich: 'Ich' };

export default function App() {
  const [ready, failed] = useFonts({
    [font.body]: require('@expo-google-fonts/figtree/400Regular/Figtree_400Regular.ttf'), [font.medium]: require('@expo-google-fonts/figtree/500Medium/Figtree_500Medium.ttf'),
    [font.bold]: require('@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.ttf'), [font.strong]: require('@expo-google-fonts/figtree/700Bold/Figtree_700Bold.ttf'),
    [font.title]: require('@expo-google-fonts/quicksand/700Bold/Quicksand_700Bold.ttf'),
  });
  return <SafeAreaProvider>{(ready || failed) && <Home />}</SafeAreaProvider>;
}

const around = ([x, y]: [number, number], r = 0.011): Box => [x - r, y - r * 0.68, x + r, y + r * 0.68];
const boxOf = (p: { lng: number; lat: number }[]): Box => {
  const b: Box = [180, 90, -180, -90];
  for (const { lng, lat } of p) { b[0] = Math.min(b[0], lng); b[1] = Math.min(b[1], lat); b[2] = Math.max(b[2], lng); b[3] = Math.max(b[3], lat); }
  return b;
};
function draw(day: Day, picked: number | null, live: boolean): Track {
  const path = (from: number, to: number) => day.points.slice(from, to + 1).map((p): [number, number] => [p.lng, p.lat]);
  return {
    lines: [
      { kind: 'rest', on: false, path: path(0, day.points.length - 1) },
      ...day.segments.map((g, i) => ({ kind: g.kind, on: i === picked, path: path(g.from, g.to) })),
    ],
    dim: !live,
  };
}

const DOM = { style: { flex: 1 }, scrollEnabled: false };
/** Eigener Baustein: Standort und Kompass melden sich mehrmals pro Sekunde und sollen nur die Karte neu zeichnen, nicht die ganze App. */
const LiveMap = memo(function LiveMap({ last, follow, ...rest }: Omit<ComponentProps<typeof SkiMap>, 'pins' | 'dom'> & { last: { lng: number; lat: number } | null }) {
  const { here } = useLocate(), { live, friends } = useCloud();
  const pins = useMemo<Pin[]>(() => {
    const list: Pin[] = live.flatMap((l) => {
      const p = friends.find((f) => f.id === l.user_id);
      return p && Date.parse(l.expires_at) > Date.now() ? [{ id: p.id, name: p.name, color: p.color, at: [l.lng, l.lat] as [number, number] }] : [];
    });
    if (here) list.push({ id: 'ich', name: '', color: color.brand, at: here.at, me: true, acc: here.acc, heading: here.heading });
    else if (last) list.push({ id: 'ich', name: '', color: color.brand, at: [last.lng, last.lat], me: true });
    return list;
  }, [live, friends, here, last]);
  return <SkiMap dom={DOM} pins={pins} follow={follow} {...rest} />;
});

function Home() {
  const { width, height } = useWindowDimensions();
  const inset = useSafeAreaInsets();
  const wide = width >= 800;
  const cloud = useCloud(), settings = useSettings(), rec = useTrack(), { ready: placesReady, stars, start, off } = usePlaces();
  const locating = pickLocate((p) => p.on), following = pickLocate((p) => p.follow), problem = pickLocate((p) => p.problem);
  const [tab, setTab] = useState<Tab>('karte');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [item, setItem] = useState<Item | null>(null);
  const [friend, setFriend] = useState<{ l: Live; p: Profile } | null>(null);
  const [layers, setLayers] = useState(false);
  const [guest, setGuest] = useState<boolean | null>(null);
  const [form, setForm] = useState<'neu' | 'ein' | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [, toursReady] = useState(0);

  useEffect(() => {
    AsyncStorage.getItem(GUEST).then((s) => setGuest(s === '1')).catch(() => setGuest(true));
  }, []);
  useEffect(() => { if (settings.tours) loadTours().then(() => toursReady((n) => n + 1)).catch(() => toast('Die Skitouren konnten nicht geladen werden.')); }, [settings.tours]);
  useEffect(() => { if (!settings.tours && item?.kind === 'tour') setItem(null); }, [settings.tours, item]);
  useEffect(() => { if (problem) { toast(problem); clearProblem(); } }, [problem]);
  // Freunde auf der Karte aktuell halten, aber nur solange die App offen ist
  useEffect(() => {
    if (cloud.status !== 'in') return;
    const i = setInterval(() => { if (Platform.OS !== 'web' || !document.hidden) refresh(); }, 30_000);
    return () => clearInterval(i);
  }, [cloud.status]);
  const allowed = guest === true || cloud.status === 'in';
  useEffect(() => { if (allowed) autoLocate(); }, [allowed]);
  const stay = () => { setGuest(true); AsyncStorage.setItem(GUEST, '1').catch(() => {}); };
  const welcome = guest === false && cloud.status === 'out';
  useEffect(() => { if (cloud.status === 'in') stay(); }, [cloud.status]);
  useEffect(() => { if (cloud.invite && cloud.status === 'in') setTab('freunde'); }, [cloud.invite, cloud.status]);

  // Die Startanimation endet, sobald die Karte steht, spätestens aber nach ein paar Sekunden.
  const started = guest !== null && placesReady && cloud.status !== 'loading' && mapReady;
  useEffect(() => { if (started) introDone(); }, [started]);
  useEffect(() => { const t = setTimeout(introDone, 8000); return () => clearTimeout(t); }, []);

  // Was die Karte zeigt, solange nichts ausgewählt ist: zuerst das Startgebiet, später auf Wunsch alle Favoriten
  const [view, setView] = useState<'start' | number | null>('start');
  const favourites = useMemo(() => stars.flatMap((id) => { const i = find(id); return i?.kind === 'area' ? [i.value.box] : []; }), [stars]);
  const all = useMemo<Box | null>(() => (favourites.length ? favourites.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) : null), [favourites]);
  const home = useMemo(() => { const i = start ? find(start) : null; return i?.kind === 'area' ? i.value : null; }, [start]);
  const first = useMemo(() => (home ? { box: home.box, near: true } : all ? { box: all, near: false } : null), [home, all]);

  // Ein geöffneter Skitag und darin ein ausgewählter Abschnitt
  const [entry, setEntry] = useState<Saved | null>(null);
  const [day, setDay] = useState<Day | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [replay, setReplay] = useState(0);
  const openDay = useCallback((d: Saved | null) => { setEntry(d); setDay(null); setFailed(false); setPicked(null); setReplay(0); setItem(null); setFriend(null); setOpen(false); setView(null); if (d) { unfollow(); setTab('tag'); } }, []);
  useEffect(() => {
    if (!entry) return;
    let active = true;
    load(entry.id).then((d) => active && setDay(d)).catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [entry]);

  const recording = rec.status === 'recording';
  const track = useMemo(() => (entry ? day && draw(day, picked, false) : recording && rec.day ? draw(rec.day, null, true) : null), [entry, day, picked, recording, rec.day]);
  // Beim Start der Aufzeichnung zeigt die Karte auch gleich den eigenen Standort.
  useEffect(() => { if (recording) { setTab('tag'); setEntry(null); setView(null); if (!locating && !rec.test) locate(); } }, [recording]);

  const choose = useCallback((next: Item | null) => { setItem(next); setFriend(null); setView(null); if (next) { setEntry(null); setDay(null); setOpen(false); setTab('karte'); unfollow(); } }, []);
  const onPick = useCallback(async (id: string | null) => { if (!entry) choose(id ? find(id) : null); }, [choose, entry]);
  const showFriend = useCallback((l: Live, p: Profile) => { setFriend({ l, p }); setItem(null); setView(null); setEntry(null); setOpen(false); setTab('karte'); unfollow(); }, []);
  const go = (next: Tab) => { if (next === tab && next === 'tag') setEntry(null); if (next !== 'tag') { setEntry(null); setDay(null); } if (next !== 'karte') { setItem(null); setFriend(null); } setOpen(false); setTab(next); };

  const nav = 64 + Math.max(inset.bottom, 8), sheet = Math.round(height * (entry ? 0.46 : 0.44));
  const [tall, setTall] = useState(0); // gemessene Höhe des Blatts unten
  // Ganzseitig sind auf dem Handy nur Ansichten, bei denen die Karte nichts beiträgt.
  const page = !wide && ((tab === 'tag' && !recording && !entry) || tab === 'freunde' || tab === 'ich');
  const strip = !wide && !page && tab === 'karte' && !item && !friend && !open;
  const [low, setLow] = useState(150); // gemessene Höhe der Favoritenleiste
  const sheetOpen = !wide && !page && (tab === 'tag' || ((!!item || !!friend) && !open));
  const target = useMemo<Target | null>(() => {
    const pad = wide ? { left: 400, bottom: 0 } : { left: 0, bottom: sheet + 40 };
    if (item) return { key: item.value.id, id: item.value.id, box: item.value.box, pad };
    if (friend) return { key: `f:${friend.p.id}:${friend.l.updated_at}`, id: '', box: around([friend.l.lng, friend.l.lat]), pad };
    if (!entry && view === 'start' && home) return { key: `start:${home.id}`, id: home.id, box: home.box, pad: wide ? pad : { left: 0, bottom: nav + 160 } };
    if (!entry && typeof view === 'number' && all) return { key: `alle:${view}`, id: '', box: all, pad: wide ? pad : { left: 0, bottom: nav + 160 }, flat: true };
    if (!day?.points.length || !entry) return null;
    const g = picked === null ? null : day.segments[picked];
    return { key: `t:${entry.id}:${picked}`, id: '', box: boxOf(g ? day.points.slice(g.from, g.to + 1) : day.points), pad };
  }, [item, friend, entry, day, picked, wide, sheet, view, home, all, nav]);

  const last = (recording && rec.day?.points.at(-1)) || null;
  const results = useMemo<{ items: Item[]; hidden: Item[] }>(() => {
    if (query.trim()) return search(query, { tours: settings.tours, off, stars });
    const list = [...areas.filter((a) => stars.includes(a.id)), ...areas.filter((a) => !stars.includes(a.id))].map((value): Item => ({ kind: 'area', value }));
    return { items: list.filter((i) => visible(i, off, stars)), hidden: list.filter((i) => !visible(i, off, stars)) };
  }, [query, stars, off, settings.tours]);
  const listing = tab === 'karte' && (open || (wide && !item && !friend));

  const end = useCallback(async () => setReplay(0), []);
  const moved = useCallback(async () => { unfollow(); setView(null); }, []);
  const overview = () => { setItem(null); setFriend(null); unfollow(); setView(Date.now()); };
  const shown = useCallback(async () => setMapReady(true), []);

  const searchBar = (
    <View style={[s.bar, glass, lift]}>
      {!wide && !open && <Image source={require('../assets/mark.png')} style={s.mark} accessibilityLabel="AlpNivo" />}
      {!wide && open && <Round icon="back" label="Suche schließen" onPress={() => { setQuery(''); setOpen(false); }} />}
      {wide && <View style={{ paddingLeft: 14 }}><Icon name="search" size={21} color={color.soft} /></View>}
      <TextInput
        style={s.input} value={query} placeholder={settings.tours ? 'Skigebiet, Piste, Lift, Tour' : 'Skigebiet, Piste oder Lift'} placeholderTextColor={color.soft}
        onChangeText={(t) => { setQuery(t); setItem(null); setFriend(null); setOpen(true); }} onFocus={() => { setItem(null); setFriend(null); setOpen(true); }}
        accessibilityLabel="Skigebiet, Piste oder Lift suchen" autoCorrect={false} returnKeyType="search"
      />
      {query !== '' && <Round icon="close" label="Suche leeren" onPress={() => setQuery('')} />}
    </View>
  );
  const detail = (bottom: number) => friend
    ? <FriendCard name={friend.p.name} tint={friend.p.color} bottom={bottom} onClose={() => setFriend(null)} lines={[friend.l.activity ?? 'Abseits von Pisten und Liften', [ago(friend.l.updated_at), friend.l.alt ? `${num(friend.l.alt)} m Seehöhe` : null, friend.l.runs ? `${num(friend.l.runs)} Abfahrten` : null].filter(Boolean).join(' · ')]} />
    : item && <Detail key={item.value.id} item={item} onClose={() => setItem(null)} onPick={choose} bottom={bottom} />;
  const daySheet = (bottom: number) => entry
    ? <DayDetail entry={entry} day={day} failed={failed} picked={picked} onPick={(i) => { setReplay(0); setPicked(i); }} onBack={() => openDay(null)} onReplay={() => setReplay(replay ? 0 : Date.now())} playing={!!replay} bottom={bottom} />
    : <Recording onSaved={openDay} bottom={bottom} />;
  const content: ReactNode = tab === 'tag' ? <DayHome onOpen={openDay} /> : tab === 'freunde' ? <Friends onShow={showFriend} /> : <Me />;
  const badge = cloud.incoming.length;
  const tabs = (
    <View style={[s.tabs, wide ? s.tabsWide : { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1, borderTopColor: 'rgba(1,30,69,0.08)', height: nav, paddingBottom: Math.max(inset.bottom, 8) }, !wide && glass]} accessibilityRole="tablist">
      {TABS.map((x) => {
        const on = x.key === tab;
        return (
          <Press key={x.key} role="tab" selected={on} label={x.key === 'freunde' && badge ? `Freunde, ${badge} neue Anfragen` : x.label} onPress={() => go(x.key)} style={s.tab}>
            <View style={[s.tabIcon, on && { backgroundColor: color.ice }]}>
              <Icon name={x.icon} size={23} color={on ? color.brand : color.soft} width={on ? 2.3 : 1.9} />
              {x.key === 'freunde' && badge > 0 && <View style={s.dot} />}
              {x.key === 'tag' && recording && <View style={s.dot} />}
            </View>
            <T style={{ fontFamily: on ? font.strong : font.medium, fontSize: 12, lineHeight: 15 }} c={on ? color.brand : color.soft}>{x.label}</T>
          </Press>
        );
      })}
    </View>
  );
  const side = 14, floor = wide ? 0 : sheetOpen ? tall || sheet : strip ? nav + low + 10 : nav;

  return (
    <View style={s.fill}>
      <StatusBar style="dark" />
      <View style={s.fill}>
        <LiveMap
          stars={stars} off={off} first={first} target={target} wide={wide && !welcome} look={settings.steep ? 'steil' : 'winter'} tours={settings.tours}
          track={track} last={last} follow={following && !entry} replay={replay} tour={welcome} still={settings.still || page} covered={welcome ? 0 : floor + (wide ? 0 : 8)}
          onPick={onPick} onMoved={moved} onReady={shown} onReplayEnd={end}
        />
      </View>

      {!welcome && !page && !(open && !wide) && (
        <View style={[s.controls, { right: 10, top: wide ? 16 : inset.top + (tab === 'karte' ? 76 : 12) }]} pointerEvents="box-none">
          <Round icon="layers" label="Kartenansicht" onPress={() => setLayers(true)} size={48} style={[glass, lift]} active={settings.tours || settings.steep} />
          <Round icon="locate" label={locating ? 'Zu meinem Standort' : 'Meinen Standort zeigen'} fill={following} onPress={() => { setItem(null); setFriend(null); setView(null); locate(); }} size={48} style={[glass, lift]} active={locating} />
        </View>
      )}

      {!wide && !welcome && !page && tab === 'karte' && (
        <View style={[s.top, { top: inset.top + 10, left: side, right: side }, open && { bottom: nav + 10 }]} pointerEvents="box-none">
          {searchBar}
          {listing && <View style={[s.drop, lift]}><Results {...results} stars={stars} onPick={choose} query={query} bottom={8} /></View>}
        </View>
      )}
      {strip && !welcome && (
        <View style={[s.strip, lift, { bottom: nav + 10 }]} onLayout={(e) => setLow(Math.round(e.nativeEvent.layout.height))}><Strip onPick={choose} onAll={overview} /></View>
      )}
      {sheetOpen && !welcome && (
        <Appear key={tab === 'tag' ? entry?.id ?? 'lauf' : item?.value.id ?? friend?.p.id} from={40} style={[s.sheet, lift, entry ? { height: sheet } : { maxHeight: tab === 'tag' ? Math.round(height * 0.62) : sheet }]}>
          <View style={s.shrink} onLayout={(e) => setTall(Math.round(e.nativeEvent.layout.height))}>
          <View style={s.grip} />
          {tab === 'tag' ? daySheet(nav) : detail(nav)}
          </View>
        </Appear>
      )}
      {page && !welcome && (
        <View style={[StyleSheet.absoluteFill, s.page]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: inset.top + 18, paddingBottom: nav + 24, paddingHorizontal: 16 }}>
            <Appear key={tab} style={s.stack}><T kind="h1" accessibilityRole="header">{TITLES[tab]}</T>{content}</Appear>
          </ScrollView>
        </View>
      )}
      {!wide && !welcome && tabs}

      {wide && !welcome && (
        <View style={[s.side, lift]}>
          <View style={s.brand}><Image source={require('../assets/mark.png')} style={s.brandMark} accessible={false} /><Image source={require('../assets/wordmark.png')} style={s.wordmark} resizeMode="contain" accessibilityLabel="AlpNivo" /></View>
          {tabs}
          <View style={s.sideBody}>
            {tab === 'karte' ? <><View style={{ padding: 14, paddingBottom: 4 }}>{searchBar}</View>{listing ? <Results {...results} stars={stars} onPick={choose} query={query} bottom={14} top={<View style={s.stripWide}><Strip onPick={choose} onAll={overview} /></View>} /> : detail(0)}</>
              : tab === 'tag' && (entry || recording) ? daySheet(0)
              : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, paddingBottom: 28 }}><Appear key={tab} style={s.stack}>{content}</Appear></ScrollView>}
          </View>
        </View>
      )}

      {welcome && (
        <View style={[StyleSheet.absoluteFill, s.welcome, wide && s.welcomeWide]} pointerEvents="box-none">
          <ScrollView style={[s.welcomeCard, lift, wide && s.welcomeCardWide, { maxHeight: height - inset.top - 40 }]} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22, paddingBottom: 20 + inset.bottom, gap: 14 }}>
            <View style={s.brandRow}><Image source={require('../assets/mark.png')} style={s.welcomeMark} accessible={false} /><Image source={require('../assets/wordmark.png')} style={s.welcomeName} resizeMode="contain" accessibilityLabel="AlpNivo" /></View>
            <T style={{ marginBottom: 2 }}>{cloud.invite ? 'Du wurdest eingeladen! Erstell dein Konto, dann fahrt ihr gemeinsam.' : 'Österreichs Pisten in 3D, deine Skitage und deine Freunde in einer App.'}</T>
            {wide || form ? <AuthForm key={form} start={form ?? 'neu'} /> : (
              <>
                <Button label="Konto erstellen" onPress={() => setForm('neu')} />
                <Button kind="plain" label="Ich habe schon ein Konto" onPress={() => setForm('ein')} />
              </>
            )}
            <Button kind="ghost" label="Ohne Konto umsehen" onPress={stay} />
          </ScrollView>
        </View>
      )}
      <Dialog open={layers} onClose={() => setLayers(false)} title="Karte"><MapSettings bare onLeave={() => setLayers(false)} /></Dialog>
      <PlacesDialogs onDone={() => { if (tab === 'karte' && !item && !friend) overview(); }} />
      <PasswordDialog />
      <Asker />
      <Toaster bottom={(wide ? 0 : floor) + 24} />
      <Intro ready={started} />
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.snow },
  controls: { position: 'absolute', gap: 10 },
  top: { position: 'absolute' },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 54, borderRadius: 27, paddingHorizontal: 5 },
  input: { flex: 1, minWidth: 0, height: 52, paddingHorizontal: 10, fontFamily: font.medium, fontSize: 16, color: color.ink, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
  mark: { width: 38, height: 38, borderRadius: 13, marginLeft: 4 },
  drop: { marginTop: 10, backgroundColor: color.paper, borderRadius: 26, flexShrink: 1, overflow: 'hidden' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: color.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  shrink: { flexShrink: 1, minHeight: 0 },
  strip: { position: 'absolute', left: 10, right: 10, backgroundColor: color.paper, borderRadius: 24, overflow: 'hidden' },
  stripWide: { marginTop: 10, marginHorizontal: 2, backgroundColor: color.paper, borderRadius: 24, overflow: 'hidden' },
  grip: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: '#C9D5E1', marginTop: 9 },
  page: { backgroundColor: color.snow },
  stack: { gap: 16 },
  tabs: { flexDirection: 'row' },
  tabsWide: { paddingHorizontal: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: color.line },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 54 },
  tabIcon: { width: 54, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 3, right: 10, width: 10, height: 10, borderRadius: 5, backgroundColor: color.bad, borderWidth: 2, borderColor: '#fff' },
  side: { position: 'absolute', left: 16, top: 16, bottom: 16, width: 372, borderRadius: 28, backgroundColor: color.snow, overflow: 'hidden' },
  sideBody: { flex: 1, minHeight: 0 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6 },
  brandMark: { width: 38, height: 38, borderRadius: 11 },
  wordmark: { width: 112, height: 30 },
  welcome: { justifyContent: 'flex-end' },
  welcomeWide: { justifyContent: 'center', paddingLeft: 48 },
  welcomeCard: { flexGrow: 0, backgroundColor: 'rgba(255,255,255,0.96)', borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  welcomeCardWide: { width: 420, borderRadius: 32 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  welcomeMark: { width: 48, height: 48, borderRadius: 14 },
  welcomeName: { width: 138, height: 38 },
});
