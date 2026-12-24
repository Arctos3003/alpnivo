export type Box = [number, number, number, number];
export type Grade = 'blau' | 'rot' | 'schwarz' | 'route' | 'offen';

export type Area = {
  id: string; name: string; region: string | null; web: string | null; box: Box;
  lo: number | null; hi: number | null; km: Record<'blau' | 'rot' | 'schwarz' | 'route', number>; lifts: number;
};
type Way = {
  id: string; name: string | null; ref: string | null; area: string | null; box: Box;
  len: number | null; lo: number | null; hi: number | null; avg: number | null; steep: number | null;
};
export type Run = Way & { grade: Grade };
export type Lift = Way & { type: string; persons: number | null; perHour: number | null; seconds: number | null };

export type Item =
  | { kind: 'area'; value: Area }
  | { kind: 'run'; value: Run }
  | { kind: 'lift'; value: Lift };

export type Track = {
  lines: { kind: 'lift' | 'run' | 'rest'; on: boolean; path: [number, number][] }[];
  me: [number, number] | null; dim: boolean;
};
