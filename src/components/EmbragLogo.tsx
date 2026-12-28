import React from 'react';

export type LogoSize = 'login' | 'sidebar' | 'compact' | 'icon';

interface EmbragLogoProps {
  theme?: 'dark' | 'light';
  size?: LogoSize;
  className?: string;
  showProductBadge?: boolean;
  logoUrl?: string;
  logoUrlLight?: string;
  logoUrlDark?: string;
  companyName?: string;
}

export const EmbragLogo: React.FC<EmbragLogoProps> = ({
  theme = 'dark',
  size = 'sidebar',
  className = '',
  showProductBadge = false,
  logoUrl,
  logoUrlLight,
  logoUrlDark,
  companyName = 'Helpdesk',
}) => {
  const resolvedLogoUrl = theme === 'light'
    ? logoUrlLight || logoUrl || logoUrlDark
    : logoUrlDark || logoUrl || logoUrlLight;

  const horizontal = resolvedLogoUrl === '/assets/asbras-horizontal.png';
  const sizeClasses: Record<LogoSize, string> = {
    login: 'w-[240px] sm:w-[270px] h-auto object-contain',
    sidebar: 'w-[185px] sm:w-[200px] h-auto object-contain',
    compact: 'h-8 sm:h-9 w-auto object-contain',
    icon: 'w-8 h-8 object-contain',
  };

  return (
    <div className={`inline-flex flex-col items-start ${className}`}>
      {resolvedLogoUrl ? (
        <span className="relative block max-w-full">
          <img
            src={resolvedLogoUrl}
            alt={companyName}
            className={`${horizontal && size === 'icon' ? 'w-8 h-auto' : sizeClasses[size]} block select-none`}
            loading="eager"
          />
          {horizontal && theme === 'dark' && (
            // The gap between symbol and lettering is at 35% of the artwork.
            <img
              src={resolvedLogoUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-contain brightness-0 invert pointer-events-none"
              style={{ clipPath: 'inset(0 0 0 35%)' }}
            />
          )}
        </span>
      ) : (
        <span className={size === 'login' ? 'text-3xl font-bold' : 'text-lg font-bold'}>
          {size === 'icon' ? companyName[0] : companyName}
        </span>
      )}

      {showProductBadge && (
        <div className="flex items-center gap-1.5 mt-1.5 pl-0.5">
          <span
            className={`text-xs font-bold tracking-tight uppercase ${
              theme === 'dark' ? 'text-slate-300' : 'text-slate-700'
            }`}
          >
            Helpdesk
          </span>
          <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            Corporativo
          </span>
        </div>
      )}
    </div>
  );
};
