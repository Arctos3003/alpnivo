// Bausteine der Oberfläche
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './Icon';
import { card, color, font, gradient, lift } from './theme';

type Kind = 'big' | 'h1' | 'h2' | 'h3' | 'text' | 'strong' | 'small' | 'label';
export function T({ kind = 'text', c, style, children, lines, ...rest }: { kind?: Kind; c?: string; style?: StyleProp<TextStyle>; children?: ReactNode; lines?: number; accessibilityRole?: 'header' | 'alert'; selectable?: boolean }) {
  return <Text style={[t[kind], c ? { color: c } : null, style]} numberOfLines={lines} {...rest}>{children}</Text>;
}

const calm = Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const nativeDriver = Platform.OS !== 'web';

/** Druck gibt leicht nach, wie bei nativen Knöpfen. */
export function Press({ onPress, style, children, label, disabled, selected, checked, role = 'button', onLongPress }: {
  onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>; children: ReactNode; label?: string; disabled?: boolean; selected?: boolean; checked?: boolean | 'mixed'; role?: 'button' | 'link' | 'tab' | 'checkbox';
}) {
  return (
    <Pressable
      onPress={onPress} onLongPress={onLongPress} disabled={disabled} accessibilityRole={role} accessibilityLabel={label} accessibilityState={{ disabled, selected, checked }} aria-checked={checked}
      style={({ pressed }) => [style, s.press, pressed && !calm && s.pressed, disabled && { opacity: 0.45 }]}
    >{children}</Pressable>
  );
}

export function Button({ label, icon, onPress, kind = 'main', busy, disabled, style }: {
  label: string; icon?: IconName; onPress: () => void; kind?: 'main' | 'plain' | 'ghost' | 'danger' | 'light'; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const on = kind === 'main' || kind === 'danger' ? '#fff' : kind === 'ghost' ? color.brand : color.ink;
  return (
    <Press onPress={onPress} disabled={disabled || busy} style={[s.button, kind === 'main' && s.main, kind === 'plain' && s.plain, kind === 'light' && s.light, kind === 'danger' && s.danger, style]}>
      {busy ? <ActivityIndicator color={on} /> : <>
        {icon && <Icon name={icon} size={20} color={on} width={2.2} />}
        <Text style={[t.strong, { color: on, flexShrink: 1 }]} numberOfLines={1}>{label}</Text>
      </>}
    </Press>
  );
}
export const Round = ({ icon, label, onPress, active, fill, size = 44, style }: { icon: IconName; label: string; onPress: () => void; active?: boolean; fill?: boolean; size?: number; style?: StyleProp<ViewStyle> }) => (
  <Press onPress={onPress} label={label} style={[{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }, active && { backgroundColor: color.ice }, style]}>
    <Icon name={icon} size={22} color={active ? color.brand : color.ink} fill={fill} />
  </Press>
);
export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[card, s.card, style]}>{children}</View>;

export function Field({ label, error, ...rest }: TextInputProps & { label: string; error?: string | null }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T kind="label">{label}</T>
      <TextInput
        {...rest} accessibilityLabel={label} placeholderTextColor={color.faint} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={[s.input, focus && s.focus, error ? { borderColor: color.bad } : null, rest.style]}
      />
      {error ? <T kind="small" c={color.bad} accessibilityRole="alert">{error}</T> : null}
    </View>
  );
}

export function Toggle({ on, onChange, title, text, icon, tint = color.brand }: { on: boolean; onChange: (v: boolean) => void; title: string; text?: string; icon?: IconName; tint?: string }) {
  const x = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => { Animated.timing(x, { toValue: on ? 1 : 0, duration: calm ? 0 : 180, easing: Easing.out(Easing.quad), useNativeDriver: nativeDriver }).start(); }, [on, x]);
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={title} onPress={() => onChange(!on)} style={s.toggle}>
      {icon && <View style={s.badge}><Icon name={icon} size={20} color={on ? tint : color.soft} /></View>}
      <View style={s.grow}><T kind="strong">{title}</T>{text ? <T kind="small">{text}</T> : null}</View>
      <View style={[s.track, on && { backgroundColor: tint }]}>
        <Animated.View style={[s.knob, { transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }] }]} />
      </View>
    </Pressable>
  );
}

export function Segments<K extends string>({ value, options, onChange }: { value: K; options: { key: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <View style={s.segments} accessibilityRole="tablist">
      {options.map((o) => (
        <Press key={o.key} role="tab" selected={o.key === value} onPress={() => onChange(o.key)} style={[s.segment, o.key === value && s.segmentOn]}>
          <Text style={[t.strong, { fontSize: 14, color: o.key === value ? color.ink : color.soft }]} numberOfLines={1}>{o.label}</Text>
        </Press>
      ))}
    </View>
  );
}

export const Avatar = ({ name, tint, size = 44 }: { name: string; tint: string; size?: number }) => (
  <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ fontFamily: font.title, fontSize: size * 0.44, color: '#fff' }}>{name.slice(0, 1).toUpperCase()}</Text>
  </View>
);
export const Stat = ({ value, label, light }: { value: string; label: string; light?: boolean }) => (
  <View style={s.stat}>
    <Text style={[t.h2, light && { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={[t.small, light && { color: 'rgba(255,255,255,0.78)' }]} numberOfLines={1}>{label}</Text>
  </View>
);
export const Note = ({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'bad' | 'info' }) => (
  <View style={[s.note, tone === 'bad' && { backgroundColor: '#FDE8EA' }, tone === 'info' && { backgroundColor: color.ice }]}><T kind="small" c={color.ink} accessibilityRole={tone === 'bad' ? 'alert' : undefined}>{children}</T></View>
);

/** Rückfrage. Browser und Handy haben dafür eigene Dialoge. */
type Question = { title: string; text: string; action: string; yes: () => void };
let put: ((q: Question) => void) | null = null;
/** Rückfrage im Stil der App. Einmal <Asker /> einbauen. */
export const ask = (title: string, text: string, action: string, yes: () => void) => put?.({ title, text, action, yes });
export function Asker() {
  const [q, setQ] = useState<Question | null>(null);
  useEffect(() => { put = setQ; return () => { put = null; }; }, []);
  return (
    <Dialog open={!!q} onClose={() => setQ(null)} title={q?.title ?? ''}>
      <T>{q?.text}</T>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button kind="plain" label="Abbrechen" style={s.grow} onPress={() => setQ(null)} />
        <Button kind={q && /lösch|entfern/i.test(q.action) ? 'danger' : 'main'} label={q?.action ?? ''} style={s.grow} onPress={() => { const yes = q!.yes; setQ(null); yes(); }} />
      </View>
    </Dialog>
  );
}

let show: ((m: string) => void) | null = null;
export const toast = (message: string) => show?.(message);
export function Toaster({ bottom }: { bottom: number }) {
  const [text, setText] = useState<string | null>(null);
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    show = (m) => {
      clearTimeout(timer);
      setText(m); y.setValue(0);
      Animated.spring(y, { toValue: 1, friction: 7, useNativeDriver: nativeDriver }).start();
      timer = setTimeout(() => setText(null), 3400);
    };
    return () => { show = null; clearTimeout(timer); };
  }, [y]);
  if (!text) return null;
  return (
    <Animated.View pointerEvents="none" style={[s.toast, { bottom, opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
      <Text style={[t.strong, { color: '#fff', fontSize: 15 }]} accessibilityRole="alert">{text}</Text>
    </Animated.View>
  );
}

/** Weiches Einblenden beim Wechseln einer Ansicht */
export function Appear({ children, style, from = 14 }: { children: ReactNode; style?: StyleProp<ViewStyle>; from?: number }) {
  const v = useRef(new Animated.Value(calm ? 1 : 0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver }).start(); }, [v]);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] }]}>{children}</Animated.View>;
}

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <Modal visible={open} transparent animationType={calm ? 'none' : 'fade'} onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={s.shade}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Schließen" />
        <View style={s.dialog}>
          <View style={s.dialogHead}><T kind="h2" style={s.grow} accessibilityRole="header">{title}</T><Round icon="close" label="Schließen" onPress={onClose} /></View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

export const t = StyleSheet.create({
  big: { fontFamily: font.title, fontSize: 46, lineHeight: 52, color: color.ink, letterSpacing: -1 },
  h1: { fontFamily: font.title, fontSize: 28, lineHeight: 34, color: color.ink, letterSpacing: -0.4 },
  h2: { fontFamily: font.title, fontSize: 21, lineHeight: 27, color: color.ink, letterSpacing: -0.2 },
  h3: { fontFamily: font.title, fontSize: 17, lineHeight: 23, color: color.ink },
  text: { fontFamily: font.body, fontSize: 16, lineHeight: 23, color: color.ink },
  strong: { fontFamily: font.bold, fontSize: 16, lineHeight: 22, color: color.ink },
  small: { fontFamily: font.body, fontSize: 14, lineHeight: 20, color: color.soft },
  label: { fontFamily: font.bold, fontSize: 14, lineHeight: 19, color: color.soft },
});
const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  press: Platform.OS === 'web' ? ({ transitionProperty: 'transform, background-color, opacity', transitionDuration: '140ms' } as object) : {},
  pressed: { transform: [{ scale: 0.97 }] },
  button: { minHeight: 52, borderRadius: 26, paddingHorizontal: 20, flexDirection: 'row', gap: 9, alignItems: 'center', justifyContent: 'center' },
  main: { ...gradient('linear-gradient(180deg, #1478E0, #0058B4)'), backgroundColor: color.brand, boxShadow: '0 6px 18px rgba(0,98,196,0.32)' },
  plain: { backgroundColor: color.snow },
  light: { backgroundColor: '#fff' },
  danger: { backgroundColor: color.bad },
  card: { padding: 18, gap: 12 },
  input: { minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: color.line, backgroundColor: '#fff', paddingHorizontal: 16, fontFamily: font.medium, fontSize: 16, color: color.ink, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
  focus: { borderColor: color.brand, boxShadow: '0 0 0 4px rgba(0,98,196,0.14)' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  badge: { width: 40, height: 40, borderRadius: 14, backgroundColor: color.snow, alignItems: 'center', justifyContent: 'center' },
  track: { width: 52, height: 32, borderRadius: 16, backgroundColor: '#8A9AB0', padding: 3 },
  knob: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff', boxShadow: '0 2px 6px rgba(1,30,69,0.28)' },
  segments: { flexDirection: 'row', backgroundColor: '#E1E9F1', borderRadius: 16, padding: 4 },
  segment: { flex: 1, minHeight: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segmentOn: { backgroundColor: '#fff', boxShadow: '0 2px 8px rgba(1,30,69,0.12)' },
  stat: { flexGrow: 1, flexBasis: '30%', minWidth: 84 },
  note: { backgroundColor: color.warn, borderRadius: 14, padding: 12 },
  toast: { position: 'absolute', alignSelf: 'center', left: 20, right: 20, marginHorizontal: 'auto', maxWidth: 420, backgroundColor: color.night, borderRadius: 18, paddingVertical: 14, paddingHorizontal: 18, alignItems: 'center', ...lift },
  shade: { flex: 1, backgroundColor: 'rgba(2,23,51,0.45)', justifyContent: 'center', padding: 18 },
  dialog: { backgroundColor: color.paper, borderRadius: 28, padding: 22, gap: 14, width: '100%', maxWidth: 420, alignSelf: 'center', ...lift },
  dialogHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: -8, marginTop: -6 },
});
