// Hintergrund-Aufzeichnung für installierte Apps. Expo Go und Browser können das nicht.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

const TASK = 'skitag';
let listener: ((l: Location.LocationObject[]) => void) | null = null;

// Muss beim Laden der App registriert werden, nicht erst beim Start der Aufzeichnung.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (!error && data) listener?.(data.locations);
});

export const listen = (fn: typeof listener) => { listener = fn; };
export const available = async () =>
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && (await TaskManager.isAvailableAsync());
export const start = () =>
  Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.BestForNavigation, timeInterval: 3000, distanceInterval: 0,
    activityType: Location.ActivityType.Fitness, pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: true,
    foregroundService: { notificationTitle: 'Skitag läuft', notificationBody: 'Deine Abfahrten werden aufgezeichnet.' },
  });
export const stop = async () => {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
};
