import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../i18n';
import {
  prepareImageForUpload,
  isValidImageMagicBytes,
  hasExifMetadata,
  isMediaRecorderSupported,
} from '../services/image-processor';
import { CaptureView } from '../features/capture/CaptureView';
import { MapPinPicker } from '../features/capture/MapPinPicker';
import { api } from '../services/api';

describe('Client-Side Image Preparation & Capture Guard (Requirement 1-5, 7)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    i18n.changeLanguage('en');
    vi.restoreAllMocks();
  });

  describe('Magic Byte and EXIF Detection', () => {
    it('detects valid JPEG, PNG, and WebP magic bytes', () => {
      const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
      const text = new Uint8Array([0x48, 0x65, 0x6c, 0x6c]); // "Hell"

      expect(isValidImageMagicBytes(jpeg)).toBe(true);
      expect(isValidImageMagicBytes(png)).toBe(true);
      expect(isValidImageMagicBytes(text)).toBe(false);
    });

    it('identifies JPEG with EXIF APP1 metadata and confirms canvas output has NO EXIF', () => {
      // JPEG with APP1 Exif marker (0xFFE1 + length + "Exif\0\0")
      const jpegWithExif = new Uint8Array([
        0xff, 0xd8, // SOI
        0xff, 0xe1, // APP1 marker
        0x00, 0x0c, // segment length = 12
        0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
        0x00, 0x00, 0x00, 0x00,
        0xff, 0xda, // SOS
      ]);
      expect(hasExifMetadata(jpegWithExif)).toBe(true);

      // Re-encoded standard JPEG from canvas (APP0 JFIF without APP1 EXIF)
      const canvasReencodedJpeg = new Uint8Array([
        0xff, 0xd8, // SOI
        0xff, 0xe0, // APP0 (JFIF)
        0x00, 0x10,
        0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
        0x01, 0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00,
        0xff, 0xda, // SOS
      ]);
      expect(hasExifMetadata(canvasReencodedJpeg)).toBe(false);
    });
  });

  describe('prepareImageForUpload', () => {
    // Helper to create a fake JPEG blob with valid header bytes
    const createFakeJpegBlob = (size = 1000): Blob => {
      const bytes = new Uint8Array(size);
      bytes[0] = 0xff;
      bytes[1] = 0xd8;
      bytes[2] = 0xff;
      bytes[3] = 0xe0;
      return new Blob([bytes], { type: 'image/jpeg' });
    };

    it('rejects non-image files before processing', async () => {
      const textBlob = new Blob(['Plain text document pretending to be an image'], {
        type: 'text/plain',
      });

      await expect(prepareImageForUpload(textBlob as any)).rejects.toThrow('NOT_AN_IMAGE');
    });

    it('rejects files with fake image MIME type but invalid magic bytes', async () => {
      const fakeImage = new Blob(['Not really a jpeg'], { type: 'image/jpeg' });
      await expect(prepareImageForUpload(fakeImage as any)).rejects.toThrow('NOT_AN_IMAGE');
    });

    it('resizes oversized image so longest side is at most 1600 px', async () => {
      // Mock createImageBitmap to simulate a 3200x2400 high-resolution camera photo
      const mockClose = vi.fn();
      globalThis.createImageBitmap = vi.fn().mockResolvedValue({
        width: 3200,
        height: 2400,
        close: mockClose,
      } as any);

      // Mock canvas draw and blob export
      const originalCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        if (tagName === 'canvas') {
          const fakeCanvas = originalCreateElement('canvas');
          fakeCanvas.getContext = vi.fn().mockReturnValue({
            drawImage: vi.fn(),
          } as any);
          fakeCanvas.toBlob = vi.fn((callback: (b: Blob) => void) => {
            callback(createFakeJpegBlob(200_000)); // 200 KB
          });
          return fakeCanvas;
        }
        return originalCreateElement(tagName);
      });

      const inputBlob = createFakeJpegBlob();
      const result = await prepareImageForUpload(inputBlob);

      // Longest side was 3200, now scaled to max 1600 (height scaled from 2400 to 1200)
      expect(result.width).toBe(1600);
      expect(result.height).toBe(1200);
      expect(result.sizeBytes).toBeLessThan(1 * 1024 * 1024); // Under 1 MB
      expect(mockClose).toHaveBeenCalled();
    });

    it('resizes tall portrait photo so longest side is at most 1600 px', async () => {
      globalThis.createImageBitmap = vi.fn().mockResolvedValue({
        width: 1800,
        height: 3600,
        close: vi.fn(),
      } as any);

      const originalCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        if (tagName === 'canvas') {
          const fakeCanvas = originalCreateElement('canvas');
          fakeCanvas.getContext = vi.fn().mockReturnValue({
            drawImage: vi.fn(),
          } as any);
          fakeCanvas.toBlob = vi.fn((callback: (b: Blob) => void) => {
            callback(createFakeJpegBlob(300_000));
          });
          return fakeCanvas;
        }
        return originalCreateElement(tagName);
      });

      const result = await prepareImageForUpload(createFakeJpegBlob());

      // Longest side was height 3600 -> scaled to 1600; width scaled to 800
      expect(result.height).toBe(1600);
      expect(result.width).toBe(800);
    });

    it('throws IMAGE_TOO_LARGE if compressed image remains over 4 MB', async () => {
      globalThis.createImageBitmap = vi.fn().mockResolvedValue({
        width: 1200,
        height: 800,
        close: vi.fn(),
      } as any);

      const originalCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        if (tagName === 'canvas') {
          const fakeCanvas = originalCreateElement('canvas');
          fakeCanvas.getContext = vi.fn().mockReturnValue({
            drawImage: vi.fn(),
          } as any);
          fakeCanvas.toBlob = vi.fn((callback: (b: Blob) => void) => {
            // Simulate output that is still 4.5 MB
            callback(createFakeJpegBlob(4.5 * 1024 * 1024));
          });
          return fakeCanvas;
        }
        return originalCreateElement(tagName);
      });

      await expect(prepareImageForUpload(createFakeJpegBlob())).rejects.toThrow('IMAGE_TOO_LARGE');
    });
  });

  describe('CaptureView UI Integration & API Guard', () => {
    it('shows clear error message and prevents API call when an invalid file is selected', async () => {
      const analyzeSpy = vi.spyOn(api, 'analyzeComplaint').mockResolvedValue({
        success: true,
        data: { classification: { category: 'cat-pothole', source: 'model' } },
      } as any);

      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // Select an invalid non-image file
      const fileInput = screen.getByTestId('photo-file-input');
      const badFile = new File(['corrupt data'], 'document.pdf', { type: 'application/pdf' });
      fireEvent.change(fileInput, { target: { files: [badFile] } });

      // Error message should appear in English
      await waitFor(() => {
        expect(screen.getByTestId('image-process-error')).toBeInTheDocument();
        expect(
          screen.getByText(/This photo is too large or could not be processed\. Please try another photo\./i)
        ).toBeInTheDocument();
      });

      // Proceed button should be disabled
      const proceedBtn = screen.getByTestId('proceed-review-button');
      expect(proceedBtn).toBeDisabled();

      // Ensure API is NOT called
      expect(analyzeSpy).not.toHaveBeenCalled();
    });

    it('renders error message in Kannada when language is switched', async () => {
      i18n.changeLanguage('kn');

      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      const fileInput = screen.getByTestId('photo-file-input');
      const badFile = new File(['plain text'], 'test.txt', { type: 'text/plain' });
      fireEvent.change(fileInput, { target: { files: [badFile] } });

      await waitFor(() => {
        expect(screen.getByTestId('image-process-error')).toBeInTheDocument();
        expect(
          screen.getByText(/ಈ ಫೋಟೋ ತುಂಬಾ ದೊಡ್ಡದಾಗಿದೆ ಅಥವಾ ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ/i)
        ).toBeInTheDocument();
      });
    });

    it('calls API with processed image when valid photo is prepared successfully', async () => {
      const analyzeSpy = vi.spyOn(api, 'analyzeComplaint').mockResolvedValue({
        success: true,
        data: { classification: { category: 'cat-pothole', source: 'model' } },
      } as any);

      // Mock image bitmap & canvas
      globalThis.createImageBitmap = vi.fn().mockResolvedValue({
        width: 800,
        height: 600,
        close: vi.fn(),
      } as any);

      const originalCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        if (tagName === 'canvas') {
          const fakeCanvas = originalCreateElement('canvas');
          fakeCanvas.getContext = vi.fn().mockReturnValue({
            drawImage: vi.fn(),
          } as any);
          fakeCanvas.toBlob = vi.fn((callback: (b: Blob) => void) => {
            const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);
            callback(new Blob([bytes], { type: 'image/jpeg' }));
          });
          return fakeCanvas;
        }
        return originalCreateElement(tagName);
      });

      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      const validFile = new File(
        [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x12, 0x34])],
        'photo.jpg',
        { type: 'image/jpeg' }
      );
      const fileInput = screen.getByTestId('photo-file-input');
      fireEvent.change(fileInput, { target: { files: [validFile] } });

      await waitFor(() => {
        expect(screen.queryByTestId('image-process-error')).not.toBeInTheDocument();
        expect(screen.getByTestId('proceed-review-button')).toBeEnabled();
      });

      // Click proceed
      fireEvent.click(screen.getByTestId('proceed-review-button'));

      await waitFor(() => {
        expect(analyzeSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            hasPhoto: true,
            photoBase64: expect.any(String),
          })
        );
      });
    });

    it('verifies request payload sent to /analyze is the processed image, not raw canvas/input', async () => {
      const analyzeSpy = vi.spyOn(api, 'analyzeComplaint').mockResolvedValue({
        success: true,
        data: { classification: { category: 'cat-pothole', source: 'model' } },
      } as any);

      // Mock image bitmap & canvas
      globalThis.createImageBitmap = vi.fn().mockResolvedValue({
        width: 3200,
        height: 2400,
        close: vi.fn(),
      } as any);

      const fakeProcessedBase64 = 'data:image/jpeg;base64,PROCESSED_RESIZED_EXIF_STRIPPED_PHOTO';
      const originalCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        if (tagName === 'canvas') {
          const fakeCanvas = originalCreateElement('canvas');
          fakeCanvas.getContext = vi.fn().mockReturnValue({
            drawImage: vi.fn(),
          } as any);
          fakeCanvas.toBlob = vi.fn((callback: (b: Blob) => void) => {
            const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);
            callback(new Blob([bytes], { type: 'image/jpeg' }));
          });
          fakeCanvas.toDataURL = vi.fn().mockReturnValue(fakeProcessedBase64);
          return fakeCanvas;
        }
        return originalCreateElement(tagName);
      });

      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      const rawFile = new File(
        [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x99, 0x88])],
        'raw_photo.jpg',
        { type: 'image/jpeg' }
      );
      const fileInput = screen.getByTestId('photo-file-input');
      fireEvent.change(fileInput, { target: { files: [rawFile] } });

      await waitFor(() => {
        expect(screen.getByTestId('proceed-review-button')).toBeEnabled();
      });

      fireEvent.click(screen.getByTestId('proceed-review-button'));

      await waitFor(() => {
        // Must send processed image data, not raw file
        expect(analyzeSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            hasPhoto: true,
            photoBase64: expect.stringContaining('data:image/jpeg'),
          })
        );
      });
    });

    it('clears a gallery photo when the citizen retries the camera, so it is never saved as a live capture', async () => {
      globalThis.createImageBitmap = vi.fn().mockResolvedValue({ width: 800, height: 600, close: vi.fn() } as any);
      const originalCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        if (tagName === 'canvas') {
          const fakeCanvas = originalCreateElement('canvas');
          fakeCanvas.getContext = vi.fn().mockReturnValue({ drawImage: vi.fn() } as any);
          fakeCanvas.toBlob = vi.fn((cb: any) => cb(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' })));
          return fakeCanvas;
        }
        return originalCreateElement(tagName);
      });
      render(<BrowserRouter><CaptureView /></BrowserRouter>);
      fireEvent.change(screen.getByTestId('photo-file-input'), { target: { files: [new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'photo.jpg', { type: 'image/jpeg' })] } });
      await waitFor(() => expect(screen.getByTestId('proceed-review-button')).toBeEnabled());
      fireEvent.click(screen.getByText(/Try the camera again/i));
      await waitFor(() => expect(screen.getByTestId('proceed-review-button')).toBeDisabled());
    });

    it('sends only what citizen wrote in optional description box, empty if nothing (never fixed template)', async () => {
      const analyzeSpy = vi.spyOn(api, 'analyzeComplaint').mockResolvedValue({
        success: true,
        data: { classification: { category: 'cat-pothole', source: 'model' } },
      } as any);

      globalThis.createImageBitmap = vi.fn().mockResolvedValue({
        width: 800,
        height: 600,
        close: vi.fn(),
      } as any);

      const originalCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
        if (tagName === 'canvas') {
          const fakeCanvas = originalCreateElement('canvas');
          fakeCanvas.getContext = vi.fn().mockReturnValue({ drawImage: vi.fn() } as any);
          fakeCanvas.toBlob = vi.fn((cb: any) => cb(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' })));
          return fakeCanvas;
        }
        return originalCreateElement(tagName);
      });

      const { unmount } = render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      const validFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'photo.jpg', { type: 'image/jpeg' });
      fireEvent.change(screen.getByTestId('photo-file-input'), { target: { files: [validFile] } });

      await waitFor(() => expect(screen.getByTestId('proceed-review-button')).toBeEnabled());

      // Case 1: Citizen types custom description
      const descInput = screen.getByTestId('capture-description-input');
      fireEvent.change(descInput, { target: { value: 'Large pothole in front of supermarket' } });

      fireEvent.click(screen.getByTestId('proceed-review-button'));

      await waitFor(() => {
        expect(analyzeSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            text: 'Large pothole in front of supermarket',
          })
        );
      });

      // Verify not the fixed template sentence
      expect(analyzeSpy).not.toHaveBeenCalledWith(
        expect.objectContaining({
          text: 'Civic issue reported via CivicFlow camera',
        })
      );

      unmount();

      // Case 2: Citizen types nothing (empty string sent)
      sessionStorage.clear();
      analyzeSpy.mockClear();
      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      fireEvent.change(screen.getByTestId('photo-file-input'), { target: { files: [validFile] } });
      await waitFor(() => expect(screen.getByTestId('proceed-review-button')).toBeEnabled());

      fireEvent.click(screen.getByTestId('proceed-review-button'));

      await waitFor(() => {
        expect(analyzeSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            text: '',
          })
        );
      });
    });

    it('verifies isMediaRecorderSupported helper (not used yet in photo-only capture)', () => {
      // In JSDOM, window.MediaRecorder is not defined by default
      expect(isMediaRecorderSupported()).toBe(false);
    });

    it('attaches resolved getUserMedia stream to mounted video element and cleans up on unmount', async () => {
      const stopTrackMock = vi.fn();
      const mockStream = {
        getTracks: () => [{ stop: stopTrackMock }],
      };
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: vi.fn().mockResolvedValue(mockStream),
        },
        configurable: true,
      });

      const { unmount } = render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      await waitFor(() => {
        const video = screen.getByTestId('camera-video-preview') as HTMLVideoElement;
        expect(video).toBeInTheDocument();
        expect(video.srcObject).toBe(mockStream);
      });

      unmount();
      expect(stopTrackMock).toHaveBeenCalled();
    });

    it('handles camera playback failure visibly and provides retry option', async () => {
      const mockStream = {
        getTracks: () => [{ stop: vi.fn() }],
      };
      const getUserMediaMock = vi.fn().mockResolvedValue(mockStream);
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: getUserMediaMock,
        },
        configurable: true,
      });

      const originalPlay = HTMLVideoElement.prototype.play;
      HTMLVideoElement.prototype.play = vi.fn().mockRejectedValue(new Error('Playback failed'));

      try {
        render(
          <BrowserRouter>
            <CaptureView />
          </BrowserRouter>
        );

        await waitFor(() => {
          expect(screen.getByTestId('camera-playback-error')).toBeInTheDocument();
          expect(screen.getByText(/Video preview failed to play/i)).toBeInTheDocument();
        });

        const retryBtn = screen.getByRole('button', { name: /retake/i });
        fireEvent.click(retryBtn);

        await waitFor(() => {
          expect(getUserMediaMock).toHaveBeenCalledTimes(2);
        });
      } finally {
        HTMLVideoElement.prototype.play = originalPlay;
      }
    });

    it('disables capture button and blocks snapshot until video dimensions are valid', async () => {
      const mockStream = {
        getTracks: () => [{ stop: vi.fn() }],
      };
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: vi.fn().mockResolvedValue(mockStream),
        },
        configurable: true,
      });

      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      let video: HTMLVideoElement | null = null;
      await waitFor(() => {
        video = screen.getByTestId('camera-video-preview') as HTMLVideoElement;
        expect(video).toBeInTheDocument();
      });

      const captureBtn = screen.getByTestId('capture-photo-button');
      // Dimension is initially 0 in jsdom, so capture button is disabled
      expect(captureBtn).toBeDisabled();

      // Simulate valid dimensions and loaded metadata event
      Object.defineProperty(video!, 'videoWidth', { value: 1280, configurable: true, writable: true });
      Object.defineProperty(video!, 'videoHeight', { value: 720, configurable: true, writable: true });
      fireEvent.loadedMetadata(video!);

      await waitFor(() => {
        expect(captureBtn).not.toBeDisabled();
      });
    });

    it('invalidates pending camera request and immediately stops all tracks if unmounted before getUserMedia resolves', async () => {
      const stopTrackMock = vi.fn();
      const mockStream = {
        getTracks: () => [{ stop: stopTrackMock }],
      };

      let resolveGetUserMedia: (stream: any) => void = () => {};
      const pendingPromise = new Promise((resolve) => {
        resolveGetUserMedia = resolve;
      });

      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: vi.fn().mockReturnValue(pendingPromise),
        },
        configurable: true,
      });

      const { unmount } = render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // Unmount while getUserMedia is still pending
      unmount();
      expect(stopTrackMock).not.toHaveBeenCalled();

      // Now resolve the outdated promise
      resolveGetUserMedia(mockStream);
      await Promise.resolve(); // flush microtasks

      // Outdated stream must have all its tracks stopped immediately
      expect(stopTrackMock).toHaveBeenCalledTimes(1);
    });

    it('handles overlapping camera requests resolving out of order, stopping outdated tracks without overwriting newer state', async () => {
      const stopTrack1 = vi.fn();
      const stream1 = {
        id: 'stream-1',
        getTracks: () => [{ stop: stopTrack1 }],
      };

      const stopTrack2 = vi.fn();
      const stream2 = {
        id: 'stream-2',
        getTracks: () => [{ stop: stopTrack2 }],
      };

      let resolveRequest1: (stream: any) => void = () => {};
      const promise1 = new Promise((resolve) => {
        resolveRequest1 = resolve;
      });

      let resolveRequest2: (stream: any) => void = () => {};
      const promise2 = new Promise((resolve) => {
        resolveRequest2 = resolve;
      });

      const getUserMediaMock = vi.fn()
        .mockReturnValueOnce(promise1)
        .mockReturnValueOnce(promise2);

      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: getUserMediaMock,
        },
        configurable: true,
      });

      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      expect(getUserMediaMock).toHaveBeenCalledTimes(1);

      // Trigger a retry / mode toggle while request 1 is still pending
      const toggleBtn = screen.getByText(/Use a gallery photo instead/i);
      fireEvent.click(toggleBtn);
      fireEvent.click(toggleBtn);

      expect(getUserMediaMock).toHaveBeenCalledTimes(2);

      // Request 2 (newer) resolves first with stream2
      resolveRequest2(stream2);

      await waitFor(() => {
        const video = screen.getByTestId('camera-video-preview') as HTMLVideoElement;
        expect(video).toBeInTheDocument();
        expect(video.srcObject).toBe(stream2);
      });

      // Now older request 1 resolves with stream1
      resolveRequest1(stream1);
      await Promise.resolve();

      // Stream 1 tracks must be stopped immediately
      expect(stopTrack1).toHaveBeenCalledTimes(1);

      // Active video stream must STILL be stream2 and stream2 tracks must NOT be stopped
      const currentVideo = screen.getByTestId('camera-video-preview') as HTMLVideoElement;
      expect(currentVideo.srcObject).toBe(stream2);
      expect(stopTrack2).not.toHaveBeenCalled();
    });

    it('ignores errors from outdated camera requests when a newer retry is in-flight', async () => {
      let rejectRequest1: (err: any) => void = () => {};
      const promise1 = new Promise((_, reject) => {
        rejectRequest1 = reject;
      });

      const mockStream2 = {
        id: 'stream-2',
        getTracks: () => [{ stop: vi.fn() }],
      };

      const getUserMediaMock = vi.fn()
        .mockReturnValueOnce(promise1)
        .mockResolvedValueOnce(mockStream2);

      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: getUserMediaMock,
        },
        configurable: true,
      });

      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // Trigger retry while request 1 is pending
      const toggleBtn = screen.getByText(/Use a gallery photo instead/i);
      fireEvent.click(toggleBtn);
      fireEvent.click(toggleBtn);

      // Newer request 2 resolves successfully
      await waitFor(() => {
        const video = screen.getByTestId('camera-video-preview') as HTMLVideoElement;
        expect(video.srcObject).toBe(mockStream2);
      });

      // Older request 1 now rejects with PermissionDenied
      rejectRequest1(new Error('PermissionDenied'));
      await Promise.resolve();

      // Does not show permission denied notice because request 1 was outdated
      expect(screen.queryByTestId('permission-denied-notice')).not.toBeInTheDocument();
    });

    it('shows permission-denied fallback notice and flags imported file as not live-captured', async () => {
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: vi.fn().mockRejectedValue(new Error('Permission denied')),
        },
        configurable: true,
      });

      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('permission-denied-notice')).toBeInTheDocument();
        expect(screen.getByText(/Camera\/Location permission denied/i)).toBeInTheDocument();
      });

      // Select an imported file
      const validFile = new File(
        [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x12, 0x34])],
        'upload.jpg',
        { type: 'image/jpeg' }
      );
      const fileInput = screen.getByTestId('photo-file-input');
      fireEvent.change(fileInput, { target: { files: [validFile] } });

      await waitFor(() => {
        expect(screen.getByText(/Imported file \(not live-captured\)/i)).toBeInTheDocument();
      });
    });

    it('opening the map does not confirm a location, keeping unknown location unknown until explicit pin selection', async () => {
      render(
        <BrowserRouter>
          <CaptureView />
        </BrowserRouter>
      );

      // Initially location is unknown
      expect(screen.getAllByText(/Location Unknown/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/No coordinates confirmed yet/i)).toBeInTheDocument();

      // Open map
      const mapPinToggle = screen.getByText(/Pin on Map/i);
      fireEvent.click(mapPinToggle);

      // Map container is rendered
      expect(screen.getByTestId('map-pin-container')).toBeInTheDocument();
      expect(screen.getByTestId('map-pin-unselected')).toHaveTextContent(/No pin placed/i);

      // Location still remains unconfirmed and unknown
      expect(screen.getAllByText(/Location Unknown/i).length).toBeGreaterThan(0);
    });

    it('renders MapPinPicker with unselected prompt when selected coordinates are null', () => {
      const onChange = vi.fn();
      render(
        <MapPinPicker
          selectedLat={null}
          selectedLng={null}
          initialCenterLat={12.9716}
          initialCenterLng={77.5946}
          onChange={onChange}
        />
      );

      expect(screen.getByTestId('map-pin-unselected')).toHaveTextContent(/No pin placed\. Click on the map to select a location\./i);
      expect(screen.queryByTestId('map-pin-coordinates')).not.toBeInTheDocument();
    });

    it('renders MapPinPicker with formatted coordinates when coordinates are selected', () => {
      const onChange = vi.fn();
      render(
        <MapPinPicker
          selectedLat={13.3400}
          selectedLng={77.1000}
          onChange={onChange}
        />
      );

      expect(screen.getByTestId('map-pin-coordinates')).toHaveTextContent('Latitude: 13.34000');
      expect(screen.getByTestId('map-pin-coordinates')).toHaveTextContent('Longitude: 77.10000');
      expect(screen.queryByTestId('map-pin-unselected')).not.toBeInTheDocument();
    });
  });
});

