import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export default function NeuralPing({ telemetry, enabled = true }) {
  const lastPingRef = useRef(0);
  const audioCtxRef = useRef(null);

  useEffect(() => {
    if (!enabled) return;

    // Initialize Audio Context on first interaction/mount
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }

    const playPing = (freq = 440, type = 'sine') => {
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.5, ctx.currentTime + 0.1);

      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    };

    // Ping based on speed pulse
    if (telemetry?.speed > 0.5 && Date.now() - lastPingRef.current > 1000 / telemetry.speed) {
      playPing(880 + (telemetry.speed * 100), 'triangle');
      lastPingRef.current = Date.now();
    }

    // Ping for obstacles
    if (telemetry?.obstacleDist < 100 && Date.now() - lastPingRef.current > 500) {
        playPing(220, 'square');
        lastPingRef.current = Date.now();
    }

  }, [telemetry, enabled]);

  return (
    <div className="fixed inset-0 pointer-events-none z-[9999]">
      <AnimatePresence>
        {telemetry?.speed > 0.1 && (
          <motion.div
            key="speed-ping"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: [0, 0.2, 0], scale: [0.8, 1.2, 1.5] }}
            transition={{ duration: 1, repeat: Infinity }}
            className="absolute inset-0 border-4 border-cyan-500/10 rounded-full"
          />
        )}
      </AnimatePresence>
    </div>
  );
}
