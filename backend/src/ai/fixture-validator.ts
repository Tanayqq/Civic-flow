/**
 * Vision Fixture Validator
 * Inspects test images for valid JPEG format, size boundaries, dimensions, EXIF GPS tags,
 * and measures compressed image data after the SOS marker (byte diversity and bytes-per-pixel density).
 * Header tables (DQT, DHT, APP) cannot satisfy the blankness check.
 */

export interface FixtureValidationReport {
  valid: boolean;
  width: number;
  height: number;
  sizeBytes: number;
  scanSizeBytes: number;
  uniqueBytes: number;
  bytesPerPixel: number;
  diversityMethod: 'scan-data-diversity-and-density';
}

export const MIN_FIXTURE_SIZE_BYTES = 5 * 1024; // 5 KB
export const MAX_FIXTURE_SIZE_BYTES = 500 * 1024; // 500 KB
export const MAX_FIXTURE_WIDTH_PX = 800; // 800 px
export const MIN_SCAN_UNIQUE_BYTES = 64; // Minimum unique bytes in SOS compressed scan payload
export const MIN_SCAN_BYTES_PER_PIXEL = 0.03; // Minimum scan bytes per pixel (~14.4 KB for 800x600)

export function inspectVisionFixture(buffer: Buffer, filePath = 'fixture.jpg'): FixtureValidationReport {
  // 1. Valid JPEG Header (SOI 0xFFD8) and Trailer (EOI 0xFFD9)
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    throw new Error(`Fixture validation failed for ${filePath}: Not a valid JPEG (missing SOI marker 0xFFD8)`);
  }
  if (buffer[buffer.length - 2] !== 0xff || buffer[buffer.length - 1] !== 0xd9) {
    throw new Error(`Fixture validation failed for ${filePath}: Incomplete JPEG (missing EOI trailer 0xFFD9)`);
  }

  // 2. Size bounds (> 5 KB and < 500 KB)
  if (buffer.length <= MIN_FIXTURE_SIZE_BYTES) {
    throw new Error(
      `Fixture validation failed for ${filePath}: Size is ${buffer.length} bytes, which is not larger than 5 KB (${MIN_FIXTURE_SIZE_BYTES} bytes)`
    );
  }
  if (buffer.length >= MAX_FIXTURE_SIZE_BYTES) {
    throw new Error(
      `Fixture validation failed for ${filePath}: Size is ${buffer.length} bytes, which exceeds 500 KB limit (${MAX_FIXTURE_SIZE_BYTES} bytes)`
    );
  }

  // 3. Scan markers for SOF (dimensions), APP1 (EXIF GPS), and SOS (Start of Scan)
  let offset = 2;
  let width: number | null = null;
  let height: number | null = null;
  let sosPayloadStart: number | null = null;

  while (offset < buffer.length - 4) {
    if (buffer[offset] === 0xff) {
      const marker = buffer[offset + 1];

      // Fill bytes
      if (marker === 0x00 || marker === 0xff) {
        offset++;
        continue;
      }

      // SOF0 (0xC0 baseline) or SOF2 (0xC2 progressive)
      if (marker === 0xc0 || marker === 0xc2) {
        height = buffer.readUInt16BE(offset + 5);
        width = buffer.readUInt16BE(offset + 7);
      }

      // APP1 (0xE1): check for EXIF GPS tags
      if (marker === 0xe1) {
        const app1Len = buffer.readUInt16BE(offset + 2);
        const app1Payload = buffer.subarray(offset + 4, offset + 2 + app1Len);
        if (app1Payload.subarray(0, 4).toString('ascii') === 'Exif') {
          // Tag 0x8825 is GPSInfo IFD pointer in TIFF specification
          if (
            app1Payload.includes(Buffer.from([0x88, 0x25])) ||
            app1Payload.includes(Buffer.from([0x25, 0x88])) ||
            app1Payload.includes(Buffer.from('GPSInfo')) ||
            app1Payload.includes(Buffer.from('GPS '))
          ) {
            throw new Error(`Fixture validation failed for ${filePath}: Image contains EXIF GPS metadata tags`);
          }
        }
      }

      // SOS (0xDA - Start of Scan)
      if (marker === 0xda) {
        const sosLen = buffer.readUInt16BE(offset + 2);
        sosPayloadStart = offset + 2 + sosLen;
        break; // Entropy-coded image scan data begins immediately after SOS header
      }

      // Standalone markers without length field
      if (marker >= 0xd0 && marker <= 0xd7) {
        offset += 2;
        continue;
      }
      if (marker === 0xd8 || marker === 0xd9) {
        offset += 2;
        continue;
      }

      const len = buffer.readUInt16BE(offset + 2);
      offset += 2 + len;
    } else {
      offset++;
    }
  }

  if (width === null || height === null) {
    throw new Error(`Fixture validation failed for ${filePath}: Could not extract SOF dimensions from JPEG stream`);
  }

  if (width > MAX_FIXTURE_WIDTH_PX) {
    throw new Error(
      `Fixture validation failed for ${filePath}: Width is ${width}px, which exceeds maximum allowed width (${MAX_FIXTURE_WIDTH_PX} px)`
    );
  }

  // 4. Measure only compressed image data after SOS marker
  if (sosPayloadStart === null || sosPayloadStart >= buffer.length - 2) {
    throw new Error(`Fixture validation failed for ${filePath}: Missing or empty SOS (Start of Scan) compressed data`);
  }

  const scanPayload = buffer.subarray(sosPayloadStart, buffer.length - 2);
  const scanUniqueBytes = new Set(scanPayload).size;

  if (scanUniqueBytes < MIN_SCAN_UNIQUE_BYTES) {
    throw new Error(
      `Fixture validation failed for ${filePath}: Compressed image scan data lacks byte diversity (${scanUniqueBytes} unique bytes in SOS scan payload; minimum required is ${MIN_SCAN_UNIQUE_BYTES}). Uniform or blank images are rejected.`
    );
  }

  const totalPixels = width * height;
  const bytesPerPixel = scanPayload.length / totalPixels;

  if (bytesPerPixel < MIN_SCAN_BYTES_PER_PIXEL) {
    throw new Error(
      `Fixture validation failed for ${filePath}: Compressed image scan density is too low (${scanPayload.length} bytes for ${width}x${height} image, ${bytesPerPixel.toFixed(4)} bytes/pixel; minimum required is ${MIN_SCAN_BYTES_PER_PIXEL} bytes/pixel). Uniform or blank images are rejected.`
    );
  }

  return {
    valid: true,
    width,
    height,
    sizeBytes: buffer.length,
    scanSizeBytes: scanPayload.length,
    uniqueBytes: scanUniqueBytes,
    bytesPerPixel,
    diversityMethod: 'scan-data-diversity-and-density',
  };
}

export const validateVisionFixture = inspectVisionFixture;

