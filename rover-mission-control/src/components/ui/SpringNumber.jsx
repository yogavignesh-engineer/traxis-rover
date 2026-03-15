/**
 * ═══════════════════════════════════════════════════════════════════
 * 🔢 SPRING NUMBER — Framer Motion Physics-Based Telemetry Counter
 * ═══════════════════════════════════════════════════════════════════
 * Numbers physically tick and bounce into place like a mechanical odometer.
 * Uses spring physics so values don't just jump — they overshoot and settle.
 */

import { useSpring, useTransform, motion } from 'framer-motion';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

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

  useEffect(() => {
    springValue.set(value);

    // Determine trend for kinetic effect
    if (enableKinetic && value !== prevValue.current) {
      setTrend(value > prevValue.current ? 'up' : 'down');
      clearTimeout(trendTimeout.current);
      trendTimeout.current = setTimeout(() => setTrend(null), 600);
    }
    prevValue.current = value;

    return () => clearTimeout(trendTimeout.current);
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
      <motion.span>{display}</motion.span>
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

  useEffect(() => {
    springValue.set(value);

    // Flash effect on big changes
    if (Math.abs(value - prevValue.current) > 5) {
      flashRef.current = true;
      setFlash(true);
      const t = setTimeout(() => { flashRef.current = false; setFlash(false); }, 400);
      prevValue.current = value;
      return () => clearTimeout(t);
    }
    prevValue.current = value;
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
      <motion.span>{display}</motion.span>
      {suffix && <span className="text-[0.6em] opacity-50 ml-1">{suffix}</span>}
    </motion.span>
  );
}
