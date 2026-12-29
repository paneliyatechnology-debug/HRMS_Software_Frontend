'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAIChat } from '../../hooks/useAIChat';
import { AIRobotMascot, RobotMood } from './AIRobotMascot';

const IDLE_SLEEP_MS = 10000;

export const AIFloatingButton: React.FC = () => {
  const { isOpen, isMinimized, setIsOpen, setIsMinimized, health } = useAIChat();
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [eyeOffset, setEyeOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [mood, setMood] = useState<RobotMood>('awake');

  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moodRef = useRef<RobotMood>('awake');
  moodRef.current = mood;

  const scheduleSleep = useCallback(() => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => {
      setMood('sleeping');
    }, IDLE_SLEEP_MS);
  }, []);

  const wakeUpRobot = useCallback(
    (nextMood: RobotMood = 'happy') => {
      if (wakeTimerRef.current) clearTimeout(wakeTimerRef.current);
      if (moodRef.current === 'sleeping') {
        setMood('waking');
        wakeTimerRef.current = setTimeout(() => {
          setMood(nextMood);
          wakeTimerRef.current = setTimeout(() => {
            setMood('awake');
          }, 1100);
        }, 650);
      } else {
        setMood(nextMood);
        wakeTimerRef.current = setTimeout(() => {
          setMood('awake');
        }, 1000);
      }
      scheduleSleep();
    },
    [scheduleSleep]
  );

  useEffect(() => {
    const handleResize = () => {
      setPos((prev) => {
        if (!prev) return prev;
        const size = 44;
        const bottomReserve = window.innerWidth < 768 ? 88 : 12;
        const maxX = Math.max(12, window.innerWidth - size - 12);
        const maxY = Math.max(12, window.innerHeight - size - bottomReserve);
        return {
          x: Math.min(Math.max(12, prev.x), maxX),
          y: Math.min(Math.max(12, prev.y), maxY),
        };
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Start idle sleep timer & natural blink/wink animations while awake
  useEffect(() => {
    if (isOpen && !isMinimized) return;
    scheduleSleep();

    const blinkInterval = setInterval(() => {
      if (moodRef.current === 'awake') {
        const next: RobotMood = Math.random() < 0.25 ? 'wink' : 'blink';
        setMood(next);
        setTimeout(() => {
          setMood((curr) => (curr === 'blink' || curr === 'wink' ? 'awake' : curr));
        }, next === 'wink' ? 420 : 160);
      }
    }, 3600);

    return () => {
      clearInterval(blinkInterval);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (wakeTimerRef.current) clearTimeout(wakeTimerRef.current);
    };
  }, [isOpen, isMinimized, scheduleSleep]);

  // Eye tracking & waking up if user moves mouse close to sleeping robot
  useEffect(() => {
    if (isOpen && !isMinimized) return;
    const handleMouseMove = (e: PointerEvent | MouseEvent) => {
      const el = btnRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);

      if (moodRef.current === 'sleeping') {
        if (dist < 110) {
          wakeUpRobot('happy');
        }
        return;
      }

      scheduleSleep();
      const angle = Math.atan2(dy, dx);
      const distance = Math.min(1, dist / 140);
      const maxTravel = 2.6;
      setEyeOffset({
        x: Math.cos(angle) * maxTravel * distance,
        y: Math.sin(angle) * maxTravel * distance,
      });
    };

    window.addEventListener('pointermove', handleMouseMove, { passive: true });
    return () => window.removeEventListener('pointermove', handleMouseMove);
  }, [isOpen, isMinimized, scheduleSleep, wakeUpRobot]);

  if (isOpen && !isMinimized) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const rect = btnRef.current?.getBoundingClientRect();
    const originX = pos ? pos.x : (rect ? rect.left : window.innerWidth - 72);
    const originY = pos ? pos.y : (rect ? rect.top : window.innerHeight - 84);

    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX,
      originY,
      lastX: originX,
      lastY: originY,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    wakeUpRobot('excited');
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    const size = 44;
    const minY = 80;
    const maxX = Math.max(12, window.innerWidth - size - 12);
    const maxY = Math.max(minY, window.innerHeight - size - 12);
    const nextX = Math.min(Math.max(12, drag.originX + dx), maxX);
    const nextY = Math.min(Math.max(minY, drag.originY + dy), maxY);
    drag.lastX = nextX;
    drag.lastY = nextY;
    setPos({ x: nextX, y: nextY });
  };

  const finishDrag = (e: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!drag) return;
    if (!drag.moved && !cancelled) {
      setIsOpen(true);
      setIsMinimized(false);
    } else if (drag.moved) {
      const size = 44;
      const margin = 16;
      const minY = 80;
      const maxX = Math.max(margin, window.innerWidth - size - margin);
      const maxY = Math.max(minY, window.innerHeight - size - margin);
      const snapX = drag.lastX + size / 2 < window.innerWidth / 2 ? margin : maxX;
      const clampedY = Math.min(Math.max(minY, drag.lastY), maxY);
      const snapY = maxY - clampedY < 48 ? maxY : clampedY;

      setPos({ x: snapX, y: snapY });
      wakeUpRobot('happy');
    }
  };

  const isReady = Boolean(health?.online && health?.modelAvailable);
  const isSleeping = mood === 'sleeping';

  return (
    <>
      <style>{`
        @keyframes aiZzzFloat {
          0% { opacity: 0; transform: translate(0px, 4px) scale(0.7); }
          30% { opacity: 1; }
          100% { opacity: 0; transform: translate(8px, -16px) scale(1.1); }
        }
        @keyframes aiSleepBob {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(1.5px) scale(0.97); }
        }
        @keyframes aiWakePop {
          0% { transform: scale(0.92); }
          50% { transform: scale(1.1); }
          100% { transform: scale(1); }
        }
      `}</style>
      <button
        ref={btnRef}
        type="button"
        onPointerEnter={() => wakeUpRobot('happy')}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        style={
          pos
            ? { left: `${pos.x}px`, top: `${pos.y}px`, right: 'auto', bottom: 'auto' }
            : undefined
        }
        className={`fixed bottom-24 md:bottom-6 right-5 z-[9989] w-11 h-11 rounded-full bg-gradient-to-br from-[#0d9444] via-[#087C35] to-[#044728] text-white shadow-[0_10px_22px_-6px_rgba(6,93,53,0.6),inset_0_2px_4px_rgba(255,255,255,0.35)] hover:shadow-[0_14px_28px_-6px_rgba(6,93,53,0.75),inset_0_2px_4px_rgba(255,255,255,0.45)] flex items-center justify-center touch-none select-none print:hidden ${
          isDragging
            ? 'cursor-grabbing scale-105'
            : 'cursor-grab hover:scale-105 transition-[left,top,transform,box-shadow] duration-300 ease-out'
        }`}
        title={
          isSleeping
            ? 'Zzz... Hover or click to wake up AI Assistant!'
            : 'Drag to move • Click to open AI Assistant'
        }
        aria-label="Open HRMS AI Assistant"
      >
        {/* Floating Zzz Bubbles while Sleeping */}
        {isSleeping && (
          <div className="pointer-events-none absolute -top-4 -right-1 flex flex-col items-end font-extrabold text-[#1b4332] drop-shadow-xs">
            <span
              className="text-[11px] leading-none text-[#16a34a]"
              style={{ animation: 'aiZzzFloat 2s ease-out infinite' }}
            >
              Z
            </span>
            <span
              className="text-[9px] leading-none text-[#2d6a4f] mr-2"
              style={{ animation: 'aiZzzFloat 2s ease-out 0.65s infinite' }}
            >
              z
            </span>
          </div>
        )}

        {/* 3D Cartoon AI Robot Head with Expressions & Mouse-Tracking Eyes */}
        <AIRobotMascot mood={mood} eyeOffset={eyeOffset} isReady={isReady} className="w-8 h-8" />
      </button>
    </>
  );
};
