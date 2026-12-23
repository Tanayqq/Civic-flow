import React from 'react';
import { useTranslation } from 'react-i18next';

interface ServerWarmupProps {
  isBlocking?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}

export const ServerWarmupNotice: React.FC<ServerWarmupProps> = ({
  isBlocking = false,
  isError = false,
  onRetry,
}) => {
  const { i18n } = useTranslation();
  const language = i18n.language || 'en';

  const englishText = "Waking up the server, this can take up to 3 minutes...";
  const kannadaText = "ಸರ್ವರ್ ಅನ್ನು ಎಚ್ಚರಗೊಳಿಸಲಾಗುತ್ತಿದೆ, ಇದಕ್ಕೆ ಮೂರು ನಿಮಿಷಗಳವರೆಗೆ ತೆಗೆದುಕೊಳ್ಳಬಹುದು...";

  const englishDesc = "Render free tier instances sleep after inactivity. Please wait while the service boots.";
  const kannadaDesc = "ನಿಷ್ಕ್ರಿಯತೆಯ ನಂತರ ರೆಂಡರ್ ಉಚಿತ ಸೇವೆ ನಿದ್ರಾವಸ್ಥೆಗೆ ಹೋಗುತ್ತದೆ. ದಯವಿಟ್ಟು ಕಾಯಿರಿ.";

  const englishTimeoutTitle = "Server is taking longer than expected to respond";
  const kannadaTimeoutTitle = "ಸರ್ವರ್ ಪ್ರತಿಕ್ರಿಯಿಸಲು ನಿರೀಕ್ಷೆಗಿಂತ ಹೆಚ್ಚು ಸಮಯ ತೆಗೆದುಕೊಳ್ಳುತ್ತಿದೆ";

  const englishTimeoutDesc = "The backend server could not be reached after multiple attempts. It may still be starting or temporarily unreachable.";
  const kannadaTimeoutDesc = "ಹಲವಾರು ಪ್ರಯತ್ನಗಳ ನಂತರವೂ ಬ್ಯಾಕೆಂಡ್ ಸರ್ವರ್ ಸಂಪರ್ಕ ಸಾಧಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಅದು ಇನ್ನೂ ಪ್ರಾರಂಭವಾಗುತ್ತಿರಬಹುದು.";

  const englishRetry = "Retry Connection";
  const kannadaRetry = "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ";

  if (isBlocking) {
    if (isError) {
      return (
        <div
          data-testid="server-warmup-blocker"
          className="flex flex-col items-center justify-center p-8 text-center bg-white border border-[#F5B7B1] rounded-xl shadow-sm my-6 max-w-lg mx-auto"
        >
          <div className="w-12 h-12 bg-[#FDEDEC] text-[#C0392B] rounded-full flex items-center justify-center mb-4 text-xl font-bold">
            ⚠️
          </div>
          <h3 className="text-base font-semibold text-[#922B21] mb-1">
            {language === 'kn' ? kannadaTimeoutTitle : englishTimeoutTitle}
          </h3>
          <p className="text-xs text-[#616161] mb-5 leading-relaxed max-w-sm">
            {language === 'kn' ? kannadaTimeoutDesc : englishTimeoutDesc}
          </p>
          {onRetry && (
            <button
              data-testid="server-warmup-retry-btn"
              onClick={onRetry}
              className="px-4 py-2 bg-[#005A9C] hover:bg-[#004A80] text-white text-xs font-semibold rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
            >
              <span>🔄</span>
              <span>{language === 'kn' ? kannadaRetry : englishRetry}</span>
            </button>
          )}
        </div>
      );
    }

    return (
      <div
        data-testid="server-warmup-blocker"
        className="flex flex-col items-center justify-center p-8 text-center bg-white border border-[#E0E0E0] rounded-xl shadow-sm my-6 max-w-lg mx-auto"
      >
        <div className="w-10 h-10 border-4 border-[#005A9C] border-t-transparent rounded-full animate-spin mb-4" />
        <h3 className="text-base font-semibold text-[#212121] mb-1">
          {language === 'kn' ? kannadaText : englishText}
        </h3>
        <p className="text-xs text-[#616161] mb-4">
          {language === 'kn' ? kannadaDesc : englishDesc}
        </p>
        <div className="bg-[#FFF4E5] border border-[#FFE2B8] text-[#8A3B00] text-xs px-3 py-2 rounded-md">
          {language === 'kn'
            ? "ಸರ್ವರ್ ಸಿದ್ಧವಾದ ತಕ್ಷಣ ಈ ಪುಟವು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಅನ್ಲಾಕ್ ಆಗುತ್ತದೆ."
            : "This action will unlock automatically as soon as the server is ready."}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div
        data-testid="server-warmup-banner"
        className="bg-[#FDEDEC] border-b border-[#F5B7B1] text-[#922B21] px-4 py-2 text-xs flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2">
          <span>⚠️</span>
          <span className="font-medium">
            {language === 'kn' ? kannadaTimeoutTitle : englishTimeoutTitle}
          </span>
        </div>
        {onRetry && (
          <button
            data-testid="server-warmup-retry-banner-btn"
            onClick={onRetry}
            className="px-2.5 py-1 bg-[#922B21] hover:bg-[#78281F] text-white text-[11px] font-medium rounded transition-colors"
          >
            {language === 'kn' ? kannadaRetry : englishRetry}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="server-warmup-banner"
      className="bg-[#EBF5FB] border-b border-[#D4E6F1] text-[#1B4F72] px-4 py-2 text-xs flex items-center justify-between gap-2"
    >
      <div className="flex items-center gap-2">
        <span className="w-2.5 h-2.5 rounded-full bg-[#3498DB] animate-ping" />
        <span>{language === 'kn' ? kannadaText : englishText}</span>
      </div>
      <span className="text-[11px] opacity-75 hidden sm:inline">
        {language === 'kn' ? kannadaDesc : englishDesc}
      </span>
    </div>
  );
};
