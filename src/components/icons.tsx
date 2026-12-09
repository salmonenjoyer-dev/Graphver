interface IconProps {
  size?: number;
  className?: string;
}

function base(size: number, className?: string) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  };
}

export function Caret({ size = 12, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M4 6.5 8 10.5 12 6.5" />
    </svg>
  );
}

export function Panels({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="2" y="3" width="12" height="10" rx="1" />
      <path d="M6.5 3v10" />
    </svg>
  );
}

export function Share({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="12" cy="3.6" r="1.9" />
      <circle cx="4" cy="8" r="1.9" />
      <circle cx="12" cy="12.4" r="1.9" />
      <path d="m5.7 7 4.6-2.4M5.7 9l4.6 2.4" />
    </svg>
  );
}

export function Download({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M8 2.5v7.2M5 7l3 3 3-3M3 13h10" />
    </svg>
  );
}

export function Sun({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1.5v1.4M8 13.1v1.4M1.5 8h1.4M13.1 8h1.4M3.4 3.4l1 1M11.6 11.6l1 1M12.6 3.4l-1 1M4.4 11.6l-1 1" />
    </svg>
  );
}

export function Moon({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12.8 9.4A5.2 5.2 0 1 1 6.6 3.2a4.2 4.2 0 0 0 6.2 6.2Z" />
    </svg>
  );
}

export function Plus({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M8 3v10M3 8h10" />
    </svg>
  );
}

export function Play({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M5 3.2 12 8l-7 4.8Z" />
    </svg>
  );
}

export function Pause({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M5.4 3.5v9M10.6 3.5v9" />
    </svg>
  );
}

export function Minus({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M3 8h10" />
    </svg>
  );
}

export function ImageIcon({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
      <circle cx="5.8" cy="6.2" r="1" />
      <path d="M3 11.5l3-3 2.5 2.5 2-2 2.5 2.5" />
    </svg>
  );
}

export function Fit({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
    </svg>
  );
}

export function Copy({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
      <path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
    </svg>
  );
}

export function Close({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="m4 4 8 8M12 4l-8 8" />
    </svg>
  );
}

export function Trash({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M2.8 4.5h10.4M6 4.5V3a.8.8 0 0 1 .8-.8h2.4a.8.8 0 0 1 .8.8v1.5M4.3 4.5l.6 8.2a1 1 0 0 0 1 .9h4.2a1 1 0 0 0 1-.9l.6-8.2" />
    </svg>
  );
}

export function Settings({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="8" cy="8" r="2.1" />
      <path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1" />
    </svg>
  );
}

export function Check({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="m3 8.4 3.2 3.1L13 4.8" />
    </svg>
  );
}

export function Alert({ size = 14, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M8 5.6v3.6M8 11.6v.2" />
      <path d="M6.9 2.9 1.7 12a1.2 1.2 0 0 0 1.1 1.8h10.4a1.2 1.2 0 0 0 1.1-1.8L9.1 2.9a1.2 1.2 0 0 0-2.2 0Z" />
    </svg>
  );
}

export function Mark({ size = 22, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" fill="none" className={className} aria-hidden>
      <circle cx="4.6" cy="5.4" r="2.1" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="17.4" cy="8.2" r="2.1" className="mark-node" strokeWidth="1.5" />
      <circle cx="9.4" cy="17" r="2.1" stroke="currentColor" strokeWidth="1.5" />
      <path className="mark-line" d="M6.5 6.2 15.5 7.7M15.9 10.2 10.7 15.3M8.2 7.3 9 14.9" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
