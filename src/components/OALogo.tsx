interface OALogoProps {
  size?: number;
  showWordmark?: boolean;
  variant?: 'default' | 'gradient';
  className?: string;
}

export const OA_BLUE_LOGO_SRC = '/assets/aistudio/20261230_132241_945d6149.jpg';

export function OALogo({
  size = 28,
  showWordmark = true,
  variant = 'default',
  className = '',
}: OALogoProps) {
  const isGradient = variant === 'gradient';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 whitespace-nowrap ${className}`}>
      <img
        src={OA_BLUE_LOGO_SRC}
        alt="OA AI"
        width={size}
        height={size}
        draggable={false}
        className="shrink-0 object-cover select-none rounded-[22%] ring-1 ring-sky-400/35 shadow-sm shadow-sky-500/20"
        style={{ width: size, height: size }}
      />
      {showWordmark && (
        <span className="font-display text-[17px] font-semibold tracking-tight text-[#0c1a2e] dark:text-white">
          OA{' '}
          <span
            className={
              isGradient
                ? 'bg-gradient-to-r from-sky-400 to-blue-500 bg-clip-text text-transparent'
                : 'text-sky-600 dark:text-sky-400'
            }
          >
            AI
          </span>
        </span>
      )}
    </span>
  );
}
