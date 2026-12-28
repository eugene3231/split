/** Far longer than a slow phone needs. A worker that dies for lack of memory may never say so. */
const SHRINK_TIMEOUT_MS = 20_000;

const shrinking = new WeakMap<File, Promise<File>>();

/**
 * The photo to send in place of the picked one: a smaller JPEG, or the file itself when it is no
 * photo, is small already, or cannot be shrunk. Each file is shrunk once, so calling this when a
 * photo is picked has it ready for the scan.
 */
export function shrinkPhoto(file: File): Promise<File> {
  const started = shrinking.get(file) ?? shrink(file).catch(() => file);
  shrinking.set(file, started);
  return started;
}

async function shrink(file: File): Promise<File> {
  // The other types are left to the decoder, because some phones give a HEIC photo none.
  if (file.type === 'application/pdf') return file;
  const jpeg = await shrinkInWorker(file);
  return jpeg ? new File([jpeg], file.name, { type: jpeg.type }) : file;
}

/** In a worker, because decoding and scaling a photo freezes an old phone for seconds. */
async function shrinkInWorker(file: File): Promise<Blob | null> {
  const worker = new Worker(new URL('./shrinkPhoto.worker.ts', import.meta.url), {
    type: 'module',
  });
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Blob | null>) => resolve(data);
      worker.onerror = reject;
      window.setTimeout(reject, SHRINK_TIMEOUT_MS);
      worker.postMessage(file);
    });
  } finally {
    worker.terminate();
  }
}
