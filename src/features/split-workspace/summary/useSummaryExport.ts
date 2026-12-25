import { useEffect, useRef, useState } from 'react';
import { generatePersonBreakdownImage } from '@features/split-workspace/summary/breakdown/personBreakdownImage';
import { generateOverviewImage } from '@features/split-workspace/summary/overview/overviewImage';
import {
  buildDownloadFilename,
  buildSplitShareText,
  copyShareText,
  downloadImage,
  shareImage,
} from '@features/split-workspace/summary/shareSplit';
import { soleReceipt } from '@features/split-workspace/summary/summaryView';
import type { SummaryModel } from './useSummaryModel';
import type { SummaryMode } from './SummaryModeToggle';

export type SummaryExportState =
  | { kind: 'idle' }
  | { kind: 'busy'; action: 'download' | 'preview' | 'share' | 'copy' }
  | { kind: 'copied' }
  /** The image is drawn, but the browser wants a fresh tap before it opens the share sheet. */
  | { kind: 'share-ready' }
  | { kind: 'manual-copy'; message: string }
  | { kind: 'error'; message: string };

interface UseSummaryExportArgs {
  model: Pick<SummaryModel, 'people' | 'payer' | 'view' | 'summaryBreakdown' | 'summaryOverview'>;
  mode: SummaryMode;
}

export function useSummaryExport({ model, mode }: UseSummaryExportArgs) {
  const [exportState, setExportState] = useState<SummaryExportState>({ kind: 'idle' });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const successTimeoutRef = useRef<number | null>(null);
  const unsharedRef = useRef<{ content: string; file: File } | null>(null);

  const receiptName = soleReceipt(model.view)?.name;
  const text = buildSplitShareText({
    people: model.people,
    payer: model.payer,
    receiptName: receiptName ?? model.summaryBreakdown.totalLabel,
    split: model.view.total.split,
    currency: model.view.total.currency,
  });

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (successTimeoutRef.current !== null) clearTimeout(successTimeoutRef.current);
    };
  }, []);

  // The image follows whichever view is on screen: the person cards or the overview table.
  const generateImage = async () => {
    const isOverview = mode === 'overview';
    const blob = isOverview
      ? await generateOverviewImage({ overview: model.summaryOverview, title: receiptName })
      : await generatePersonBreakdownImage({
          summaryBreakdown: model.summaryBreakdown,
          receiptName,
        });
    const fileName = buildDownloadFilename(isOverview ? 'overview' : 'split', receiptName);
    return new File([blob], fileName, { type: 'image/png' });
  };

  const beginAction = (action: Extract<SummaryExportState, { kind: 'busy' }>['action']) => {
    if (successTimeoutRef.current !== null) {
      clearTimeout(successTimeoutRef.current);
      successTimeoutRef.current = null;
    }
    setExportState({ kind: 'busy', action });
  };

  const download = async () => {
    beginAction('download');
    try {
      downloadImage(await generateImage());
      setExportState({ kind: 'idle' });
    } catch {
      setExportState({ kind: 'error', message: 'Failed to generate image.' });
    }
  };

  const preview = async () => {
    beginAction('preview');
    try {
      const file = await generateImage();
      setPreviewUrl((current) => {
        if (current) URL.revokeObjectURL(current);
        return URL.createObjectURL(file);
      });
      setExportState({ kind: 'idle' });
    } catch {
      setExportState({ kind: 'error', message: 'Failed to generate preview.' });
    }
  };

  const share = async () => {
    beginAction('share');
    const content = JSON.stringify([mode, model.summaryBreakdown, model.summaryOverview]);
    try {
      const drawn = unsharedRef.current?.content === content ? unsharedRef.current.file : null;
      unsharedRef.current = null;
      const file = drawn ?? (await generateImage());
      const outcome = await shareImage(file);
      if (outcome === 'done') {
        setExportState({ kind: 'idle' });
        return;
      }
      // An image that was ready at the tap had nothing to wait for, so another tap won't help.
      if (drawn) throw new Error('The browser refused to share.');
      unsharedRef.current = { content, file };
      setExportState({ kind: 'share-ready' });
    } catch {
      setExportState({ kind: 'error', message: 'Unable to share the image. Save it instead.' });
    }
  };

  const copy = async () => {
    beginAction('copy');
    try {
      await copyShareText(text);
      setExportState({ kind: 'copied' });
      successTimeoutRef.current = window.setTimeout(() => {
        setExportState({ kind: 'idle' });
        successTimeoutRef.current = null;
      }, 2000);
    } catch {
      setExportState({
        kind: 'manual-copy',
        message: 'Unable to copy automatically. Select the text below and copy it.',
      });
    }
  };

  const closePreview = () => {
    setPreviewUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return null;
    });
  };

  return {
    exportState,
    text,
    previewUrl,
    download,
    preview,
    share,
    copy,
    closePreview,
  };
}
