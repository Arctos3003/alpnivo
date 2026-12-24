import type { Grade } from './types';

export const color = {
  ink: '#011E45', soft: '#52637A', line: '#D9E1EA', paper: '#FFFFFF', snow: '#EEF3F8', mark: '#FFD21F',
  brand: '#0062C4', // Blau aus dem Logo. Markierungen bleiben gelb, weil blaue Pisten sonst untergehen.
};
export const grade: Record<Grade, { color: string; label: string }> = {
  blau: { color: '#0A66C2', label: 'Leicht' },
  rot: { color: '#D7192A', label: 'Mittel' },
  schwarz: { color: '#111111', label: 'Schwer' },
  route: { color: '#E87500', label: 'Skiroute' },
  offen: { color: '#7A8696', label: 'Ohne Angabe' },
};
