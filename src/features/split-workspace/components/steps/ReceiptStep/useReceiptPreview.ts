import { useEffect, useMemo, useState } from 'react';
import { shrinkPhoto } from '@features/receipt-scanner';

/**
 * A URL that shows the receipt's photo, or null while there is none to show. It is the smaller
 * photo that the scan sends, so the full one, hundreds of MB once decoded, is opened only once.
 */
export function useReceiptPreview(file: File | null): string | null {
  const [shrunk, setShrunk] = useState<{ file: File; photo: File } | null>(null);

  useEffect(() => {
    if (!file?.type.startsWith('image/')) return;
    let isReplaced = false;
    void shrinkPhoto(file).then((photo) => {
      if (!isReplaced) setShrunk({ file, photo });
    });
    return () => {
      isReplaced = true;
    };
  }, [file]);

  const photo = shrunk?.file === file ? shrunk?.photo : undefined;
  const url = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  return url;
}
