import { useRef, useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && (
        <ConfirmDialog
          title="Sure?"
          confirmLabel="Yes"
          onCancel={() => setOpen(false)}
          onConfirm={vi.fn()}
        >
          Body
        </ConfirmDialog>
      )}
    </>
  );
}

it.each([
  ['Cancel', () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
  ['Escape', () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' })],
])('%s returns focus to the control that opened the dialog', async (_, dismiss) => {
  render(<Harness />);
  const opener = screen.getByRole('button', { name: 'Open' });
  opener.focus();
  fireEvent.click(opener);
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();

  dismiss();

  await waitFor(() => expect(opener).toHaveFocus());
});

function VanishingOpenerHarness() {
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={menuButtonRef}>Menu</button>
      {!open && <button onClick={() => setOpen(true)}>Menu item</button>}
      {open && (
        <ConfirmDialog
          title="Sure?"
          confirmLabel="Yes"
          returnFocusRef={menuButtonRef}
          onCancel={() => setOpen(false)}
          onConfirm={() => setOpen(false)}
        >
          Body
        </ConfirmDialog>
      )}
    </>
  );
}

it.each(['Cancel', 'Yes'])(
  '%s moves focus to the given control when the opener is gone',
  async (name) => {
    render(<VanishingOpenerHarness />);
    const opener = screen.getByRole('button', { name: 'Menu item' });
    opener.focus();
    fireEvent.click(opener);

    fireEvent.click(screen.getByRole('button', { name }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Menu' })).toHaveFocus());
  },
);
