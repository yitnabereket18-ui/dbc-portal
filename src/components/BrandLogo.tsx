import React, { useState } from 'react';

interface BrandLogoProps {
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false }) => {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {!imgError ? (
        <div className="bg-white rounded-[10px] px-2 py-1 border border-[var(--line)] shrink-0 inline-flex items-center justify-center">
          <img
            src={`${import.meta.env.BASE_URL}assets/aistudio/image_42777674_0_256f731b.jpg`}
            alt="Daye Bensa"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className={compact ? 'h-6 w-auto object-contain' : 'h-8 w-auto object-contain'}
          />
        </div>
      ) : (
        <div className="w-9 h-9 rounded-[10px] bg-[var(--brand)] text-white inline-flex items-center justify-center shrink-0">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-5 h-5"
          >
            <path d="M12 3C8.5 7 7 11.5 7 15a5 5 0 0 0 10 0c0-3.5-1.5-8-5-12Z" />
            <path d="M12 10v9" />
          </svg>
        </div>
      )}
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="text-[12.5px] font-extrabold text-[var(--fg)] tracking-[-0.01em] truncate">
            Logistics Portal
          </div>
          <div className="text-[10.5px] font-medium text-[var(--muted)] truncate">
            FY 2026/27 · Operations
          </div>
        </div>
      )}
    </div>
  );
};
