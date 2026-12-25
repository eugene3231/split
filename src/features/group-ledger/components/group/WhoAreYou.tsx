import { useState } from 'react';
import type { ReadyGroup } from '@features/group-ledger/hooks/useGroup';
import { Button } from '@features/group-ledger/components/ui/Button';
import { Icon } from '@features/group-ledger/components/ui/IconButton';
import { MemberAvatar } from '@features/group-ledger/components/ui/MemberAvatar';
import { ScreenHeader } from '@features/group-ledger/components/ui/ScreenHeader';
import { TextField } from '@features/group-ledger/components/ui/TextField';
import { cn } from '@shared/utils/cn';

export function WhoAreYou({ group }: { group: ReadyGroup }) {
  const { ledger, act } = group;
  const [newName, setNewName] = useState<string | null>(null);
  const live = ledger.members.filter((member) => !member.archived);
  const ordered = [
    ...live.filter((member) => !ledger.claimed.has(member.id)),
    ...live.filter((member) => ledger.claimed.has(member.id)),
  ];

  const joinAsNew = () => {
    if (!newName?.trim()) return;
    act.claim(act.addMember(newName));
  };

  return (
    <div className="min-h-dvh bg-surface font-body text-on-surface">
      <ScreenHeader back={{ kind: 'home' }} backLabel="Home" title={null} />
      <main className="mx-auto max-w-xl px-5 pt-8 pb-12 motion-safe:animate-fade-in">
        <h1 className="font-headline text-[1.75rem] leading-tight font-bold tracking-tight">
          Who are you in {ledger.name}?
        </h1>
        <p className="mt-1.5 text-[0.9375rem] text-on-surface-variant">
          Pick your name so Split knows which amounts are yours. You only do this once.
        </p>

        <ul className="slip mt-6 divide-y divide-surface-container-high slip-raised">
          {ordered.map((member) => {
            const taken = ledger.claimed.has(member.id);
            return (
              <li key={member.id}>
                <button
                  type="button"
                  disabled={taken}
                  onClick={() => act.claim(member.id)}
                  className={cn(
                    'flex h-14 w-full items-center gap-3 px-4 text-left transition-colors',
                    taken
                      ? 'cursor-not-allowed text-on-surface-variant'
                      : 'hover:bg-surface-container-low',
                  )}
                >
                  <MemberAvatar
                    ledger={ledger}
                    memberId={member.id}
                    size="sm"
                    className={cn(taken && 'opacity-60')}
                  />
                  <span className="min-w-0 flex-1 truncate font-semibold">{member.name}</span>
                  {taken ? (
                    <span className="text-sm">Taken</span>
                  ) : (
                    <Icon name="chevron_right" className="text-outline" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        {newName === null ? (
          <Button variant="ghost" className="mt-6 w-full" onClick={() => setNewName('')}>
            I'm not on the list
          </Button>
        ) : (
          <form
            className="mt-8 surface-card p-4 motion-safe:animate-rise-in"
            onSubmit={(event) => {
              event.preventDefault();
              joinAsNew();
            }}
          >
            <TextField
              label="Your name"
              autoFocus
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="e.g. Sam"
              autoComplete="given-name"
            />
            <Button type="submit" size="lg" className="mt-3 w-full" disabled={!newName.trim()}>
              Join as {newName.trim() || '…'}
            </Button>
          </form>
        )}
      </main>
    </div>
  );
}
