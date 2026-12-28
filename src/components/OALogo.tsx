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
        <rect width="64" height="64" rx="14" fill="#5865f2" />
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="12.5"
          stroke="#ffffff"
          strokeOpacity="0.16"
          strokeWidth="1.5"
        />
        <circle cx="24" cy="32" r="9.5" stroke="#ffffff" strokeWidth="4.6" />
        <path
          d="M36.5 41.5L44 22.5L51.5 41.5"
          stroke="#ffffff"
          strokeWidth="4.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M40 35.5H48" stroke="#c7cdfe" strokeWidth="3.6" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <span className="font-display text-[17px] font-bold tracking-tight text-[#11141c] dark:text-white">
          OA <span className="text-[#5865f2] dark:text-[#7986ff]">AI</span>
        </span>
      )}
    </span>
  );
}
