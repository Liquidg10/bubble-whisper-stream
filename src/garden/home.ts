import { useSyncExternalStore } from 'react';
import { isFeatureEnabled, toggleFeatureFlag } from '@/config/flags';

/** Which home the person wants: the garden, or the older bubble canvas. */
const subscribe = (changed: () => void) => {
  const events = ['featureFlagChanged', 'featureFlagsCleared', 'storage'];
  events.forEach((e) => window.addEventListener(e, changed));
  return () => events.forEach((e) => window.removeEventListener(e, changed));
};
export const useGardenHome = () => useSyncExternalStore(subscribe, () => isFeatureEnabled('gardenHome'));
export const chooseHome = (garden: boolean) => toggleFeatureFlag('gardenHome', garden);
