/**
 * ═══════════════════════════════════════════════════════════════════
 * 🌫️ PERLIN WEATHER OVERLAY — Atmospheric interference simulation
 * Slow-moving noise cloud over the map for ambient depth.
 * Pure CSS with SVG feTurbulence — zero JS overhead.
 * ═══════════════════════════════════════════════════════════════════
 */
import { memo } from 'react';

const PerlinWeatherOverlay = memo(function PerlinWeatherOverlay() {
  return (
    <div
      className="absolute inset-0 pointer-events-none"
      style={{ zIndex: 398, mixBlendMode: 'overlay' }}
    >
      <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, opacity: 0.04 }}>
        <defs>
          <filter id="perlinCloud" x="-30%" y="-30%" width="160%" height="160%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.012"
              numOctaves="3"
              seed="42"
              stitchTiles="stitch"
              result="noise"
            >
              <animate
                attributeName="seed"
                from="0"
                to="100"
                dur="120s"
                repeatCount="indefinite"
              />
            </feTurbulence>
            <feColorMatrix
              type="saturate"
              values="0"
              in="noise"
              result="mono"
            />
            <feGaussianBlur stdDeviation="8" in="mono" />
          </filter>
        </defs>
        <rect width="100%" height="100%" filter="url(#perlinCloud)" fill="white" />
      </svg>
    </div>
  );
});

export default PerlinWeatherOverlay;
