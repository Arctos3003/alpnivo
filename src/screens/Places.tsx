// Lieblings-Skigebiete, Startgebiet, Bundesländer und Bezirke
import { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { areas, districts, find, fold, km, lands, skiDistricts } from '../data';
import { count, num } from '../format';
import { Icon } from '../Icon';
import { openPlaces, places, setStart, showDistricts, toggleStar, usePanel, usePlaces } from '../places';
import { color, font } from '../theme';
import type { Area, Item } from '../types';
import { Button, Dialog, Press, Round, T, t } from '../ui';
import { Mix } from './MapPanel';

const text = (a: Area) => `${num(km(a))} km · ${count(a.lifts, 'Lift', 'Lifte')}`;

/** Leiste mit allen Favoriten. Sie steht beim Öffnen gleich unter der Karte. */
export function Strip({ onPick, onAll }: { onPick: (i: Item) => void; onAll: () => void }) {
  const { stars, start } = usePlaces();
  const list = stars.map((id) => find(id)).filter((i): i is Extract<Item, { kind: 'area' }> => i?.kind === 'area');
  if (!list.length) return (
    <Press style={s.empty} onPress={() => openPlaces('stars')}>
      <View style={s.star}><Icon name="star" size={22} color="#fff" fill /></View>
      <View style={s.grow}><T kind="strong">Lieblings-Skigebiete wählen</T><T kind="small">Du siehst sie dann hier, sobald du AlpNivo öffnest.</T></View>
      <Icon name="next" size={20} color={color.faint} />
    </Press>
  );
  return (
    <View style={{ gap: 4 }}>
      <View style={s.head}>
        <Press onPress={onAll} label="Alle Favoriten auf der Karte zeigen" style={s.title}><T kind="h3">Meine Skigebiete</T><Icon name="next" size={17} color={color.soft} /></Press>
        <Button kind="ghost" label="Bearbeiten" onPress={() => openPlaces('stars')} style={s.edit} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.cards}>
        {list.map((i) => (
          <Press key={i.value.id} style={s.card} onPress={() => onPick(i)} label={`${i.value.name}, ${text(i.value)}${start === i.value.id ? ', Startgebiet' : ''}`}>
            <View style={s.name}><T kind="strong" lines={1} style={s.grow}>{i.value.name}</T>{start === i.value.id && <Icon name="home" size={16} color={color.brand} width={2.3} />}</View>
            <T kind="small" lines={1}>{text(i.value)}</T>
            <Mix area={i.value} slim />
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}

function StarsDialog({ onClose }: { onClose: () => void }) {
  const { height } = useWindowDimensions(), { stars, start } = usePlaces();
  const [query, setQuery] = useState('');
  // Reihenfolge nur beim Öffnen festlegen, sonst springen die Zeilen beim Antippen weg.
  const sorted = useMemo(() => { const at = places().stars; return [...areas.filter((a) => at.includes(a.id)), ...areas.filter((a) => !at.includes(a.id))]; }, []);
  const list = useMemo(() => {
    const w = fold(query).split(/\s+/).filter(Boolean), has = (x: string) => w.every((q) => fold(x).includes(q));
    if (!w.length) return sorted;
    const byName = sorted.filter((a) => has(a.name)); // Treffer im Namen vor Treffern in Bundesland oder Bezirk
    return [...byName, ...sorted.filter((a) => !byName.includes(a) && has(`${a.name} ${a.region ?? ''} ${a.b.map((i) => districts[i].n).join(' ')}`))];
  }, [query, sorted]);
  const first = start && areas.find((a) => a.id === start)?.name;
  return (
    <Dialog open onClose={onClose} title="Meine Skigebiete">
      <T kind="small">Tippe Gebiete an, um sie zu deinen Favoriten zu machen. Mit dem Haus legst du fest, wo die Karte beim Öffnen startet.</T>
      <TextInput style={s.input} value={query} onChangeText={setQuery} placeholder="Skigebiet, Bundesland oder Bezirk" placeholderTextColor={color.soft} accessibilityLabel="Skigebiet suchen" autoCorrect={false} />
      <FlatList
        style={{ height: Math.max(160, Math.min(430, height - 430)), marginHorizontal: -8 }} data={list} keyExtractor={(a) => a.id} keyboardShouldPersistTaps="handled" extraData={[stars, start]} initialNumToRender={12}
        ListEmptyComponent={<T style={{ padding: 10 }}>Nichts gefunden.</T>}
        renderItem={({ item: a }) => {
          const on = stars.includes(a.id), home = start === a.id;
          return (
            <View style={s.row}>
              <Press style={s.pick} selected={on} label={`${a.name}${on ? ', Favorit' : ''}`} onPress={() => toggleStar(a.id)}>
                <Icon name="star" size={24} color={on ? '#E0A400' : color.faint} fill={on} />
                <View style={s.grow}><T kind="strong" lines={1}>{a.name}</T><T kind="small" lines={1}>{[a.region, `${num(km(a))} km`].filter(Boolean).join(' · ')}</T></View>
              </Press>
              {on && <Round icon="home" active={home} label={home ? `Nicht mehr bei ${a.name} starten` : `Bei ${a.name} starten`} onPress={() => setStart(home ? null : a.id)} />}
            </View>
          );
        }}
      />
      <T kind="small">{stars.length ? `Die Karte startet ${first ? `bei ${first}` : 'mit allen Favoriten'}.` : 'Ohne Favoriten startet die Karte mit ganz Österreich.'}</T>
      <Button label={stars.length ? `Fertig, ${count(stars.length, 'Favorit', 'Favoriten')}` : 'Fertig'} onPress={onClose} />
    </Dialog>
  );
}

function Check({ state }: { state: boolean | 'mixed' }) {
  return <View style={[s.check, state !== false && { backgroundColor: color.brand, borderColor: color.brand }]}>{state !== false && <Icon name={state === 'mixed' ? 'minus' : 'check'} size={18} color="#fff" width={3} />}</View>;
}

function DistrictsDialog({ onClose }: { onClose: () => void }) {
  const { height } = useWindowDimensions(), { off } = usePlaces();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Dialog open onClose={onClose} title="Bundesländer und Bezirke">
      <T kind="small">Was du ausblendest, verschwindet von der Karte und aus der Suche. Dein Handy muss dann weniger berechnen. Deine Favoriten bleiben immer sichtbar.</T>
      <View style={s.both}>
        <Button kind="plain" label="Alle ein" disabled={!off.length} onPress={() => showDistricts(off, true)} style={s.half} />
        <Button kind="plain" label="Alle aus" disabled={off.length >= skiDistricts.length} onPress={() => showDistricts(skiDistricts, false)} style={s.half} />
      </View>
      <ScrollView style={{ maxHeight: Math.max(200, Math.min(480, height - 380)), marginHorizontal: -8 }}>
        {lands.map((l) => {
          const names = l.list.map((d) => d.name), on = names.filter((n) => !off.includes(n)).length, state = on === names.length ? true : on ? 'mixed' as const : false;
          return (
            <View key={l.name}>
              <View style={s.row}>
                <Press style={s.pick} role="checkbox" checked={state} label={l.name} onPress={() => showDistricts(names, state !== true)}>
                  <Check state={state} />
                  <View style={s.grow}><T kind="strong" lines={1}>{l.name}</T><T kind="small" lines={1}>{state === 'mixed' ? `${on} von ${names.length} Bezirken` : count(l.count, 'Skigebiet', 'Skigebiete')}</T></View>
                </Press>
                {names.length > 1 && <Press style={s.more} label={`Bezirke in ${l.name} ${open === l.name ? 'schließen' : 'zeigen'}`} onPress={() => setOpen(open === l.name ? null : l.name)}><T kind="label">Bezirke</T><View style={open === l.name && { transform: [{ rotate: '180deg' }] }}><Icon name="open" size={18} color={color.soft} /></View></Press>}
              </View>
              {open === l.name && l.list.map((d) => (
                <Press key={d.name} style={[s.pick, s.child]} role="checkbox" checked={!off.includes(d.name)} label={d.name} onPress={() => showDistricts([d.name], off.includes(d.name))}>
                  <Check state={!off.includes(d.name)} />
                  <T style={[s.grow, t.text]} lines={1}>{d.name}</T>
                  <T kind="small">{d.count ? count(d.count, 'Gebiet', 'Gebiete') : 'einzelne Lifte'}</T>
                </Press>
              ))}
            </View>
          );
        })}
      </ScrollView>
      <Button label="Fertig" onPress={onClose} />
    </Dialog>
  );
}

/** Einmal in der App einbauen. Geöffnet wird mit openPlaces(). */
export function PlacesDialogs({ onDone }: { onDone: () => void }) {
  const { open } = usePanel();
  if (open === 'stars') return <StarsDialog onClose={() => { openPlaces(null); onDone(); }} />;
  if (open === 'districts') return <DistrictsDialog onClose={() => openPlaces(null)} />;
  return null;
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  star: { width: 44, height: 44, borderRadius: 15, backgroundColor: '#FFB400', alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4, paddingTop: 4 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, minHeight: 44 },
  edit: { minHeight: 44, paddingHorizontal: 12 },
  cards: { paddingHorizontal: 12, gap: 8, paddingBottom: 12 },
  card: { width: 184, padding: 12, gap: 5, borderRadius: 18, backgroundColor: color.snow },
  name: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { minHeight: 48, borderRadius: 16, borderWidth: 1.5, borderColor: color.line, paddingHorizontal: 14, fontFamily: font.medium, fontSize: 16, color: color.ink },
  row: { flexDirection: 'row', alignItems: 'center' },
  pick: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 8, borderRadius: 14 },
  child: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', minHeight: 48, marginLeft: 26 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 10 },
  both: { flexDirection: 'row', gap: 10 },
  half: { flex: 1, minHeight: 44 },
  check: { width: 28, height: 28, borderRadius: 9, borderWidth: 2, borderColor: '#A9B6C6', alignItems: 'center', justifyContent: 'center' },
});
