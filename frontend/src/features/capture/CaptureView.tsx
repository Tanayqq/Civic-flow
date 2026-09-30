import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Camera, Video, MapPin, AlertCircle, Shield, CheckCircle2 } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

export const CaptureView: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [isLiveCaptured, setIsLiveCaptured] = useState(true);
  const [gpsAccuracy, setGpsAccuracy] = useState(4.2);
  const [capturedMedia, setCapturedMedia] = useState<string | null>(null);

  const handleCapture = () => {
    // Phase 1 Mock Capture: create simulated live image representation
    setCapturedMedia('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="%23242424"/><text x="50%" y="45%" fill="white" font-size="16" text-anchor="middle" font-family="sans-serif">Live In-App Photo</text><text x="50%" y="60%" fill="%230078D4" font-size="12" text-anchor="middle" font-family="sans-serif">GPS: 12.9716 N, 77.5946 E (±4.2m)</text></svg>');
  };

  const handleProceed = () => {
    const evidencePayload = {
      image: capturedMedia || 'sample_image_data',
      isLiveCaptured,
      locationSource: isLiveCaptured ? 'live_gps' : 'fallback',
      gpsLat: 12.9716,
      gpsLng: 77.5946,
      gpsAccuracy,
      timestamp: new Date().toISOString(),
    };
    sessionStorage.setItem('current_evidence', JSON.stringify(evidencePayload));
    navigate('/review');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#242424]">{t('capture.title')}</h1>
          <p className="text-xs text-[#616161]">Phase 1 Camera Skeleton & Evidence Metadata</p>
        </div>
        <div className="flex items-center space-x-1.5 bg-[#EFF6FC] border border-[#C7E0F4] text-[#0078D4] text-xs font-semibold px-2.5 py-1 rounded-full">
          <Shield className="w-3.5 h-3.5" />
          <span>{isLiveCaptured ? t('capture.cameraNotice') : 'Imported/Fallback Media'}</span>
        </div>
      </div>

      {/* Camera Viewfinder Skeleton */}
      <Card className="p-0 overflow-hidden bg-black text-white relative rounded-xl border border-[#333]">
        <div className="aspect-[4/3] flex flex-col items-center justify-center p-6 bg-gradient-to-b from-neutral-900 to-black relative">
          {capturedMedia ? (
            <img src={capturedMedia} alt="Evidence Preview" className="w-full h-full object-cover" />
          ) : (
            <div className="text-center space-y-3">
              <Camera className="w-16 h-16 text-neutral-500 mx-auto animate-pulse" />
              <div className="text-sm font-medium text-neutral-300">
                In-App Camera Viewfinder Skeleton
              </div>
              <div className="text-xs text-neutral-500 max-w-xs mx-auto">
                Live viewfinder stream with server-side SHA-256 hash computation (Phase 2 integration)
              </div>
            </div>
          )}

          {/* Overlay GPS Indicator */}
          <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-md text-xs font-mono flex items-center space-x-2 border border-white/10">
            <MapPin className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {isLiveCaptured
                ? t('capture.gpsGood', { meters: gpsAccuracy.toFixed(1) })
                : t('capture.gpsFallback')}
            </span>
          </div>

          {/* Fallback Notice if Permission Denied */}
          {!isLiveCaptured && (
            <div className="absolute bottom-3 inset-x-3 bg-amber-500/90 text-white p-2.5 rounded text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{t('capture.permissionDenied')}</span>
            </div>
          )}
        </div>

        {/* Viewfinder Controls */}
        <div className="p-4 bg-neutral-900 flex items-center justify-between border-t border-neutral-800">
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setIsLiveCaptured(!isLiveCaptured)}
              className="text-xs text-neutral-400 hover:text-white underline underline-offset-2"
            >
              Toggle {isLiveCaptured ? 'Permission-Denied Simulation' : 'Live Capture Mode'}
            </button>
          </div>

          <div className="flex items-center space-x-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleCapture}
              className="bg-neutral-800 text-white hover:bg-neutral-700 border border-neutral-700"
            >
              <Video className="w-4 h-4 mr-1.5" />
              <span>{t('capture.recordVideo')}</span>
            </Button>
            <Button
              size="sm"
              onClick={handleCapture}
              className="bg-[#0078D4] text-white hover:bg-[#106EBE]"
            >
              <Camera className="w-4 h-4 mr-1.5" />
              <span>{t('capture.takePhoto')}</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Action / Next step */}
      <div className="flex justify-end space-x-3">
        <Button variant="subtle" onClick={() => navigate('/')}>
          {t('common.cancel')}
        </Button>
        <Button onClick={handleProceed} disabled={!capturedMedia}>
          <CheckCircle2 className="w-4 h-4 mr-1.5" />
          <span>{t('capture.proceedReview')}</span>
        </Button>
      </div>
    </div>
  );
};
