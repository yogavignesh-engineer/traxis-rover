/**
 * ═══════════════════════════════════════════════════════════════════
 * 💓 HEARTBEAT WAVEFORM — SVG animated life-sign for Health/Thermal
 * Pulse rate scales with system health percentage.
 * ═══════════════════════════════════════════════════════════════════
 */
import { memo, useMemo } from 'react';

const HeartbeatWaveform = memo(function HeartbeatWaveform({
  health = 100,
  color = 'var(--tx-cyan)',
  width = 120,
  height = 32,
}) {
  // Pulse speed scales inversely with health (low health = fast, panicked pulse)
  const duration = useMemo(() => {
    if (health > 80) return 2.0;
    if (health > 50) return 1.4;
    if (health > 25) return 0.8;
    return 0.5;
  }, [health]);

  const dangerColor = health < 30 ? 'var(--tx-crimson)' : color;

  // ECG waveform path — classic PQRST complex
  const path = 'M0,16 L15,16 L18,16 L20,12 L22,20 L24,4 L26,28 L28,14 L30,16 L45,16 L48,16 L50,12 L52,20 L54,4 L56,28 L58,14 L60,16 L75,16 L78,16 L80,12 L82,20 L84,4 L86,28 L88,14 L90,16 L105,16 L108,16 L110,12 L112,20 L114,4 L116,28 L118,14 L120,16';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      style={{ overflow: 'visible' }}
    >
      {/* Glow layer */}
      <path
        d={path}
        stroke={dangerColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.3"
        filter="url(#heartGlow)"
      />
      {/* Main line */}
      <path
        d={path}
        stroke={dangerColor}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.8"
        strokeDasharray="120"
        strokeDashoffset="120"
      >
        <animate
          attributeName="stroke-dashoffset"
          from="120"
          to="-120"
          dur={`${duration}s`}
          repeatCount="indefinite"
        />
      </path>
      {/* Scanning dot */}
      <circle r="2" fill={dangerColor} opacity="0.9">
        <animateMotion
          path={path}
          dur={`${duration}s`}
          repeatCount="indefinite"
        />
      </circle>
      <defs>
        <filter id="heartGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
    </svg>
  );
});

export default HeartbeatWaveform;
