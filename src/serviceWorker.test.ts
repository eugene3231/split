import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';
import { holdAppUpdate } from '@shared/logic/appUpdateHold';
import { registerServiceWorker } from './serviceWorker';

const letUpdateIn = vi.fn<(reloadPage?: boolean) => Promise<void>>();
const reload = vi.fn();
let options: RegisterSWOptions = {};

vi.mock('virtual:pwa-register', () => ({
  registerSW: (registerOptions: RegisterSWOptions) => {
    options = registerOptions;
    return letUpdateIn;
  },
}));

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

function registered(registration: { waiting?: object; update?: () => Promise<void> }) {
  const update = () => Promise.resolve();
  options.onRegisteredSW?.('/sw.js', {
    update,
    ...registration,
  } as unknown as ServiceWorkerRegistration);
}

describe('registerServiceWorker', () => {
  beforeEach(() => {
    setVisibility('visible');
    registerServiceWorker(reload);
  });

  afterEach(() => {
    letUpdateIn.mockReset();
    reload.mockReset();
  });

  it('waits for the app to be hidden before reloading into a new version', () => {
    options.onNeedRefresh?.();
    expect(letUpdateIn).not.toHaveBeenCalled();

    setVisibility('hidden');
    expect(letUpdateIn).toHaveBeenCalledOnce();

    setVisibility('visible');
    setVisibility('hidden');
    expect(letUpdateIn).toHaveBeenCalledOnce();
  });

  it('waits while a form is open, so what is typed there is not lost to the reload', () => {
    const release = holdAppUpdate();
    options.onNeedRefresh?.();

    setVisibility('hidden');
    expect(letUpdateIn).not.toHaveBeenCalled();

    release();
    setVisibility('visible');
    setVisibility('hidden');
    expect(letUpdateIn).toHaveBeenCalledOnce();
  });

  it('reloads into a new version at once when the app is already hidden', () => {
    setVisibility('hidden');
    options.onNeedRefresh?.();
    expect(letUpdateIn).toHaveBeenCalledOnce();
  });

  it('checks for a new version each time the app comes back into view', () => {
    const registration = { update: vi.fn(() => Promise.resolve()) };
    registered(registration);

    setVisibility('hidden');
    expect(registration.update).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(registration.update).toHaveBeenCalledOnce();
  });

  it('goes straight to a version that was already waiting when the app opened', () => {
    const release = holdAppUpdate();
    options.onNeedRefresh?.();
    registered({ waiting: {} });
    expect(letUpdateIn).toHaveBeenCalledOnce();

    options.onNeedReload?.();
    expect(reload).toHaveBeenCalledOnce();
    release();
  });

  it('keeps unsaved work on screen when another tab lets the update in', () => {
    const release = holdAppUpdate();
    registered({});
    options.onNeedRefresh?.();
    options.onNeedReload?.();
    setVisibility('hidden');
    expect(reload).not.toHaveBeenCalled();

    release();
    setVisibility('visible');
    expect(reload).not.toHaveBeenCalled();
    setVisibility('hidden');
    expect(reload).toHaveBeenCalledOnce();
  });
});
