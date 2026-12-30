import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LedgerBackend, Result, Session } from '@features/group-ledger/backend/port';
import { asUserId } from '@features/group-ledger/logic/ids';
import { useAccountStore } from '@features/group-ledger/sync/accountStore';
import { ledgerBackend } from '@features/group-ledger/sync/groupSync';
import { appUpdateHeld } from '@shared/logic/appUpdateHold';
import { HomeScreen } from './HomeScreen';

type Answer<Call extends 'startEmailSignIn' | 'verifyEmailCode'> = Awaited<
  ReturnType<LedgerBackend[Call]>
>;

const CODE_SENT: Answer<'startEmailSignIn'> = { ok: true, value: { mode: 'link' } };
const NOT_SENT: Result<never> = { ok: false, failure: { kind: 'offline' } };
const REFUSED: Result<never> = {
  ok: false,
  failure: { kind: 'failed', message: 'That code is not right.' },
};
const ACCEPTED: Answer<'verifyEmailCode'> = {
  ok: true,
  value: { userId: asUserId('ana'), account: { kind: 'linked', email: 'ana@example.com' } },
};

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Asks for a code and returns the server's reply, for the test to give when it wants. */
function askForCode() {
  const reply = Promise.withResolvers<Answer<'startEmailSignIn'>>();
  vi.spyOn(ledgerBackend(), 'startEmailSignIn').mockReturnValueOnce(reply.promise);
  click('Keep your groups');
  type('Email', 'ana@example.com');
  click('Send me a code');
  return (answer: Answer<'startEmailSignIn'>) => act(async () => reply.resolve(answer));
}

function enterCode() {
  const reply = Promise.withResolvers<Answer<'verifyEmailCode'>>();
  vi.spyOn(ledgerBackend(), 'verifyEmailCode').mockReturnValueOnce(reply.promise);
  type(/6-digit code/, '123456');
  click('Confirm');
  return (answer: Answer<'verifyEmailCode'>) => act(async () => reply.resolve(answer));
}

describe('AccountSheet and a waiting app update', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAccountStore.setState({ session: null, emailSignIn: { step: 'idle' }, failure: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('holds the update from sending the code until the code is accepted', async () => {
    render(<HomeScreen />);
    expect(appUpdateHeld()).toBe(false);

    const answerSend = askForCode();
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
    expect(appUpdateHeld()).toBe(true);

    await answerSend(CODE_SENT);
    expect(screen.getByLabelText(/6-digit code/)).toBeInTheDocument();
    expect(appUpdateHeld()).toBe(true);

    const answerWrongCode = enterCode();
    expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
    expect(appUpdateHeld()).toBe(true);

    await answerWrongCode(REFUSED);
    expect(screen.getByRole('alert')).toHaveTextContent('That code is not right.');
    expect(appUpdateHeld()).toBe(true);

    const answerRightCode = enterCode();
    await answerRightCode(ACCEPTED);
    expect(screen.getByText('Signed in as')).toBeInTheDocument();
    expect(appUpdateHeld()).toBe(false);
  });

  it('lets the update in when the code could not be sent', async () => {
    render(<HomeScreen />);
    const answerSend = askForCode();
    expect(appUpdateHeld()).toBe(true);

    await answerSend(NOT_SENT);

    expect(screen.getByRole('alert')).toHaveTextContent("You're offline.");
    expect(appUpdateHeld()).toBe(false);
  });

  it('lets the update in when the person goes back to use another email', async () => {
    render(<HomeScreen />);
    await askForCode()(CODE_SENT);
    expect(appUpdateHeld()).toBe(true);

    click('Use another email');

    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(appUpdateHeld()).toBe(false);
  });

  it('lets the update in when the sheet is closed on the code step', async () => {
    render(<HomeScreen />);
    await askForCode()(CODE_SENT);
    expect(appUpdateHeld()).toBe(true);

    click('Close');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(appUpdateHeld()).toBe(false);
  });

  it('lets the update in when the person leaves the home screen on the code step', async () => {
    const { unmount } = render(<HomeScreen />);
    await askForCode()(CODE_SENT);
    expect(appUpdateHeld()).toBe(true);

    unmount();

    expect(appUpdateHeld()).toBe(false);
  });

  it('does not hold the update for a code that arrives after the sheet was closed', async () => {
    const session: Session = { userId: asUserId('ana'), account: { kind: 'anonymous' } };
    useAccountStore.setState({ session });
    render(<HomeScreen />);
    const answerSend = askForCode();
    click('Close');

    await answerSend(CODE_SENT);
    expect(appUpdateHeld()).toBe(false);

    click('Keep your groups');
    expect(screen.getByLabelText(/6-digit code/)).toBeInTheDocument();
    expect(appUpdateHeld()).toBe(true);
  });
});
