import { useSyncExternalStore } from 'react';

/** Kleiner Speicher außerhalb von React, damit Hintergrunddienste und Ansichten denselben Stand sehen. */
export function createStore<S extends object>(initial: S) {
  let state = initial;
  const subs = new Set<() => void>();
  const get = () => state;
  return {
    get,
    set: (next: Partial<S>) => { state = { ...state, ...next }; subs.forEach((f) => f()); },
    use: () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, get, get),
  };
}
