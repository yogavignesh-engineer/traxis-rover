import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// ─── ELITE DECRYPTION — Scrambles chars before locking ──────────────────
const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%^&*<>[]{}|';
const ScrambleText = ({ text, delay = 0, speed = 3 }) => {
  const [display, setDisplay] = useState('');
  useEffect(() => {
    let iteration = 0;
    let interval;
    const start = () => {
      interval = setInterval(() => {
        setDisplay(
          text.split('').map((ch, i) =>
            i < iteration ? text[i] : chars[Math.floor(Math.random() * chars.length)]
          ).join('')
        );
        if (iteration >= text.length) clearInterval(interval);
        iteration += 1 / speed;
      }, 25);
    };
    const t = setTimeout(start, delay);
    return () => { clearInterval(interval); clearTimeout(t); };
  }, [text, delay, speed]);
  return <span>{display}</span>;
};

// ─── KERNEL BOOT LINES ──────────────────────────────────────────────────
const BOOT_LINES = [
  { tag: 'SYS',  msg: 'INITIALIZING KINEMATIC UPLINK...', color: 'text-cyan-400',    delay: 400  },
  { tag: 'AUTH', msg: 'RSA-2048 HANDSHAKE VERIFIED',      color: 'text-emerald-400',  delay: 1200 },
  { tag: 'CORE', msg: 'TRAXIS KERNEL ONLINE',             color: 'text-fuchsia-400 font-bold drop-shadow-[0_0_12px_rgba(232,121,249,0.9)]', delay: 2000 },
];

// ─── MAIN TERMINAL ──────────────────────────────────────────────────────
export default function SystemTerminalElite({ onComplete }) {
  const [visibleLines, setVisibleLines] = useState([]);
  const [ignitionReady, setIgnitionReady] = useState(false);
  const fired = useRef(false);

  useEffect(() => {
    const timers = BOOT_LINES.map((line, i) =>
      setTimeout(() => {
        setVisibleLines(prev => [...prev, { ...line, id: i }]);
      }, line.delay)
    );

    // After last line, show IGNITION READY pulse
    const ignitionTimer = setTimeout(() => setIgnitionReady(true), 2600);
    
    // Fire onComplete after ignition pulse
    const completeTimer = setTimeout(() => {
      if (!fired.current && onComplete) {
        fired.current = true;
        onComplete();
      }
    }, 3200);

    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(ignitionTimer);
      clearTimeout(completeTimer);
    };
  }, [onComplete]);

  return (
    <div className="relative w-full max-w-2xl mx-auto px-8">
      
      {/* ─── TERMINAL LINES ─── */}
      <div className="space-y-3 font-mono text-sm">
        <AnimatePresence>
          {visibleLines.map((line) => (
            <motion.div
              key={line.id}
              initial={{ opacity: 0, x: -30, filter: 'blur(8px)' }}
              animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              className="flex items-center gap-4"
            >
              <span className="text-slate-600 text-[10px] select-none font-mono">
                [{Math.floor(Math.random() * 0xffff).toString(16).toUpperCase().padStart(4, '0')}]
              </span>
              <span className={`w-10 shrink-0 text-[10px] tracking-widest ${line.color} opacity-80`}>
                {line.tag}
              </span>
              <span className={`flex-1 ${line.color} tracking-wider`}>
                <ScrambleText text={line.msg} speed={2} />
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* ─── IGNITION READY PULSE ─── */}
      <AnimatePresence>
        {ignitionReady && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ 
              opacity: [0, 1, 0.6, 1], 
              scale: [0.8, 1.05, 1],
              textShadow: [
                '0 0 0px transparent',
                '0 0 40px rgba(0,255,255,0.8)',
                '0 0 20px rgba(0,255,255,0.4)',
              ]
            }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            className="mt-8 text-center"
          >
            <span className="text-[11px] font-mono tracking-[0.5em] text-cyan-400 animate-pulse">
              ▶ IGNITION READY
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
