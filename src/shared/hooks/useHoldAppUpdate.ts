import { useEffect } from 'react';
import { holdAppUpdate } from '@shared/logic/appUpdateHold';

/** Keeps a waiting app update from reloading the page while this screen holds unsaved work. */
export function useHoldAppUpdate(held = true): void {
  useEffect(() => (held ? holdAppUpdate() : undefined), [held]);
}
