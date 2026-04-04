import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export default function BiometricScanner({ onComplete }) {
  const [scanState, setScanState] = useState('idle'); // idle, scanning, success
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (scanState === 'scanning') {
      const interval = setInterval(() => {
        setProgress(prev => {
          if (prev >= 100) {
            clearInterval(interval);
            setScanState('success');
            setTimeout(onComplete, 1200);
            return 100;
          }
          return prev + Math.random() * 5;
        });
      }, 50);
      return () => clearInterval(interval);
    }
  }, [scanState, onComplete]);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#020617] overflow-hidden">
      {/* Background Grid */}
      <div className="absolute inset-0 opacity-10 tactical-grid pointer-events-none" />

      <div className="relative flex flex-col items-center">
        {/* Scanner Visual */}
        <div className="relative w-64 h-64 flex items-center justify-center">
          {/* Outer Rings */}
          <motion.div 
            animate={{ rotate: 360 }}
            transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-0 border-2 border-dashed border-cyan-500/20 rounded-full"
          />
          <motion.div 
            animate={{ rotate: -360 }}
            transition={{ duration: 15, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-4 border-2 border-dotted border-cyan-400/30 rounded-full"
          />

          {/* Scanner Area */}
          <div className="relative w-48 h-48 rounded-full overflow-hidden border border-cyan-500/50 bg-[#0a192f] flex items-center justify-center shadow-[0_0_30px_rgba(0,240,255,0.1)]">
            <AnimatePresence>
              {scanState === 'idle' && (
                <motion.div 
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  exit={{ scale: 0 }}
                  className="flex flex-col items-center"
                >
                  <div className="w-12 h-12 border-2 border-cyan-500 rounded-full animate-pulse flex items-center justify-center">
                    <div className="w-2 h-2 bg-cyan-500 rounded-full" />
                  </div>
                  <button 
                    onClick={() => setScanState('scanning')}
                    className="mt-4 px-4 py-1 text-[10px] tracking-[0.2em] text-cyan-400 border border-cyan-500/30 hover:bg-cyan-500/10 uppercase transition-all"
                  >
                    Initiate Scan
                  </button>
                </motion.div>
              )}

              {scanState === 'scanning' && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  {/* Scanning Bar */}
                  <motion.div 
                    animate={{ top: ['0%', '100%', '0%'] }}
                    transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                    className="absolute left-0 right-0 h-1 bg-cyan-400/50 shadow-[0_0_15px_rgba(0,240,255,1)] z-10"
                  />
                  
                  {/* Dynamic Iris Visuals (Simplified) */}
                  <div className="w-full h-full opacity-20 greeble-grid" />
                  <div className="absolute text-cyan-400 text-[12px] font-mono">
                    {Math.round(progress)}%
                  </div>
                </motion.div>
              )}

              {scanState === 'success' && (
                <motion.div 
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex flex-col items-center text-cyan-400"
                >
                  <svg className="w-16 h-16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <motion.path 
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.8 }}
                      strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M5 13l4 4L19 7" 
                    />
                  </svg>
                  <div className="mt-2 text-[10px] tracking-widest uppercase text-center">
                    Identity Verified<br/>
                    <span className="text-white">Commander Traxis</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Text Labels */}
        <div className="mt-12 text-center">
          <div className="text-[10px] text-cyan-900 tracking-[0.5em] uppercase font-display">
            Biometric Authorization Required
          </div>
          <div className="mt-2 text-[8px] text-cyan-800 font-mono">
            SECURE LINK ESTABLISHED // SYSTEM READY
          </div>
        </div>
      </div>
    </div>
  );
}
