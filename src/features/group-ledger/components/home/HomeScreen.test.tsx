import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAKE_EMAIL_CODE } from '@features/group-ledger/backend/fakeBackend';

/** A tab is its own copy of the app's modules. Tabs of one phone share its localStorage. */
async function openTab() {
  vi.resetModules();
  const { useAccountStore } = await import('@features/group-ledger/sync/accountStore');
  const { createGroup } = await import('@features/group-ledger/sync/createGroup');
  const { HomeScreen } = await import('./HomeScreen');
  const load = vi.spyOn(useAccountStore.getState(), 'load');
  return {
    load,
    visitHome: () => render(<HomeScreen />),
    makeGroup: (name: string) =>
      createGroup({ name, currency: 'SGD', myName: 'Ana', friendNames: ['Ben'] }),
    async signIn() {
      await act(async () => {
        await useAccountStore.getState().startEmailSignIn('ana@example.com');
        await useAccountStore.getState().verifyEmailCode(FAKE_EMAIL_CODE);
      });
      expect(useAccountStore.getState().session?.account.kind).toBe('linked');
    },
  };
}

/** The browser tells the other tabs about a write. jsdom has one window, so the test does. */
function tellOtherTabs() {
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: null })));
}

const signedIn = () => screen.findByRole('button', { name: 'Your account' });

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

// Importing the app again for each tab is slow on a busy machine.
describe('who the home screen says you are', { timeout: 30_000 }, () => {
  it('asks for no session on a first visit', async () => {
    const tab = await openTab();

    tab.visitHome();
    await act(async () => {});

    expect(tab.load).not.toHaveBeenCalled();
    expect(window.localStorage).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Keep your groups' })).toBeInTheDocument();
  });

  it('loads the session of a phone that has one, though it never signed in by email', async () => {
    (await openTab()).makeGroup('Japan 2026');
    await waitFor(() =>
      expect(Object.keys(window.localStorage).join()).toContain('split:account:'),
    );
    const reopened = await openTab();

    reopened.visitHome();
    await act(async () => {});

    expect(reopened.load).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Japan 2026')).toBeInTheDocument();
  });

  it('still says you are signed in after a reload', async () => {
    await (await openTab()).signIn();
    const reloaded = await openTab();

    reloaded.visitHome();

    expect(await signedIn()).toBeInTheDocument();
    expect(reloaded.load).toHaveBeenCalledTimes(1);
  });

  it('sees a sign-in from another tab on the way back to home, with no groups to sync', async () => {
    const tab = await openTab();
    const home = tab.visitHome();
    await (await openTab()).signIn();

    home.unmount();
    tab.visitHome();

    expect(await signedIn()).toBeInTheDocument();
  });

  it('shows the group and the sign-in from another tab', async () => {
    const tab = await openTab();
    const home = tab.visitHome();
    const other = await openTab();
    act(() => void other.makeGroup('Japan 2026'));
    await other.signIn();
    tellOtherTabs();

    home.unmount();
    tab.visitHome();

    expect(await signedIn()).toBeInTheDocument();
    expect(screen.getByText('Japan 2026')).toBeInTheDocument();
  });
});
