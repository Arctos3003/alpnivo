import type { Grade } from './types';

export const color = {
  ink: '#14243A', soft: '#52637A', line: '#D9E1EA', paper: '#FFFFFF', snow: '#EEF3F8', mark: '#FFD21F',
};
export const grade: Record<Grade, { color: string; label: string }> = {
  blau: { color: '#0A66C2', label: 'Leicht' },
  rot: { color: '#D7192A', label: 'Mittel' },
  schwarz: { color: '#111111', label: 'Schwer' },
  route: { color: '#E87500', label: 'Skiroute' },
  offen: { color: '#7A8696', label: 'Ohne Angabe' },
};
