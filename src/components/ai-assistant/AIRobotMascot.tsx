'use client';

import React from 'react';

export type RobotMood = 'awake' | 'blink' | 'wink' | 'happy' | 'sleeping' | 'waking' | 'excited' | 'thinking';

interface AIRobotMascotProps {
  mood: RobotMood;
  eyeOffset: { x: number; y: number };
  isReady?: boolean;
  className?: string;
}

export const AIRobotMascot: React.FC<AIRobotMascotProps> = ({
  mood,
  eyeOffset,
  isReady = true,
  className = 'w-11 h-11',
}) => {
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
        <linearGradient id="aiEarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#52b788" />
          <stop offset="100%" stopColor="#1b4332" />
        </linearGradient>
      </defs>

      {/* Antenna Stem */}
      <rect x="30" y="7" width="4" height="8" rx="2" fill="#d8f3dc" />
      {/* Antenna Glowing Orb */}
      <circle
        cx="32"
        cy="6.5"
        r="4"
        fill={isSleeping ? '#94a3b8' : isThinking ? '#34d399' : isReady ? '#6ee7b7' : '#fcd34d'}
        stroke="#ffffff"
        strokeWidth="1.2"
      />

      {/* 3D Side Ear Pods */}
      <rect x="6" y="27" width="7" height="16" rx="3.5" fill="url(#aiEarGrad)" />
      <rect x="51" y="27" width="7" height="16" rx="3.5" fill="url(#aiEarGrad)" />

      {/* 3D Rounded Robot Head */}
      <rect
        x="11"
        y="14"
        width="42"
        height="38"
        rx="16"
        fill="url(#aiHeadGrad)"
        stroke="#ffffff"
        strokeWidth="1.4"
      />

      {/* Top 3D Specular Highlight */}
      <ellipse cx="26" cy="20" rx="10" ry="3" fill="#ffffff" opacity="0.65" />

      {/* Dark Glossy Visor */}
      <rect
        x="16"
        y="23"
        width="32"
        height="20"
        rx="9"
        fill="url(#aiVisorGrad)"
        stroke="#2d6a4f"
        strokeWidth="1.2"
      />

      {/* Visor Glass Glint */}
      <path
        d="M20 26.5 C26 24.5, 38 24.5, 44 26.5"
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
        <circle cx="32" cy="39.5" r="1.7" fill="#6ee7b7" opacity="0.85" />
      ) : mood === 'waking' || isThinking ? (
        <ellipse cx="32" cy="39.5" rx="2.4" ry="2.1" fill="#6ee7b7" />
      ) : mood === 'happy' || mood === 'excited' ? (
        <path
          d="M27.5 38.5 Q32 42.5 36.5 38.5"
          stroke="#6ee7b7"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <path
          d="M28.5 39.2 Q32 41.5 35.5 39.2"
          stroke="#6ee7b7"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
      )}
    </svg>
  );
};
