/**
 * @file ExperimentalDisplayText.tsx
 * Custom geometric vector display typography inspired by the experimental
 * bold flat-cut lowercase specimen (Gungyu / A Black Cover Design, 2.22.2019).
 * Renders crisp, monolinear geometric-cursive SVG glyphs while preserving
 * accessible semantic text via .sr-only.
 */

import React from 'react';

interface GlyphDef {
  width: number;
  strokes?: string[];
  fills?: string[];
  ellipse?: { cx: number; cy: number; rx: number; ry: number };
}

const STROKE_W = 13.5;

const GLYPHS: Record<string, GlyphDef> = {
  a: {
    width: 58,
    strokes: [
      'M 9 38 C 22 30 48 33 48 54 L 48 82',
      'M 47 73 C 33 78 14 76 14 62 C 14 50 28 47 39 54 L 48 64',
    ],
  },
  b: {
    width: 60,
    strokes: [
      'M 11 6 L 11 82',
      'M 11 52 C 19 36 44 34 47 55 C 49 73 30 78 11 63',
    ],
  },
  c: {
    width: 54,
    strokes: [
      'M 48 44 C 39 32 19 32 13 46 C 7 60 15 76 32 76 C 41 76 47 72 50 65',
    ],
  },
  d: {
    width: 60,
    strokes: [
      'M 49 6 L 49 82',
      'M 48 52 C 42 36 16 34 13 55 C 10 74 30 79 48 62',
    ],
  },
  e: {
    width: 56,
    strokes: [
      'M 12 34 C 9 61 18 76 32 76 C 45 76 50 59 49 34',
      'M 13 53 C 22 57 31 53 31 34',
    ],
  },
  é: {
    width: 56,
    strokes: [
      'M 12 34 C 9 61 18 76 32 76 C 45 76 50 59 49 34',
      'M 13 53 C 22 57 31 53 31 34',
    ],
    fills: ['M 29 7 L 42 7 L 33 21 L 21 21 Z'],
  },
  f: {
    width: 44,
    strokes: [
      'M 37 22 C 26 17 18 22 18 35 L 18 82',
      'M 6 54 L 36 54',
    ],
  },
  g: {
    width: 56,
    strokes: [
      'M 45 48 C 43 36 33 34 24 35 C 14 37 11 47 13 57 C 16 68 30 70 41 61',
      'M 45 34 L 45 73 C 45 92 28 97 11 91',
    ],
  },
  h: {
    width: 54,
    strokes: [
      'M 11 6 L 11 82',
      'M 11 50 C 14 33 43 33 43 51 L 43 82',
    ],
  },
  i: {
    width: 24,
    fills: [
      'M 5.5 6 H 18.5 V 20 H 5.5 Z',
      'M 5.5 32 H 18.5 V 82 H 5.5 Z',
    ],
  },
  k: {
    width: 60,
    strokes: [
      'M 11 6 L 11 82',
      'M 15 56 C 24 41 44 37 51 50 C 56 60 44 74 30 72 C 19 70 16 60 22 51',
      'M 32 69 L 49 82',
    ],
  },
  l: {
    width: 28,
    fills: [
      'M 9 6 H 22 V 82 H 9 Z',
      'M 9 28 L 1.5 40 L 9 48 Z',
    ],
  },
  m: {
    width: 78,
    strokes: [
      'M 11 82 L 11 32',
      'M 11 50 C 11 33 38 33 39 50 L 39 82',
      'M 39 50 C 39 33 67 33 67 50 L 67 82',
    ],
  },
  n: {
    width: 52,
    strokes: [
      'M 11 82 L 11 32',
      'M 11 50 C 11 33 41 33 41 50 L 41 82',
    ],
  },
  o: {
    width: 58,
    ellipse: { cx: 29, cy: 56, rx: 19.5, ry: 17.5 },
  },
  p: {
    width: 58,
    strokes: [
      'M 12 32 L 12 102',
      'M 13 58 C 21 36 47 35 48 54 C 49 73 25 77 13 66',
    ],
  },
  r: {
    width: 39,
    strokes: [
      'M 12 32 L 12 82',
      'M 12 52 C 15 35 28 33 36 40',
    ],
  },
  s: {
    width: 48,
    strokes: [
      'M 41 42 C 35 32 14 33 13 44 C 12 54 37 54 37 65 C 37 76 16 78 9 68',
    ],
  },
  t: {
    width: 42,
    strokes: [
      'M 18 14 L 18 63 C 18 76 28 77 37 73',
      'M 6 38 L 35 38',
    ],
  },
  u: {
    width: 52,
    strokes: [
      'M 11 32 L 11 59 C 11 77 41 77 41 59 L 41 32',
      'M 41 54 L 41 82',
    ],
  },
  v: {
    width: 52,
    strokes: [
      'M 10 33 C 15 58 21 71 26 75 C 31 71 37 58 42 33',
    ],
  },
  w: {
    width: 74,
    strokes: [
      'M 10 33 L 10 58 C 10 77 37 77 37 58 L 37 33',
      'M 37 58 C 37 77 64 77 64 58 L 64 33',
    ],
  },
  x: {
    width: 52,
    strokes: [
      'M 10 33 L 42 81',
      'M 42 33 L 10 81',
    ],
  },
  '3': {
    width: 54,
    strokes: [
      'M 11 23 C 23 13 44 16 44 30 C 44 41 33 46 21 46 C 35 46 46 53 46 65 C 46 78 24 82 10 71',
    ],
  },
};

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
  const chars = Array.from(text.toLowerCase());
  const letterGap = 3.5;
  const spaceAdvance = 22;

  let cursorX = 0;
  const positioned: { char: string; x: number; glyph?: GlyphDef }[] = [];

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === ' ') {
      cursorX += spaceAdvance;
      continue;
    }
    const glyph = GLYPHS[ch];
    if (glyph) {
      positioned.push({ char: ch, x: cursorX, glyph });
      cursorX += glyph.width + letterGap;
    }
  }

  const totalWidth = Math.max(20, cursorX - letterGap + 2);
  const viewBoxHeight = 104;
  const computedWidth = (totalWidth / viewBoxHeight) * height;

  return (
    <span className={`inline-flex items-center shrink-0 ${className}`}>
      <span className="sr-only">{text}</span>
      <svg
        aria-hidden="true"
        width={computedWidth}
        height={height}
        viewBox={`0 2 ${totalWidth} ${viewBoxHeight}`}
        fill="none"
        className="overflow-visible block shrink-0"
      >
        {positioned.map((item, idx) => {
          const g = item.glyph!;
          return (
            <g key={`${item.char}-${idx}`} transform={`translate(${item.x}, 0)`}>
              {g.strokes?.map((d, sIdx) => (
                <path
                  key={sIdx}
                  d={d}
                  stroke="currentColor"
                  strokeWidth={STROKE_W}
                  strokeLinecap="butt"
                  strokeLinejoin="round"
                  fill="none"
                />
              ))}
              {g.fills?.map((d, fIdx) => (
                <path key={fIdx} d={d} fill="currentColor" />
              ))}
              {g.ellipse && (
                <ellipse
                  cx={g.ellipse.cx}
                  cy={g.ellipse.cy}
                  rx={g.ellipse.rx}
                  ry={g.ellipse.ry}
                  stroke="currentColor"
                  strokeWidth={STROKE_W}
                  fill="none"
                />
              )}
            </g>
          );
        })}
      </svg>
    </span>
  );
};
