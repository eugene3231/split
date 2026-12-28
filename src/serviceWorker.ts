import { registerSW } from 'virtual:pwa-register';
import { appUpdateHeld } from '@shared/logic/appUpdateHold';

export function registerServiceWorker(reload = () => window.location.reload()): void {
  void letInVersionWaitingAtOpen(reload);
  const letUpdateIn = registerSW({
    onNeedRefresh() {
      whenHiddenAndFree(() => void letUpdateIn());
    },
    // Runs in every open tab once one of them lets the update in, a tab with unsaved work included.
    onNeedReload() {
      whenHiddenAndFree(reload);
    },
    onRegisteredSW(_url, registration) {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void registration?.update();
      });
    },
  });
}

/**
 * Switches to a version that was waiting before the app opened, which a reload alone never lets in.
 * `registerSW` cannot tell: during an update it answers only once that has downloaded, when a form may be filled in.
 */
async function letInVersionWaitingAtOpen(reload: () => void): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  if (!registration?.waiting) return;
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
  registration.waiting.postMessage({ type: 'SKIP_WAITING' });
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
