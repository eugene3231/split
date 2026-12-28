const TYPE_BY_EXTENSION: Record<string, string | undefined> = {
  heic: 'image/heic',
  heif: 'image/heif',
  pdf: 'application/pdf',
  png: 'image/png',
  webp: 'image/webp',
};

/** Some browsers give a HEIC photo no type, so the file name decides. */
export function scanMimeType(file: File): string {
  if (file.type) return file.type;
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  return TYPE_BY_EXTENSION[extension] ?? 'image/jpeg';
}
