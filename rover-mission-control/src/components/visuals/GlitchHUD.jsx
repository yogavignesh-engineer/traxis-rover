/**
 * ═══════════════════════════════════════════════════════════════════
 * 🚨 GLITCH HUD — Cinematic "System Under Stress" Danger Overlay
 * ═══════════════════════════════════════════════════════════════════
 * When obstacleDist < 50, the entire dashboard aggressively reacts:
 * - Full-screen crimson vignette
 * - Glitch scanlines ripping across the screen
 * - Panels flicker and flash
 * - Audio alarm buzz
 * Creates a military "THREAT PROXIMITY" psychological response.
 */

import { useEffect, useRef, useMemo } from 'react';
import { AnimatePresence } from 'framer-motion';
import { motion } from 'framer-motion';
import soundEffects from '../../utils/soundEffects';
import useRoverStore from '../../stores/useRoverStore';

// ⚡ Zustand Atomic Selector — subscribes ONLY to obstacleDist.
// When heading/speed/battery change, this component does NOT re-render.
export default function GlitchHUD({ isActive = true }) {
  const obstacleDist = useRoverStore(s => s.telemetry.obstacleDist) ?? 999;
  const prevDangerRef = useRef(false);

  // Compute intensity directly from props (no setState in effect)
  const intensity = useMemo(() => {
    if (!isActive) return 0;
    if (obstacleDist < 15) return 1;
    if (obstacleDist < 30) return 0.7;
    if (obstacleDist < 50) return 0.4;
    return 0;
  }, [obstacleDist, isActive]);

  const showWarningText = intensity >= 0.7;

  useEffect(() => {
    // ⚡ HAPTIC AUDIO-VISUAL SYNC: Deep bass radar ping + danger alarm on entry
    const isDanger = obstacleDist < 50;
    if (isDanger && !prevDangerRef.current) {
      try {
        soundEffects.dangerAlarm();   // Aggressive pulsing 880→440Hz sawtooth × 3
        soundEffects.bassThump();      // Sub-bass + click transient for visceral impact
        soundEffects.hapticFeedback('error'); // Vibration API: heavy error pattern
      } catch { /* ignore audio context not started */ }
    }
    prevDangerRef.current = isDanger;
  }, [obstacleDist]);

  if (intensity === 0) return null;

  return (
    <>
      {/* CRIMSON VIGNETTE */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: intensity * 0.8 }}
        exit={{ opacity: 0 }}
        className="danger-vignette"
        style={{
          boxShadow: `inset 0 0 ${150 + intensity * 100}px rgba(255, 0, 60, ${intensity * 0.6}),
                      inset 0 0 ${60 + intensity * 40}px rgba(255, 0, 60, ${intensity * 0.3})`
        }}
      />

      {/* GLITCH SCANLINES */}
      {intensity > 0.3 && (
        <div className="glitch-scanlines">
          <div style={{
            position: 'absolute',
            width: '100%',
            height: `${2 + intensity * 4}px`,
            background: `rgba(255, 0, 60, ${0.3 + intensity * 0.4})`,
            boxShadow: `0 0 ${10 + intensity * 20}px rgba(255, 0, 60, 0.8)`,
            animation: `glitchScanMove ${0.15 - intensity * 0.07}s linear infinite`
          }} />
          {/* Second offset scanline for more chaos */}
          {intensity > 0.6 && (
            <div style={{
              position: 'absolute',
              width: '100%',
              height: '2px',
              top: '30%',
              background: `rgba(204, 255, 0, ${intensity * 0.3})`,
              boxShadow: '0 0 10px rgba(204, 255, 0, 0.5)',
              animation: 'glitchScanMove 0.06s linear infinite reverse'
            }} />
          )}
        </div>
      )}

      {/* THREAT WARNING TEXT */}
      <AnimatePresence>
        {showWarningText && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ type: 'spring', stiffness: 300 }}
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[9050] pointer-events-none"
          >
            <div
              className="glitch-text text-[#FF003C] font-display font-black tracking-[0.5em] text-center"
              data-text="⚠ THREAT PROXIMITY ⚠"
              style={{ fontSize: `${1.5 + intensity}rem` }}
            >
              ⚠ THREAT PROXIMITY ⚠
            </div>
            <div className="text-center mt-2 text-white/60 font-mono text-sm tracking-widest">
              OBSTACLE: {obstacleDist}cm — EVASIVE LOGIC ACTIVE
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SCREEN EDGE RED FLASH BARS */}
      {intensity > 0.5 && (
        <>
          <div
            className="fixed top-0 left-0 right-0 h-1 z-[9002] pointer-events-none"
            style={{
              background: `linear-gradient(90deg, transparent, rgba(255,0,60,${intensity}), transparent)`,
              animation: 'dangerVignettePulse 0.3s ease-in-out infinite alternate'
            }}
          />
          <div
            className="fixed bottom-0 left-0 right-0 h-1 z-[9002] pointer-events-none"
            style={{
              background: `linear-gradient(90deg, transparent, rgba(255,0,60,${intensity}), transparent)`,
              animation: 'dangerVignettePulse 0.3s ease-in-out infinite alternate'
            }}
          />
        </>
      )}
    </>
  );
}
