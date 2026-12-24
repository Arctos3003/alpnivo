import type { LocationObject } from 'expo-location';

export const listen = (_: ((l: LocationObject[]) => void) | null) => {};
export const available = async () => false;
export const start = async () => {};
export const stop = async () => {};
