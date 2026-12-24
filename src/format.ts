export const num = (n: number, digits = 0) => n.toLocaleString('de-AT', { maximumFractionDigits: digits });
export const metres = (m: number) => (m >= 1000 ? `${num(m / 1000, 1)} km` : `${num(m)} m`);
export const kmh = (ms: number) => `${num(ms * 3.6)} km/h`;
export const duration = (s: number) => {
  const min = Math.round(s / 60);
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
};
export const clock = (t: number) => new Date(t * 1000).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
export const date = (t: number) => new Date(t * 1000).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const day = (t: number) => {
  const d = new Date(t * 1000), now = new Date(), days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  return days === 0 ? 'Heute' : days === 1 ? 'Gestern' : d.toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() && days > 200 ? { year: 'numeric' as const } : {}) });
};
export const ago = (iso: string) => {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return min < 1 ? 'gerade eben' : min < 60 ? `vor ${min} min` : `vor ${Math.floor(min / 60)} h`;
};
export const count = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
