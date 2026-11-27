import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  MapPin,
  AlertCircle,
  Shield,
  CheckCircle2,
  Upload,
  RefreshCw,
  Map,
  Navigation,
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { api } from '../../services/api';
import {
  prepareImageForUpload,
  ProcessedImageResult,
} from '../../services/image-processor';
import { MapPinPicker } from './MapPinPicker';

export const CaptureView: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const activeRequestIdRef = useRef<number>(0);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isVideoReady, setIsVideoReady] = useState(false);

  // Restore saved evidence if returning from review
  const savedEvidence = (() => {
    try {
      const raw = sessionStorage.getItem('current_evidence');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const [isLiveCaptured, setIsLiveCaptured] = useState<boolean>(() => {
    if (savedEvidence && typeof savedEvidence.isLiveCaptured === 'boolean') {
      return savedEvidence.isLiveCaptured;
    }
    return true;
  });
  const isLiveCapturedRef = useRef<boolean>(isLiveCaptured);
  useEffect(() => {
    isLiveCapturedRef.current = isLiveCaptured;
  }, [isLiveCaptured]);

  // A restored photo keeps its stored location; only a new capture may take live GPS updates
  const restoredEvidenceRef = useRef<boolean>(Boolean(savedEvidence?.image));

  // GPS / Location state
  const [gpsLat, setGpsLat] = useState<number | null>(() => savedEvidence?.gpsLat ?? null);
  const [gpsLng, setGpsLng] = useState<number | null>(() => savedEvidence?.gpsLng ?? null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(() => savedEvidence?.gpsAccuracy ?? null);
  const [locationSource, setLocationSource] = useState<'live_gps' | 'map_pin' | 'unknown'>(() => savedEvidence?.locationSource ?? 'unknown');
  const [showMapPicker, setShowMapPicker] = useState(false);

  // Synchronized ref to prevent late GPS callbacks from overwriting a citizen's manual pin
  const locationSourceRef = useRef<'live_gps' | 'map_pin' | 'unknown'>(locationSource);
  useEffect(() => {
    locationSourceRef.current = locationSource;
  }, [locationSource]);

  // Keep latest live GPS fix in a ref so citizen can return to live GPS on demand
  const latestLiveGpsRef = useRef<{ lat: number; lng: number; accuracy: number | null } | null>(null);

  // Optional citizen description before analysis (max 2000 chars)
  const [description, setDescription] = useState(() => {
    try {
      return savedEvidence?.image ? (sessionStorage.getItem('current_description') || '') : '';
    } catch {
      return '';
    }
  });

  // Media state (strictly photo-only)
  const [capturedMedia, setCapturedMedia] = useState<string | null>(() => savedEvidence?.image ?? null);
  const [processedResult, setProcessedResult] = useState<ProcessedImageResult | null>(() =>
    savedEvidence?.image
      ? {
          base64: savedEvidence.image,
          sizeBytes: 0,
          width: 0,
          height: 0,
          blob: new Blob([], { type: 'image/jpeg' }),
        }
      : null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Stop and clean up any active media stream and invalidate pending requests
  const stopCamera = useCallback(() => {
    activeRequestIdRef.current += 1;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setMediaStream(null);
    setIsCameraActive(false);
    setIsVideoReady(false);
  }, []);

  // Initialize camera stream
  const startCamera = useCallback(async () => {
    // Invalidate any in-flight request and clean up active streams before starting
    stopCamera();
    const requestId = activeRequestIdRef.current;

    setPlaybackError(null);
    setCameraError(null);
    setIsLiveCaptured(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      if (activeRequestIdRef.current === requestId) {
        setCameraError('CAMERA_UNSUPPORTED');
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });

      // When an outdated request resolves, immediately stop all its tracks without updating state
      if (activeRequestIdRef.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      mediaStreamRef.current = stream;
      setMediaStream(stream);
      setIsCameraActive(true);
      setCameraError(null);
    } catch (err: any) {
      // Ignore errors from outdated requests
      if (activeRequestIdRef.current !== requestId) {
        return;
      }
      setCameraError(err?.name || 'PERMISSION_DENIED');
      setIsCameraActive(false);
      setMediaStream(null);
    }
  }, [stopCamera]);

  // Single stream attachment and playback path
  useEffect(() => {
    if (!isCameraActive || !mediaStream || !videoRef.current) {
      return;
    }

    const video = videoRef.current;
    const currentStream = mediaStream;
    const currentRequestId = activeRequestIdRef.current;

    if (video.srcObject !== currentStream) {
      video.srcObject = currentStream;
    }

    try {
      const playPromise = typeof video.play === 'function' ? video.play() : null;
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: any) => {
          // Prevent stale playback promises from changing the current camera error state
          if (activeRequestIdRef.current === currentRequestId && mediaStreamRef.current === currentStream) {
            setPlaybackError(err?.message || 'PLAYBACK_ERROR');
          }
        });
      }
    } catch (err: any) {
      if (activeRequestIdRef.current === currentRequestId && mediaStreamRef.current === currentStream) {
        setPlaybackError(err?.message || 'PLAYBACK_ERROR');
      }
    }
  }, [isCameraActive, mediaStream]);

  // Prevent capture until video dimensions are valid
  const checkVideoDimensions = useCallback(() => {
    if (videoRef.current && videoRef.current.videoWidth > 0 && videoRef.current.videoHeight > 0) {
      setIsVideoReady(true);
      setPlaybackError(null);
    }
  }, []);

  useEffect(() => {
    if (!savedEvidence?.image) {
      startCamera();
    }

    // Geolocation watching
    let watchId: number | null = null;
    if (navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const newLat = Number(pos.coords.latitude.toFixed(6));
          const newLng = Number(pos.coords.longitude.toFixed(6));
          const newAccuracy = pos.coords.accuracy;

          latestLiveGpsRef.current = { lat: newLat, lng: newLng, accuracy: newAccuracy };

          // Once the citizen selects a manual pin, subsequent GPS callbacks must not overwrite it
          if (locationSourceRef.current === 'map_pin') {
            return;
          }

          // For gallery uploads or restored evidence, current device live GPS must NOT be attached as issue location
          if (!isLiveCapturedRef.current || restoredEvidenceRef.current) {
            return;
          }

          setGpsLat(newLat);
          setGpsLng(newLng);
          setGpsAccuracy(newAccuracy);
          setLocationSource('live_gps');
        },
        () => {
          if (locationSourceRef.current !== 'map_pin' && isLiveCapturedRef.current) {
            setLocationSource((prev) => (prev === 'map_pin' ? 'map_pin' : 'unknown'));
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    } else {
      if (locationSourceRef.current !== 'map_pin' && isLiveCapturedRef.current) {
        setLocationSource((prev) => (prev === 'map_pin' ? 'map_pin' : 'unknown'));
      }
    }

    return () => {
      stopCamera();
      if (watchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, [startCamera, stopCamera]);

  const processImageBlobOrFile = async (fileOrBlob: File | Blob) => {
    setIsProcessing(true);
    setErrorMessage(null);
    try {
      // Re-encodes through canvas: longest side <= 1600 px, ~0.8 quality, target < 1 MB, EXIF stripped
      const processed = await prepareImageForUpload(fileOrBlob);
      setProcessedResult(processed);
      setCapturedMedia(processed.base64);
    } catch {
      setErrorMessage(t('capture.photoTooLargeOrFailed'));
      setCapturedMedia(null);
      setProcessedResult(null);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTakePhoto = async () => {
    restoredEvidenceRef.current = false;
    if (isCameraActive) {
      const video = videoRef.current;
      if (!video || !isVideoReady || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      }
      canvas.toBlob(async (blob) => {
        if (blob) {
          await processImageBlobOrFile(blob);
          stopCamera();
        }
      }, 'image/jpeg', 0.9);
      return;
    }

    // Fallback simulated capture if no camera device or mock environment
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 600;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#242424';
        ctx.fillRect(0, 0, 800, 600);
        ctx.fillStyle = '#ffffff';
        ctx.font = '24px sans-serif';
        ctx.fillText('Live In-App Photo', 280, 280);
        ctx.fillStyle = '#0078D4';
        ctx.font = '18px sans-serif';
        const locCanvasText =
          gpsLat !== null && gpsLng !== null
            ? `${locationSource === 'live_gps' ? 'GPS' : 'Pin'}: ${gpsLat.toFixed(4)} N, ${gpsLng.toFixed(4)} E`
            : 'Location: Unknown';
        ctx.fillText(locCanvasText, 240, 330);
      }
      canvas.toBlob(async (blob) => {
        if (blob) {
          await processImageBlobOrFile(blob);
        }
      }, 'image/jpeg', 0.9);
    } catch {
      setErrorMessage(t('capture.photoTooLargeOrFailed'));
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    restoredEvidenceRef.current = false;
    setIsLiveCaptured(false);
    isLiveCapturedRef.current = false;
    stopCamera();

    // For gallery uploads, the photo was taken at another time/place.
    // Disconnect current device live GPS from the issue location.
    // Reset location coordinates and mark locationSource as unknown until explicitly confirmed via map pin.
    setGpsLat(null);
    setGpsLng(null);
    setGpsAccuracy(null);
    setLocationSource('unknown');
    locationSourceRef.current = 'unknown';

    await processImageBlobOrFile(file);
  };

  const handleRetake = () => {
    restoredEvidenceRef.current = false;
    setCapturedMedia(null);
    setProcessedResult(null);
    setErrorMessage(null);
    setIsLiveCaptured(true);
    isLiveCapturedRef.current = true;
    // When returning to camera, restore live GPS if available and if citizen hasn't explicitly placed a map pin
    if (locationSourceRef.current !== 'map_pin' && latestLiveGpsRef.current) {
      setGpsLat(latestLiveGpsRef.current.lat);
      setGpsLng(latestLiveGpsRef.current.lng);
      setGpsAccuracy(latestLiveGpsRef.current.accuracy);
      setLocationSource('live_gps');
    }
    startCamera();
  };

  const handleProceed = async () => {
    if (errorMessage || !capturedMedia || !processedResult) {
      return;
    }

    setIsProcessing(true);
    const citizenText = description.trim();

    try {
      const locationText =
        gpsLat !== null && gpsLng !== null
          ? `${gpsLat}, ${gpsLng}`
          : 'Unknown location';
      const analyzePayload = {
        text: citizenText,
        location: locationText,
        hasPhoto: true,
        photoBase64: processedResult.base64,
      };

      const res = await api.analyzeComplaint(analyzePayload);
      sessionStorage.setItem(
        'current_analysis',
        JSON.stringify({
          classification: res.data?.classification || {
            category: null,
            source: 'fallback',
            confidence: 0,
          },
          draft: null,
        })
      );
    } catch {
      sessionStorage.setItem(
        'current_analysis',
        JSON.stringify({
          classification: {
            category: null,
            source: 'fallback',
            confidence: 0,
          },
          draft: null,
        })
      );
    } finally {
      setIsProcessing(false);
    }

    // Store citizen's description for the draft review screen
    sessionStorage.setItem('current_description', citizenText);

    const evidencePayload = {
      image: processedResult.base64,
      isLiveCaptured,
      locationSource,
      gpsLat,
      gpsLng,
      gpsAccuracy: locationSource === 'live_gps' ? gpsAccuracy : null,
      timestamp: new Date().toISOString(),
    };
    const previousImage = (() => { try { return JSON.parse(sessionStorage.getItem('current_evidence') || 'null')?.image; } catch { return null; } })();
    sessionStorage.setItem('current_evidence', JSON.stringify(evidencePayload));
    // A landmark describes this photo's place: keep it when the same photo returns via Back, clear it for a new photo.
    if (previousImage !== evidencePayload.image) sessionStorage.removeItem('current_landmark');
    sessionStorage.removeItem('current_routing_answers');
    sessionStorage.removeItem('current_station_selection');
    navigate('/review');
  };

  const handleReturnToLiveGps = () => {
    setShowMapPicker(false);
    if (!isLiveCapturedRef.current) {
      return;
    }
    if (latestLiveGpsRef.current) {
      setGpsLat(latestLiveGpsRef.current.lat);
      setGpsLng(latestLiveGpsRef.current.lng);
      setGpsAccuracy(latestLiveGpsRef.current.accuracy);
      setLocationSource('live_gps');
      locationSourceRef.current = 'live_gps';
    } else if (navigator.geolocation) {
      setLocationSource('live_gps');
      locationSourceRef.current = 'live_gps';
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const newLat = Number(pos.coords.latitude.toFixed(6));
          const newLng = Number(pos.coords.longitude.toFixed(6));
          latestLiveGpsRef.current = { lat: newLat, lng: newLng, accuracy: pos.coords.accuracy };
          if (isLiveCapturedRef.current && locationSourceRef.current !== 'map_pin') {
            setGpsLat(newLat);
            setGpsLng(newLng);
            setGpsAccuracy(pos.coords.accuracy);
            setLocationSource('live_gps');
            locationSourceRef.current = 'live_gps';
          }
        },
        () => {
          if (isLiveCapturedRef.current && locationSourceRef.current !== 'map_pin') {
            setLocationSource('unknown');
            locationSourceRef.current = 'unknown';
          }
        },
        { enableHighAccuracy: true, timeout: 5000 }
      );
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#242424]">{t('capture.title')}</h1>
          <p className="text-xs text-[#616161]">Photo-Only In-App Capture & Location</p>
        </div>
        <div className="flex items-center space-x-1.5 bg-[#EFF6FC] border border-[#C7E0F4] text-[#0078D4] text-xs font-semibold px-2.5 py-1 rounded-full">
          <Shield className="w-3.5 h-3.5" />
          <span>{isLiveCaptured ? t('capture.cameraNotice') : t('capture.notLiveCaptured')}</span>
        </div>
      </div>

      {/* Error Notice */}
      {errorMessage && (
        <div
          data-testid="image-process-error"
          className="bg-[#FFF4E5] border border-[#FFE2B8] text-[#8A3B00] p-3 rounded-lg text-xs flex items-center gap-2 shadow-sm"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-[#8A3B00]" />
          <span className="font-medium">{errorMessage}</span>
        </div>
      )}

      {/* Camera Viewfinder */}
      <Card className="p-0 overflow-hidden bg-black text-white relative rounded-xl border border-[#333]">
        <div className="aspect-[4/3] flex flex-col items-center justify-center bg-gradient-to-b from-neutral-900 to-black relative overflow-hidden">
          {capturedMedia ? (
            <img src={capturedMedia} alt="Evidence Preview" className="w-full h-full object-cover" />
          ) : isCameraActive ? (
            <video
              ref={videoRef}
              data-testid="camera-video-preview"
              autoPlay
              playsInline
              muted
              onLoadedMetadata={checkVideoDimensions}
              onCanPlay={checkVideoDimensions}
              onPlaying={checkVideoDimensions}
              onError={() => setPlaybackError('PLAYBACK_ERROR')}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="text-center space-y-3 p-6">
              <Camera className="w-16 h-16 text-neutral-500 mx-auto animate-pulse" />
              <div className="text-sm font-medium text-neutral-300">
                In-App Camera Viewfinder
              </div>
              <div className="text-xs text-neutral-500 max-w-xs mx-auto">
                Live viewfinder stream with server-side SHA-256 hash computation
              </div>
            </div>
          )}

          {/* Playback Error Notice */}
          {playbackError && (
            <div
              data-testid="camera-playback-error"
              className="absolute top-12 inset-x-3 bg-red-600/95 text-white p-2.5 rounded text-xs flex items-center justify-between z-20 shadow-lg"
            >
              <div className="flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{t('capture.playbackError')}</span>
              </div>
              <button
                type="button"
                onClick={() => startCamera()}
                className="underline text-xs ml-2 hover:text-white"
              >
                {t('capture.retake')}
              </button>
            </div>
          )}

          {/* Overlay GPS Indicator */}
          <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-md text-xs font-mono flex items-center space-x-2 border border-white/10 z-10">
            <MapPin className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {locationSource === 'live_gps' && gpsAccuracy !== null
                ? gpsAccuracy <= 15
                  ? t('capture.gpsGood', { meters: gpsAccuracy.toFixed(1) })
                  : t('capture.gpsCoarse', { meters: gpsAccuracy.toFixed(1) })
                : locationSource === 'map_pin' && gpsLat !== null
                ? t('capture.gpsFallback')
                : t('capture.locationUnknown')}
            </span>
          </div>

          {/* Permission Denied Fallback Notice */}
          {(!isLiveCaptured || cameraError) && (
            <div
              data-testid="permission-denied-notice"
              className="absolute bottom-3 inset-x-3 bg-amber-500/95 text-white p-2.5 rounded text-xs flex items-center space-x-2 z-10 shadow-lg"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{t('capture.permissionDenied')}</span>
            </div>
          )}
        </div>

        {/* Viewfinder Controls */}
        <div className="p-4 bg-neutral-900 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-800">
          <div className="flex items-center space-x-2">
            <button
              onClick={() => {
                if (isLiveCaptured) {
                  stopCamera();
                  setIsLiveCaptured(false);
                } else {
                  // Clear any gallery photo first so it can never be saved as a live in-app capture.
                  handleRetake();
                }
              }}
              className="text-xs text-neutral-400 hover:text-white underline underline-offset-2"
            >
              {t(isLiveCaptured ? 'capture.useGalleryInstead' : 'capture.retryCamera')}
            </button>
            <label
              htmlFor="photo-file-input"
              className="cursor-pointer text-xs bg-neutral-800 hover:bg-neutral-700 text-neutral-200 px-2 py-1 rounded border border-neutral-700 flex items-center gap-1"
            >
              <Upload className="w-3 h-3" />
              <span>{t('capture.selectPhoto')}</span>
            </label>
            <input
              id="photo-file-input"
              type="file"
              data-testid="photo-file-input"
              accept="image/*"
              className="hidden"
              onChange={handleFileInputChange}
            />
          </div>

          <div className="flex items-center space-x-3">
            {capturedMedia ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleRetake}
                className="bg-neutral-800 text-white hover:bg-neutral-700 border border-neutral-700"
              >
                <RefreshCw className="w-4 h-4 mr-1.5" />
                <span>{t('capture.retake')}</span>
              </Button>
            ) : (
              <Button
                size="sm"
                data-testid="capture-photo-button"
                onClick={handleTakePhoto}
                disabled={isCameraActive && !isVideoReady}
                className="bg-[#0078D4] text-white hover:bg-[#106EBE]"
              >
                <Camera className="w-4 h-4 mr-1.5" />
                <span>{t('capture.takePhoto')}</span>
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Gallery location confirmation prompt */}
      {!isLiveCaptured && (
        <div
          data-testid="gallery-location-notice"
          className="bg-[#EFF6FC] border border-[#C7E0F4] text-[#004E8C] p-3 rounded-lg text-xs space-y-2 shadow-sm"
        >
          <div className="flex items-center space-x-1.5 font-semibold">
            <AlertCircle className="w-4 h-4 text-[#0078D4] shrink-0" />
            <span>{t('capture.galleryLocationTitle')}</span>
          </div>
          <p className="text-[11px] leading-relaxed">
            {locationSource === 'map_pin' && gpsLat !== null && gpsLng !== null
              ? t('capture.galleryLocationConfirmed')
              : t('capture.galleryLocationRequired')}
          </p>
          {locationSource !== 'map_pin' && !showMapPicker && (
            <Button
              size="sm"
              variant="secondary"
              data-testid="open-map-for-gallery-button"
              onClick={() => setShowMapPicker(true)}
              className="text-xs mt-1"
            >
              <Map className="w-3.5 h-3.5 mr-1" />
              <span>{t('capture.setIssuePinOnMap')}</span>
            </Button>
          )}
        </div>
      )}

      {/* Location Details & Map Pin Fallback */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 text-xs font-semibold text-[#242424]">
            <MapPin className="w-4 h-4 text-[#0078D4]" />
            <span>{t('capture.issueLocation')}</span>
          </div>
          <div className="flex items-center space-x-2">
            {locationSource === 'map_pin' && isLiveCaptured && (
              <Button
                variant="subtle"
                size="sm"
                data-testid="return-live-gps-button"
                onClick={handleReturnToLiveGps}
                className="text-xs text-[#0078D4]"
              >
                <Navigation className="w-3.5 h-3.5 mr-1" />
                <span>{t('capture.returnToLiveGps')}</span>
              </Button>
            )}
            <Button
              variant="subtle"
              size="sm"
              data-testid="toggle-map-pin-button"
              onClick={() => setShowMapPicker((prev) => !prev)}
              className="text-xs"
            >
              <Map className="w-3.5 h-3.5 mr-1" />
              <span>{showMapPicker ? t('capture.closeMap') : t('capture.useMapPin')}</span>
            </Button>
          </div>
        </div>

        {showMapPicker ? (
          <div className="space-y-2 pt-1">
            <p className="text-xs text-[#616161]">{t('capture.pinLocation')}</p>
            <MapPinPicker
              selectedLat={gpsLat}
              selectedLng={gpsLng}
              initialCenterLat={12.9716}
              initialCenterLng={77.5946}
              onChange={(newLat, newLng) => {
                setGpsLat(newLat);
                setGpsLng(newLng);
                setLocationSource('map_pin');
                locationSourceRef.current = 'map_pin';
                setGpsAccuracy(null);
              }}
            />
          </div>
        ) : (
          <div className="flex items-center justify-between text-xs bg-[#F8F9FA] p-2.5 rounded border border-[#E0E0E0]">
            <div>
              <span className="font-medium text-[#242424]">
                {locationSource === 'live_gps' && gpsAccuracy !== null
                  ? gpsAccuracy <= 15
                    ? t('capture.gpsGood', { meters: gpsAccuracy.toFixed(1) })
                    : t('capture.gpsCoarse', { meters: (gpsAccuracy || 20).toFixed(1) })
                  : locationSource === 'map_pin' && gpsLat !== null
                  ? t('capture.gpsFallback')
                  : t('capture.locationUnknown')}
              </span>
              <div className="text-[11px] text-[#616161] font-mono mt-0.5">
                {gpsLat !== null && gpsLng !== null
                  ? `${gpsLat.toFixed(5)}° N, ${gpsLng.toFixed(5)}° E`
                  : t('capture.noLocationCaptured')}
              </div>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white border border-[#E0E0E0]">
              {locationSource}
            </span>
          </div>
        )}
      </Card>

      {/* Optional Citizen Description Box (Max 2000 characters) */}
      <Card className="space-y-2">
        <div className="flex items-center justify-between">
          <label htmlFor="capture-description" className="block text-xs font-semibold text-[#242424]">
            {t('capture.descriptionLabel')} <span className="font-normal text-[#616161]">({t('capture.optional')})</span>
          </label>
          <span className="text-[11px] font-mono text-[#616161]">
            {description.length}/2000
          </span>
        </div>
        <textarea
          id="capture-description"
          data-testid="capture-description-input"
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t('capture.descriptionPlaceholder')}
          className="w-full text-sm p-2.5 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
        />
      </Card>

      {/* Action / Next step */}
      <div className="flex justify-end space-x-3">
        <Button variant="subtle" onClick={() => navigate('/')}>
          {t('common.cancel')}
        </Button>
        <Button
          data-testid="proceed-review-button"
          onClick={handleProceed}
          disabled={!capturedMedia || Boolean(errorMessage) || isProcessing}
        >
          <CheckCircle2 className="w-4 h-4 mr-1.5" />
          <span>{isProcessing ? t('common.loading') : t('capture.proceedReview')}</span>
        </Button>
      </div>
    </div>
  );
};
