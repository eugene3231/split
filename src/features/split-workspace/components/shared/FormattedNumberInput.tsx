import { useState } from 'react';
import type { ComponentProps } from 'react';

interface Props extends Omit<
  ComponentProps<'input'>,
  'value' | 'onChange' | 'onFocus' | 'onBlur' | 'type'
> {
  value: string;
  onValueChange: (value: string) => void;
  format: (value: string) => string;
}

interface Draft {
  text: string;
  /** The person's own edit put a comma in, so the commas are no longer only our grouping. */
  typedComma: boolean;
}

/** Whether the part of `after` that isn't in `before` has a comma. */
function addsComma(before: string, after: string): boolean {
  let start = 0;
  while (start < after.length && after[start] === before[start]) start++;
  let kept = 0;
  while (
    kept < Math.min(before.length, after.length) - start &&
    after.at(-1 - kept) === before.at(-1 - kept)
  ) {
    kept++;
  }
  return after.slice(start, after.length - kept).includes(',');
}

/**
 * A number field that shows `value` formatted, and keeps what the person types while it has focus.
 * Deleting a digit from 125,000 leaves 125,00, which would read as a decimal comma, so the grouping
 * commas we added are left out of the saved value.
 */
export function FormattedNumberInput({ value, onValueChange, format, ...props }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const shown = draft?.text ?? format(value);

  return (
    <input
      type="text"
      inputMode="decimal"
      {...props}
      value={shown}
      onFocus={() => setDraft({ text: format(value), typedComma: false })}
      onChange={(event) => {
        const text = event.target.value;
        const typedComma = draft?.typedComma || addsComma(shown, text);
        setDraft({ text, typedComma });
        onValueChange(typedComma ? text : text.replaceAll(',', ''));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
