import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GEMINI_MODEL } from '@features/receipt-scanner/constants';
import { useGeminiStore } from '@features/split-workspace/stores/geminiStore';
import { quickSplitStore } from '@features/split-workspace/stores/receiptStore';
import { navigate } from '@shared/routing';
import App from './App';
import './GroupsApp';

function open(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App />);
}

function startDraft() {
  const { activeReceiptId, updateItems } = quickSplitStore.getState();
  updateItems(activeReceiptId, ([item]) => [{ ...item, name: 'Laksa' }]);
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  quickSplitStore.getState().resetSplit();
  useGeminiStore.setState({
    geminiApiKeyInput: 'test-key',
    geminiModel: DEFAULT_GEMINI_MODEL,
    showApiKeyModal: false,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
});

describe('a production build without Supabase', () => {
  beforeEach(() => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
  });

  it.each(['/', '/split', '/join#abc', '/g/g1', '/g/g1/settle'])(
    'opens the wizard at %s, with the draft it was left with and nothing about groups',
    (path) => {
      startDraft();
      open(path);

      expect(screen.getByTestId('workspace')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Laksa')).toBeInTheDocument();
      expect(screen.queryByText(/group/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('switch', { name: 'Online' })).not.toBeInTheDocument();
      expect(window.sessionStorage).toHaveLength(0);
    },
  );
});

describe('with groups on', () => {
  it('opens home, and its quick split link opens the wizard where it was left', async () => {
    startDraft();
    open('/');

    fireEvent.click(await screen.findByRole('link', { name: 'Continue' }));

    expect(window.location.pathname).toBe('/split');
    expect(screen.getByTestId('workspace')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Laksa')).toBeInTheDocument();
  });

  it('routes a group address to its screen, and home again', async () => {
    open('/g/g1/e/e1');

    expect(
      await screen.findByRole('heading', { name: "This group isn't on this phone" }),
    ).toBeInTheDocument();

    act(() => navigate({ kind: 'home' }));
    expect(screen.getByRole('heading', { name: 'Your groups' })).toBeInTheDocument();
  });

  it('has them in a production build once Supabase is set up', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'key');
    open('/');

    expect(await screen.findByRole('heading', { name: 'Your groups' })).toBeInTheDocument();
  });
});
