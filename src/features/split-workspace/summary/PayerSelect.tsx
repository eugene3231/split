import { Icon } from '@features/split-workspace/components/shared/Icon';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';

/** Says who paid the bill, so everyone else's card can say who to pay. */
export function PayerSelect() {
  const people = useReceiptStore((s) => s.people);
  const payerId = useReceiptStore((s) => s.payerId);
  const setPayer = useReceiptStore((s) => s.setPayer);

  return (
    <label className="flex max-w-full min-w-0 items-center gap-1.5 text-sm text-white/70">
      <span className={payerId ? undefined : 'sr-only'}>Paid by</span>
      <span className="relative min-w-0">
        <select
          value={payerId ?? ''}
          onChange={(event) => setPayer(event.target.value || null)}
          className="max-w-44 cursor-pointer appearance-none truncate rounded-lg bg-white/10 py-1 pr-7 pl-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 [&>option]:text-on-surface"
        >
          <option value="">{payerId ? 'Not chosen' : 'Who paid?'}</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
        <Icon
          name="expand_more"
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center !text-base text-white/70"
        />
      </span>
    </label>
  );
}
