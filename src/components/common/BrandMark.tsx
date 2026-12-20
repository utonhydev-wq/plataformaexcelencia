import React from 'react';

export function FourStripeBar({
  orientation = 'horizontal',
  className = '',
}: {
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}) {
  if (orientation === 'vertical') {
    return (
      <div className={`flex flex-col gap-0.5 ${className}`} aria-hidden="true">
        <span className="flex-1 bg-[#22C55E] rounded-[1px]" />
        <span className="flex-1 bg-[#EC4899] rounded-[1px]" />
        <span className="flex-1 bg-[#F59E0B] rounded-[1px]" />
        <span className="flex-1 bg-[#06B6D4] rounded-[1px]" />
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-4 h-[3px] w-full overflow-hidden ${className}`} aria-hidden="true">
      <span className="bg-[#22C55E]" />
      <span className="bg-[#EC4899]" />
      <span className="bg-[#F59E0B]" />
      <span className="bg-[#06B6D4]" />
    </div>
  );
}

function BrandLogoSvg({
  mode,
  className,
}: {
  mode: 'dark' | 'light';
  className: string;
}) {
  const primary = mode === 'dark' ? '#FFFFFF' : '#0F172A';
  const accent = mode === 'dark' ? '#A5B4FC' : '#241EA8';
  const caret = mode === 'dark' ? '#818CF8' : '#241EA8';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="1 1.5 326 70"
      role="img"
      aria-label="Plataforma Excelência"
      className={className}
    >
      <text
        x="0"
        y="30"
        fill={primary}
        fontFamily="Inter, system-ui, sans-serif"
        fontWeight="800"
        fontSize="38"
        letterSpacing="-0.7"
      >
        PLATAFORMA
      </text>
      <path
        d="M203.2 36.8 L212.05 26.8 L220.9 36.8"
        fill="none"
        stroke={caret}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text
        x="67.45"
        y="70"
        fill={accent}
        fontFamily="Inter, system-ui, sans-serif"
        fontWeight="300"
        fontSize="40"
        letterSpacing="1.2"
      >
        EXCELENCIA
      </text>
    </svg>
  );
}

const LOGO_SIZE_CLASSES = {
  header: 'h-7 sm:h-8 w-auto',
  card: 'h-9 sm:h-10 w-auto mx-auto',
  sidebar: 'h-6 sm:h-7 w-auto',
  pdf: 'h-8 sm:h-9 w-auto',
  splash: 'h-11 sm:h-14 w-auto mx-auto',
} as const;

export function BrandLogo({
  size = 'header',
  forceLightSurface = false,
  className = '',
}: {
  size?: keyof typeof LOGO_SIZE_CLASSES;
  forceLightSurface?: boolean;
  className?: string;
}) {
  const sizeClass = `${LOGO_SIZE_CLASSES[size]} max-w-full select-none shrink-0 ${className}`.trim();
  const wrapperClass =
    size === 'card' || size === 'splash'
      ? 'inline-flex items-center justify-center mx-auto shrink-0'
      : 'inline-flex items-center shrink-0';

  if (forceLightSurface) {
    return (
      <span className={wrapperClass}>
        <BrandLogoSvg mode="light" className={sizeClass} />
      </span>
    );
  }

  return (
    <span className={wrapperClass}>
      <BrandLogoSvg mode="dark" className={`hidden dark:block print:!hidden ${sizeClass}`} />
      <BrandLogoSvg mode="light" className={`block dark:hidden print:!block ${sizeClass}`} />
    </span>
  );
}

export function BrandWordmark({
  compact = false,
}: {
  compact?: boolean;
  showProfessor?: boolean;
}) {
  return <BrandLogo size={compact ? 'sidebar' : 'header'} />;
}
