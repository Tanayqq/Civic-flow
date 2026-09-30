import React from 'react';
import { useTranslation } from 'react-i18next';

export interface BadgeProps {
  status: string;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({ status, className = '' }) => {
  const { t } = useTranslation();

  const getStyle = () => {
    switch (status) {
      case 'READY_TO_FILE':
        return 'bg-[#FFF4CE] text-[#797673] border-[#FCE183]';
      case 'FILED_BY_CITIZEN':
        return 'bg-[#EFF6FC] text-[#0078D4] border-[#C7E0F4]';
      case 'SUBMITTED':
        return 'bg-[#DFF6DD] text-[#107C10] border-[#92C353]';
      case 'HIGH':
        return 'bg-[#DFF6DD] text-[#107C10] border-[#92C353]';
      case 'MANUAL_CHECK':
        return 'bg-[#FDE7E9] text-[#A80000] border-[#F19999]';
      case 'VERIFIED':
        return 'bg-[#DFF6DD] text-[#107C10] border-[#92C353]';
      case 'SAMPLE':
        return 'bg-[#FFF4CE] text-[#797673] border-[#FCE183]';
      default:
        return 'bg-[#F3F2F1] text-[#616161] border-[#E1DFDD]';
    }
  };

  const label = String(t(`status.${status}`, { defaultValue: status }));

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getStyle()} ${className}`}
    >
      {label}
    </span>
  );
};
