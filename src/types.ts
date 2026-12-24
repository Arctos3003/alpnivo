export type Box = [number, number, number, number];
export type Grade = 'blau' | 'rot' | 'schwarz' | 'route' | 'offen';

export type Area = {
  id: string; name: string; region: string | null; web: string | null; box: Box;
  lo: number | null; hi: number | null; km: Record<'blau' | 'rot' | 'schwarz' | 'route', number>; lifts: number;
  b: number[]; // Bezirke, Nummern aus districts
};
type Way = {
  id: string; name: string | null; ref: string | null; area: string | null; box: Box;
  len: number | null; lo: number | null; hi: number | null; avg: number | null; steep: number | null; b: number;
};
export type Run = Way & { grade: Grade };
export type Lift = Way & { type: string; persons: number | null; perHour: number | null; seconds: number | null };

export type Tour = { id: string; name: string; len: number; lo: number | null; hi: number | null; steep: number | null; effort: string | null; box: Box; b: number };

export type Item =
  | { kind: 'tour'; value: Tour }
  | { kind: 'area'; value: Area }
  | { kind: 'run'; value: Run }
  | { kind: 'lift'; value: Lift };

export type Track = {
  lines: { kind: 'lift' | 'run' | 'rest'; on: boolean; path: [number, number][] }[];
  dim: boolean;
};
export type Pin = { id: string; name: string; color: string; at: [number, number]; me?: boolean; acc?: number; heading?: number | null };
export type Look = 'winter' | 'steil';
export type Target = { key: string; id: string; box: Box; pad: { left: number; bottom: number }; flat?: boolean }; // flat: Überblick über mehrere Gebiete
