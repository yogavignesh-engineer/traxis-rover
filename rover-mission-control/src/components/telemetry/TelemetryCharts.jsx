/**
 * ═══════════════════════════════════════════════════════════════════
 * 📊 REAL-TIME TELEMETRY CHARTS — Rolling 60-second Live Graphs
 * ═══════════════════════════════════════════════════════════════════
 * 
 * Features:
 * - Speed, Battery, Obstacle Distance, Heading graphs
 * - Smooth 60-second rolling window
 * - Tactical cyberpunk styling to match TRAXIS theme
 * - Minimal overhead (requestAnimationFrame throttled)
 */

import React, { useState, useEffect, useRef } from 'react';
import {
    LineChart, Line, XAxis, YAxis, CartesianGrid,
    ResponsiveContainer, Area, AreaChart, Tooltip
} from 'recharts';
import { motion } from 'framer-motion';
import { Activity, Battery, Radar, Compass } from 'lucide-react';
import useRoverStore from '../../stores/useRoverStore';

const MAX_POINTS = 60; // 60 seconds of data at 1Hz

const CHART_CONFIGS = [
    {
        key: 'speed',
        label: 'VELOCITY',
        unit: 'm/s',
        icon: Activity,
        color: '#ccff00',
        fill: 'rgba(204,255,0,0.08)',
        domain: [0, 3],
        decimals: 2
    },
    {
        key: 'battery',
        label: 'POWER',
        unit: '%',
        icon: Battery,
        color: '#00FFA3',
        fill: 'rgba(0,255,163,0.08)',
        domain: [0, 100],
        decimals: 0
    },
    {
        key: 'obstacleDist',
        label: 'SONAR',
        unit: 'cm',
        icon: Radar,
        color: '#FF003C',
        fill: 'rgba(255,0,60,0.08)',
        domain: [0, 400],
        decimals: 0
    },
    {
        key: 'heading',
        label: 'HEADING',
        unit: '°',
        icon: Compass,
        color: '#00E5FF',
        fill: 'rgba(0,229,255,0.08)',
        domain: [0, 360],
        decimals: 0
    }
];

const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    return (
        <div className="bg-[#0A0F1A]/95 border border-white/10 px-2 py-1 rounded text-[8px] font-mono backdrop-blur-sm">
            <span className="text-white/50">{label}s</span>
            <span className="ml-2 text-white font-bold">{payload[0]?.value?.toFixed(1)}</span>
        </div>
    );
};

function MiniChart({ config, data, expanded }) {
    const Icon = config.icon;
    const latestValue = data.length > 0 ? data[data.length - 1][config.key] : 0;

    if (!expanded) {
        // Compact mini-bar view
        return (
            <div className="flex items-center gap-2 py-1">
                <Icon size={10} style={{ color: config.color }} className="flex-shrink-0" />
                <span className="text-[8px] font-mono text-white/40 w-12 tracking-wider">{config.label}</span>
                <div className="flex-1 h-[3px] bg-white/5 rounded-full overflow-hidden">
                    <div
                        className="h-full rounded-full transition-all duration-500 ease-out"
                        style={{
                            background: config.color,
                            width: `${Math.min((latestValue / (config.domain[1] || 1)) * 100, 100)}%`
                        }}
                    />
                </div>
                <span className="text-[9px] font-mono font-bold tabular-nums w-14 text-right" style={{ color: config.color }}>
                    {latestValue?.toFixed(config.decimals)} <span className="text-white/30 text-[7px]">{config.unit}</span>
                </span>
            </div>
        );
    }

    // Expanded chart view
    return (
        <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="py-1"
        >
            <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5">
                    <Icon size={10} style={{ color: config.color }} />
                    <span className="text-[8px] font-mono text-white/40 tracking-wider">{config.label}</span>
                </div>
                <span className="text-[10px] font-mono font-bold tabular-nums" style={{ color: config.color }}>
                    {latestValue?.toFixed(config.decimals)}{config.unit}
                </span>
            </div>
            <div className="h-14 w-full">
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data} margin={{ top: 2, right: 2, left: -25, bottom: 0 }}>
                        <defs>
                            <linearGradient id={`grad-${config.key}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={config.color} stopOpacity={0.3} />
                                <stop offset="100%" stopColor={config.color} stopOpacity={0} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" />
                        <XAxis
                            dataKey="time"
                            tick={false}
                            axisLine={{ stroke: 'rgba(255,255,255,0.05)' }}
                            tickLine={false}
                        />
                        <YAxis
                            domain={config.domain}
                            tick={{ fill: 'rgba(255,255,255,0.15)', fontSize: 7, fontFamily: 'JetBrains Mono, monospace' }}
                            axisLine={false}
                            tickLine={false}
                            width={30}
                        />
                        <Tooltip content={<CustomTooltip />} />
                        <Area
                            type="monotone"
                            dataKey={config.key}
                            stroke={config.color}
                            strokeWidth={1.5}
                            fill={`url(#grad-${config.key})`}
                            dot={false}
                            isAnimationActive={false}
                        />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        </motion.div>
    );
}

// ⚡ Zustand Atomic Selectors — subscribes to only 4 fields needed for charting.
// When lat/lng/status change, this component does NOT re-render.
export default function TelemetryCharts() {
    const speed = useRoverStore(s => s.telemetry.speed) ?? 0;
    const battery = useRoverStore(s => s.telemetry.battery) ?? 0;
    const obstacleDist = useRoverStore(s => s.telemetry.obstacleDist) ?? 999;
    const heading = useRoverStore(s => s.telemetry.heading) ?? 0;
    const connected = useRoverStore(s => s.connected);

    const [chartData, setChartData] = useState([]);
    const [expanded, setExpanded] = useState(false);
    const timeRef = useRef(0);
    const lastUpdateRef = useRef(0);

    // Append telemetry data at 1Hz
    // FIX-P2-04: Refactored to only append data every 1000ms using an actual interval
    // rather than depending on component re-renders to advance the throttle check.
    useEffect(() => {
        if (!connected) return;

        const interval = setInterval(() => {
            timeRef.current += 1;
            setChartData(prev => {
                // Read from Zustand directly inside the interval to guarantee fresh data
                // without needing to add them to the useEffect dependency array
                const currentSpeed = useRoverStore.getState().telemetry.speed ?? 0;
                const currentBattery = useRoverStore.getState().telemetry.battery ?? 0;
                const currentObstacleDist = useRoverStore.getState().telemetry.obstacleDist ?? 999;
                const currentHeading = useRoverStore.getState().telemetry.heading ?? 0;

                const newPoint = {
                    time: timeRef.current,
                    speed: currentSpeed,
                    battery: currentBattery,
                    obstacleDist: currentObstacleDist,
                    heading: currentHeading
                };
                const updated = [...prev, newPoint];
                return updated.length > MAX_POINTS ? updated.slice(-MAX_POINTS) : updated;
            });
        }, 1000); // Exactly 1Hz

        return () => clearInterval(interval);
    }, [connected]);


    return (
        <div className="ultra-panel ultra-panel-elevated cin-interactive cin-depth-shadow p-0 w-full">
            {/* Header */}
            <div
                className="ultra-header cursor-pointer select-none"
                onClick={() => setExpanded(!expanded)}
            >
                <span className="ultra-header-title">
                    <Activity size={12} /> TELEMETRY
                </span>
                <span className="text-[8px] font-mono text-white/30">
                    {expanded ? '▼' : '▶'} {chartData.length}s
                </span>
            </div>

            <div className="p-3 space-y-1">
                {CHART_CONFIGS.map(config => (
                    <MiniChart
                        key={config.key}
                        config={config}
                        data={chartData}
                        expanded={expanded}
                    />
                ))}
            </div>
        </div>
    );
}
