import { useRef, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { StepHeader } from '@features/split-workspace/components/shared/StepHeader';
import { ConfirmDialog } from '@features/split-workspace/components/shared/ConfirmDialog';
import { usePersonRemoval } from '@features/split-workspace/hooks/usePersonRemoval';
import type { SessionDraft } from '@features/split-workspace/types';
import { PersonRow } from './PersonRow';
import { SavedGroups } from './SavedGroups';
import { SaveGroupForm } from './SaveGroupForm';
import { TrySample } from './TrySample';

interface Props {
  onLoadWorkspace: (draft: SessionDraft) => void;
}

export function PeopleStep({ onLoadWorkspace }: Props) {
  const { people, addPeople, removePerson, removeAllPeople } = useReceiptStore(
    useShallow((state) => ({
      people: state.people,
      addPeople: state.addPeople,
      removePerson: state.removePerson,
      removeAllPeople: state.removeAllPeople,
    })),
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const [peopleInput, setPeopleInput] = useState('');
  const [confirmingRemoveAll, setConfirmingRemoveAll] = useState(false);
  const { leavingIds, startRemoval, finishRemoval } = usePersonRemoval(removePerson);

  const addTypedPeople = () => {
    const names = peopleInput.split(/[\n,]+/).filter((name) => name.trim().length > 0);
    if (names.length === 0) return;
    addPeople(names);
    setPeopleInput('');
    // Ready for the next name, also after a tap on Add.
    inputRef.current?.focus();
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <StepHeader title="Who's splitting the bill?" />

      <div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            addTypedPeople();
          }}
          className="flex items-center gap-2 rounded-2xl border border-outline-variant bg-surface-container-lowest p-1.5 pl-4 transition-shadow focus-within:ring-2 focus-within:ring-primary/20"
        >
          <input
            ref={inputRef}
            id="new-people-input"
            data-testid="people-input"
            aria-label="Names"
            aria-describedby="new-people-hint"
            value={peopleInput}
            onChange={(e) => setPeopleInput(e.target.value)}
            placeholder="Names, e.g. Alice, Bob"
            className="min-w-0 flex-1 border-none bg-transparent py-2 text-base text-on-surface outline-none placeholder:text-outline focus:ring-0"
          />
          <button
            type="submit"
            data-testid="people-add-btn"
            className="flex h-11 items-center gap-1 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary transition-transform active:scale-95"
          >
            <span
              aria-hidden="true"
              className="material-symbols-outlined text-xl max-[359px]:hidden!"
            >
              add
            </span>
            Add
          </button>
        </form>
        <p id="new-people-hint" className="mt-2 px-1 text-sm text-on-surface-variant">
          Separate names with commas to add several at once.
        </p>
      </div>

      <TrySample onLoadWorkspace={onLoadWorkspace} />

      {people.length > 0 && (
        <section
          aria-labelledby="people-heading"
          className="slip mb-8 slip-raised motion-safe:animate-rise-in"
        >
          <h2
            id="people-heading"
            className="flex items-baseline gap-2 px-4 pt-4 pb-3 font-headline text-lg leading-tight font-bold text-on-surface md:px-5"
          >
            People in this split{' '}
            <span className="font-body text-sm font-medium text-on-surface-variant tabular-nums">
              {people.length}
            </span>
          </h2>
          <ul
            data-testid="people-list"
            className="divide-y divide-surface-container-high border-t border-surface-container-high"
          >
            {people.map((person, index) => (
              <PersonRow
                key={person.id}
                person={person}
                colorIndex={index}
                isLeaving={leavingIds.includes(person.id)}
                onRemove={() => startRemoval(person.id)}
                onLeft={() => finishRemoval(person.id)}
              />
            ))}
          </ul>
          <div className="flex flex-wrap items-center border-t border-dashed border-outline-variant px-1 py-1 md:px-2">
            <SaveGroupForm />
            <button
              type="button"
              onClick={() => setConfirmingRemoveAll(true)}
              className="ml-auto min-h-11 rounded-xl px-3 text-sm font-medium text-on-surface-variant transition-colors hover:bg-error-container/60 hover:text-error"
            >
              Remove all
            </button>
          </div>
        </section>
      )}

      <SavedGroups />

      {confirmingRemoveAll && (
        <ConfirmDialog
          title="Remove everyone?"
          confirmLabel="Remove all"
          tone="danger"
          onCancel={() => setConfirmingRemoveAll(false)}
          onConfirm={() => {
            removeAllPeople();
            setConfirmingRemoveAll(false);
          }}
        >
          This removes everyone from the split, and what each of them had on every receipt. Saved
          groups stay.
        </ConfirmDialog>
      )}
    </div>
  );
}
