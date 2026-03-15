/**
 * ═══════════════════════════════════════════════════════════════════
 * 🧲 MAGNETIC CURSOR — Intelligent Snapping with Concentric Rings
 * ═══════════════════════════════════════════════════════════════════
 * When the mouse nears interactive elements (rover, waypoints, buttons),
 * it creates a concentric circle "lock-on" animation.
 * Gives the interface a "military targeting" intelligence feel.
 */

import { useState, useEffect, useRef } from 'react';

export default function MagneticCursor() {
  const cursorRef = useRef(null);
  const ringRef = useRef(null);
  const [isSnapped, setIsSnapped] = useState(false);
  const [isClicking, setIsClicking] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const posRef = useRef({ x: 0, y: 0 });
  const targetRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef(null);
  const isSnappedRef = useRef(false);
  const cleanupRef = useRef(null);

  const SNAP_DISTANCE = 60; // px

  useEffect(() => {
    isSnappedRef.current = isSnapped;
  }, [isSnapped]);

  useEffect(() => {
    // Detect touch devices — hide custom cursor on touch
    if ('ontouchstart' in window) return;

    let disposed = false;
    let cachedTargets = [];
    let cacheInterval = null;

    // ⚡ PERF: Defer entire cursor setup to idle time — prevents 455ms long task on startup
    const idleCallback = typeof requestIdleCallback === 'function'
      ? requestIdleCallback
      : (cb) => setTimeout(cb, 100);
    const cancelIdle = typeof cancelIdleCallback === 'function'
      ? cancelIdleCallback
      : clearTimeout;

    const idleId = idleCallback(() => {
      if (disposed) return;

      setIsVisible(true);

      const animateLoop = () => {
        if (disposed) return;
        const lerp = isSnappedRef.current ? 0.15 : 0.2;
        posRef.current.x += (targetRef.current.x - posRef.current.x) * lerp;
        posRef.current.y += (targetRef.current.y - posRef.current.y) * lerp;

        if (cursorRef.current) {
          cursorRef.current.style.transform = `translate(${posRef.current.x}px, ${posRef.current.y}px)`;
        }
        if (ringRef.current) {
          ringRef.current.style.transform = `translate(${posRef.current.x}px, ${posRef.current.y}px)`;
        }

        rafRef.current = requestAnimationFrame(animateLoop);
      };

      // Cache querySelectorAll — refresh every 4s (idle-friendly)
      const refreshTargets = () => {
        cachedTargets = Array.from(document.querySelectorAll('.magnetic-target, [data-magnetic]'));
      };
      refreshTargets();
      cacheInterval = setInterval(refreshTargets, 4000);

      const handleMouseMove = (e) => {
        let tx = e.clientX;
        let ty = e.clientY;

        const elems = cachedTargets;
        let snapped = false;

        for (let i = 0; i < elems.length; i++) {
          const rect = elems[i].getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dx = tx - cx;
          const dy = ty - cy;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < SNAP_DISTANCE) {
            const pull = 1 - (dist / SNAP_DISTANCE);
            tx = tx - dx * pull * 0.5;
            ty = ty - dy * pull * 0.5;
            snapped = true;
            break;
          }
        }

        if (snapped !== isSnappedRef.current) setIsSnapped(snapped);
        targetRef.current = { x: tx, y: ty };
      };

      const handleMouseDown = () => setIsClicking(true);
      const handleMouseUp = () => setIsClicking(false);
      const handleMouseLeave = () => setIsVisible(false);
      const handleMouseEnter = () => setIsVisible(true);

      document.addEventListener('mousemove', handleMouseMove, { passive: true });
      document.addEventListener('mousedown', handleMouseDown);
      document.addEventListener('mouseup', handleMouseUp);
      document.addEventListener('mouseleave', handleMouseLeave);
      document.addEventListener('mouseenter', handleMouseEnter);

      rafRef.current = requestAnimationFrame(animateLoop);
      document.body.style.cursor = 'none';

      // Store cleanup references on the ref so the outer cleanup can use them
      cleanupRef.current = () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mousedown', handleMouseDown);
        document.removeEventListener('mouseup', handleMouseUp);
        document.removeEventListener('mouseleave', handleMouseLeave);
        document.removeEventListener('mouseenter', handleMouseEnter);
        cancelAnimationFrame(rafRef.current);
        clearInterval(cacheInterval);
        document.body.style.cursor = '';
      };
    });

    return () => {
      disposed = true;
      cancelIdle(idleId);
      if (cleanupRef.current) cleanupRef.current();
    };
  }, []);

  if (!isVisible) return null;

  return (
    <>
      {/* Main crosshair dot */}
      <div
        ref={cursorRef}
        className="fixed top-0 left-0 pointer-events-none z-99999 -translate-x-1/2 -translate-y-1/2"
        style={{ willChange: 'transform' }}
      >
        {/* Inner dot */}
        <div
          className="rounded-full transition-all duration-150"
          style={{
            width: isClicking ? '6px' : '8px',
            height: isClicking ? '6px' : '8px',
            background: isSnapped ? '#ccff00' : '#ffffff',
            boxShadow: isSnapped
              ? '0 0 15px #ccff00, 0 0 30px rgba(204,255,0,0.4)'
              : '0 0 6px rgba(255,255,255,0.5)',
            transform: `translate(-50%, -50%) scale(${isClicking ? 0.7 : 1})`
          }}
        />
      </div>

      {/* Outer concentric ring */}
      <div
        ref={ringRef}
        className="fixed top-0 left-0 pointer-events-none z-99998 -translate-x-1/2 -translate-y-1/2"
        style={{ willChange: 'transform' }}
      >
        <div
          className="rounded-full border transition-all duration-300"
          style={{
            width: isSnapped ? '40px' : '24px',
            height: isSnapped ? '40px' : '24px',
            borderColor: isSnapped ? 'rgba(204,255,0,0.6)' : 'rgba(255,255,255,0.15)',
            borderWidth: isSnapped ? '1.5px' : '1px',
            transform: `translate(-50%, -50%) scale(${isClicking ? 0.8 : 1})`,
            boxShadow: isSnapped ? '0 0 20px rgba(204,255,0,0.2)' : 'none',
            animation: isSnapped ? 'magneticRing 1.5s ease-in-out infinite' : 'none'
          }}
        />

        {/* Second ring — only on snap */}
        {isSnapped && (
          <div
            className="absolute rounded-full border border-[#ccff00]/30"
            style={{
              width: '56px',
              height: '56px',
              transform: 'translate(-50%, -50%)',
              animation: 'magneticRing 2s ease-in-out infinite reverse'
            }}
          />
        )}

        {/* Crosshair lines on snap */}
        {isSnapped && (
          <>
            <div className="absolute w-3 h-px bg-[#ccff00]/40" style={{ top: '50%', left: '-18px', transform: 'translateY(-50%)' }} />
            <div className="absolute w-3 h-px bg-[#ccff00]/40" style={{ top: '50%', right: '-18px', transform: 'translateY(-50%)' }} />
            <div className="absolute h-3 w-px bg-[#ccff00]/40" style={{ left: '50%', top: '-18px', transform: 'translateX(-50%)' }} />
            <div className="absolute h-3 w-px bg-[#ccff00]/40" style={{ left: '50%', bottom: '-18px', transform: 'translateX(-50%)' }} />
          </>
        )}
      </div>
    </>
  );
}
