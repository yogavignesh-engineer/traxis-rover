import React, { useEffect, useRef, useState } from 'react';

export default function CompassIndicator({ heading = 0, targetBearing = null }) {
    const needleRef = useRef(null);
    const [smoothedHeading, setSmoothedHeading] = useState(heading);

    // Smooth the heading to prevent jittery movement
    useEffect(() => {
        // Calculate the shortest rotation path
        let diff = heading - smoothedHeading;

        // Handle wrap-around (e.g., 350° to 10°)
        if (diff > 180) diff -= 360;
        if (diff < -180) diff += 360;

        // Only update if change is significant (reduces jitter from GPS noise)
        if (Math.abs(diff) > 1.0) {
            // Very smooth interpolation (3% per frame - much slower)
            const smoothFactor = 0.03;
            setSmoothedHeading(prev => {
                let newHeading = prev + diff * smoothFactor;
                // Normalize to 0-360
                if (newHeading < 0) newHeading += 360;
                if (newHeading >= 360) newHeading -= 360;
                return newHeading;
            });
        }
    }, [heading, smoothedHeading]);

    useEffect(() => {
        if (needleRef.current) {
            needleRef.current.style.transform = `rotate(${smoothedHeading}deg)`;
        }
    }, [smoothedHeading]);

    // Calculate target bearing relative to current heading
    const relativeTarget = targetBearing !== null ? targetBearing - smoothedHeading : null;

    return (
        <div className="relative w-44 h-44">
            {/* Outer glow ring */}
            <div
                className="absolute inset-0 rounded-full"
                style={{
                    background: 'conic-gradient(from 0deg, rgba(0,240,255,0.3), rgba(0,240,255,0.05), rgba(0,240,255,0.3))',
                    filter: 'blur(8px)'
                }}
            />

            {/* Main compass body */}
            <div className="absolute inset-2 rounded-full bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 border border-cyan-500/30 shadow-[0_0_30px_rgba(0,240,255,0.2),inset_0_0_30px_rgba(0,0,0,0.5)]">

                {/* Compass rose background */}
                <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 200">
                    {/* Degree markings */}
                    {[...Array(36)].map((_, i) => {
                        const angle = i * 10;
                        const isMajor = i % 9 === 0;
                        const length = isMajor ? 12 : 6;
                        const x1 = 100 + 82 * Math.sin((angle * Math.PI) / 180);
                        const y1 = 100 - 82 * Math.cos((angle * Math.PI) / 180);
                        const x2 = 100 + (82 - length) * Math.sin((angle * Math.PI) / 180);
                        const y2 = 100 - (82 - length) * Math.cos((angle * Math.PI) / 180);

                        return (
                            <line
                                key={i}
                                x1={x1}
                                y1={y1}
                                x2={x2}
                                y2={y2}
                                stroke={isMajor ? "rgba(0,240,255,0.8)" : "rgba(255,255,255,0.3)"}
                                strokeWidth={isMajor ? 2 : 1}
                            />
                        );
                    })}

                    {/* Cardinal directions */}
                    {[
                        { label: 'N', angle: 0, color: '#ff3a5c' },
                        { label: 'E', angle: 90, color: '#00f0ff' },
                        { label: 'S', angle: 180, color: '#00f0ff' },
                        { label: 'W', angle: 270, color: '#00f0ff' }
                    ].map(({ label, angle, color }) => {
                        const x = 100 + 60 * Math.sin((angle * Math.PI) / 180);
                        const y = 100 - 60 * Math.cos((angle * Math.PI) / 180);

                        return (
                            <text
                                key={label}
                                x={x}
                                y={y}
                                textAnchor="middle"
                                dominantBaseline="middle"
                                fill={color}
                                fontSize="14"
                                fontWeight="bold"
                                fontFamily="'JetBrains Mono', monospace"
                            >
                                {label}
                            </text>
                        );
                    })}
                </svg>

                {/* Rotating needle group */}
                <div
                    ref={needleRef}
                    className="absolute inset-0 transition-transform duration-300 ease-out"
                    style={{ transformOrigin: 'center center' }}
                >
                    <svg className="w-full h-full" viewBox="0 0 200 200">
                        {/* North needle (red) */}
                        <polygon
                            points="100,30 93,100 107,100"
                            fill="url(#northGradient)"
                            filter="drop-shadow(0 0 6px rgba(255, 58, 92, 0.8))"
                        />
                        {/* South needle (white) */}
                        <polygon
                            points="100,170 93,100 107,100"
                            fill="url(#southGradient)"
                            opacity="0.6"
                        />
                        {/* Center pivot */}
                        <circle cx="100" cy="100" r="8" fill="#1a1a2e" stroke="#00f0ff" strokeWidth="2" />
                        <circle cx="100" cy="100" r="4" fill="#00f0ff" />

                        <defs>
                            <linearGradient id="northGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                                <stop offset="0%" stopColor="#ff3a5c" />
                                <stop offset="100%" stopColor="#cc0033" />
                            </linearGradient>
                            <linearGradient id="southGradient" x1="0%" y1="100%" x2="0%" y2="0%">
                                <stop offset="0%" stopColor="#ffffff" />
                                <stop offset="100%" stopColor="#888888" />
                            </linearGradient>
                        </defs>
                    </svg>
                </div>

                {/* Target bearing indicator */}
                {relativeTarget !== null && (
                    <div
                        className="absolute inset-0"
                        style={{
                            transform: `rotate(${relativeTarget}deg)`,
                            transformOrigin: 'center center',
                            transition: 'transform 0.3s ease-out'
                        }}
                    >
                        <div
                            className="absolute left-1/2 top-3 -translate-x-1/2 w-0 h-0"
                            style={{
                                borderLeft: '6px solid transparent',
                                borderRight: '6px solid transparent',
                                borderBottom: '10px solid #00ff88',
                                filter: 'drop-shadow(0 0 8px rgba(0, 255, 136, 0.8))'
                            }}
                        />
                    </div>
                )}
            </div>

            {/* Digital heading display */}
            <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 bg-black/60 backdrop-blur-md border border-cyan-500/30 rounded-lg px-4 py-1">
                <span className="font-mono text-xl font-bold text-cyan-400">
                    {Math.round(smoothedHeading).toString().padStart(3, '0')}°
                </span>
            </div>
        </div>
    );
}
