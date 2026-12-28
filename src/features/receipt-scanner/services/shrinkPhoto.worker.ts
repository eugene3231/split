import { shrinkToJpeg } from '@features/receipt-scanner/logic/shrinkToJpeg';

self.onmessage = async ({ data }: MessageEvent<File>) => {
  self.postMessage(await shrinkToJpeg(data).catch(() => null));
};
