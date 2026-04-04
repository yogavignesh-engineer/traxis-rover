/**
 * ═══════════════════════════════════════════════════════════════════
 * 📊 CIRCULAR GAUGE — Premium SVG progress ring with gradient fill
 * Replaces raw numbers ("999cm") with visual gauges.
 * ═══════════════════════════════════════════════════════════════════
 */
import { memo, useMemo } from 'react';
import SpringNumber from './SpringNumber';

const CircularGauge = memo(function CircularGauge({
  value = 0,
  max = 200,
  label = '',
  unit = '',
  size = 80,
  strokeWidth = 5,
  colorStart = 'var(--tx-cyan)',
  colorEnd = 'var(--tx-cobalt)',
  dangerThreshold = 0.25,
  invertDanger = false, // true = low values are dangerous (e.g., battery)
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const normalizedValue = Math.min(Math.max(value / max, 0), 1);
  const offset = circumference - normalizedValue * circumference;

  const isDanger = invertDanger
    ? normalizedValue < dangerThreshold
    : normalizedValue > (1 - dangerThreshold);

  const gradientId = useMemo(
    () => `gauge-grad-${label.replace(/\s/g, '')}-${Math.random().toString(36).slice(2, 6)}`,
    [label]
  );

  return (
    <div
      className="relative flex items-center justify-center group hover-spark"
      style={{ width: size, height: size }}
    >
      {/* Ambient glow */}
      <div
        className="absolute inset-0 rounded-full opacity-20 blur-xl transition-opacity duration-500 group-hover:opacity-40"
        style={{
          background: isDanger
            ? 'radial-gradient(circle, rgba(255,42,74,0.3) 0%, transparent 70%)'
            : 'radial-gradient(circle, rgba(0,242,255,0.2) 0%, transparent 70%)',
        }}
      />

      <svg
        className="absolute inset-0 -rotate-90"
        width={size}
        height={size}
      >
        {/* Background ring */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={strokeWidth}
        />
        {/* Progress ring */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={isDanger ? 'var(--tx-crimson)' : `url(#${gradientId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{
            transition: 'stroke-dashoffset 0.8s cubic-bezier(0.34, 1.56, 0.64, 1)',
            filter: isDanger
              ? 'drop-shadow(0 0 8px rgba(255,42,74,0.6))'
              : 'drop-shadow(0 0 8px rgba(0,242,255,0.4))',
          }}
        />
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={colorStart} />
            <stop offset="100%" stopColor={colorEnd} />
          </linearGradient>
        </defs>
      </svg>

      {/* Center content */}
      <div className="absolute inset-0 flex flex-col items-center justify-center z-10">
        <span
          className="font-mono font-bold text-white phosphor-text"
          style={{
            fontSize: size > 60 ? '16px' : '12px',
            color: isDanger ? 'var(--tx-crimson)' : 'var(--tx-text-primary)',
          }}
        >
          <SpringNumber value={value} decimals={0} enableKinetic />
        </span>
        {unit && (
          <span className="microcopy" style={{ fontSize: '7px', color: isDanger ? 'var(--tx-crimson)' : 'var(--tx-cyan)' }}>
            {unit}
          </span>
        )}
      </div>

      {/* Danger pulse ring */}
      {isDanger && (
        <div
          className="absolute inset-0 rounded-full border border-[var(--tx-crimson)]/30 animate-ping"
          style={{ animationDuration: '1.5s' }}
        />
      )}

      {/* Label below */}
      {label && (
        <span
          className="absolute -bottom-4 left-1/2 -translate-x-1/2 microcopy whitespace-nowrap"
          style={{ fontSize: '7px' }}
        >
          {label}
        </span>
      )}
    </div>
  );
});

export default CircularGauge;
