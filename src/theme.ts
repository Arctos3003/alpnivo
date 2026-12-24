import { Platform, type ViewStyle } from 'react-native';
import type { Grade } from './types';

export const color = {
  ink: '#011E45', soft: '#52637A', faint: '#6C7D93', line: '#DCE5EE', paper: '#FFFFFF', snow: '#EEF3F8', mark: '#FFD21F',
  brand: '#0062C4', // Blau aus dem Logo. Markierungen bleiben gelb, weil blaue Pisten sonst untergehen.
  sky: '#2FB5FF', ice: '#E3F0FC', night: '#021733', good: '#0B7F54', bad: '#C3172A', warn: '#FFF3C2',
};
export const grade: Record<Grade, { color: string; label: string }> = {
  blau: { color: '#0A66C2', label: 'Leicht' },
  rot: { color: '#D7192A', label: 'Mittel' },
  schwarz: { color: '#111111', label: 'Schwer' },
  route: { color: '#E87500', label: 'Skiroute' },
  offen: { color: '#7A8696', label: 'Ohne Angabe' },
};
export const tour = '#7B3FC4';
/** Farben zur Auswahl fürs Profil. Dieselbe Liste steht als Regel in der Datenbank. */
export const people = ['#0062C4', '#D7192A', '#12A06A', '#E87500', '#7B3FC4', '#C2257A', '#0E8C9E', '#011E45'];

export const font = {
  body: 'Figtree_400Regular', medium: 'Figtree_500Medium', bold: 'Figtree_600SemiBold', strong: 'Figtree_700Bold',
  title: 'Quicksand_700Bold', // wie der Schriftzug im Logo
};
export const gradient = (css: string) => (Platform.OS === 'web' ? { backgroundImage: css } : { experimental_backgroundImage: css }) as ViewStyle;
export const hero = gradient('linear-gradient(155deg, #021733 0%, #06397F 58%, #0A7BE8 100%)');
export const glass = (Platform.OS === 'web'
  ? { backgroundColor: 'rgba(255,255,255,0.82)', backdropFilter: 'blur(20px) saturate(1.6)', WebkitBackdropFilter: 'blur(20px) saturate(1.6)' }
  : { backgroundColor: 'rgba(255,255,255,0.96)' }) as ViewStyle;
export const lift = { boxShadow: '0 1px 2px rgba(1,30,69,0.05), 0 10px 30px rgba(1,30,69,0.12)' } as ViewStyle;
export const card = { backgroundColor: color.paper, borderRadius: 22, boxShadow: '0 1px 2px rgba(1,30,69,0.04), 0 6px 20px rgba(1,30,69,0.06)' } as ViewStyle;
