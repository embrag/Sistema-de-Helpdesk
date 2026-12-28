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

  const asbrasSizes = {
    login: 'h-36 sm:h-40 p-2',
    sidebar: 'h-20 p-1',
    compact: 'h-10 p-0.5',
    icon: 'h-8 p-0.5',
  };

  // Dimension mapping adhering to guidelines:
  // Login: 240px - 260px width
  // Sidebar expanded: 180px - 200px width
  // Compact / icon: responsive for collapsed sidebar and mobile
  const sizeClasses: Record<LogoSize, string> = {
    login: 'w-[240px] sm:w-[270px] h-auto object-contain',
    sidebar: 'w-[185px] sm:w-[200px] h-auto object-contain',
    compact: 'h-8 sm:h-9 w-auto object-contain',
    icon: 'w-8 h-8 object-contain',
  };

  return (
    <div className={`inline-flex flex-col items-start ${className}`}>
      {resolvedLogoUrl ? <img
        src={resolvedLogoUrl}
        alt={companyName}
        className={`${resolvedLogoUrl === '/assets/asbras-logo.png' ? asbrasSizes[size] + ' w-auto object-contain rounded-lg bg-white self-center' : sizeClasses[size]} transition-all duration-150 select-none`}
        loading="eager"
      /> : (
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
