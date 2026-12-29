import { useId } from 'react';

interface OALogoProps {
  size?: number;
  showWordmark?: boolean;
  variant?: 'default' | 'gradient';
  className?: string;
}

export function OALogo({
  size = 28,
  showWordmark = true,
  variant = 'default',
  className = '',
}: OALogoProps) {
  const gradId = useId().replace(/:/g, '');
  const isGradient = variant === 'gradient';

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
        {isGradient && (
          <defs>
            <linearGradient id={`oa_grad_${gradId}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#818cf8" />
              <stop offset="50%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
            <linearGradient id={`oa_stroke_${gradId}`} x1="12" y1="16" x2="54" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#e0e7ff" />
            </linearGradient>
          </defs>
        )}
        <rect
          width="64"
          height="64"
          rx={isGradient ? '18' : '14'}
          fill={isGradient ? `url(#oa_grad_${gradId})` : '#5865f2'}
        />
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx={isGradient ? '16.5' : '12.5'}
          stroke="#ffffff"
          strokeOpacity={isGradient ? '0.28' : '0.16'}
          strokeWidth="1.5"
        />
        <circle
          cx="24"
          cy="32"
          r="9.5"
          stroke={isGradient ? `url(#oa_stroke_${gradId})` : '#ffffff'}
          strokeWidth="4.6"
        />
        <path
          d="M36.5 41.5L44 22.5L51.5 41.5"
          stroke={isGradient ? `url(#oa_stroke_${gradId})` : '#ffffff'}
          strokeWidth="4.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M40 35.5H48" stroke="#e0e7ff" strokeWidth="3.6" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <span className="font-display text-[17px] font-semibold tracking-tight text-[#11141c] dark:text-white">
          OA{' '}
          <span
            className={
              isGradient
                ? 'bg-gradient-to-r from-indigo-400 to-sky-400 bg-clip-text text-transparent'
                : 'text-[#5865f2] dark:text-[#7986ff]'
            }
          >
            AI
          </span>
        </span>
      )}
    </span>
  );
}
