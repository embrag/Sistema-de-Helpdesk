import React from 'react';

export function HelpdeskLogo({ theme }: { theme: 'light' | 'dark' }) {
  const dark = theme === 'dark';
  const accent = dark ? '#34d399' : '#047857';
  return (
    <svg
      viewBox="0 0 236 52"
      width="236"
      height="52"
      className="w-48 max-w-full sm:w-56 h-auto"
      role="img"
      aria-label="Helpdesk"
    >
      <path
        fill={accent}
        d="M3 21C3 10 11 4 22 4h7c11 0 19 7 19 18s-8 19-19 19h-7L9 49l2-12C6 34 3 28 3 21Z"
      />
      <path
        d="m15 22 7 7 13-14"
        stroke={dark ? '#022c22' : '#fff'}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <g fill="none" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round">
        <g stroke={dark ? '#f8fafc' : '#0f172a'}>
          <path d="M60 12v25m18-25v25M60 24h18" />
          <path d="M86 28h16c0-12-16-12-16 0 0 9 9 12 15 7" />
          <path d="M110 11v26m9-17v26" />
          <ellipse cx="127.5" cy="28.5" rx="8.5" ry="9" />
        </g>
        <g stroke={accent}>
          <ellipse cx="151.5" cy="28.5" rx="8.5" ry="9" />
          <path d="M160 11v26m8-9h16c0-12-16-12-16 0 0 9 9 12 15 7" />
          <path d="M204 21c-5-3-13-2-13 3 0 6 14 2 14 9 0 5-9 6-15 2" />
          <path d="M213 11v26m0-7 14-11m-8 7 10 11" />
        </g>
      </g>
    </svg>
  );
}
