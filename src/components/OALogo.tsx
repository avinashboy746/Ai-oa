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
          <linearGradient id="oaGoldBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#171410" />
            <stop offset="100%" stopColor="#060608" />
          </linearGradient>
          <linearGradient id="oaGoldMark" x1="10" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#B8860B" />
            <stop offset="48%" stopColor="#F5D061" />
            <stop offset="100%" stopColor="#D4AF37" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="url(#oaGoldBg)" />
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="14"
          stroke="url(#oaGoldMark)"
          strokeOpacity="0.65"
          strokeWidth="1.5"
        />
        <circle cx="24" cy="32" r="9.5" stroke="url(#oaGoldMark)" strokeWidth="4.5" />
        <path
          d="M36.5 41.5L44 22.5L51.5 41.5"
          stroke="url(#oaGoldMark)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M40 35.5H48" stroke="#F5D061" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <span className="font-display text-lg font-bold tracking-tight text-stone-900 dark:text-[#F5F1E6]">
          OA <span className="oa-gradient-text">AI</span>
        </span>
      )}
    </span>
  );
}
