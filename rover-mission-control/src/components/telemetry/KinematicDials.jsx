import React, { useEffect, useState } from 'react';

export default function KinematicDials({ speed = 0, isTurning = false }) {
    // Simulate Left and Right RPM based on speed and turning status
    const targetLeft = speed > 0 ? (isTurning ? speed * 100 : speed * 150) : 0;
    const targetRight = speed > 0 ? (isTurning ? speed * 150 : speed * 100) : 0;

    const [leftRpm, setLeftRpm] = useState(0);
    const [rightRpm, setRightRpm] = useState(0);

    // Smooth lerp simulation for dials
    useEffect(() => {
        let animationFrameId;
        const animate = () => {
            setLeftRpm(prev => {
                const diff = targetLeft - prev;
                return prev + diff * 0.1;
            });
            setRightRpm(prev => {
                const diff = targetRight - prev;
                return prev + diff * 0.1;
            });
            animationFrameId = requestAnimationFrame(animate);
        };
        animate();
        return () => cancelAnimationFrame(animationFrameId);
    }, [targetLeft, targetRight]);

    return (
        <div className="flex justify-around items-center w-full p-4 bg-[#0a0a0e] border border-[#ff9500]/20 rounded-xl relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-t from-[#ff9500]/10 to-transparent"></div>

            {/* Left Motor Dial */}
            <Tachometer value={leftRpm} max={250} label="L-RPM" color="#00f0ff" />

            {/* Center Mechanical Core Decor */}
            <div className="flex flex-col items-center justify-center opacity-70">
                <div className="text-[8px] text-[#ff9500] uppercase tracking-widest font-mono mb-2">DRIVE_TRAIN</div>
                <svg width="40" height="40" viewBox="0 0 100 100" className={`animate-[spin_4s_linear_infinite] ${speed === 0 ? 'animate-none' : ''}`}>
                    <path d="M50 0 A50 50 0 1 1 49.9 0" fill="none" stroke="#ff9500" strokeWidth="2" strokeDasharray="10 15" />
                    <circle cx="50" cy="50" r="30" fill="none" stroke="#00f0ff" strokeWidth="1" strokeDasharray="5 5" />
                    <circle cx="50" cy="50" r="10" fill="#ff9500" opacity="0.5" />
                </svg>
            </div>

            {/* Right Motor Dial */}
            <Tachometer value={rightRpm} max={250} label="R-RPM" color="#ff9500" />
        </div>
    );
}

const Tachometer = ({ value, max, label, color }) => {
    // 270 degree sweep for tachometer (starts bottom-left, goes up and around to bottom-right)
    const radius = 40;
    const circumference = 2 * Math.PI * radius; // 251.3
    // We only use 75% of the circle (270 degrees)
    const arcLength = circumference * 0.75;

    // clamp value
    const safeValue = Math.min(Math.max(value, 0), max);
    const progress = safeValue / max;
    const dashOffset = arcLength - (progress * arcLength);

    return (
        <div className="relative w-24 h-24 flex items-center justify-center group">
            {/* Background Tick Marks */}
            <svg width="100%" height="100%" viewBox="0 0 100 100" className="absolute inset-0 rotate-[135deg]">
                <circle cx="50" cy="50" r={radius} fill="none" stroke="#222" strokeWidth="8" strokeDasharray="2 6" />
                {/* Active Guage Bar */}
                <circle
                    cx="50" cy="50" r={radius}
                    fill="none"
                    stroke={color}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={`${arcLength} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    style={{ transition: 'stroke-dashoffset 0.1s linear' }}
                />
            </svg>

            <div className="absolute flex flex-col items-center justify-center pointer-events-none mt-2">
                <span className="text-xl font-bold font-mono tracking-tighter" style={{ color: color, textShadow: `0 0 10px ${color}` }}>
                    {Math.round(safeValue).toString().padStart(3, '0')}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-white/50">{label}</span>
            </div>

            {/* Glowing Gear Ring under value */}
            <svg width="60" height="60" viewBox="0 0 100 100" className={`absolute animate-[spin_3s_linear_infinite] opacity-30 ${value === 0 ? 'animate-none' : ''}`}>
                <circle cx="50" cy="50" r="45" fill="none" stroke={color} strokeWidth="2" strokeDasharray="10 10" />
            </svg>
        </div>
    );
};
