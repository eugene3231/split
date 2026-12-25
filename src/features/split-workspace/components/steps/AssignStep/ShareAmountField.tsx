import { useState, type MouseEvent } from 'react';
import { parseShareInput } from '@features/split-workspace/logic/itemShare';
import type { ShareInput } from '@features/split-workspace/logic/itemShare';
import { TreatIcon } from './TreatIcon';

interface Props {
  label: string;
  onCommit: (input: ShareInput) => void;
  /** Offered while the field is open, such as "Alice treats". Null when it can't be a treat. */
  treatPrompt: string | null;
  onTreat: () => void;
  testId: string;
}

function focusOnMount(element: HTMLInputElement | null) {
  element?.focus();
}

/** Safari never focuses a tapped button, so without this the field would close before the tap lands. */
function keepInputFocus(event: MouseEvent) {
  event.preventDefault();
}

/** The active person's share: tap it to type an amount ("8.50") or a percent ("40%"). */
export function ShareAmountField({ label, onCommit, treatPrompt, onTreat, testId }: Props) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return (
      <button
        type="button"
        aria-label={`Your share ${label}, tap to type an amount or percent`}
        data-testid={testId}
        onClick={() => setDraft('')}
        className="-mr-2 h-9 min-w-18 rounded-lg px-2 text-right font-semibold whitespace-nowrap tabular-nums underline decoration-outline/60 decoration-dotted decoration-2 underline-offset-4 transition-colors hover:bg-surface-container hover:decoration-transparent"
      >
        {label}
      </button>
    );
  }

  const commit = () => {
    const input = parseShareInput(draft);
    if (input) onCommit(input);
    setDraft(null);
  };

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) commit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setDraft(null);
      }}
    >
      <input
        ref={focusOnMount}
        type="text"
        inputMode="decimal"
        aria-label="Share as an amount or percent"
        data-testid={`${testId}-input`}
        value={draft}
        placeholder={label}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        className="-mr-2 h-9 w-18 rounded-lg border border-primary bg-surface-container-lowest px-2 py-1 text-right font-bold tabular-nums ring-1 ring-primary outline-none"
      />
      {treatPrompt !== null && (
        <button
          type="button"
          data-testid={`${testId}-treat`}
          onMouseDown={keepInputFocus}
          onClick={() => {
            setDraft(null);
            onTreat();
          }}
          className="absolute top-full -right-2 z-10 mt-1.5 flex h-10 items-center gap-1 rounded-full border border-outline-variant bg-surface-container-lowest pr-4 pl-2.5 text-sm font-semibold whitespace-nowrap text-on-surface shadow-md transition-colors hover:border-outline motion-safe:animate-rise-in"
        >
          <TreatIcon />
          {treatPrompt}
        </button>
      )}
    </div>
  );
}
