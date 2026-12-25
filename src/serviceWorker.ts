import { registerSW } from 'virtual:pwa-register';
import { appUpdateHeld } from '@shared/logic/appUpdateHold';

export function registerServiceWorker(reload = () => window.location.reload()): void {
  let openedOnOldVersion = false;
  const letUpdateIn = registerSW({
    onNeedRefresh() {
      whenHiddenAndFree(() => void letUpdateIn());
    },
    // Runs in every open tab once one of them lets the update in, a tab with unsaved work included.
    onNeedReload() {
      if (openedOnOldVersion) reload();
      else whenHiddenAndFree(reload);
    },
    onRegisteredSW(_url, registration) {
      // A reload alone never lets a waiting version in. Nothing is unsaved yet this early.
      if (registration?.waiting) {
        openedOnOldVersion = true;
        void letUpdateIn();
      }
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void registration?.update();
      });
    },
  });
}

/** Runs once the app is out of sight with no form open, so the reload is never seen and loses nothing. */
function whenHiddenAndFree(run: () => void): void {
  const ready = () => document.visibilityState === 'hidden' && !appUpdateHeld();
  if (ready()) {
    run();
    return;
  }
  const onChange = () => {
    if (!ready()) return;
    document.removeEventListener('visibilitychange', onChange);
    run();
  };
  document.addEventListener('visibilitychange', onChange);
}
