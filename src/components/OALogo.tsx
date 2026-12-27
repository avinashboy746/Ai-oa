interface OALogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function OALogo({ size = 28, showWordmark = true, className = '' }: OALogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 whitespace-nowrap ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="oaBlueBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1D4ED8" />
            <stop offset="100%" stopColor="#0EA5E9" />
          </linearGradient>
          <linearGradient id="oaBlueMark" x1="10" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E0F2FE" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="url(#oaBlueBg)" />
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="14"
          stroke="#FFFFFF"
          strokeOpacity="0.28"
          strokeWidth="1.5"
        />
        <circle cx="24" cy="32" r="9.5" stroke="url(#oaBlueMark)" strokeWidth="4.5" />
        <path
          d="M36.5 41.5L44 22.5L51.5 41.5"
          stroke="url(#oaBlueMark)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M40 35.5H48" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
          OA <span className="oa-gradient-text">AI</span>
        </span>
      )}
    </span>
  );
}
