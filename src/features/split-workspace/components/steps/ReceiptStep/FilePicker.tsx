import type { ComponentProps } from 'react';
import { cn } from '@shared/utils/cn';
import { Icon } from '@features/split-workspace/components/shared/Icon';
import type { IconName } from '@features/split-workspace/components/shared/iconNames';

interface Props extends Omit<ComponentProps<'input'>, 'type'> {
  icon: IconName;
  label: string;
}

export function FilePicker({ icon, label, className, ...inputProps }: Props) {
  return (
    <label
      className={cn(
        'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold whitespace-nowrap transition-colors focus-within:ring-2 focus-within:ring-primary/30 focus-within:ring-offset-2',
        className,
      )}
    >
      <Icon name={icon} aria-hidden className="text-xl max-[359px]:hidden!" />
      {label}
      <input type="file" className="sr-only" {...inputProps} />
    </label>
  );
}
