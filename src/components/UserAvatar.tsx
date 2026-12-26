import { useState } from 'react';

interface UserAvatarProps {
  src?: string;
  initials: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP = {
  sm: 'h-7 w-7 text-xs',
  md: 'h-9 w-9 text-xs',
  lg: 'h-12 w-12 text-sm',
  xl: 'h-20 w-20 text-xl',
};

export function UserAvatar({
  src,
  initials,
  alt,
  size = 'md',
  className = '',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeSrc = src && (src.startsWith('https://') || src.startsWith('http://')) && !imgFailed ? src : '';

  if (safeSrc) {
    return (
      <img
        src={safeSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${SIZE_MAP[size]} rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      className={`${SIZE_MAP[size]} inline-flex items-center justify-center rounded-full oa-gradient-bg font-display font-bold text-white shrink-0 select-none ${className}`}
      aria-label={alt}
    >
      {(initials || 'OA').slice(0, 2).toUpperCase()}
    </span>
  );
}
