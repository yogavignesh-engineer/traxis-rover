/**
 * ═══════════════════════════════════════════════════════════════════
 * 📡 TACTICAL RADAR OVERLAY — Forward-Arc LiDAR Visualization
 * ═══════════════════════════════════════════════════════════════════
 *
 * Servo sweep: 30° (far left) → 90° (forward) → 150° (far right)
 * Display arc: 120° forward-facing, centered at 12 o'clock
 *
 * THE MATH (Polar → Cartesian):
 *   rotation = servoAngle - 90       → -60° to +60° from forward
 *   angleRad = rotation × (π / 180)
 *   dotX = 50 + sin(angleRad) × ratio × radius   (+ = right)
 *   dotY = 50 - cos(angleRad) × ratio × radius   (- = up/forward)
 *
 * Previous bug: Extra -90° offset → (rotation - 90) in radians
 * caused all dots to appear rotated 90° clockwise (the "90-180°" issue).
 * ═══════════════════════════════════════════════════════════════════
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';

// Physical servo limits (SG90 sweep range in rover firmware)
const SERVO_MIN = 30;
const SERVO_MAX = 150;
const SWEEP_HALF = (SERVO_MAX - SERVO_MIN) / 2; // 60°
const MAX_RANGE_CM = 200;  // Maximum sonar detection range
const RADAR_RADIUS = 44;   // % of container used for dot placement (keeps dots inside circle)

export default function RadarOverlay({ radarAngle = 90, obstacleDist = 200 }) {
    // ─── Convert servo angle to visual rotation ───
    // servo 30° → -60° (left), servo 90° → 0° (forward/up), servo 150° → +60° (right)
    const rotation = Math.max(-SWEEP_HALF, Math.min(SWEEP_HALF, radarAngle - 90));

    // Threat classification
    const isThreat = obstacleDist < 40;
    const isWarning = obstacleDist < 100;

    // ─── LIDAR Point Cloud State ───
    const [points, setPoints] = useState([]);
    const idCounter = useRef(0);

    useEffect(() => {
        // Only plot if obstacle is within detectable range
        if (obstacleDist > 2 && obstacleDist < MAX_RANGE_CM) {
            setPoints(prev => {
                const next = [...prev];
                if (next.length > 35) next.shift(); // Cap for performance

                // Distance ratio: 0 = center (rover), 1 = edge of radar
                const ratio = Math.min(obstacleDist / MAX_RANGE_CM, 1.0);

                // ─── POLAR → CARTESIAN (THE FIX) ───
                // rotation is degrees from forward (0° = 12 o'clock)
                // In screen coords: Y increases downward, so -cos = upward
                const angleRad = rotation * (Math.PI / 180);
                const x = 50 + Math.sin(angleRad) * ratio * RADAR_RADIUS;
                const y = 50 - Math.cos(angleRad) * ratio * RADAR_RADIUS;

                next.push({
                    id: ++idCounter.current,
                    x,
                    y,
                    dist: obstacleDist,
                    threat: obstacleDist < 40,
                    warn: obstacleDist < 100,
                });

                return next;
            });
        }
    }, [radarAngle, obstacleDist, rotation]);

    // Decay: remove oldest point every 350ms for fade-out trail effect
    useEffect(() => {
        const iv = setInterval(() => {
            setPoints(p => (p.length > 0 ? p.slice(1) : p));
        }, 350);
        return () => clearInterval(iv);
    }, []);

    // Dynamic colors
    const beamColor = isThreat ? '#FF003C' : '#00FFA3';
    const glowRgba = isThreat ? 'rgba(255,0,60,' : 'rgba(0,255,163,';

    return (
        <div
            className="relative w-48 h-48 rounded-full overflow-hidden select-none"
            style={{
                border: `2px solid ${isThreat ? 'rgba(255,0,60,0.5)' : 'rgba(0,255,163,0.4)'}`,
                background: isThreat
                    ? 'radial-gradient(circle, rgba(255,0,60,0.06) 0%, rgba(2,2,2,0.97) 70%)'
                    : 'radial-gradient(circle, rgba(0,255,163,0.08) 0%, rgba(2,2,2,0.97) 70%)',
                boxShadow: `0 0 25px ${glowRgba}0.1), inset 0 0 15px ${glowRgba}0.04)`,
            }}
        >
            {/* ═══ RANGE RINGS ═══ */}
            <div className="absolute inset-0 rounded-full border border-[#00FFA3]/20" style={{ transform: 'scale(0.75)' }} />
            <div className="absolute inset-0 rounded-full border border-[#00FFA3]/20" style={{ transform: 'scale(0.50)' }} />
            <div className="absolute inset-0 rounded-full border border-dashed border-[#00FFA3]/15" style={{ transform: 'scale(0.25)' }} />

            {/* ═══ CROSSHAIRS ═══ */}
            {/* Forward center line (12 o'clock) */}
            <div
                className="absolute left-1/2 top-[6%] bottom-1/2 bg-[#00FFA3]/30"
                style={{ width: '1px', transform: 'translateX(-50%)' }}
            />
            {/* Lateral center line */}
            <div
                className="absolute top-1/2 left-[6%] right-[6%] bg-[#00FFA3]/20"
                style={{ height: '1px', transform: 'translateY(-50%)' }}
            />

            {/* ═══ ARC BOUNDARY LINES (±60° from forward) ═══ */}
            <div
                className="absolute top-1/2 left-1/2 bg-[#00FFA3]/15"
                style={{
                    width: '1px', height: '44%',
                    transformOrigin: 'center bottom',
                    transform: `translate(-50%, -100%) rotate(-${SWEEP_HALF}deg)`,
                }}
            />
            <div
                className="absolute top-1/2 left-1/2 bg-[#00FFA3]/15"
                style={{
                    width: '1px', height: '44%',
                    transformOrigin: 'center bottom',
                    transform: `translate(-50%, -100%) rotate(${SWEEP_HALF}deg)`,
                }}
            />

            {/* ═══ SWEEP AFTERGLOW (translucent trailing wedge) ═══ */}
            <div
                className="absolute top-1/2 left-1/2 pointer-events-none"
                style={{
                    width: '24px',
                    height: '44%',
                    transformOrigin: 'center bottom',
                    transform: `translate(-50%, -100%) rotate(${rotation - 8}deg)`,
                    transition: 'transform 0.15s linear',
                    background: `linear-gradient(to top, ${glowRgba}0.12), ${glowRgba}0.03), transparent)`,
                    borderRadius: '40% 40% 0 0',
                    opacity: 0.6,
                }}
            />

            {/* ═══ SWEEP LINE (main beam from center upward) ═══ */}
            <motion.div
                animate={{ rotate: rotation }}
                transition={{ type: 'tween', ease: 'linear', duration: 0.1 }}
                className="absolute top-1/2 left-1/2"
                style={{
                    width: '2px',
                    height: '44%',
                    transformOrigin: 'center bottom',
                    transform: 'translate(-50%, -100%)',
                    background: `linear-gradient(to top, ${beamColor}, ${beamColor}88, transparent)`,
                    boxShadow: `0 0 8px ${beamColor}66`,
                }}
            />

            {/* ═══ LIDAR POINT CLOUD ═══ */}
            {/* 🛡️ ELITE FIX: Replaced AnimatePresence + motion.div with CSS transitions — 35 points at 10Hz was causing massive animation churn */}
            {points.map((pt, i) => {
                const freshness = (i + 1) / points.length;
                const dotColor = pt.threat ? '#FF003C' : pt.warn ? '#FFAA00' : '#00FFA3';
                const dotSize = pt.threat ? 7 : pt.warn ? 5.5 : 4;

                return (
                    <div
                        key={pt.id}
                        className="absolute rounded-full"
                        style={{
                            left: `${pt.x}%`,
                            top: `${pt.y}%`,
                            width: `${dotSize}px`,
                            height: `${dotSize}px`,
                            transform: 'translate(-50%, -50%)',
                            opacity: 0.3 + freshness * 0.7,
                            background: dotColor,
                            boxShadow: `0 0 ${pt.threat ? 10 : 5}px ${dotColor}`,
                            filter: `blur(${pt.threat ? 0 : 0.5}px)`,
                            transition: 'opacity 0.2s ease-out, transform 0.2s ease-out',
                        }}
                    />
                );
            })}

            {/* ═══ CENTER PIVOT DOT ═══ */}
            <div
                className="absolute top-1/2 left-1/2 rounded-full"
                style={{
                    width: '10px',
                    height: '10px',
                    transform: 'translate(-50%, -50%)',
                    background: isThreat ? '#FF003C' : '#00FFA3',
                    boxShadow: `0 0 10px ${isThreat ? '#FF003C' : '#00FFA3'}`,
                }}
            />

            {/* ═══ DISTANCE READOUT ═══ */}
            <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 pointer-events-none">
                <span className={`text-[8px] font-mono font-bold tracking-wider ${isThreat ? 'text-[#FF003C] animate-pulse'
                        : isWarning ? 'text-[#FFAA00]'
                            : 'text-[#00FFA3]/50'
                    }`}>
                    {obstacleDist < MAX_RANGE_CM ? `${Math.round(obstacleDist)}cm` : 'CLR'}
                </span>
            </div>

            {/* ═══ ANGLE READOUT ═══ */}
            <div className="absolute top-1.5 left-1/2 -translate-x-1/2 pointer-events-none">
                <span className="text-[7px] font-mono text-[#00FFA3]/35 tracking-wider">
                    {Math.round(radarAngle)}°
                </span>
            </div>

            {/* ═══ RANGE MARKERS ═══ */}
            <div className="absolute left-1/2 -translate-x-1/2 pointer-events-none" style={{ top: '14%' }}>
                <span className="text-[5px] font-mono text-[#00FFA3]/20">2m</span>
            </div>
            <div className="absolute left-1/2 -translate-x-1/2 pointer-events-none" style={{ top: '32%' }}>
                <span className="text-[5px] font-mono text-[#00FFA3]/15">1m</span>
            </div>

            {/* ═══ THREAT LABEL ═══ */}
            {isThreat && (
                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 pointer-events-none">
                    <span className="text-[7px] font-mono font-bold text-[#FF003C] animate-pulse tracking-[0.15em]">
                        THREAT
                    </span>
                </div>
            )}
        </div>
    );
}
