// Startanimation der installierten Apps. Im Web läuft sie schon vor dem Laden (public/index.html).
import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet } from 'react-native';

export function introDone() { if (Platform.OS === 'web') window.dispatchEvent(new Event('alpnivo:bereit')); }

export function Intro({ ready }: { ready: boolean }) {
  const inn = useRef(new Animated.Value(0)).current, name = useRef(new Animated.Value(0)).current, out = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (Platform.OS === 'web') return;
    Animated.sequence([
      Animated.spring(inn, { toValue: 1, friction: 6, tension: 50, useNativeDriver: true }),
      Animated.timing(name, { toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [inn, name]);
  useEffect(() => {
    if (Platform.OS === 'web' || !ready) return;
    Animated.timing(out, { toValue: 0, delay: 1500, duration: 450, useNativeDriver: true }).start();
  }, [ready, out]);
  if (Platform.OS === 'web') return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.box, { opacity: out }]}>
      <Animated.Image source={require('../assets/mark.png')} style={[s.mark, { opacity: inn, transform: [{ scale: inn.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]} />
      <Animated.Image source={require('../assets/wordmark.png')} resizeMode="contain" style={[s.name, { opacity: name, transform: [{ translateY: name.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }]} />
    </Animated.View>
  );
}
const s = StyleSheet.create({
  box: { backgroundColor: '#E6F1FB', alignItems: 'center', justifyContent: 'center', gap: 22 },
  mark: { width: 160, height: 160, borderRadius: 44 }, name: { width: 170, height: 46 },
});
