import React, { useEffect, useRef, useCallback } from 'react';

const MAX_RANGE_CM = 200;
const SWEEP_HALF_DEG = 60;

export default function CanvasRadar({ radarAngle = 90, obstacleDist = 999 }) {
  const canvasRef = useRef(null);
  const trailCanvasRef = useRef(null);
  const rafRef = useRef(null);
  const sweepAngleRef = useRef(0);
  const pointsRef = useRef([]);

  const addPoint = useCallback((angle, dist) => {
    if (dist < 3 || dist > MAX_RANGE_CM) return;
    const now = Date.now();
    const rad = (angle * Math.PI) / 180;
    const ratio = Math.min(dist / MAX_RANGE_CM, 1.0);
    pointsRef.current = pointsRef.current.filter(p => now - p.t < 8000);
    pointsRef.current.push({ rad, ratio, dist, t: now, age: 0 });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const trailCanvas = trailCanvasRef.current;
    if (!canvas || !trailCanvas) return;

    const ctx = canvas.getContext('2d');
    const tCtx = trailCanvas.getContext('2d');
    let frameCount = 0;

    const render = () => {
      frameCount++;

      const W = canvas.width;
      const H = canvas.height;
      const cx = W / 2;
      const cy = H;
      const radius = Math.min(W, H * 1.8) / 2 - 8;

      // ── Trail fade (every 3 frames for perf) ──
      if (frameCount % 3 === 0) {
        tCtx.fillStyle = 'rgba(3, 3, 5, 0.08)';
        tCtx.fillRect(0, 0, trailCanvas.width, trailCanvas.height);
      }

      // ── Clear main canvas ──
      ctx.clearRect(0, 0, W, H);

      // ── Background glow ──
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      grad.addColorStop(0, 'rgba(0, 255, 65, 0.04)');
      grad.addColorStop(1, 'rgba(3, 3, 5, 0.98)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, Math.PI, 2 * Math.PI);
      ctx.fill();

      // ── Range rings ──
      ctx.strokeStyle = 'rgba(0, 255, 65, 0.12)';
      ctx.lineWidth = 0.5;
      [0.33, 0.66, 1.0].forEach((r) => {
        ctx.beginPath();
        ctx.arc(cx, cy, radius * r, Math.PI, 2 * Math.PI);
        ctx.stroke();
      });

      // ── Radial lines ──
      [-60, -30, 0, 30, 60].forEach((deg) => {
        const rad = ((180 + deg) * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + radius * Math.cos(rad), cy - radius * Math.sin(rad));
        ctx.stroke();
      });

      // ── Forward boundary arcs ──
      ctx.strokeStyle = 'rgba(0, 255, 65, 0.06)';
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, Math.PI + (Math.PI / 3), 2 * Math.PI - (Math.PI / 3));
      ctx.stroke();
      ctx.setLineDash([]);

      // ── Sweep line ──
      const sweepRad = ((180 + sweepAngleRef.current) * Math.PI) / 180;
      const sweepGrad = ctx.createLinearGradient(
        cx, cy,
        cx + radius * Math.cos(sweepRad), cy - radius * Math.sin(sweepRad)
      );
      sweepGrad.addColorStop(0, 'rgba(0, 255, 65, 0.8)');
      sweepGrad.addColorStop(1, 'rgba(0, 255, 65, 0.0)');

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + radius * Math.cos(sweepRad), cy - radius * Math.sin(sweepRad));
      ctx.strokeStyle = sweepGrad;
      ctx.lineWidth = 1.5;
      ctx.shadowColor = '#00FF41';
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // ── Sweep afterglow wedge ──
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, sweepRad - 0.25, sweepRad);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0, 255, 65, 0.025)';
      ctx.fill();

      // ── Blit trail canvas ──
      ctx.drawImage(trailCanvas, 0, 0);

      // ── Draw points ──
      const now = Date.now();
      pointsRef.current.forEach((p) => {
        const age = now - p.t;
        p.age = age;
        const alpha = Math.max(0, 1 - age / 8000);
        const x = cx + Math.sin(p.rad) * p.ratio * radius;
        const y = cy - Math.cos(p.rad) * p.ratio * radius;

        const isThreat = p.dist < 40;
        const isWarn = p.dist < 100;
        const color = isThreat ? '#FF2A2A' : isWarn ? '#FFB800' : '#00FF41';
        const size = isThreat ? 5 : isWarn ? 4 : 3;

        // Trail dot on trail canvas
        tCtx.beginPath();
        tCtx.arc(x, y, size * 0.6, 0, Math.PI * 2);
        tCtx.fillStyle = `rgba(${isThreat ? '255,42,42' : isWarn ? '255,184,0' : '0,255,65'},${alpha * 0.3})`;
        tCtx.fill();

        // Main dot on main canvas
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha;
        ctx.shadowColor = color;
        ctx.shadowBlur = isThreat ? 12 : 6;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      });

      // ── Center dot ──
      const isThreat = obstacleDist < 40;
      const centerColor = isThreat ? '#FF2A2A' : '#00FF41';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = centerColor;
      ctx.shadowColor = centerColor;
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;

      // ── Range labels ──
      ctx.fillStyle = 'rgba(0, 255, 65, 0.25)';
      ctx.font = '7px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('2m', cx, cy - radius * 0.33 + 3);
      ctx.fillText('1m', cx, cy - radius * 0.66 + 3);
      ctx.fillText('0m', cx, cy - radius + 3);

      // ── Distance readout ──
      const displayDist = obstacleDist < MAX_RANGE_CM ? `${Math.round(obstacleDist)}cm` : 'CLR';
      const distColor = isThreat ? '#FF2A2A' : obstacleDist < 100 ? '#FFB800' : 'rgba(0,255,65,0.6)';
      ctx.fillStyle = distColor;
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.shadowColor = distColor;
      ctx.shadowBlur = isThreat ? 8 : 4;
      ctx.fillText(displayDist, cx, cy - radius - 8);
      ctx.shadowBlur = 0;

      // ── Angle readout ──
      ctx.fillStyle = 'rgba(0, 255, 65, 0.3)';
      ctx.font = '7px JetBrains Mono, monospace';
      ctx.fillText(`${Math.round(radarAngle)}°`, cx, cy - 12);

      // ─── Blit combined to main canvas ───
      // (already drawn above)

      rafRef.current = requestAnimationFrame(render);
    };

    rafRef.current = requestAnimationFrame(render);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [obstacleDist, radarAngle]);

  // ── Animate sweep and record points ──
  useEffect(() => {
    let raf = null;
    let lastObstacleDist = 999;
    let lastAngle = 90;

    const tick = () => {
      sweepAngleRef.current = (sweepAngleRef.current + 2) % 360;

      if (obstacleDist !== lastObstacleDist || radarAngle !== lastAngle) {
        addPoint(radarAngle, obstacleDist);
        lastObstacleDist = obstacleDist;
        lastAngle = radarAngle;
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [obstacleDist, radarAngle, addPoint]);

  return (
    <div className="relative w-full h-full">
      {/* CRT scanline overlay */}
      <div
        className="absolute inset-0 pointer-events-none z-10 rounded-full"
        style={{
          background: 'linear-gradient(transparent 50%, rgba(0,0,0,0.15) 50%)',
          backgroundSize: '100% 4px',
          opacity: 0.25,
        }}
      />

      {/* Canvas: trail first (behind), main on top */}
      <canvas
        ref={trailCanvasRef}
        width={300}
        height={250}
        className="absolute inset-0 w-full h-full"
        style={{ borderRadius: '50%' }}
      />
      <canvas
        ref={canvasRef}
        width={300}
        height={250}
        className="relative w-full h-full"
        style={{ borderRadius: '50%' }}
      />

      {/* Status label */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5">
        <div
          className="w-1.5 h-1.5 rounded-full"
          style={{
            background: '#00FF41',
            boxShadow: '0 0 6px #00FF41',
            animation: 'radar-blink 1.4s ease-in-out infinite',
          }}
        />
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '7px',
            letterSpacing: '0.2em',
            color: 'rgba(0,255,65,0.5)',
            textTransform: 'uppercase',
          }}
        >
          SONAR ACTIVE
        </span>
      </div>

      {/* Threat badge */}
      {obstacleDist < 40 && (
        <div
          className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20"
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '7px',
            fontWeight: 700,
            letterSpacing: '0.25em',
            color: '#FF2A2A',
            textShadow: '0 0 8px rgba(255,42,42,0.8)',
            animation: 'threat-flash 0.6s ease-in-out infinite',
          }}
        >
          ⚠ THREAT
        </div>
      )}

      <style>{`
        @keyframes radar-blink {
          0%, 100% { opacity: 1; box-shadow: 0 0 6px #00FF41; }
          50% { opacity: 0.4; box-shadow: 0 0 3px #00FF41; }
        }
        @keyframes threat-flash {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
      `}</style>
    </div>
  );
}
