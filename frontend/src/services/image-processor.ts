/**
 * Client-Side Image and Media Preparation
 * 
 * Rules:
 * - Before any image is sent to /api/complaints/analyze or uploaded as evidence,
 *   resize it in the browser using createImageBitmap / canvas:
 *   longest side at most 1600 px, JPEG quality ~0.8, target size under 1 MB.
 * - Apply EXIF orientation so photos are not rotated wrongly (createImageBitmap { imageOrientation: 'from-image' }).
 * - Reject non-image files before processing.
 * - Canvas re-encoding rasterizes pixel data into a new JPEG stream, stripping all EXIF/GPS tags.
 *   Location is passed exclusively via explicit GPS / map-pin fields.
 * - Hard limit: If still over 4 MB after compression or processing fails, reject and show clear notice.
 * - 2-second video clips via MediaRecorder with capped bitrate (under 5 MB); offer photo-only if unsupported.
 */

export interface ProcessImageOptions {
  maxDimension?: number;
  initialQuality?: number;
  targetSizeBytes?: number;
  maxSizeBytes?: number;
}

export interface ProcessedImageResult {
  blob: Blob;
  base64: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export const DEFAULT_MAX_DIMENSION = 1600;
export const DEFAULT_INITIAL_QUALITY = 0.8;
export const DEFAULT_TARGET_SIZE_BYTES = 1 * 1024 * 1024; // 1 MB
export const DEFAULT_MAX_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB

/**
 * Checks magic bytes of common web image formats (JPEG, PNG, GIF, WebP).
 */
export function isValidImageMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  // PNG: 89 50 4E 47
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return true;
  // GIF: 47 49 46
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return true;
  // WebP: RIFF .... WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}

/**
 * Checks whether JPEG binary data contains an APP1 (0xFFE1) EXIF segment.
 * Canvas-rendered JPEGs do not emit APP1 segments.
 */
export function hasExifMetadata(data: ArrayBuffer | Uint8Array): boolean {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return false;
  }

  let offset = 2;
  while (offset < bytes.length - 4) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = bytes[offset + 1];

    // Marker 0xFFE1 is APP1 (used for EXIF)
    if (marker === 0xe1) {
      // Check for Exif header "Exif\0\0" (0x45, 0x78, 0x69, 0x66, 0x00, 0x00)
      if (
        offset + 4 + 6 <= bytes.length &&
        bytes[offset + 4] === 0x45 &&
        bytes[offset + 5] === 0x78 &&
        bytes[offset + 6] === 0x69 &&
        bytes[offset + 7] === 0x66 &&
        bytes[offset + 8] === 0x00 &&
        bytes[offset + 9] === 0x00
      ) {
        return true;
      }
    }

    // Stop scanning at SOS (Start of Scan 0xDA)
    if (marker === 0xda) break;
    // Markers with no payload length
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }

    if (offset + 3 >= bytes.length) break;
    const segmentLength = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (segmentLength < 2) break;
    offset += 2 + segmentLength;
  }

  return false;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image as base64 string'));
      }
    };
    reader.onerror = () => reject(new Error('Error reading image data'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(parts[1]);
  const array = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i);
  }
  return new Blob([array], { type: mime });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Canvas export to blob failed'));
        },
        mimeType,
        quality
      );
    } else {
      try {
        const dataUrl = canvas.toDataURL(mimeType, quality);
        resolve(dataUrlToBlob(dataUrl));
      } catch (err) {
        reject(err);
      }
    }
  });
}

function loadHtmlImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode image'));
    };
    img.src = url;
  });
}

export function getBlobArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as ArrayBuffer);
    };
    reader.onerror = () => reject(new Error('Failed to read file as ArrayBuffer'));
    reader.readAsArrayBuffer(blob);
  });
}

/**
 * Validates, resizes, and re-encodes an image file or blob in-browser.
 * Removes EXIF metadata via canvas rasterization.
 */
export async function prepareImageForUpload(
  fileOrBlob: File | Blob,
  options: ProcessImageOptions = {}
): Promise<ProcessedImageResult> {
  // 1. Basic type validation
  const declaredType = fileOrBlob.type || '';
  if (declaredType && !declaredType.startsWith('image/')) {
    throw new Error('NOT_AN_IMAGE');
  }

  // Check magic bytes
  const buffer = await getBlobArrayBuffer(fileOrBlob);
  const headerBytes = new Uint8Array(buffer.slice(0, 16));
  if (!isValidImageMagicBytes(headerBytes)) {
    throw new Error('NOT_AN_IMAGE');
  }

  // 2. Decode with orientation support
  let source: ImageBitmap | HTMLImageElement;
  let sourceWidth = 0;
  let sourceHeight = 0;

  if (typeof createImageBitmap === 'function') {
    try {
      // imageOrientation: 'from-image' applies EXIF orientation tag automatically
      source = await createImageBitmap(fileOrBlob, { imageOrientation: 'from-image' });
      sourceWidth = source.width;
      sourceHeight = source.height;
    } catch {
      source = await loadHtmlImage(fileOrBlob);
      sourceWidth = source.width;
      sourceHeight = source.height;
    }
  } else {
    source = await loadHtmlImage(fileOrBlob);
    sourceWidth = source.width;
    sourceHeight = source.height;
  }

  if (sourceWidth <= 0 || sourceHeight <= 0) {
    throw new Error('IMAGE_DIMENSIONS_INVALID');
  }

  // 3. Compute dimensions: longest side at most 1600 px
  const maxDim = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  let targetWidth = sourceWidth;
  let targetHeight = sourceHeight;

  if (sourceWidth > maxDim || sourceHeight > maxDim) {
    if (sourceWidth >= sourceHeight) {
      targetWidth = maxDim;
      targetHeight = Math.max(1, Math.round((sourceHeight * maxDim) / sourceWidth));
    } else {
      targetHeight = maxDim;
      targetWidth = Math.max(1, Math.round((sourceWidth * maxDim) / sourceHeight));
    }
  }

  // 4. Render to canvas (strips EXIF metadata)
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('CANVAS_UNAVAILABLE');
  }

  ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

  // Close ImageBitmap if supported
  if ('close' in source && typeof (source as any).close === 'function') {
    (source as any).close();
  }

  // 5. Compress to JPEG with target < 1 MB and max limit 4 MB
  const targetSize = options.targetSizeBytes ?? DEFAULT_TARGET_SIZE_BYTES;
  const maxSize = options.maxSizeBytes ?? DEFAULT_MAX_SIZE_BYTES;
  let quality = options.initialQuality ?? DEFAULT_INITIAL_QUALITY;

  let compressedBlob = await canvasToBlob(canvas, 'image/jpeg', quality);

  // If still larger than target (1 MB), step quality down to 0.4
  while (compressedBlob.size > targetSize && quality > 0.45) {
    quality -= 0.1;
    compressedBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
  }

  // Hard limit: 4 MB
  if (compressedBlob.size > maxSize) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  const base64 = await blobToBase64(compressedBlob);

  return {
    blob: compressedBlob,
    base64,
    width: targetWidth,
    height: targetHeight,
    sizeBytes: compressedBlob.size,
  };
}

/**
 * MediaRecorder helper for video clips.
 * NOTE: Not used yet (future clip evidence). Capture in Phase 1/2 is photo-only.
 */
export function isMediaRecorderSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined';
}

export function recordTwoSecondClip(stream: MediaStream): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (!isMediaRecorderSupported()) {
      return reject(new Error('MEDIA_RECORDER_UNSUPPORTED'));
    }

    try {
      const mimeTypes = [
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp8',
        'video/webm',
        'video/mp4',
      ];
      const supportedType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type));

      const options: MediaRecorderOptions = {
        videoBitsPerSecond: 2_500_000, // Capped bitrate (~625 KB for 2s clip)
      };
      if (supportedType) {
        options.mimeType = supportedType;
      }

      const recorder = new MediaRecorder(stream, options);
      const chunks: Blob[] = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      recorder.onerror = (err) => {
        reject(err);
      };

      recorder.onstop = () => {
        const fullBlob = new Blob(chunks, { type: chunks[0]?.type || 'video/webm' });
        if (fullBlob.size > 5 * 1024 * 1024) {
          return reject(new Error('CLIP_TOO_LARGE'));
        }
        resolve(fullBlob);
      };

      recorder.start();

      setTimeout(() => {
        if (recorder.state === 'recording') {
          recorder.stop();
        }
      }, 2000);
    } catch (err) {
      reject(err);
    }
  });
}
