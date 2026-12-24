// Suche, Trefferliste und Details zu Skigebiet, Piste, Lift oder Skitour
import { useMemo, useState, type ReactNode } from 'react';
import { FlatList, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { areaOf, built, districtsOf, km, title, waysOf } from '../data';
import { count, metres, num } from '../format';
import { Icon } from '../Icon';
import { setStart, showDistricts, toggleStar, usePlaces } from '../places';
import { color, font, grade, tour } from '../theme';
import type { Area, Item } from '../types';
import { Avatar, Button, Note, Press, Round, Segments, T, toast } from '../ui';

// Die Nummer steht schon im farbigen Schild daneben.
const label = (i: Item) => (i.kind === 'run' && i.value.name) || title(i);

export function Results({ items, hidden, stars, onPick, query, bottom, top }: { items: Item[]; hidden: Item[]; stars: string[]; onPick: (i: Item) => void; query: string; bottom: number; top?: ReactNode }) {
  const where = [...new Set(hidden.flatMap(districtsOf))];
  return (
    <FlatList
      style={s.list} data={items} keyExtractor={(i) => i.value.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bottom, paddingHorizontal: 8 }}
      ListHeaderComponent={query.trim() ? undefined : <>{top}<T kind="label" style={s.listHead}>{hidden.length ? `Eingeblendete Skigebiete (${items.length} von ${items.length + hidden.length})` : 'Alle Skigebiete in Österreich'}</T></>}
      ListEmptyComponent={hidden.length ? undefined : <T style={s.pad}>Nichts gefunden. Probier den Namen des Skigebiets, zum Beispiel „Ischgl“.</T>}
      ListFooterComponent={<>
        {query.trim() !== '' && hidden.length > 0 && (
          <Press style={s.reveal} onPress={() => showDistricts(where, true)}>
            <Icon name="layers" size={20} color={color.brand} />
            <View style={s.grow}><T kind="strong" c={color.brand}>{count(hidden.length, 'Treffer', 'Treffer')} in ausgeblendeten Bezirken</T><T kind="small" lines={2}>{where.slice(0, 4).join(', ')}{where.length > 4 ? ` und ${where.length - 4} weitere` : ''} einblenden</T></View>
          </Press>
        )}
        <T kind="small" style={s.pad}>Pistendaten vom {built.split('-').reverse().join('.')}. Ob Pisten und Lifte gerade offen sind, zeigt AlpNivo nicht an.</T></>}
      renderItem={({ item }) => <Row item={item} starred={stars.includes(item.value.id)} onPress={() => onPick(item)} />}
    />
  );
}

export function Row({ item, starred, onPress }: { item: Item; starred?: boolean; onPress: () => void }) {
  const area = areaOf(item);
  const sub =
    item.kind === 'area' ? [item.value.region, `${num(km(item.value))} km Pisten`, count(item.value.lifts, 'Lift', 'Lifte')]
    : item.kind === 'tour' ? ['Skitour', item.value.effort, metres(item.value.len)]
    : item.kind === 'run' ? [grade[item.value.grade].label, item.value.len ? metres(item.value.len) : null, area?.name]
    : [item.value.type, area?.name];
  return (
    <Press style={s.row} onPress={onPress}>
      <Badge item={item} />
      <View style={s.grow}>
        <T kind="strong" lines={1}>{label(item)}</T>
        <T kind="small" lines={1}>{sub.filter(Boolean).join(' · ')}</T>
      </View>
      {starred && <Icon name="star" size={18} color="#E0A400" fill />}
    </Press>
  );
}

function Badge({ item }: { item: Item }) {
  if (item.kind === 'area') return <View style={[s.badge, { backgroundColor: color.ice }]}><Icon name="mountain" size={22} color={color.brand} /></View>;
  if (item.kind === 'tour') return <View style={[s.badge, { backgroundColor: '#EFE7F9' }]}><Icon name="route" size={22} color={tour} /></View>;
  if (item.kind === 'lift') return <View style={[s.badge, { backgroundColor: '#E6ECF3' }]}><Icon name="cable" size={22} /></View>;
  const { ref, grade: g } = item.value;
  return (
    <View style={[s.badge, { backgroundColor: grade[g].color }]}>
      {ref ? <T c="#fff" style={{ fontFamily: font.strong, fontSize: ref.length > 3 ? 11 : 15 }} lines={1}>{ref.slice(0, 5)}</T> : <Icon name="route" size={20} color="#fff" />}
    </View>
  );
}

export function Detail({ item, onClose, onPick, bottom }: {
  item: Item; onClose: () => void; onPick: (i: Item) => void; bottom: number;
}) {
  const area = areaOf(item), v = item.value, { stars, start } = usePlaces(), starred = stars.includes(v.id), home = start === v.id;
  const facts: [string, string][] = [];
  if (item.kind === 'area') facts.push(['Pisten', `${num(km(item.value), 1)} km`], ['Lifte', String(item.value.lifts)]);
  else {
    if (item.value.len) facts.push(['Länge', metres(item.value.len)]);
    if (v.lo !== null && v.hi !== null) facts.push(['Höhenmeter', `${num(v.hi - v.lo)} m`]);
  }
  if (v.lo !== null && v.hi !== null) facts.push(['Höhe', `${num(v.lo)}–${num(v.hi)} m`]);
  if (item.kind === 'run' && item.value.avg) facts.push(['Gefälle im Schnitt', `${item.value.avg} %`]);
  if ((item.kind === 'run' || item.kind === 'tour') && item.value.steep) facts.push(['Steilste 100 m', `${item.value.steep} %`]);
  if (item.kind === 'tour' && item.value.effort) facts.push(['Schwierigkeit', item.value.effort]);
  if (item.kind === 'lift') {
    if (item.value.persons) facts.push(['Personen', String(item.value.persons)]);
    if (item.value.perHour) facts.push(['Pro Stunde', num(item.value.perHour)]);
    if (item.value.seconds) facts.push(['Fahrzeit', `${num(item.value.seconds / 60, 1)} min`]);
  }
  const sub = item.kind === 'area' ? item.value.region : item.kind === 'tour' ? 'Skitour abseits der Pisten' : item.kind === 'run' ? grade[item.value.grade].label : item.value.type;
  return (
    <ScrollView style={s.shrink} contentContainerStyle={[s.body, { paddingBottom: 18 + bottom }]}>
      <View style={s.head}>
        <Badge item={item} />
        <View style={s.grow}>
          <T kind="h2" accessibilityRole="header">{label(item)}</T>
          <T kind="small">{sub}</T>
        </View>
        {item.kind === 'area' && <Round icon="star" fill={starred} label={starred ? 'Aus Favoriten entfernen' : 'Zu Favoriten'} onPress={() => toggleStar(v.id)} />}
        <Round icon="close" label="Schließen" onPress={onClose} />
      </View>
      {area && (
        <Press role="link" onPress={() => onPick({ kind: 'area', value: area })} style={s.parent}>
          <Icon name="mountain" size={18} color={color.brand} /><T kind="strong" c={color.brand} style={s.grow} lines={1}>{area.name}</T><Icon name="next" size={18} color={color.brand} />
        </Press>
      )}
      {item.kind === 'area' && <Mix area={item.value} />}
      <View style={s.facts}>
        {facts.map(([k, t]) => <View key={k} style={s.fact}><T kind="small">{k}</T><T kind="h3">{t}</T></View>)}
      </View>
      {item.kind === 'tour' && (
        <>
          <Note>Touren sind nicht gesichert und nicht kontrolliert. Der Verlauf stammt aus OpenStreetMap und kann ungenau sein. Prüf vorher immer den Lawinenbericht.</Note>
          <Button kind="plain" icon="share" label="Lawinenbericht öffnen" onPress={() => Linking.openURL('https://www.lawinen.at')} />
        </>
      )}
      {item.kind === 'area' && (
        <Button kind="plain" icon={home ? 'check' : 'home'} label={home ? 'Karte startet hier' : 'Beim Öffnen hier starten'} style={home && { backgroundColor: color.ice }}
          onPress={() => { setStart(home ? null : v.id); toast(home ? 'Die Karte startet wieder mit allen Favoriten.' : `Die Karte startet jetzt bei ${item.value.name}.`); }} />
      )}
      {item.kind === 'area' && <Inside area={item.value} onPick={onPick} />}
      {item.kind === 'area' && item.value.web && <Button kind="plain" label="Website des Skigebiets" onPress={() => Linking.openURL((item.value as Area).web!)} />}
    </ScrollView>
  );
}

const byNumber = (a: { ref: string | null; name: string | null }, b: { ref: string | null; name: string | null }) => (a.ref ?? '~').localeCompare(b.ref ?? '~', 'de', { numeric: true }) || (a.name ?? '~').localeCompare(b.name ?? '~', 'de');
function Inside({ area, onPick }: { area: Area; onPick: (i: Item) => void }) {
  const [tab, setTab] = useState<'run' | 'lift'>('run');
  const [all, setAll] = useState(false);
  const ways = useMemo(() => waysOf(area), [area]);
  const items = useMemo<Item[]>(() => (tab === 'run'
    ? ways.runs.filter((r) => r.name || r.ref).sort(byNumber).map((value) => ({ kind: 'run', value }))
    : ways.lifts.filter((l) => l.name || l.ref).sort(byNumber).map((value) => ({ kind: 'lift', value }))), [ways, tab]);
  return (
    <View style={{ gap: 6 }}>
      <Segments value={tab} onChange={(k) => { setTab(k); setAll(false); }} options={[{ key: 'run', label: 'Pisten' }, { key: 'lift', label: 'Lifte' }]} />
      <View style={{ marginHorizontal: -10 }}>{items.slice(0, all ? 400 : 8).map((i) => <Row key={i.value.id} item={i} onPress={() => onPick(i)} />)}</View>
      {!items.length && <T kind="small">Dafür gibt es keine Namen in den Daten.</T>}
      {!all && items.length > 8 && <Button kind="ghost" label={`Alle ${items.length} anzeigen`} onPress={() => setAll(true)} />}
    </View>
  );
}

export function Mix({ area, slim }: { area: Area; slim?: boolean }) {
  const parts = (['blau', 'rot', 'schwarz', 'route'] as const).filter((k) => area.km[k] > 0);
  if (!parts.length) return null;
  if (slim) return <View style={[s.mix, { height: 6 }]}>{parts.map((k) => <View key={k} style={{ flex: area.km[k], backgroundColor: grade[k].color }} />)}</View>;
  return (
    <View style={{ gap: 8 }}>
      <View style={s.mix}>{parts.map((k) => <View key={k} style={{ flex: area.km[k], backgroundColor: grade[k].color }} />)}</View>
      <View style={s.legend}>
        {parts.map((k) => (
          <View key={k} style={s.legendItem}><View style={[s.dot, { backgroundColor: grade[k].color }]} /><T kind="small">{grade[k].label} {num(area.km[k], 1)} km</T></View>
        ))}
      </View>
    </View>
  );
}

export function FriendCard({ name, tint, lines, onClose, bottom }: { name: string; tint: string; lines: string[]; onClose: () => void; bottom: number }) {
  return (
    <View style={[s.body, { paddingBottom: 18 + bottom }]}>
      <View style={s.head}>
        <Avatar name={name} tint={tint} />
        <View style={s.grow}><T kind="h2" lines={1}>{name}</T>{lines.map((l) => <T key={l} kind="small">{l}</T>)}</View>
        <Round icon="close" label="Schließen" onPress={onClose} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexGrow: 0, flexShrink: 1 },
  list: { flexShrink: 1, flexGrow: 0 },
  listHead: { paddingHorizontal: 10, paddingTop: 14, paddingBottom: 6 },
  pad: { padding: 12 },
  reveal: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: color.ice, marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 8, minHeight: 60, borderRadius: 16 },
  badge: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 18, paddingTop: 14, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginRight: -8 },
  parent: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 14, backgroundColor: color.ice },
  mix: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  fact: { width: '50%', paddingRight: 8 },
});
