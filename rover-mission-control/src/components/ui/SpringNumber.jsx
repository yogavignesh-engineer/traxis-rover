/**
 * ═══════════════════════════════════════════════════════════════════
 * 🔢 SPRING NUMBER — Framer Motion Physics-Based Telemetry Counter
 * ═══════════════════════════════════════════════════════════════════
 * Numbers physically tick and bounce into place like a mechanical odometer.
 * Uses spring physics so values don't just jump — they overshoot and settle.
 */

import { useSpring, useTransform, motion, AnimatePresence } from 'framer-motion';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

// ─── DATA DECRYPTION UTILITY ───
const chars = '0123456789X%<>[]{}|';
function generateScramble(length) {
  return Array.from({ length }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

// Simple external store for trend to avoid setState in effects
function useTrend() {
  const trendRef = useRef(null);
  const listenersRef = useRef(new Set());
  const subscribe = (cb) => { listenersRef.current.add(cb); return () => listenersRef.current.delete(cb); };
  const getSnapshot = () => trendRef.current;
  const setTrend = (v) => { trendRef.current = v; listenersRef.current.forEach(cb => cb()); };
  const trend = useSyncExternalStore(subscribe, getSnapshot);
  return [trend, setTrend];
}

/**
 * SpringNumber — A single animated number with spring physics
 * @param {number} value — The target value
 * @param {number} decimals — Decimal places (default 1)
 * @param {string} className — Extra CSS classes
 * @param {string} suffix — Text after number (e.g. "%" or "m/s")
 * @param {boolean} enableKinetic — Whether to show grow/shrink effect
 */
export default function SpringNumber({
  value = 0,
  decimals = 1,
  className = '',
  suffix = '',
  enableKinetic = true,
  springConfig = { stiffness: 120, damping: 18, mass: 0.8 }
}) {
  const springValue = useSpring(value, springConfig);
  const display = useTransform(springValue, (v) => v.toFixed(decimals));
  const [trend, setTrend] = useTrend();
  const prevValue = useRef(value);
  const trendTimeout = useRef(null);

  const [isGlitching, setIsGlitching] = useState(false);

  useEffect(() => {
    springValue.set(value);

    // Glitch effect on update
    if (value !== prevValue.current) {
        setIsGlitching(true);
        const t = setTimeout(() => setIsGlitching(false), 200);
        
        // Determine trend for kinetic effect
        if (enableKinetic) {
            setTrend(value > prevValue.current ? 'up' : 'down');
            clearTimeout(trendTimeout.current);
            trendTimeout.current = setTimeout(() => setTrend(null), 600);
        }
        prevValue.current = value;
        return () => { clearTimeout(t); clearTimeout(trendTimeout.current); };
    }
  }, [value, springValue, enableKinetic]);

  const kineticClass = trend === 'up'
    ? 'kinetic-number growing'
    : trend === 'down'
      ? 'kinetic-number shrinking'
      : 'kinetic-number';

  return (
    <motion.span
      className={`${kineticClass} tabular-nums font-mono inline-block ${className}`}
      layout
    >
      <AnimatePresence mode="wait">
        {isGlitching ? (
          <motion.span
            key="glitch"
            initial={{ opacity: 0.8, filter: 'blur(2px)' }}
            animate={{ opacity: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0 }}
            className="text-cyan-400"
          >
            {generateScramble(value.toFixed(decimals).length)}
          </motion.span>
        ) : (
          <motion.span
            key="value"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            {display}
          </motion.span>
        )}
      </AnimatePresence>
      {suffix && <span className="text-[0.7em] opacity-60 ml-0.5">{suffix}</span>}
    </motion.span>
  );
}

/**
 * SpringCounter — Large hero number with bounce-in animation
 * For big numbers like battery %, speed, heading
 */
export function SpringCounter({
  value = 0,
  decimals = 0,
  suffix = '',
  className = '',
  size = 'text-2xl'
}) {
  const springValue = useSpring(value, {
    stiffness: 100,
    damping: 15,
    mass: 1
  });
  const display = useTransform(springValue, (v) => v.toFixed(decimals));
  const prevValue = useRef(value);
  const flashRef = useRef(false);
  const [flash, setFlash] = useState(false);

  const [isGlitching, setIsGlitching] = useState(false);

  useEffect(() => {
    springValue.set(value);

    // Glitch effect on update
    if (value !== prevValue.current) {
        setIsGlitching(true);
        const t = setTimeout(() => setIsGlitching(false), 200);
        
        // Flash effect on big changes
        if (Math.abs(value - prevValue.current) > 5) {
            flashRef.current = true;
            setFlash(true);
        }
        prevValue.current = value;
        return () => { clearTimeout(t); if (flashRef.current) setFlash(false); };
    }
  }, [value, springValue]);

  return (
    <motion.span
      className={`${size} font-bold font-mono tabular-nums inline-block ${className}`}
      animate={{
        scale: flash ? [1, 1.12, 1] : 1,
        textShadow: flash
          ? ['0 0 0px transparent', '0 0 20px rgba(204,255,0,0.8)', '0 0 5px rgba(204,255,0,0.3)']
          : '0 0 5px rgba(204,255,0,0.2)'
      }}
      transition={{ duration: 0.4, type: 'spring', stiffness: 200 }}
    >
      <AnimatePresence mode="wait">
        {isGlitching ? (
          <motion.span
            key="glitch"
            initial={{ opacity: 0.8 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="text-white/40"
          >
            {generateScramble(value.toFixed(decimals).length)}
          </motion.span>
        ) : (
          <motion.span
            key="value"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            {display}
          </motion.span>
        )}
      </AnimatePresence>
      {suffix && <span className="text-[0.6em] opacity-50 ml-1">{suffix}</span>}
    </motion.span>
  );
}
