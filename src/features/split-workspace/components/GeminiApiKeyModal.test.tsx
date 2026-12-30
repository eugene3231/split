import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_GEMINI_MODEL } from '@features/receipt-scanner/constants';
import { preconnectToGemini } from '@features/receipt-scanner/api/preconnectToGemini';
import { useGeminiStore } from '@features/split-workspace/stores/geminiStore';
import { makeReceipt, seedStore } from '../../../tests/integration/testHelpers';
import { GeminiApiKeyModal } from './GeminiApiKeyModal';

vi.mock('@features/receipt-scanner/api/preconnectToGemini', () => ({
  preconnectToGemini: vi.fn(),
}));

describe('GeminiApiKeyModal', () => {
  beforeEach(() => {
    useGeminiStore.setState({
      geminiApiKeyInput: '',
      geminiModel: DEFAULT_GEMINI_MODEL,
      showApiKeyModal: true,
    });
  });

  it('hides the key until the user asks to see it', () => {
    render(<GeminiApiKeyModal />);
    const input = screen.getByLabelText('API key');
    expect(input).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'Show key' }));
    expect(input).toHaveAttribute('type', 'text');

    fireEvent.click(screen.getByRole('button', { name: 'Hide key' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('marks the default model in the picker', () => {
    render(<GeminiApiKeyModal />);
    const defaultOption = screen.getByRole('option', { name: /default/i });
    expect(defaultOption).toHaveValue(DEFAULT_GEMINI_MODEL);
  });

  it('links to where a key is created', () => {
    render(<GeminiApiKeyModal />);
    expect(screen.getByRole('link', { name: /key/i })).toHaveAttribute(
      'href',
      'https://aistudio.google.com/app/api-keys',
    );
  });

  it.each([
    { photo: true, key: 'my-key', connections: 1 },
    { photo: true, key: ' ', connections: 0 },
    { photo: false, key: 'my-key', connections: 0 },
  ])(
    'opens $connections connections when "$key" is saved and there is a photo: $photo',
    ({ photo, key, connections }) => {
      vi.mocked(preconnectToGemini).mockClear();
      const receiptFile = photo ? new File(['a'], 'a.jpg') : null;
      seedStore([], [{ ...makeReceipt({ id: 'r1' }), receiptFile }], { activeReceiptId: 'r1' });
      render(<GeminiApiKeyModal />);

      fireEvent.change(screen.getByLabelText('API key'), { target: { value: key } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      expect(preconnectToGemini).toHaveBeenCalledTimes(connections);
    },
  );
});
