/**
 * ═══════════════════════════════════════════════════════════════════
 * 🚀 BOOT SEQUENCE 2026 — 4-Stage Cinematic Entrance
 * ═══════════════════════════════════════════════════════════════════
 * Stage 1: DARKNESS — Pulsing TRAXIS logo, biometric scan ring
 * Stage 2: THE GRID — 3D wireframe grid expansion from center
 * Stage 3: SYSTEM LOAD — Terminal diagnostic scroll + module fly-in
 * Stage 4: SATELLITE LOCK — Vertical cyan strike → green "LINK SECURE"
 * ═══════════════════════════════════════════════════════════════════
 */
import React, { useEffect, useRef, useCallback, useState } from 'react';
import gsap from 'gsap';
import { TextPlugin } from 'gsap/TextPlugin';
import soundEffects from '../../utils/soundEffects';

gsap.registerPlugin(TextPlugin);

const BOOT_LINES = [
  '> TRAXIS OS v10.0 — INITIALIZING...',
  '> INITIALIZING IMU............. [CALIBRATING]',
  '> ESTABLISHING SAT-LINK...... [SEARCHING]',
  '> CALIBRATING SONAR........... [ONLINE]',
  '> Neural Core.................. [ONLINE]',
  '> Kinematic Drives............ [ARMED]',
  '> GPS/IMU Fusion.............. [LOCKED]',
  '> WebSocket Uplink............ [ESTABLISHED]',
  '> Safety Systems.............. [ARMED]',
  '> All systems nominal. Ready for command.',
];

export default function BootSequence({ onComplete }) {
  const containerRef = useRef(null);
  const logoRef = useRef(null);
  const gridRef = useRef(null);
  const terminalRef = useRef(null);
  const satLineRef = useRef(null);
  const satLabelRef = useRef(null);
  const progressRef = useRef(null);
  const linesRef = useRef([]);
  const completedRef = useRef(false);
  const bioRingRef = useRef(null);
  const [stage, setStage] = useState(1);

  const handleComplete = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    try { soundEffects.ignitionDrop(); } catch { /* noop */ }
    onComplete?.();
  }, [onComplete]);

  useEffect(() => {
    if (!containerRef.current) return;

    const tl = gsap.timeline({ onComplete: handleComplete });

    // ═══ STAGE 1: DARKNESS — Logo pulse + Biometric ring ═══
    tl.set(logoRef.current, { opacity: 0, scale: 0.8 });
    tl.to(logoRef.current, {
      opacity: 1,
      scale: 1,
      duration: 0.8,
      ease: 'expo.out',
    }, 0.3);

    // Biometric scan ring rotation
    tl.to(bioRingRef.current, {
      rotation: 360,
      duration: 1.5,
      ease: 'power2.inOut',
      onStart: () => {
        gsap.to(bioRingRef.current, {
          opacity: 1,
          duration: 0.3,
        });
      },
    }, 0.5);

    // Logo glow intensify
    tl.to(logoRef.current, {
      textShadow: '0 0 40px rgba(0,242,255,0.8), 0 0 80px rgba(0,242,255,0.4), 0 0 120px rgba(45,91,255,0.2)',
      duration: 1.0,
      ease: 'power2.out',
    }, 0.8);

    // ═══ STAGE 2: THE GRID — Wireframe expansion ═══
    tl.call(() => setStage(2), [], 2.0);
    tl.set(gridRef.current, { scale: 0, opacity: 0 });
    tl.to(gridRef.current, {
      scale: 1,
      opacity: 1,
      duration: 1.2,
      ease: 'expo.out',
    }, 2.0);

    // Grid pulse
    tl.to(gridRef.current, {
      opacity: 0.15,
      duration: 0.4,
      yoyo: true,
      repeat: 2,
      ease: 'sine.inOut',
    }, 3.2);

    // ═══ STAGE 3: SYSTEM LOAD — Terminal scroll ═══
    tl.call(() => setStage(3), [], 3.5);

    // Reveal terminal panel
    tl.fromTo(terminalRef.current,
      { y: 60, opacity: 0, filter: 'blur(10px)' },
      { y: 0, opacity: 1, filter: 'blur(0px)', duration: 0.6, ease: 'expo.out' },
      3.5
    );

    // Sequential line reveals — fast diagnostic scroll
    BOOT_LINES.forEach((line, i) => {
      tl.call(() => {
        if (linesRef.current[i]) {
          gsap.to(linesRef.current[i], { opacity: 1, y: 0, duration: 0.15 });
        }
      }, [], `${3.8 + i * 0.12}`);
    });

    // Progress bar fill
    tl.to(progressRef.current, {
      width: '100%',
      duration: 1.5,
      ease: 'expo.inOut',
    }, 3.8);

    // ═══ STAGE 4: SATELLITE LOCK — Vertical strike ═══
    tl.call(() => setStage(4), [], 5.5);

    // Red/cyan line strikes from top to center
    tl.set(satLineRef.current, { scaleY: 0, transformOrigin: 'top center' });
    tl.to(satLineRef.current, {
      scaleY: 1,
      duration: 0.3,
      ease: 'expo.in',
    }, 5.5);

    // Flash to green on lock
    tl.to(satLineRef.current, {
      backgroundColor: '#00FFA3',
      boxShadow: '0 0 30px rgba(0,255,163,0.8), 0 0 60px rgba(0,255,163,0.4)',
      duration: 0.15,
    }, 5.8);

    // "LINK SECURE" label
    tl.to(satLabelRef.current, {
      opacity: 1,
      scale: 1,
      duration: 0.3,
      ease: 'back.out(1.7)',
    }, 5.9);

    // Final white flash
    tl.to(containerRef.current, {
      backgroundColor: 'rgba(255,255,255,0.15)',
      duration: 0.1,
      yoyo: true,
      repeat: 1,
    }, 6.2);

    // Safety fallback — complete after 7s no matter what
    const fallback = setTimeout(handleComplete, 7000);
    return () => clearTimeout(fallback);
  }, [handleComplete]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden select-none"
      style={{ backgroundColor: 'var(--tx-void, #02030A)' }}
    >
      {/* ═══ STAGE 1: DARKNESS + LOGO ═══ */}
      <div
        ref={logoRef}
        className="absolute z-20 flex flex-col items-center gap-4"
        style={{ opacity: 0 }}
      >
        {/* Biometric scan ring */}
        <div
          ref={bioRingRef}
          className="absolute"
          style={{
            width: 'min(200px, 50vw)',
            height: 'min(200px, 50vw)',
            border: '1.5px solid rgba(0,242,255,0.2)',
            borderTop: '2px solid rgba(0,242,255,0.8)',
            borderRadius: '50%',
            opacity: 0,
          }}
        >
          {/* Cross-hairs */}
          {[0, 90, 180, 270].map((deg) => (
            <div
              key={deg}
              className="absolute top-1/2 left-1/2"
              style={{
                width: '12px',
                height: '1px',
                backgroundColor: 'rgba(0,242,255,0.3)',
                transform: `translate(-50%, -50%) rotate(${deg}deg) translateX(${deg % 180 === 0 ? 70 : 70}px)`,
              }}
            />
          ))}
        </div>

        {/* TRAXIS Logo text */}
        <h1
          className="text-4xl sm:text-5xl font-black tracking-[0.5em]"
          style={{
            fontFamily: "var(--font-display, 'Orbitron', system-ui)",
            color: '#00F2FF',
            textShadow: '0 0 20px rgba(0,242,255,0.5), 0 0 40px rgba(0,242,255,0.2)',
          }}
        >
          TRAXIS
        </h1>
        <span
          className="text-[8px] tracking-[0.6em] uppercase"
          style={{
            fontFamily: "var(--font-mono, monospace)",
            color: 'rgba(0,242,255,0.4)',
          }}
        >
          AUTONOMOUS UGV PLATFORM
        </span>
      </div>

      {/* ═══ STAGE 2: THE GRID — 3D wireframe expansion ═══ */}
      <div
        ref={gridRef}
        className="absolute inset-0 pointer-events-none"
        style={{
          opacity: 0,
          perspective: '800px',
          transformStyle: 'preserve-3d',
        }}
      >
        {/* Perspective grid floor */}
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `
              linear-gradient(rgba(0,242,255,0.08) 1px, transparent 1px),
              linear-gradient(90deg, rgba(0,242,255,0.08) 1px, transparent 1px)
            `,
            backgroundSize: '60px 60px',
            transform: 'perspective(600px) rotateX(60deg)',
            transformOrigin: 'center 120%',
            maskImage: 'radial-gradient(ellipse 70% 50% at 50% 80%, black 20%, transparent 70%)',
            WebkitMaskImage: 'radial-gradient(ellipse 70% 50% at 50% 80%, black 20%, transparent 70%)',
          }}
        />
        {/* Center radial pulse */}
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            width: '300px',
            height: '300px',
            border: '1px solid rgba(0,242,255,0.15)',
            boxShadow: '0 0 40px rgba(0,242,255,0.1), inset 0 0 40px rgba(0,242,255,0.05)',
            animation: 'gridRingPulse 2s ease-out infinite',
          }}
        />
      </div>

      {/* ═══ STAGE 3: TERMINAL DIAGNOSTIC ═══ */}
      <div
        ref={terminalRef}
        className="absolute z-30 w-full max-w-2xl px-6"
        style={{ opacity: 0 }}
      >
        <div
          className="relative overflow-hidden"
          style={{
            background: 'rgba(5,7,10,0.95)',
            border: '1px solid rgba(0,242,255,0.15)',
            borderRadius: '4px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.8), 0 0 40px rgba(0,242,255,0.05)',
          }}
        >
          {/* Top light bar */}
          <div
            className="absolute top-0 left-4 right-4 h-px"
            style={{ background: 'linear-gradient(90deg, transparent, rgba(0,242,255,0.5), transparent)' }}
          />

          {/* Header */}
          <div className="flex items-center justify-between p-4 pb-2">
            <div className="flex items-center gap-3">
              <div
                className="w-2.5 h-2.5 rounded-full"
                style={{
                  background: '#00F2FF',
                  boxShadow: '0 0 10px rgba(0,242,255,0.6)',
                  animation: 'bootDotBlink 1.4s ease-in-out infinite',
                }}
              />
              <span
                className="text-[8px] font-bold tracking-[0.4em] uppercase"
                style={{ fontFamily: 'var(--font-mono)', color: 'rgba(0,242,255,0.6)' }}
              >
                TRAXIS OS // SYSTEM IGNITION
              </span>
            </div>
            <span
              className="text-[7px] tracking-widest"
              style={{ fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.15)' }}
            >
              BUILD v10.0.0
            </span>
          </div>

          {/* Divider */}
          <div className="h-px mx-4 mb-3" style={{ background: 'rgba(0,242,255,0.08)' }} />

          {/* Terminal lines */}
          <div className="px-4 pb-3 space-y-0.5">
            {BOOT_LINES.map((line, i) => (
              <div
                key={i}
                ref={(el) => (linesRef.current[i] = el)}
                className="text-[10px] leading-5 tracking-wide"
                style={{
                  fontFamily: 'var(--font-mono)',
                  color: line.includes('[ONLINE]') || line.includes('[ESTABLISHED]') || line.includes('[ARMED]') || line.includes('[LOCKED]') || line.includes('nominal')
                    ? '#00F2FF'
                    : line.includes('[CALIBRATING]') || line.includes('[SEARCHING]')
                      ? '#FFAC00'
                      : 'rgba(200,210,230,0.5)',
                  opacity: 0,
                  transform: 'translateY(8px)',
                  textShadow: line.includes('[ONLINE]') || line.includes('nominal')
                    ? '0 0 8px rgba(0,242,255,0.4)'
                    : 'none',
                }}
              >
                {line}
              </div>
            ))}
          </div>

          {/* Progress bar */}
          <div className="px-4 pb-4">
            <div className="flex justify-between mb-1.5">
              <span className="text-[7px] tracking-[0.2em]" style={{ fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.25)' }}>
                INITIALIZING SUBSYSTEMS
              </span>
              <span className="text-[7px] tracking-[0.1em]" style={{ fontFamily: 'var(--font-mono)', color: 'var(--tx-cyan, #00F2FF)' }}>
                LOADING
              </span>
            </div>
            <div
              ref={progressRef}
              className="h-px w-0"
              style={{
                background: 'linear-gradient(90deg, rgba(0,242,255,0.3), #00F2FF, #2D5BFF)',
                boxShadow: '0 0 10px rgba(0,242,255,0.5)',
              }}
            />
          </div>

          {/* Bottom status indicators */}
          <div className="flex items-center justify-between px-4 pb-3" style={{ borderTop: '1px solid rgba(0,242,255,0.06)' }}>
            <div className="flex items-center gap-4 pt-2">
              {['SYS', 'NET', 'NAV', 'SAF'].map((label) => (
                <span key={label} className="text-[7px] tracking-widest" style={{ fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.2)' }}>
                  {label}
                  <span style={{ color: '#00F2FF', marginLeft: '3px' }}>●</span>
                </span>
              ))}
            </div>
            <span className="text-[7px] tracking-widest pt-2" style={{ fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.12)' }}>
              SAE LEVEL 4 UGV
            </span>
          </div>

          {/* Corner brackets */}
          <div className="absolute -top-px -left-px w-4 h-4 border-t border-l" style={{ borderColor: 'rgba(0,242,255,0.25)' }} />
          <div className="absolute -top-px -right-px w-4 h-4 border-t border-r" style={{ borderColor: 'rgba(0,242,255,0.25)' }} />
          <div className="absolute -bottom-px -left-px w-4 h-4 border-b border-l" style={{ borderColor: 'rgba(0,242,255,0.25)' }} />
          <div className="absolute -bottom-px -right-px w-4 h-4 border-b border-r" style={{ borderColor: 'rgba(0,242,255,0.25)' }} />
        </div>
      </div>

      {/* ═══ STAGE 4: SATELLITE LOCK STRIKE ═══ */}
      <div
        ref={satLineRef}
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[2px] h-1/2 z-40"
        style={{
          backgroundColor: '#00F2FF',
          boxShadow: '0 0 15px rgba(0,242,255,0.6), 0 0 30px rgba(0,242,255,0.3)',
          transformOrigin: 'top center',
          transform: 'scaleY(0)',
        }}
      />
      <div
        ref={satLabelRef}
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50"
        style={{
          opacity: 0,
          transform: 'scale(0.8)',
          fontFamily: "var(--font-display, 'Orbitron')",
          fontSize: '11px',
          fontWeight: 800,
          letterSpacing: '0.5em',
          color: '#00FFA3',
          textShadow: '0 0 20px rgba(0,255,163,0.8), 0 0 40px rgba(0,255,163,0.4)',
          textTransform: 'uppercase',
        }}
      >
        LINK SECURE
      </div>

      {/* ─── Skip button ─── */}
      <button
        onClick={handleComplete}
        className="absolute bottom-8 z-50 px-5 py-1.5 text-[8px] tracking-[0.3em] uppercase"
        style={{
          fontFamily: 'var(--font-mono)',
          color: 'rgba(0,242,255,0.3)',
          border: '1px solid rgba(0,242,255,0.1)',
          background: 'transparent',
          cursor: 'pointer',
          transition: 'all 0.3s ease',
          borderRadius: '4px',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.color = 'rgba(0,242,255,0.6)';
          e.currentTarget.style.borderColor = 'rgba(0,242,255,0.3)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.color = 'rgba(0,242,255,0.3)';
          e.currentTarget.style.borderColor = 'rgba(0,242,255,0.1)';
        }}
      >
        Skip Init
      </button>

      <style>{`
        @keyframes bootDotBlink {
          0%, 100% { opacity: 1; box-shadow: 0 0 10px rgba(0,242,255,0.6); }
          50% { opacity: 0.4; box-shadow: 0 0 5px rgba(0,242,255,0.3); }
        }
        @keyframes gridRingPulse {
          0%   { transform: translate(-50%, -50%) scale(0.8); opacity: 0.6; }
          100% { transform: translate(-50%, -50%) scale(1.5); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
