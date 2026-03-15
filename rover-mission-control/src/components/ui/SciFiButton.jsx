import React from 'react';
import { motion } from 'framer-motion';
import soundEffects from '../../utils/soundEffects';

export default function SciFiButton({ children, onClick, active, color = 'cyan', className = '', ...props }) {
    const colorMap = {
        cyan: 'from-[#00E5FF]/20 to-[#0099FF]/20 border-[#00E5FF]/50 text-[#00E5FF] shadow-[0_0_15px_rgba(0,229,255,0.2)]',
        red: 'from-[#FF003C]/20 to-[#990000]/20 border-[#FF003C]/50 text-[#FF003C] shadow-[0_0_15px_rgba(255,0,60,0.2)]',
        green: 'from-[#00FFA3]/20 to-[#009966]/20 border-[#00FFA3]/50 text-[#00FFA3] shadow-[0_0_15px_rgba(0,255,163,0.2)]',
    };

    const activeColor = {
        cyan: 'bg-[#00E5FF] text-black shadow-[0_0_20px_#00E5FF]',
        red: 'bg-[#FF003C] text-white shadow-[0_0_20px_#FF003C]',
        green: 'bg-[#00FFA3] text-black shadow-[0_0_20px_#00FFA3]',
    };

    return (
        <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.95 }}
            onMouseEnter={() => {
                try { soundEffects.hover(); } catch { /* audio ctx not started */ }
            }}
            onClick={(e) => {
                try {
                    soundEffects.click();      // Crisp UI click
                    soundEffects.bassThump();   // Mechanical sub-bass for visceral feel
                    soundEffects.hapticFeedback('light'); // Vibration API tap
                } catch { /* audio ctx not started */ }
                onClick && onClick(e);
            }}
            className={`relative group overflow-hidden clip-button border-l-2 flex items-center justify-center font-display font-bold tracking-widest transition-all duration-300
        ${active ? activeColor[color] : `bg-gradient-to-r ${colorMap[color]} hover:bg-white/5`} 
        ${className}
      `}
            {...props}
        >
            {/* Intense Sweeping Laser effect on hover */}
            <div className="absolute top-0 bottom-0 left-[-100%] w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent group-hover:left-[200%] transition-all duration-[800ms] ease-in-out skew-x-[-25deg] filter blur-[2px]" />
            <div className="absolute top-[-2px] bottom-[-2px] left-[-100%] w-[4px] bg-white group-hover:left-[200%] transition-all duration-[800ms] ease-in-out skew-x-[-25deg] shadow-[0_0_10px_#fff]" />

            {/* Corner bracket accent */}
            <div className={`absolute top-0 right-0 w-2 h-2 border-t-2 border-r-2 ${active ? 'border-black' : 'border-white/30'}`} />

            <span className="relative z-10 flex items-center gap-2">{children}</span>
        </motion.button>
    );
}
