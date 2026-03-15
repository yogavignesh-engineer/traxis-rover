import React, { useState, useEffect, useRef } from 'react';
import { Terminal, ShieldCheck, Cpu, Wifi } from 'lucide-react';

// ─── ELITE DECRYPTION COMPONENT ──────────────────────────────────────────
// Rapidly scrambles characters before locking into the actual text
const ScrambleText = ({ text, delay = 0 }) => {
  const [display, setDisplay] = useState('');
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%^&*<>[]{}|';

  useEffect(() => {
    let iteration = 0;
    let interval;
    
    const startScramble = () => {
      interval = setInterval(() => {
        setDisplay((current) => 
          text.split('')
            .map((letter, index) => {
              if (index < iteration) return text[index]; // Lock in correct letter
              return chars[Math.floor(Math.random() * chars.length)]; // Scramble
            })
            .join('')
        );
        
        if (iteration >= text.length) {
          clearInterval(interval);
        }
        iteration += 1 / 3; // Speed of decryption (lower = slower)
      }, 30);
    };

    const timeout = setTimeout(startScramble, delay);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [text, delay]);

  return <span>{display}</span>;
};

// ─── MAIN TERMINAL COMPONENT ────────────────────────────────────────────
export default function SystemTerminalElite({ onComplete }) {
  const [logs, setLogs] = useState([]);
  const bottomRef = useRef(null);

  // Auto-scroll to bottom
  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs]);

  // Cinematic Boot Sequence Simulator
  useEffect(() => {
    const bootSequence = [
      { sys: 'INIT', msg: 'INITIALIZING KINEMATIC UPLINK...', type: 'info', delay: 500 },
      { sys: 'AUTH', msg: 'RSA-2048 HANDSHAKE VERIFIED', type: 'success', delay: 1200 },
      { sys: 'MEM', msg: 'ALLOCATING VFH MATRIX [4096B]', type: 'info', delay: 1800 },
      { sys: 'COMM', msg: 'WEBSOCKET PORT 3001 BOUND', type: 'success', delay: 2400 },
      { sys: 'WARN', msg: 'OVERRIDE PROTOCOLS IN STANDBY', type: 'warning', delay: 3200 },
      { sys: 'CORE', msg: 'TRAXIS v54 APEX KERNEL ONLINE', type: 'elite', delay: 4000 },
    ];

    bootSequence.forEach((log) => {
      setTimeout(() => {
        addLog(log.sys, log.msg, log.type);
      }, log.delay);
    });

    // Trigger onComplete after the final boot sequence log
    const completeTimeout = setTimeout(() => {
      if (onComplete) onComplete();
    }, 4500);

    // Simulate incoming real-time telemetry after boot
    const interval = setInterval(() => {
      const randomLogs = [
        { sys: 'NAV', msg: 'A-STAR MESH RECALCULATED', type: 'info' },
        { sys: 'VFH', msg: 'POLAR HISTOGRAM SHIFT DETECTED', type: 'warning' },
        { sys: 'GPS', msg: 'SATELLITE LOCK: 14 [HDOP 1.2]', type: 'success' },
        { sys: 'PID', msg: 'STEERING DEADBAND ENGAGED', type: 'info' },
        { sys: 'SYS', msg: 'TELEMETRY PACKET ACKNOWLEDGED', type: 'info' }
      ];
      const r = randomLogs[Math.floor(Math.random() * randomLogs.length)];
      addLog(r.sys, r.msg, r.type);
    }, 4500);

    return () => clearInterval(interval);
  }, []);

  const addLog = (sys, msg, type) => {
    const hex = '0x' + Math.floor(Math.random() * 65535).toString(16).toUpperCase().padStart(4, '0');
    setLogs((prev) => [...prev, { id: Date.now(), hex, sys, msg, type }]);
  };

  // Color mapping for elite tech vibe
  const typeColors = {
    info: 'text-cyan-400',
    success: 'text-emerald-400',
    warning: 'text-amber-400',
    error: 'text-rose-500',
    elite: 'text-fuchsia-400 font-bold tracking-widest drop-shadow-[0_0_8px_rgba(232,121,249,0.8)]'
  };

  return (
    <div className="relative w-full max-w-4xl h-96 bg-[#030712] border border-cyan-900/50 rounded-lg overflow-hidden flex flex-col font-mono text-sm shadow-[0_0_30px_rgba(8,145,178,0.15)]">
      
      {/* ─── TERMINAL HEADER (Hardware aesthetic) ─── */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-cyan-900/50 bg-[#08111e]">
        <div className="flex items-center gap-3">
          <Terminal className="w-4 h-4 text-cyan-500" />
          <span className="text-cyan-500/80 text-xs font-bold tracking-widest">
            UPLINK / DEV_COM_1
          </span>
        </div>
        <div className="flex items-center gap-4 text-[10px] text-cyan-600/60">
          <span className="flex items-center gap-1"><Cpu className="w-3 h-3"/> CORE_0</span>
          <span className="flex items-center gap-1"><ShieldCheck className="w-3 h-3"/> SECURE</span>
          <span className="flex items-center gap-1"><Wifi className="w-3 h-3 text-emerald-500 animate-pulse"/> ONLINE</span>
        </div>
      </div>

      {/* ─── TERMINAL BODY ─── */}
      <div className="flex-1 p-4 overflow-y-auto custom-scrollbar relative">
        
        {/* CSS Scanlines Overlay */}
        <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] bg-[length:100%_4px,3px_100%] z-10 opacity-30" />

        <div className="space-y-1 z-20 relative">
          {logs.map((log) => (
            <div key={log.id} className="flex items-start gap-3 hover:bg-cyan-950/20 transition-colors px-1 rounded">
              
              {/* Hex Address (Looks like raw memory) */}
              <span className="text-slate-600 select-none">
                [{log.hex}]
              </span>

              {/* Module Tag */}
              <span className={`w-12 shrink-0 ${typeColors[log.type] || 'text-cyan-400'} opacity-80`}>
                {log.sys}
              </span>

              {/* The Scrambling Message */}
              <span className={`flex-1 ${typeColors[log.type] || 'text-cyan-100'} drop-shadow-[0_0_5px_currentColor]`}>
                <ScrambleText text={log.msg} />
              </span>
              
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* ─── TERMINAL FOOTER ─── */}
      <div className="px-4 py-2 border-t border-cyan-900/50 bg-[#08111e] flex items-center gap-2">
        <span className="text-emerald-500 animate-pulse">█</span>
        <span className="text-cyan-700 text-xs">AWAITING_TELEMETRY...</span>
      </div>

    </div>
  );
}
