/**
 * Google scales a larger image down to this before Gemini reads it:
 * https://firebase.google.com/docs/ai-logic/input-file-requirements
 */
const MAX_PHOTO_EDGE = 3072;
/** A slip cut narrower than this becomes unreadable, so it is sent whole. */
const MIN_SHORT_EDGE = 256;
const JPEG_QUALITY = 0.85;

/** The photo as a JPEG of at most `MAX_PHOTO_EDGE`, or null when it should be sent as it is. */
export async function shrinkToJpeg(file: File): Promise<Blob | null> {
  const photo = await createImageBitmap(file);
  try {
    const scale = MAX_PHOTO_EDGE / Math.max(photo.width, photo.height);
    if (scale >= 1 || Math.min(photo.width, photo.height) * scale < MIN_SHORT_EDGE) return null;

    const canvas = new OffscreenCanvas(
      Math.round(photo.width * scale),
      Math.round(photo.height * scale),
    );
    const context = canvas.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(photo, 0, 0, canvas.width, canvas.height);

    // WebKit draws nothing, and reports no error, for a photo that is cut off half way.
    const middle = context.getImageData(canvas.width / 2, canvas.height / 2, 1, 1);
    if (middle.data[3] === 0) return null;

    // JPEG has no transparency, and a clear background would come out black.
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
    return jpeg.size < file.size ? jpeg : null;
  } finally {
    photo.close();
  }
}
