import type { ReactNode } from 'react';

interface Props {
  title: ReactNode;
  description?: ReactNode;
  className?: string;
}

export function StepHeader({ title, description, className }: Props) {
  return (
    <div className={className}>
      <h1 className="font-headline text-[2rem] leading-[1.05] font-bold tracking-tight break-words text-on-surface motion-safe:shrink-under-bar md:text-5xl">
        {title}
      </h1>
      {description && (
        <p className="mt-2 text-[0.9375rem] text-on-surface-variant md:text-base">{description}</p>
      )}
    </div>
  );
}
