import { useEffect, useState } from 'react';
import { shrinkPhoto } from '@features/receipt-scanner';

/**
 * A URL that shows the receipt's photo, or null while there is none to show. It is the smaller
 * photo that the scan sends, so the full one, hundreds of MB once decoded, is opened only once.
 */
export function useReceiptPreview(file: File | null): string | null {
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);

  useEffect(() => {
    if (!file?.type.startsWith('image/')) return;
    let url: string | undefined;
    let isGone = false;
    void shrinkPhoto(file).then((photo) => {
      if (isGone) return;
      url = URL.createObjectURL(photo);
      setPreview({ file, url });
    });
    return () => {
      isGone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  return preview?.file === file ? (preview?.url ?? null) : null;
}
