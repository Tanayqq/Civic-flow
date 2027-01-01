const extension = (type: string) => type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';

export const toPhotoFile = (blob: Blob) => new File([blob], `CivicFlow-photo.${extension(blob.type)}`, { type: blob.type });

export const canSharePhoto = (photo: File) => {
  try { return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [photo] }); } catch { return false; }
};
