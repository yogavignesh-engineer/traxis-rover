/**
 * ═══════════════════════════════════════════════════════════════════
 * 🧲 MAGNETIC CURSOR — Phase 4: Targeting Reticle with Corner Brackets
 * ═══════════════════════════════════════════════════════════════════
 * When the mouse nears interactive elements, the cursor physically snaps
 * and wraps around the element with rotating corner targeting brackets.
 * Creates a "weapons lock-on" feel for the military HUD aesthetic.
 */

import { useState, useEffect, useRef } from 'react';

export default function MagneticCursor() {
  const cursorRef = useRef(null);
  const ringRef = useRef(null);
  const [isSnapped, setIsSnapped] = useState(false);
  const [isClicking, setIsClicking] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [snapSize, setSnapSize] = useState({ w: 40, h: 40 });
  const posRef = useRef({ x: 0, y: 0 });
  const targetRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef(null);
  const isSnappedRef = useRef(false);
  const snapSizeRef = useRef({ w: 40, h: 40 });
  const cleanupRef = useRef(null);

  const SNAP_DISTANCE = 70; // px — slightly larger for better feel

  useEffect(() => {
    isSnappedRef.current = isSnapped;
  }, [isSnapped]);

  useEffect(() => {
    // Detect touch devices — hide custom cursor on touch
    if ('ontouchstart' in window) return;

    let disposed = false;
    let cachedTargets = [];
    let cacheInterval = null;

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
        const lerp = isSnappedRef.current ? 0.12 : 0.2;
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

      // Cache querySelectorAll — refresh every 4s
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
        let newSize = { w: 40, h: 40 };

        for (let i = 0; i < elems.length; i++) {
          const rect = elems[i].getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dx = tx - cx;
          const dy = ty - cy;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < SNAP_DISTANCE) {
            const pull = 1 - (dist / SNAP_DISTANCE);
            tx = tx - dx * pull * 0.6;
            ty = ty - dy * pull * 0.6;
            snapped = true;
            // Dynamic sizing: reticle wraps around the target element
            newSize = { w: Math.max(rect.width + 16, 40), h: Math.max(rect.height + 16, 40) };
            break;
          }
        }

        if (snapped !== isSnappedRef.current) setIsSnapped(snapped);
        if (snapped) {
          snapSizeRef.current = newSize;
          setSnapSize(newSize);
        }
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
        className="fixed top-0 left-0 pointer-events-none z-[99999] -translate-x-1/2 -translate-y-1/2"
        style={{ willChange: 'transform' }}
      >
        {/* Inner dot */}
        <div
          className="rounded-full transition-all duration-150"
          style={{
            width: isClicking ? '4px' : '6px',
            height: isClicking ? '4px' : '6px',
            background: isSnapped ? '#ccff00' : '#ffffff',
            boxShadow: isSnapped
              ? '0 0 20px #ccff00, 0 0 40px rgba(204,255,0,0.5)'
              : '0 0 8px rgba(255,255,255,0.6)',
            transform: `translate(-50%, -50%) scale(${isClicking ? 0.6 : 1})`
          }}
        />
      </div>

      {/* Outer targeting reticle */}
      <div
        ref={ringRef}
        className="fixed top-0 left-0 pointer-events-none z-[99998] -translate-x-1/2 -translate-y-1/2"
        style={{ willChange: 'transform' }}
      >
        {/* Dynamic ring that wraps around target element */}
        <div
          className="rounded-sm border transition-all duration-300"
          style={{
            width: isSnapped ? `${snapSize.w}px` : '24px',
            height: isSnapped ? `${snapSize.h}px` : '24px',
            borderColor: isSnapped ? 'rgba(204,255,0,0.5)' : 'rgba(255,255,255,0.12)',
            borderWidth: isSnapped ? '1px' : '1px',
            borderRadius: isSnapped ? '4px' : '50%',
            transform: `translate(-50%, -50%) scale(${isClicking ? 0.9 : 1})`,
            boxShadow: isSnapped ? '0 0 25px rgba(204,255,0,0.15)' : 'none',
          }}
        />

        {/* ═══ PHASE 4: TARGETING BRACKETS — 4 rotating corner brackets ═══ */}
        {isSnapped && (
          <div
            className="absolute"
            style={{
              width: `${snapSize.w + 8}px`,
              height: `${snapSize.h + 8}px`,
              transform: 'translate(-50%, -50%)',
              animation: 'reticle-spin 8s linear infinite',
            }}
          >
            {/* Top-Left bracket */}
            <div className="absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 border-[#ccff00]/60" />
            {/* Top-Right bracket */}
            <div className="absolute top-0 right-0 w-2 h-2 border-t-2 border-r-2 border-[#ccff00]/60" />
            {/* Bottom-Left bracket */}
            <div className="absolute bottom-0 left-0 w-2 h-2 border-b-2 border-l-2 border-[#ccff00]/60" />
            {/* Bottom-Right bracket */}
            <div className="absolute bottom-0 right-0 w-2 h-2 border-b-2 border-r-2 border-[#ccff00]/60" />
          </div>
        )}

        {/* Crosshair lines on snap */}
        {isSnapped && (
          <>
            <div className="absolute w-3 h-px bg-[#ccff00]/30" style={{ top: '50%', left: `-${snapSize.w / 2 + 14}px`, transform: 'translateY(-50%)' }} />
            <div className="absolute w-3 h-px bg-[#ccff00]/30" style={{ top: '50%', right: `-${snapSize.w / 2 + 14}px`, transform: 'translateY(-50%)' }} />
            <div className="absolute h-3 w-px bg-[#ccff00]/30" style={{ left: '50%', top: `-${snapSize.h / 2 + 14}px`, transform: 'translateX(-50%)' }} />
            <div className="absolute h-3 w-px bg-[#ccff00]/30" style={{ left: '50%', bottom: `-${snapSize.h / 2 + 14}px`, transform: 'translateX(-50%)' }} />
          </>
        )}
      </div>
    </>
  );
}
