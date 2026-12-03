'use client';

import React from 'react';

export type RobotMood = 'awake' | 'blink' | 'wink' | 'happy' | 'sleeping' | 'waking' | 'excited' | 'thinking';
export type RobotSeason = 'winter' | 'summer' | 'monsoon';

/**
 * Returns the 4-month Indian season for the given date:
 * - Winter: Nov, Dec, Jan, Feb (months 10, 11, 0, 1)
 * - Summer: Mar, Apr, May, Jun (months 2, 3, 4, 5)
 * - Monsoon: Jul, Aug, Sep, Oct (months 6, 7, 8, 9)
 */
export function getRobotSeason(date: Date = new Date()): RobotSeason {
  const month = date.getMonth();
  if (month === 10 || month === 11 || month === 0 || month === 1) return 'winter';
  if (month >= 2 && month <= 5) return 'summer';
  return 'monsoon';
}

interface AIRobotMascotProps {
  mood: RobotMood;
  eyeOffset: { x: number; y: number };
  isReady?: boolean;
  season?: RobotSeason;
  className?: string;
}

export const AIRobotMascot: React.FC<AIRobotMascotProps> = ({
  mood,
  eyeOffset,
  isReady = true,
  season,
  className = 'w-11 h-11',
}) => {
  const activeSeason = season ?? getRobotSeason();
  const isSleeping = mood === 'sleeping';
  const isThinking = mood === 'thinking';

  return (
    <svg
      viewBox="0 0 64 64"
      className={`${className} drop-shadow-[0_3px_4px_rgba(0,0,0,0.35)]`}
      style={{
        animation: isSleeping
          ? 'aiSleepBob 2.8s ease-in-out infinite'
          : mood === 'waking'
            ? 'aiWakePop 0.45s ease-out'
            : isThinking
              ? 'aiThinkBounce 0.9s ease-in-out infinite'
              : undefined,
      }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="aiHeadGrad" cx="35%" cy="28%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#e2f5ea" />
          <stop offset="100%" stopColor="#9ed7b6" />
        </radialGradient>
        <linearGradient id="aiVisorGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#082c1d" />
          <stop offset="100%" stopColor="#041910" />
        </linearGradient>
        <linearGradient id="aiBeanieGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#b91c1c" />
        </linearGradient>
        <linearGradient id="aiScarfGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#dc2626" />
          <stop offset="50%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
        <linearGradient id="aiSweaterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
        <linearGradient id="aiRaincoatGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="55%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#eab308" />
        </linearGradient>
        <linearGradient id="aiDrinkGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>

      {/* MONSOON BACK HOOD */}
      {activeSeason === 'monsoon' && (
        <path
          d="M7 42 C7 10, 57 10, 57 42 L53 49 L11 49 Z"
          fill="url(#aiRaincoatGrad)"
          stroke="#ffffff"
          strokeWidth="1.2"
        />
      )}

      {/* WINTER EARMUFFS */}
      {activeSeason === 'winter' && (
        <>
          <rect x="4" y="25" width="8" height="17" rx="4" fill="#dc2626" stroke="#ffffff" strokeWidth="1" />
          <rect x="52" y="25" width="8" height="17" rx="4" fill="#dc2626" stroke="#ffffff" strokeWidth="1" />
          <rect x="7" y="27" width="3.5" height="13" rx="1.75" fill="#f8fafc" />
          <rect x="53.5" y="27" width="3.5" height="13" rx="1.75" fill="#f8fafc" />
        </>
      )}

      {/* SUMMER / MONSOON ANTENNA OR EARS */}
      {activeSeason === 'summer' && (
        <>
          <rect x="6" y="29" width="6" height="11" rx="3" fill="#059669" stroke="#ffffff" strokeWidth="1" />
          <rect x="52" y="29" width="6" height="11" rx="3" fill="#059669" stroke="#ffffff" strokeWidth="1" />
          <line x1="32" y1="16" x2="32" y2="9" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
          <circle
            cx="32"
            cy="7"
            r="3.2"
            fill={isSleeping ? '#94a3b8' : isThinking ? '#34d399' : isReady ? '#fbbf24' : '#f59e0b'}
            stroke="#ffffff"
            strokeWidth="1"
          />
        </>
      )}

      {/* 3D Rounded Robot Head */}
      <rect
        x="11"
        y="16"
        width="42"
        height="35"
        rx="15"
        fill="url(#aiHeadGrad)"
        stroke="#ffffff"
        strokeWidth="1.4"
      />

      {/* WINTER BEANIE CAP */}
      {activeSeason === 'winter' && (
        <>
          <path
            d="M12 22 C12 10, 52 10, 52 22 Z"
            fill="url(#aiBeanieGrad)"
            stroke="#ffffff"
            strokeWidth="1.1"
          />
          <rect
            x="10.5"
            y="18.5"
            width="43"
            height="5.5"
            rx="2.75"
            fill="#f8fafc"
            stroke="#e2e8f0"
            strokeWidth="0.8"
          />
          <line x1="20" y1="19" x2="20" y2="23.5" stroke="#cbd5e1" strokeWidth="1" />
          <line x1="28" y1="19" x2="28" y2="23.5" stroke="#cbd5e1" strokeWidth="1" />
          <line x1="36" y1="19" x2="36" y2="23.5" stroke="#cbd5e1" strokeWidth="1" />
          <line x1="44" y1="19" x2="44" y2="23.5" stroke="#cbd5e1" strokeWidth="1" />
          <circle cx="32" cy="8.5" r="4.5" fill="#ffffff" stroke="#e2e8f0" strokeWidth="0.9" />
          <circle
            cx="32"
            cy="8.5"
            r="1.9"
            fill={isSleeping ? '#94a3b8' : isThinking ? '#34d399' : isReady ? '#10b981' : '#f59e0b'}
          />
        </>
      )}

      {/* MONSOON RAINCOAT HOOD BRIM */}
      {activeSeason === 'monsoon' && (
        <>
          <path
            d="M11 24 C15 13, 49 13, 53 24 C45 18.5, 19 18.5, 11 24 Z"
            fill="#ca8a04"
            opacity="0.85"
          />
          <circle
            cx="32"
            cy="9"
            r="2.4"
            fill={isSleeping ? '#94a3b8' : isThinking ? '#34d399' : isReady ? '#10b981' : '#f59e0b'}
            stroke="#ffffff"
            strokeWidth="0.9"
          />
        </>
      )}

      {/* Dark Glossy Visor */}
      <rect
        x="16"
        y="25"
        width="32"
        height="19"
        rx="8.5"
        fill="url(#aiVisorGrad)"
        stroke="#2d6a4f"
        strokeWidth="1.2"
      />

      {/* Visor Glass Glint */}
      <path
        d="M20 28 C26 26.5, 38 26.5, 44 28"
        stroke="#ffffff"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.22"
        fill="none"
      />

      {/* Rosy Cheeks when Happy / Waking / Excited */}
      {(mood === 'happy' || mood === 'waking' || mood === 'excited') && (
        <>
          <ellipse cx="20.5" cy="37.5" rx="2.3" ry="1.2" fill="#fb7185" opacity="0.65" />
          <ellipse cx="43.5" cy="37.5" rx="2.3" ry="1.2" fill="#fb7185" opacity="0.65" />
        </>
      )}

      {/* EYES BY EXPRESSION */}
      {mood === 'sleeping' ? (
        <>
          <path
            d="M21.5 32.5 Q25.5 35.5 29.5 32.5"
            stroke="#6ee7b7"
            strokeWidth="2.1"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M34.5 32.5 Q38.5 35.5 42.5 32.5"
            stroke="#6ee7b7"
            strokeWidth="2.1"
            strokeLinecap="round"
            fill="none"
          />
        </>
      ) : mood === 'blink' ? (
        <>
          <line x1="21" y1="32.5" x2="30" y2="32.5" stroke="#6ee7b7" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="34" y1="32.5" x2="43" y2="32.5" stroke="#6ee7b7" strokeWidth="2.2" strokeLinecap="round" />
        </>
      ) : mood === 'happy' ? (
        <>
          <path
            d="M21.5 34 Q25.5 29 29.5 34"
            stroke="#6ee7b7"
            strokeWidth="2.3"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M34.5 34 Q38.5 29 42.5 34"
            stroke="#6ee7b7"
            strokeWidth="2.3"
            strokeLinecap="round"
            fill="none"
          />
        </>
      ) : (
        <>
          <circle
            cx="25.5"
            cy="32.5"
            r={mood === 'waking' || mood === 'excited' || isThinking ? 5.4 : 5}
            fill="#ecfdf5"
          />
          <g
            style={{
              transform: `translate(${eyeOffset.x}px, ${eyeOffset.y}px)`,
              transition: 'transform 60ms ease-out',
            }}
          >
            <circle cx="25.5" cy="32.5" r="2.8" fill="#10b981" />
            <circle cx="25.5" cy="32.5" r="1.5" fill="#022c22" />
            <circle cx="24.5" cy="31.3" r="0.9" fill="#ffffff" />
          </g>

          {mood === 'wink' ? (
            <path
              d="M34.5 33 Q38.5 29.5 42.5 33"
              stroke="#6ee7b7"
              strokeWidth="2.2"
              strokeLinecap="round"
              fill="none"
            />
          ) : (
            <>
              <circle
                cx="38.5"
                cy="32.5"
                r={mood === 'waking' || mood === 'excited' || isThinking ? 5.4 : 5}
                fill="#ecfdf5"
              />
              <g
                style={{
                  transform: `translate(${eyeOffset.x}px, ${eyeOffset.y}px)`,
                  transition: 'transform 60ms ease-out',
                }}
              >
                <circle cx="38.5" cy="32.5" r="2.8" fill="#10b981" />
                <circle cx="38.5" cy="32.5" r="1.5" fill="#022c22" />
                <circle cx="37.5" cy="31.3" r="0.9" fill="#ffffff" />
              </g>
            </>
          )}
        </>
      )}

      {/* MOUTH BY EXPRESSION */}
      {mood === 'sleeping' ? (
        <circle cx="32" cy="40" r="1.6" fill="#6ee7b7" opacity="0.85" />
      ) : mood === 'waking' || isThinking ? (
        <ellipse cx="32" cy="40" rx="2.3" ry="2" fill="#6ee7b7" />
      ) : mood === 'happy' || mood === 'excited' ? (
        <path
          d="M27.5 39 Q32 42.5 36.5 39"
          stroke="#6ee7b7"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <path
          d="M28.5 39.5 Q32 41.8 35.5 39.5"
          stroke="#6ee7b7"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
      )}

      {/* SEASONAL OUTFIT AT BOTTOM */}
      {activeSeason === 'winter' && (
        <g>
          {/* Cozy Knitted Sweater Torso & Collar */}
          <path
            d="M12 53 C12 47, 52 47, 52 53 L54 62 L10 62 Z"
            fill="url(#aiSweaterGrad)"
            stroke="#ffffff"
            strokeWidth="1"
          />
          {/* Ribbed Sweater Collar */}
          <rect
            x="16"
            y="45.5"
            width="32"
            height="5.5"
            rx="2.75"
            fill="#f8fafc"
            stroke="#e2e8f0"
            strokeWidth="0.8"
          />
          {/* Knit Sweater Pattern */}
          <path d="M18 55 L22 52 L26 55 L30 52 L34 55 L38 52 L42 55 L46 52" stroke="#fef2f2" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="15" y1="59" x2="49" y2="59" stroke="#fca5a5" strokeWidth="1.2" strokeDasharray="3 2.5" strokeLinecap="round" />
        </g>
      )}

      {activeSeason === 'summer' && (
        <g>
          {/* Cool Summer Sunglasses over Visor */}
          <g>
            <rect x="17" y="27.5" width="13.5" height="9.5" rx="3" fill="#0f172a" stroke="#fbbf24" strokeWidth="1.3" />
            <rect x="33.5" y="27.5" width="13.5" height="9.5" rx="3" fill="#0f172a" stroke="#fbbf24" strokeWidth="1.3" />
            <line x1="30.5" y1="31" x2="33.5" y2="31" stroke="#fbbf24" strokeWidth="1.6" />
            <line x1="15.5" y1="30" x2="17" y2="30" stroke="#fbbf24" strokeWidth="1.4" />
            <line x1="47" y1="30" x2="48.5" y2="30" stroke="#fbbf24" strokeWidth="1.4" />
            {/* Sunglasses Glint */}
            <line x1="19.5" y1="34.5" x2="24" y2="29.5" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" opacity="0.7" />
            <line x1="36" y1="34.5" x2="40.5" y2="29.5" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" opacity="0.7" />
          </g>

          {/* Summer Cold Drink Cup & Straw */}
          <g>
            {/* Bendy Straw going to mouth */}
            <path d="M35 40.5 L45 38.5 L48.5 45" stroke="#fb7185" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            {/* Cup Body */}
            <path d="M43 45 L56 45 L54 61 L45 61 Z" fill="url(#aiDrinkGrad)" stroke="#ffffff" strokeWidth="1.1" strokeLinejoin="round" />
            {/* Frothy Ice Top / Lid */}
            <ellipse cx="49.5" cy="45" rx="6.8" ry="2" fill="#e0f2fe" stroke="#ffffff" strokeWidth="0.9" />
            {/* Ice Cube */}
            <rect x="46.5" y="48" width="3.2" height="3.2" rx="0.6" fill="#bae6fd" opacity="0.85" />
            <rect x="50" y="51" width="3" height="3" rx="0.6" fill="#bae6fd" opacity="0.75" />
          </g>
        </g>
      )}

      {activeSeason === 'monsoon' && (
        <g>
          {/* Waterproof Yellow Raincoat Jacket */}
          <path
            d="M12 52 C12 46.5, 52 46.5, 52 52 L54 62 L10 62 Z"
            fill="url(#aiRaincoatGrad)"
            stroke="#ffffff"
            strokeWidth="1.1"
          />
          {/* Raincoat Zipper & Snap Buttons */}
          <line x1="32" y1="47.5" x2="32" y2="62" stroke="#a16207" strokeWidth="1.4" />
          <circle cx="29" cy="52.5" r="1" fill="#ffffff" />
          <circle cx="29" cy="57.5" r="1" fill="#ffffff" />
          {/* Cute Raindrops */}
          <path d="M7 14 C7 14, 5 17.5, 7 18.5 C9 17.5, 7 14, 7 14 Z" fill="#38bdf8" stroke="#ffffff" strokeWidth="0.6" />
          <path d="M57 17 C57 17, 55 20.5, 57 21.5 C59 20.5, 57 17, 57 17 Z" fill="#38bdf8" stroke="#ffffff" strokeWidth="0.6" />
          <path d="M8 50 C8 50, 6.5 53, 8 54 C9.5 53, 8 50, 8 50 Z" fill="#38bdf8" stroke="#ffffff" strokeWidth="0.5" />
        </g>
      )}
    </svg>
  );
};
