import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const GREEN_OVER_WHITE = { from: '#ffffff', to: '#e6f4ea', id: 1 };
const BLUE_OVER_GREEN = { from: '#e6f4ea', to: '#e5eefc', id: 2 };

async function setup() {
  const { FloodLayer } = await import('./FloodLayer');
  const { useTapOrigin } = await import('./tapOrigin');
  return function Page({ flood }: { flood: typeof GREEN_OVER_WHITE }) {
    useTapOrigin();
    return <FloodLayer flood={flood} />;
  };
}

const tapAt = (x: number, y: number) =>
  fireEvent.click(document.body, { detail: 1, clientX: x, clientY: y });

function spreadsFrom() {
  const { style } = screen.getByTestId('flood').firstElementChild as HTMLElement;
  return [style.getPropertyValue('--tap-x'), style.getPropertyValue('--tap-y')];
}

describe('FloodLayer', () => {
  // A fresh module each time, as nothing has been tapped when the app opens.
  beforeEach(() => vi.resetModules());

  it('leaves the start to the stylesheet until something is tapped', async () => {
    const Page = await setup();
    render(<Page flood={GREEN_OVER_WHITE} />);

    expect(spreadsFrom()).toEqual(['', '']);
  });

  it('spreads from a tap made before it was drawn', async () => {
    const Page = await setup();
    const { rerender } = render(<Page flood={GREEN_OVER_WHITE} />);
    tapAt(104, 206);

    rerender(<Page flood={BLUE_OVER_GREEN} />);

    expect(spreadsFrom()).toEqual(['104px', '206px']);
  });

  it('follows a tap made while it spreads', async () => {
    const Page = await setup();
    render(<Page flood={GREEN_OVER_WHITE} />);
    tapAt(104, 206);

    tapAt(30, 40);

    expect(spreadsFrom()).toEqual(['30px', '40px']);
  });

  it('writes nothing on the page around it, which would restyle every element', async () => {
    const Page = await setup();
    const { container } = render(<Page flood={GREEN_OVER_WHITE} />);

    tapAt(104, 206);

    for (const element of [document.documentElement, document.body, container]) {
      expect(element).not.toHaveAttribute('style');
    }
  });
});
