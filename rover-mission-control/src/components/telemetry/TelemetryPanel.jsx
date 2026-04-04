import React, { useState, useEffect, useRef } from 'react';
import { motion, useSpring, useTransform } from 'framer-motion';
import {
    Battery,
    Wifi,
    Navigation,
    Gauge,
    Clock,
    Radio,
    Satellite,
    Thermometer,
    Brain,
    Shield,
    AlertTriangle,

    Zap,
    Crosshair,
    Target
} from 'lucide-react';

import '../../styles/elite-animations.css';
import '../../styles/elite-v2.css';
import SpringNumber from '../ui/SpringNumber';
import { useSpatialTilt } from '../ui/SpatialHUD';

// Legacy AnimatedValue kept as fallback
function AnimatedValue({ value, decimals = 1, duration = 500 }) {
    const [displayValue, setDisplayValue] = useState(value);
    const previousValue = useRef(value);

    useEffect(() => {
        const startTime = Date.now();
        const startVal = previousValue.current;
        const endVal = value;

        const animate = () => {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            const current = startVal + (endVal - startVal) * eased;
            setDisplayValue(current);

            if (progress < 1) {
                requestAnimationFrame(animate);
            } else {
                previousValue.current = endVal;
            }
        };

        requestAnimationFrame(animate);
    }, [value, duration]);

    return <span className="tabular-nums transition-colors duration-300">{(displayValue ?? 0).toFixed(decimals)}</span>;
}

// Circular gauge component for speed with dopamine glow effects
function SpeedGauge({ value, max = 2 }) {
    const percentage = Math.min((value / max) * 100, 100);
    const circumference = 2 * Math.PI * 45;
    const strokeDashoffset = circumference - (percentage / 100) * circumference;

    return (
        <div className="relative w-32 h-32 group" data-magnetic>
            {/* Glow background — dopamine lime */}
            <div
                className="absolute inset-0 rounded-full opacity-30 blur-xl transition-opacity duration-500 group-hover:opacity-50"
                style={{ background: `radial-gradient(circle, rgba(204, 255, 0, ${0.2 + percentage * 0.005}) 0%, transparent 70%)` }}
            />
            {/* Background ring */}
            <svg className="w-full h-full transform -rotate-90 relative z-10">
                <circle
                    cx="64"
                    cy="64"
                    r="45"
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="8"
                />
                {/* Progress ring with dopamine gradient */}
                <circle
                    cx="64"
                    cy="64"
                    r="45"
                    fill="none"
                    stroke="url(#speedGradientV2)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    style={{
                        transition: 'stroke-dashoffset 0.8s cubic-bezier(0.34, 1.56, 0.64, 1)',
                        filter: 'drop-shadow(0 0 10px rgba(204, 255, 0, 0.6))'
                    }}
                />
                <defs>
                    <linearGradient id="speedGradientV2" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#ccff00" />
                        <stop offset="100%" stopColor="#ff00ff" />
                    </linearGradient>
                </defs>
            </svg>
            {/* Center content — SpringNumber */}
            <div className="absolute inset-0 flex flex-col items-center justify-center z-20">
                <span className="text-3xl font-bold text-white font-mono" style={{ textShadow: '0 0 12px rgba(204,255,0,0.6)' }}>
                    <SpringNumber value={value} decimals={1} enableKinetic />
                </span>
                <span className="text-xs text-[#ccff00] uppercase tracking-wider animate-pulse">m/s</span>
            </div>
            {/* Pulse ring on high speed — magenta */}
            {value > 1 && (
                <div className="absolute inset-0 rounded-full border-2 border-[#ff00ff]/30 animate-ping" />
            )}
        </div>
    );
}

// Battery indicator with dopamine fill and SpringNumber
function BatteryIndicator({ percentage }) {
    const getColor = () => {
        if (percentage > 60) return 'from-[#ccff00] to-[#88ff00]';
        if (percentage > 30) return 'from-[#ff00ff] to-[#ff6600]';
        return 'from-[#FF003C] to-[#ff0066]';
    };

    const getGlow = () => {
        if (percentage > 60) return '0 0 12px rgba(204, 255, 0, 0.5)';
        if (percentage > 30) return '0 0 12px rgba(255, 0, 255, 0.5)';
        return '0 0 15px rgba(255, 0, 60, 0.6)';
    };

    return (
        <div className="flex items-center gap-3 group">
            <div
                className="relative w-16 h-7 bg-white/10 rounded-md border border-white/20 overflow-hidden transition-all duration-300 group-hover:scale-105"
                style={{ boxShadow: getGlow() }}
            >
                {/* Battery tip */}
                <div className="absolute -right-1 top-1/2 -translate-y-1/2 w-1.5 h-3 bg-white/30 rounded-r" />
                {/* Fill with spring animation */}
                <motion.div
                    className={`h-full bg-gradient-to-r ${getColor()}`}
                    animate={{ width: `${percentage}%` }}
                    transition={{ type: 'spring', stiffness: 150, damping: 20 }}
                />
                {/* Shine effect with sweep animation */}
                <div
                    className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"
                    style={{
                        animation: 'shimmer 2s ease-in-out infinite',
                        transform: 'skewX(-20deg) translateX(-100%)'
                    }}
                />
                {/* Charging particles for low battery */}
                {percentage <= 20 && (
                    <div className="absolute inset-0 overflow-hidden">
                        <div className="absolute w-1 h-1 bg-[#FF003C] rounded-full animate-ping" style={{ left: '20%', top: '50%' }} />
                        <div className="absolute w-1 h-1 bg-[#FF003C] rounded-full animate-ping" style={{ left: '50%', top: '30%', animationDelay: '0.3s' }} />
                    </div>
                )}
            </div>
            <span className={`font-mono text-lg font-bold transition-all duration-300 ${percentage > 30 ? 'text-white' : 'text-[#FF003C] animate-pulse'}`}>
                <SpringNumber value={percentage} decimals={0} suffix="%" enableKinetic />
            </span>
        </div>
    );
}

// Signal strength bars — dopamine palette
function SignalBars({ strength }) {
    // strength is dBm, typically -30 to -90
    const bars = strength > -50 ? 4 : strength > -60 ? 3 : strength > -75 ? 2 : 1;

    return (
        <div className="flex items-end gap-0.5 h-5">
            {[1, 2, 3, 4].map((bar) => (
                <motion.div
                    key={bar}
                    className="w-1.5 rounded-sm"
                    animate={{
                        backgroundColor: bar <= bars
                            ? (bars <= 1 ? '#FF003C' : bars <= 2 ? '#ff00ff' : '#ccff00')
                            : 'rgba(255,255,255,0.15)',
                        boxShadow: bar <= bars
                            ? (bars <= 1 ? '0 0 8px rgba(255,0,60,0.5)' : bars <= 2 ? '0 0 8px rgba(255,0,255,0.5)' : '0 0 8px rgba(204,255,0,0.5)')
                            : 'none'
                    }}
                    transition={{ type: 'spring', stiffness: 200, damping: 20 }}
                    style={{ height: `${bar * 25}%` }}
                />
            ))}
        </div>
    );
}

// Navigation State Badge
function NavStateBadge({ state }) {
    const stateConfig = {
        'IDLE': { color: 'bg-gray-500', text: 'IDLE' },
        'ROTATING': { color: 'bg-yellow-500', text: 'ROTATING' },
        'NAVIGATING': { color: 'bg-cyan-500', text: 'NAV' },
        'AVOIDING': { color: 'bg-orange-500', text: 'AVOID' },
        'RECOVERY': { color: 'bg-purple-500', text: 'RECOVER' },
        'FAILSAFE': { color: 'bg-red-500 animate-pulse', text: 'FAILSAFE' },
        'COMPLETE': { color: 'bg-green-500', text: 'COMPLETE' },
    };
    const config = stateConfig[state] || { color: 'bg-gray-500', text: state };

    return (
        <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${config.color} text-white`}>
            {config.text}
        </span>
    );
}

// Behavior State Indicator
function BehaviorIndicator({ behavior }) {
    const behaviorConfig = {
        'CONFIDENT': { icon: '😎', color: 'text-green-400', label: 'Confident' },
        'CAUTIOUS': { icon: '🤔', color: 'text-yellow-400', label: 'Cautious' },
        'AGGRESSIVE': { icon: '😤', color: 'text-orange-400', label: 'Aggressive' },
        'LOST': { icon: '😰', color: 'text-red-400', label: 'Lost' },
    };
    const config = behaviorConfig[behavior] || { icon: '🤖', color: 'text-white', label: behavior };

    return (
        <div className="flex items-center gap-2">
            <span className="text-lg">{config.icon}</span>
            <span className={`text-sm font-medium ${config.color}`}>{config.label}</span>
        </div>
    );
}

// Confidence Meter
function ConfidenceMeter({ value }) {
    const getColor = () => {
        if (value > 70) return 'from-green-400 to-emerald-500';
        if (value > 40) return 'from-yellow-400 to-orange-500';
        return 'from-red-400 to-pink-500';
    };

    return (
        <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-white/50 uppercase">
                <span>Heuristic Confidence</span>
                <span className="font-mono">{(value ?? 0).toFixed(0)}%</span>
            </div>
            <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                    className={`h-full bg-gradient-to-r ${getColor()} transition-all duration-500`}
                    style={{ width: `${value}%` }}
                />
            </div>
        </div>
    );
}

// 🧠 DECISION EXPLAINER (AWARD-TIER FEATURE)
// "We implemented decision explainability to improve operator trust."
function DecisionExplainer({ reason }) {
    if (!reason) return null;

    // Determine icon and color based on decision content
    const getStyle = () => {
        if (reason.includes('safety') || reason.includes('Failsafe') || reason.includes('Critical'))
            return { icon: '🛡️', bg: 'bg-red-500/20', border: 'border-red-500/50', text: 'text-red-300' };
        if (reason.includes('Obstacle') || reason.includes('avoidance'))
            return { icon: '🚧', bg: 'bg-orange-500/20', border: 'border-orange-500/50', text: 'text-orange-300' };
        if (reason.includes('battery') || reason.includes('Low'))
            return { icon: '🔋', bg: 'bg-yellow-500/20', border: 'border-yellow-500/50', text: 'text-yellow-300' };
        if (reason.includes('rotating') || reason.includes('align'))
            return { icon: '🔄', bg: 'bg-blue-500/20', border: 'border-blue-500/50', text: 'text-blue-300' };
        if (reason.includes('Clear path') || reason.includes('proceeding'))
            return { icon: '✅', bg: 'bg-green-500/20', border: 'border-green-500/50', text: 'text-green-300' };
        if (reason.includes('complete'))
            return { icon: '🏆', bg: 'bg-cyan-500/20', border: 'border-cyan-500/50', text: 'text-cyan-300' };
        return { icon: '🤖', bg: 'bg-white/10', border: 'border-white/20', text: 'text-white/70' };
    };

    const style = getStyle();

    return (
        <div className={`${style.bg} ${style.border} border rounded-lg p-3 space-y-2`}>
            <div className="flex items-center gap-2">
                <span className="text-lg">{style.icon}</span>
                <span className="text-[10px] uppercase tracking-wider text-white/50 font-semibold">
                    AI Decision Reasoning
                </span>
            </div>
            <p className={`text-xs ${style.text} leading-relaxed font-medium`}>
                "{reason}"
            </p>
        </div>
    );
}

// Main telemetry panel
export default function TelemetryPanel({ roverData, distance, eta, socket, activeTarget }) {
    const {
        battery = 0,
        status = 'OFFLINE',
        signal = -90,
        speed = 0,
        heading = 0,
        gpsAccuracy = 0,
        temperature = 0,
        navState = 'IDLE',
        behavior = 'CONFIDENT',
        confidence = 100,
        gpsValid = true,
        driveMode = 'PRECISION',
        decisionReason = ''  // 🧠 DECISION EXPLAINABILITY
    } = roverData;

    const statusColors = {
        'ONLINE': 'text-green-400',
        'OFFLINE': 'text-red-400',
        'MOVING': 'text-cyan-400',
        'OBSTACLE': 'text-orange-400',
        'AVOIDING': 'text-orange-400',
        'FAILSAFE': 'text-red-400',
        'COMPLETE': 'text-green-400',
        'CONNECTING...': 'text-yellow-400'
    };

    // Failure injection handlers
    const injectFailure = (type) => {
        if (socket) {
            socket.emit('inject-failure', JSON.stringify({ type }));
        }
    };

    const { rotateX, rotateY } = useSpatialTilt(5); // Subtler tilt for side panels

    return (
        <motion.div
            style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
            className="thick-glass-neubrutalism p-5 w-80 space-y-5 relative overflow-hidden"
        >
            {/* Ambient glow effect — dopamine lime/magenta */}
            <div
                className="absolute -top-20 -right-20 w-40 h-40 rounded-full opacity-20 blur-3xl pointer-events-none"
                style={{
                    background: status === 'ONLINE' || status === 'MOVING'
                        ? 'radial-gradient(circle, rgba(0, 240, 255, 0.6) 0%, transparent 70%)'
                        : 'radial-gradient(circle, rgba(239, 68, 68, 0.4) 0%, transparent 70%)'
                }}
            />

            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#ccff00]/20 pb-3 relative z-10">
                <div className="flex items-center gap-2">
                    <div className={`w-2.5 h-2.5 rounded-full ${status === 'ONLINE' || status === 'MOVING'
                        ? 'status-online'
                        : status === 'OBSTACLE' || status === 'AVOIDING'
                            ? 'status-warning'
                            : 'status-offline'
                        }`} />
                    <span className="text-xs font-semibold uppercase tracking-widest text-white/60">
                        Telemetry
                    </span>
                </div>
                <span className={`text-sm font-bold uppercase tracking-wider transition-all duration-300 ${statusColors[status] || 'text-white'}`}>
                    {status}
                </span>
            </div>

            {/* Navigation State */}
            <div className="flex items-center justify-between mb-4">
                <NavStateBadge state={navState} />
            </div>

            {/* GPS COORDINATES BOX */}
            <div className="glass-panel-subtle p-3 mb-4 rounded border border-[#ccff00]/30">
                <div className="flex justify-between items-center mb-1">
                    <div className="flex items-center gap-1.5">
                        <Crosshair size={12} className="text-[#ccff00] animate-spin-slow" />
                        <span className="text-[10px] uppercase text-[#ccff00] font-bold tracking-wider">ROVER POS</span>
                    </div>
                    <span className="font-mono text-xs text-white tabular-nums">
                        {roverData.lat?.toFixed(5)}, {roverData.lng?.toFixed(5)}
                    </span>
                </div>

                <div className="h-px bg-white/10 my-1.5" />

                <div className="flex justify-between items-center">
                    <div className="flex items-center gap-1.5">
                        <Target size={12} className={activeTarget ? "text-[#ff00ff] animate-pulse" : "text-gray-500"} />
                        <span className={`text-[10px] uppercase font-bold tracking-wider ${activeTarget ? "text-[#ff00ff]" : "text-gray-500"}`}>
                            TARGET WP
                        </span>
                    </div>
                    <span className={`font-mono text-xs tabular-nums ${activeTarget ? "text-white" : "text-gray-600"}`}>
                        {activeTarget ? `${activeTarget.lat?.toFixed(5)}, ${activeTarget.lng?.toFixed(5)}` : "--.-----, --.-----"}
                    </span>
                </div>
            </div>

            {/* Speed Gauge */}
            <div className="flex items-center justify-center py-2">
                <SpeedGauge value={speed} max={2} />
            </div>

            {/* 🧠 DECISION EXPLAINER (AWARD-TIER) */}
            <DecisionExplainer reason={decisionReason} />

            {/* Stats Grid */}
            <div className="grid grid-cols-2 gap-4">
                {/* Battery */}
                <div className="glass-panel-subtle p-3">
                    <div className="flex items-center gap-2 mb-2">
                        <Battery size={14} className="text-[#ccff00]" />
                        <span className="text-[10px] uppercase tracking-wider text-white/50">Battery</span>
                    </div>
                    <BatteryIndicator percentage={battery} />
                </div>

                {/* Signal */}
                <div className="glass-panel-subtle p-3">
                    <div className="flex items-center gap-2 mb-2">
                        <Wifi size={14} className="text-[#ccff00]" />
                        <span className="text-[10px] uppercase tracking-wider text-white/50">Signal</span>
                    </div>
                    <div className="flex items-center gap-3">
                        <SignalBars strength={signal} />
                        <span className="font-mono text-sm text-white/70">{Math.round(signal)} dBm</span>
                    </div>
                </div>

                {/* Heading */}
                <div className="glass-panel-subtle p-3">
                    <div className="flex items-center gap-2 mb-2">
                        <Navigation size={14} className="text-[#ff00ff]" />
                        <span className="text-[10px] uppercase tracking-wider text-white/50">Heading</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="font-mono text-xl font-bold text-white">{heading.toFixed(0)}°</span>
                        <span className="text-xs text-white/40">{getCardinalDirection(heading)}</span>
                    </div>
                </div>

                {/* GPS */}
                <div className="glass-panel-subtle p-3">
                    <div className="flex items-center gap-2 mb-2">
                        <Satellite size={14} className={gpsValid ? "text-[#ccff00]" : "text-[#FF003C]"} />
                        <span className="text-[10px] uppercase tracking-wider text-white/50">GPS</span>
                        {!gpsValid && <span className="text-[8px] text-red-400 animate-pulse">LOST</span>}
                    </div>
                    <div className="flex items-center gap-2">
                        <motion.span 
                            animate={{ fontWeight: gpsValid ? [400, 700, 400] : 400 }}
                            transition={{ duration: 2, repeat: Infinity }}
                            className="font-mono text-xl text-white"
                        >
                            ±{gpsAccuracy.toFixed(1)}
                        </motion.span>
                        <span className="text-xs text-white/40">m</span>
                    </div>
                </div>
            </div>

            {/* Drive Mode */}
            <div className="glass-panel-subtle p-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <Brain size={14} className="text-purple-400" />
                    <span className="text-[10px] uppercase tracking-wider text-white/50">Drive Mode</span>
                </div>
                <span className="text-sm font-bold text-purple-400">{driveMode}</span>
            </div>

            {/* Distance & ETA — Spring-based */}
            {distance !== null && (
                <div className="glass-panel-subtle p-4">
                    <div className="flex items-center justify-between">
                        <div>
                            <div className="flex items-center gap-2 mb-1">
                                <Gauge size={14} className="text-[#ccff00]" />
                                <span className="text-[10px] uppercase tracking-wider text-white/50">Distance to Target</span>
                            </div>
                            <span className="font-mono text-2xl font-bold" style={{ color: '#ccff00', textShadow: '0 0 12px rgba(204,255,0,0.5)' }}>
                                {distance < 1000
                                    ? <><SpringNumber value={distance} decimals={1} enableKinetic /> m</>
                                    : <><SpringNumber value={distance / 1000} decimals={2} enableKinetic /> km</>
                                }
                            </span>
                        </div>
                        {eta && (
                            <div className="text-right">
                                <div className="flex items-center gap-2 mb-1 justify-end">
                                    <Clock size={14} className="text-[#ff00ff]" />
                                    <span className="text-[10px] uppercase tracking-wider text-white/50">ETA</span>
                                </div>
                                <span className="font-mono text-lg font-bold text-white">
                                    {formatETA(eta)}
                                </span>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Failure Injection (Demo Controls) */}
            <div className="border-t border-white/10 pt-4">
                <div className="flex items-center gap-2 mb-3">
                    <Shield size={14} className="text-orange-400" />
                    <span className="text-[10px] uppercase tracking-wider text-white/50">Failure Injection (Demo)</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                    <button
                        onClick={() => injectFailure('gps')}
                        className="px-3 py-2 bg-red-500/20 hover:bg-red-500/40 border border-red-500/50 rounded text-[10px] text-red-400 font-bold transition-colors"
                    >
                        🛰️ GPS Fail
                    </button>
                    <button
                        onClick={() => injectFailure('obstacle')}
                        className="px-3 py-2 bg-orange-500/20 hover:bg-orange-500/40 border border-orange-500/50 rounded text-[10px] text-orange-400 font-bold transition-colors"
                    >
                        🚧 Obstacle
                    </button>
                    <button
                        onClick={() => injectFailure('battery')}
                        className="px-3 py-2 bg-yellow-500/20 hover:bg-yellow-500/40 border border-yellow-500/50 rounded text-[10px] text-yellow-400 font-bold transition-colors"
                    >
                        🔋 Low Batt
                    </button>
                    <button
                        onClick={() => injectFailure('recover')}
                        className="px-3 py-2 bg-green-500/20 hover:bg-green-500/40 border border-green-500/50 rounded text-[10px] text-green-400 font-bold transition-colors"
                    >
                        ✅ Recover
                    </button>
                </div>
            </div>
        </motion.div>
    );
}

// Helper functions
function getCardinalDirection(degrees) {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const index = Math.round(degrees / 45) % 8;
    return directions[index];
}

function formatETA(seconds) {
    if (seconds < 60) return `${Math.round(seconds)}s`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
    return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

