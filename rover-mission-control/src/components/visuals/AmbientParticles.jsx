import { useMemo } from 'react';

/**
 * AmbientParticles — Floating micro-particles that drift upward across the entire viewport.
 * Each particle has randomized timing, drift, and opacity via CSS custom properties.
 * Pure CSS animation — zero re-renders.
 */
const PARTICLE_COUNT = 35;

export default function AmbientParticles() {
  const particles = useMemo(() => {
    const seed = 42;
    const rng = (i) => {
      const x = Math.sin(seed + i * 127.1) * 43758.5453;
      return x - Math.floor(x);
    };

    return Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
      id: i,
      left: `${rng(i) * 100}%`,
      duration: `${12 + rng(i + 50) * 20}s`,
      delay: `${rng(i + 100) * -20}s`,
      driftX: `${(rng(i + 150) - 0.5) * 60}px`,
      maxOpacity: 0.08 + rng(i + 200) * 0.18,
      size: 1 + rng(i + 250) * 2,
    }));
  }, []);

  return (
    <div className="fixed inset-0 pointer-events-none z-[1]" aria-hidden="true">
      {particles.map((p) => (
        <div
          key={p.id}
          className="ambient-particle"
          style={{
            left: p.left,
            width: `${p.size}px`,
            height: `${p.size}px`,
            '--duration': p.duration,
            '--delay': p.delay,
            '--drift-x': p.driftX,
            '--max-opacity': p.maxOpacity,
          }}
        />
      ))}
    </div>
  );
}
