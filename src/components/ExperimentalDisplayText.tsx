/**
 * @file ExperimentalDisplayText.tsx
 * Minimalist, laconic uppercase display typography for 3D RAWING headings & section titles.
 */

import React from 'react';

interface ExperimentalDisplayTextProps {
  text: string;
  height?: number;
  className?: string;
}

export const ExperimentalDisplayText: React.FC<ExperimentalDisplayTextProps> = ({
  text,
  height = 18,
  className = '',
}) => {
  const sizeClass =
    height >= 22
      ? 'text-[16px] font-bold tracking-[0.16em]'
      : height >= 20
      ? 'text-[15px] font-bold tracking-[0.14em]'
      : height >= 18
      ? 'text-[12.5px] font-semibold tracking-[0.14em]'
      : 'text-[10.5px] font-semibold tracking-[0.14em]';

  return (
    <span
      className={`font-display inline-flex items-center shrink-0 uppercase leading-none select-none ${sizeClass} ${className}`}
    >
      {text}
    </span>
  );
};
