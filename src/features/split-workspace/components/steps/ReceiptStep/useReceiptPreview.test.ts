import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { shrinkPhoto } from '@features/receipt-scanner';
import { useReceiptPreview } from './useReceiptPreview';

vi.mock('@features/receipt-scanner', () => ({ shrinkPhoto: vi.fn() }));

const pick = (name: string, type = 'image/jpeg') => new File(['picked'], name, { type });

beforeEach(() => {
  vi.mocked(shrinkPhoto).mockImplementation((file) =>
    Promise.resolve(new File(['small'], `small-${file.name}`)),
  );
  URL.createObjectURL = vi.fn((photo) => `blob:${(photo as File).name}`);
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => vi.clearAllMocks());

const showPreview = (file: File | null) =>
  renderHook(({ file }) => useReceiptPreview(file), { initialProps: { file } });

it('shows the photo the scan will send, not the full one', async () => {
  const { result } = showPreview(pick('a.jpg'));

  expect(result.current).toBeNull();
  await waitFor(() => expect(result.current).toBe('blob:small-a.jpg'));
  expect(URL.createObjectURL).toHaveBeenCalledOnce();
});

it('drops the old photo at once when another is picked, and frees it', async () => {
  const { result, rerender } = showPreview(pick('a.jpg'));
  await waitFor(() => expect(result.current).toBe('blob:small-a.jpg'));

  rerender({ file: pick('b.jpg') });

  expect(result.current).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:small-a.jpg');
  await waitFor(() => expect(result.current).toBe('blob:small-b.jpg'));
});

it('never shows a photo that was replaced before it was ready', async () => {
  const first = Promise.withResolvers<File>();
  vi.mocked(shrinkPhoto).mockReturnValueOnce(first.promise);
  const { result, rerender } = showPreview(pick('a.jpg'));
  rerender({ file: pick('b.jpg') });
  await waitFor(() => expect(result.current).toBe('blob:small-b.jpg'));

  await act(async () => first.resolve(pick('late.jpg')));

  expect(result.current).toBe('blob:small-b.jpg');
  expect(URL.createObjectURL).toHaveBeenCalledOnce();
});

it('frees the photo when the step is left', async () => {
  const { result, unmount } = showPreview(pick('a.jpg'));
  await waitFor(() => expect(result.current).toBe('blob:small-a.jpg'));

  unmount();

  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:small-a.jpg');
});

it.each([null, pick('receipt.pdf', 'application/pdf')])('has nothing to show for %s', (file) => {
  const { result } = showPreview(file);

  expect(result.current).toBeNull();
  expect(shrinkPhoto).not.toHaveBeenCalled();
});
