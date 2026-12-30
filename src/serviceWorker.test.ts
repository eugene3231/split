import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'vite-plugin-pwa/types';
import { holdAppUpdate } from '@shared/logic/appUpdateHold';
import { registerServiceWorker } from './serviceWorker';

const letUpdateIn = vi.fn<(reloadPage?: boolean) => Promise<void>>();
const reload = vi.fn();
let options: RegisterSWOptions = {};
let closeForm = () => {};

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

/** What the browser answers when the page asks for its registration as it opens. */
function browserAnswers(lookup: Promise<{ waiting: object | null } | undefined>) {
  const container = Object.assign(new EventTarget(), { getRegistration: () => lookup });
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
  return container;
}

async function openApp(lookup: Promise<{ waiting: object | null } | undefined>) {
  options = {};
  const container = browserAnswers(lookup);
  registerServiceWorker(reload);
  await Promise.allSettled([lookup]);
  await Promise.resolve();
  return container;
}

describe('registerServiceWorker', () => {
  beforeEach(() => {
    setVisibility('visible');
    registerServiceWorker(reload);
  });

  afterEach(() => {
    // Lets an update still waiting for its moment run now, not in the next test.
    closeForm();
    setVisibility('hidden');
    letUpdateIn.mockReset();
    reload.mockReset();
    Reflect.deleteProperty(navigator, 'serviceWorker');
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
    closeForm = holdAppUpdate();
    options.onNeedRefresh?.();

    setVisibility('hidden');
    expect(letUpdateIn).not.toHaveBeenCalled();

    closeForm();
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

  it('goes straight to a version that was already waiting when the app opened', async () => {
    closeForm = holdAppUpdate();
    const waiting = { postMessage: vi.fn() };
    const container = await openApp(Promise.resolve({ waiting }));
    expect(waiting.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();

    container.dispatchEvent(new Event('controllerchange'));
    options.onNeedReload?.();
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('keeps a form filled in while an update was still downloading, then updates once it is closed', async () => {
    const container = await openApp(Promise.resolve({ waiting: null }));
    closeForm = holdAppUpdate();
    options.onNeedRefresh?.();
    registered({ waiting: {} });
    container.dispatchEvent(new Event('controllerchange'));
    setVisibility('hidden');
    expect(letUpdateIn).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();

    closeForm();
    setVisibility('visible');
    expect(letUpdateIn).not.toHaveBeenCalled();
    setVisibility('hidden');
    expect(letUpdateIn).toHaveBeenCalledOnce();
    options.onNeedReload?.();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does not reload on the first ever visit', async () => {
    const container = await openApp(Promise.resolve(undefined));
    container.dispatchEvent(new Event('controllerchange'));
    setVisibility('hidden');
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ['fails', () => Promise.reject(new Error('blocked'))],
    ['never answers', () => new Promise<never>(() => {})],
  ])('still updates when looking for a waiting version %s', async (_outcome, lookup) => {
    options = {};
    browserAnswers(lookup());
    registerServiceWorker(reload);
    await Promise.resolve();

    options.onNeedRefresh?.();
    setVisibility('hidden');
    expect(letUpdateIn).toHaveBeenCalledOnce();
  });

  it('keeps unsaved work on screen when another tab lets the update in', () => {
    closeForm = holdAppUpdate();
    registered({});
    options.onNeedRefresh?.();
    options.onNeedReload?.();
    setVisibility('hidden');
    expect(reload).not.toHaveBeenCalled();

    closeForm();
    setVisibility('visible');
    expect(reload).not.toHaveBeenCalled();
    setVisibility('hidden');
    expect(reload).toHaveBeenCalledOnce();
  });
});
