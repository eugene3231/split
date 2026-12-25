import { useLayoutEffect, useState, type ReactNode } from 'react';
import { cn } from '@shared/utils/cn';
import { WIZARD_STEPS, type WizardStep } from '@features/split-workspace/types';

interface Props {
  activeStep: WizardStep;
  continueLabel: string;
  canContinue: boolean;
  onBack: () => void;
  onNext: () => void;
  status?: ReactNode;
  /** On the summary, the step renders its own primary action into this element. */
  finalActionRef?: (element: HTMLDivElement | null) => void;
}

function getVisualViewportBottomInset() {
  const viewport = window.visualViewport;

  if (!viewport) {
    return 0;
  }

  return Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
}

function useVisualViewportBottomInset() {
  const [bottomInset, setBottomInset] = useState(0);

  useLayoutEffect(() => {
    let frameId = 0;

    const applyBottomInset = () => {
      setBottomInset(getVisualViewportBottomInset());
    };

    const updateBottomInset = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(applyBottomInset);
    };

    applyBottomInset();
    updateBottomInset();

    window.visualViewport?.addEventListener('resize', updateBottomInset);
    window.visualViewport?.addEventListener('scroll', updateBottomInset);
    window.addEventListener('resize', updateBottomInset);
    window.addEventListener('scroll', updateBottomInset, { passive: true });
    window.addEventListener('orientationchange', updateBottomInset);

    return () => {
      cancelAnimationFrame(frameId);
      window.visualViewport?.removeEventListener('resize', updateBottomInset);
      window.visualViewport?.removeEventListener('scroll', updateBottomInset);
      window.removeEventListener('resize', updateBottomInset);
      window.removeEventListener('scroll', updateBottomInset);
      window.removeEventListener('orientationchange', updateBottomInset);
    };
  }, []);

  return bottomInset;
}

export function BottomNav({
  activeStep,
  continueLabel,
  canContinue,
  onBack,
  onNext,
  status,
  finalActionRef,
}: Props) {
  const isFirstStep = activeStep === WIZARD_STEPS[0];
  const isFinalStep = activeStep === 'final';
  const bottomInset = useVisualViewportBottomInset();

  return (
    <footer
      className="sticky bottom-0 z-50 w-full pb-[max(1rem,env(safe-area-inset-bottom))]"
      style={{ bottom: bottomInset }}
    >
      {/* One width on every step, centred on the page, padded like <main>. */}
      <div className="px-4 md:px-8">
        <div className="mx-auto flex max-w-2xl items-center gap-2 rounded-3xl bg-primary p-2 text-on-primary shadow-[0_8px_24px_-10px_rgba(23,28,39,0.35)] md:gap-3">
          {!isFirstStep && (
            <button
              type="button"
              data-testid="wizard-back-btn"
              aria-label="Back"
              onClick={onBack}
              className="flex shrink-0 items-center gap-1.5 rounded-2xl px-3 py-3 text-sm font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white"
            >
              <span className="material-symbols-outlined text-xl">arrow_back</span>
              <span className="hidden md:inline">Back</span>
            </button>
          )}

          {isFinalStep ? (
            <div ref={finalActionRef} className="contents" />
          ) : (
            <div
              data-testid="wizard-status"
              className={cn(
                'flex min-h-12 min-w-0 flex-1 flex-col justify-center pl-1 md:pl-3',
                isFirstStep && 'pl-3',
              )}
            >
              {status}
            </div>
          )}
          {!isFinalStep && (
            <>
              <button
                type="button"
                data-testid="wizard-continue-btn"
                onClick={onNext}
                disabled={!canContinue}
                className={cn(
                  'flex max-w-[60%] shrink-0 items-center justify-center gap-1 rounded-2xl px-5 py-3 text-sm font-semibold transition-all active:scale-95 max-[399px]:px-3.5',
                  canContinue
                    ? 'bg-white text-primary'
                    : 'cursor-not-allowed bg-white/15 text-white/50',
                )}
              >
                <span key={continueLabel} className="block truncate motion-safe:animate-nudge">
                  {continueLabel}
                </span>
                <span className="material-symbols-outlined text-lg">arrow_forward</span>
              </button>
            </>
          )}
        </div>
      </div>
    </footer>
  );
}

interface BottomNavStatusProps {
  /** What sits left of the label, such as a person's avatar. */
  leading?: ReactNode;
  label: ReactNode;
  value: ReactNode;
  className?: string;
}

export function BottomNavStatus({ leading, label, value, className }: BottomNavStatusProps) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex h-4 items-center gap-1.5">
        {leading}
        <span aria-live="polite" className="min-w-0 truncate text-xs text-white/60">
          {label}
        </span>
      </div>
      <p className="truncate font-headline text-xl leading-tight font-bold tabular-nums">{value}</p>
    </div>
  );
}
