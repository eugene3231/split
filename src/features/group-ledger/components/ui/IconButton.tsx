import type { ComponentProps } from 'react';
import { Icon, type IconName } from '@features/split-workspace';
import { Link } from '@shared/routing';
import { cn } from '@shared/utils/cn';

const ICON_BUTTON =
  'flex size-10 shrink-0 items-center justify-center rounded-xl text-on-surface-variant transition hover:bg-surface-container hover:text-on-surface active:scale-95';

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  label: string;
  icon: IconName;
}

export function IconButton({ label, icon, className, type = 'button', ...props }: IconButtonProps) {
  return (
    <button type={type} aria-label={label} className={cn(ICON_BUTTON, className)} {...props}>
      <Icon name={icon} className="text-[1.375rem]!" />
    </button>
  );
}

interface IconLinkProps extends Omit<ComponentProps<typeof Link>, 'children'> {
  label: string;
  icon: IconName;
}

export function IconLink({ label, icon, className, ...props }: IconLinkProps) {
  return (
    <Link aria-label={label} className={cn(ICON_BUTTON, className)} {...props}>
      <Icon name={icon} className="text-[1.375rem]!" />
    </Link>
  );
}
