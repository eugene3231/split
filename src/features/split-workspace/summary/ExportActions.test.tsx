import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ExportActions, PrimaryExportButton } from './ExportActions';

describe('ExportActions', () => {
  it('says when the text was copied', () => {
    render(<ExportActions exportState={{ kind: 'copied' }} text="Dinner" onCopy={vi.fn()} />);
    expect(screen.getByTestId('export-copy-text-btn')).toHaveTextContent('Copied!');
  });

  it('offers a labelled readonly field and selects its full text', () => {
    const text = 'Dinner total: $10.00\n\nAlice: $10.00';
    render(
      <ExportActions
        exportState={{ kind: 'manual-copy', message: 'Select the text below and copy it.' }}
        text={text}
        onCopy={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Select the text below and copy it.');
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Split text' });
    expect(field).toHaveValue(text);
    expect(field).toHaveAttribute('readonly');

    fireEvent.click(screen.getByRole('button', { name: 'Select text' }));

    expect(field).toHaveFocus();
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(text.length);
    expect(screen.getByTestId('export-copy-text-btn')).toBeEnabled();
  });
});

describe('PrimaryExportButton', () => {
  const actions = () => ({ onShare: vi.fn(), onDownload: vi.fn() });

  it('shares where the browser can take an image', () => {
    const props = actions();
    render(<PrimaryExportButton {...props} canShareImage exportState={{ kind: 'idle' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(props.onShare).toHaveBeenCalledOnce();
    expect(props.onDownload).not.toHaveBeenCalled();
  });

  it('saves where it cannot', () => {
    const props = actions();
    render(<PrimaryExportButton {...props} canShareImage={false} exportState={{ kind: 'idle' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save image' }));
    expect(props.onDownload).toHaveBeenCalledOnce();
  });

  it('asks for the second tap on the button itself', () => {
    render(
      <PrimaryExportButton {...actions()} canShareImage exportState={{ kind: 'share-ready' }} />,
    );
    expect(screen.getByRole('button', { name: 'Tap to share' })).toBeEnabled();
  });
});
