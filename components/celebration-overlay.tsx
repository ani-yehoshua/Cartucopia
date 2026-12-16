'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Sparkles } from 'lucide-react';

export type CelebrationPresentation = {
  key: string;
  scale: 'small' | 'medium' | 'big';
  message: string;
};

const palette = ['#E5C48A', '#F08C5B', '#D87163', '#3E6778', '#1E2F4F'];

function FoodShape({ kind, color }: { kind: 'cherry' | 'carrot' | 'lemon'; color: string }) {
  if (kind === 'cherry') return <svg viewBox="0 0 38 42" aria-hidden="true"><path d="M18 19C17 10 21 6 27 4M18 19C15 11 10 10 6 11" fill="none" stroke="#3E6778" strokeWidth="2.5" strokeLinecap="round"/><path d="M25 3c5-2 8 1 8 5-5 1-8-1-8-5ZM5 10c-2 4 1 7 5 7 2-4 0-7-5-7Z" fill="#3E6778"/><circle cx="13" cy="27" r="9" fill={color}/><circle cx="27" cy="28" r="8" fill={color}/></svg>;
  if (kind === 'carrot') return <svg viewBox="0 0 36 48" aria-hidden="true"><path d="M17 15 29 40c1 3-2 5-4 3L9 22Z" fill={color}/><path d="M16 16c-2-7 0-11 4-13 1 5 0 8-4 13ZM19 17c2-7 6-9 11-8-3 5-6 7-11 8ZM14 18c-6-4-7-8-5-12 5 4 7 7 5 12Z" fill="#3E6778"/></svg>;
  return <svg viewBox="0 0 44 32" aria-hidden="true"><path d="M4 16c5-11 12-14 19-14 8 0 15 5 18 14-4 10-12 14-20 14C13 30 7 25 4 16Z" fill={color}/><path d="M20 3c2 5 2 20 0 26M28 5c-2 7-3 14-2 21M12 8c4 5 5 12 5 18" fill="none" stroke="#FFF8EE" strokeWidth="1.7" strokeLinecap="round" opacity=".8"/></svg>;
}

export function CelebrationOverlay({
  celebration,
  onDismiss,
}: {
  celebration: CelebrationPresentation;
  onDismiss: () => void;
}) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const particleCount = celebration.scale === 'big' ? 54 : celebration.scale === 'medium' ? 28 : 14;
  const particles = useMemo(() => Array.from({ length: particleCount }, (_, index) => ({
    left: `${(index * 37 + 7) % 100}%`,
    delay: `${(index % 11) * 0.13}s`,
    duration: `${2.1 + ((index * 13) % 19) / 10}s`,
    rotate: `${(index * 53) % 310}deg`,
    drift: `${((index * 29) % 160) - 80}px`,
    color: palette[index % palette.length],
    food: index % 13 === 0 ? (['cherry', 'carrot', 'lemon'] as const)[Math.floor(index / 13) % 3] : null,
  })), [particleCount]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(query.matches);
    update();
    query.addEventListener?.('change', update);
    if (!query.matches && 'vibrate' in navigator) {
      navigator.vibrate(celebration.scale === 'big' ? [35, 40, 35] : celebration.scale === 'medium' ? [22, 30, 22] : 14);
    }
    return () => query.removeEventListener?.('change', update);
  }, [celebration.key, celebration.scale]);

  // Small and medium moments clear themselves; big ones wait for a tap.
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    if (celebration.scale === 'big') return;
    const timer = window.setTimeout(() => dismissRef.current(), celebration.scale === 'medium' ? 4200 : 2800);
    return () => window.clearTimeout(timer);
  }, [celebration.key, celebration.scale]);

  return <div className={`celebration-overlay ${celebration.scale === 'big' ? '' : 'compact'}`} data-testid="overlay-celebration">
    {!reduceMotion && <div className="celebration-particles" aria-hidden="true">
      {particles.map((particle, index) => <span
        key={`${celebration.key}-${index}`}
        className={`celebration-particle ${particle.food ? 'food' : ''}`}
        style={{
          left: particle.left,
          top: `${-5 - (index % 15) * 6}%`,
          animationDelay: particle.delay,
          animationDuration: particle.duration,
          ['--particle-color' as string]: particle.color,
          ['--particle-rotate' as string]: particle.rotate,
          ['--particle-drift' as string]: particle.drift,
        } as CSSProperties}
      >
        {particle.food ? <FoodShape kind={particle.food} color={particle.color}/> : <span className="confetti-piece"/>}
      </span>)}
    </div>}
    <button
      type="button"
      className={`celebration-message ${celebration.scale === 'big' ? 'big' : ''} ${reduceMotion ? 'reduced' : ''}`}
      onClick={onDismiss}
      aria-label={`Dismiss celebration: ${celebration.message}`}
      data-testid="button-dismiss-celebration"
    >
      <span className="celebration-spark"><Sparkles size={19} aria-hidden="true"/></span>
      <span>{celebration.message}</span>
      {celebration.scale === 'big' && <span className="celebration-tap">Tap to keep going</span>}
    </button>
  </div>;
}

export default CelebrationOverlay;
