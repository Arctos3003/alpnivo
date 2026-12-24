import AsyncStorage from '@react-native-async-storage/async-storage';
import { createStore } from './store';

export type Settings = {
  tours: boolean; // Skitouren abseits der Pisten, bewusst aus
  steep: boolean; // Hangneigung einfärben
  still: boolean; // fahrende Lifte anhalten
};
const KEY = 'alpnivo:einstellungen';
const store = createStore<Settings>({ tours: false, steep: false, still: false });
export const useSettings = store.use;
export const change = (next: Partial<Settings>) => {
  store.set(next);
  AsyncStorage.setItem(KEY, JSON.stringify(store.get())).catch(() => {});
};
AsyncStorage.getItem(KEY).then((s) => {
  if (!s) return;
  const saved = JSON.parse(s);
  for (const k of ['tours', 'steep', 'still'] as const) if (typeof saved[k] === 'boolean') store.set({ [k]: saved[k] });
}).catch(() => {});
