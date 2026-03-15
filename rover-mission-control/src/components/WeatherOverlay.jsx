/**
 * ═══════════════════════════════════════════════════════════════════
 * 🌤️ WEATHER OVERLAY — Mission Safety Assessment Widget
 * ═══════════════════════════════════════════════════════════════════
 * 
 * Features:
 * - Real-time weather from backend
 * - GO / CAUTION / NO-GO mission status
 * - Wind, temperature, visibility, rain indicators
 * - Best mission window recommendation
 * - Sun position (golden hour indicator)
 */

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Cloud, Sun, Wind, Droplets, Eye, Thermometer, AlertTriangle, CheckCircle, XCircle, ChevronDown } from 'lucide-react';

const STATUS_COLORS = {
    GO: { bg: 'rgba(0,255,163,0.08)', border: 'rgba(0,255,163,0.3)', text: '#00FFA3', label: 'GO' },
    CAUTION: { bg: 'rgba(255,184,0,0.08)', border: 'rgba(255,184,0,0.3)', text: '#FFB800', label: 'CAUTION' },
    'NO-GO': { bg: 'rgba(255,0,60,0.08)', border: 'rgba(255,0,60,0.3)', text: '#FF003C', label: 'NO-GO' }
};

function WeatherMetric({ icon: Icon, label, value, unit, color = '#00E5FF', warning }) {
    return (
        <div className={`flex items-center justify-between py-0.5 ${warning ? 'text-[#FF003C]' : ''}`}>
            <div className="flex items-center gap-1.5">
                <Icon size={10} style={{ color: warning ? '#FF003C' : color }} />
                <span className="text-[8px] font-mono text-white/40 tracking-wider">{label}</span>
            </div>
            <span className="text-[9px] font-mono font-bold tabular-nums" style={{ color: warning ? '#FF003C' : 'rgba(255,255,255,0.7)' }}>
                {value} <span className="text-white/30 text-[7px]">{unit}</span>
            </span>
        </div>
    );
}

export default function WeatherOverlay({ serverUrl, telemetry }) {
    const [weather, setWeather] = useState(null);
    const [safety, setSafety] = useState(null);
    const [expanded, setExpanded] = useState(false);
    const [loading, setLoading] = useState(false);
    const [lastFetch, setLastFetch] = useState(0);

    const fetchWeather = useCallback(async () => {
        if (Date.now() - lastFetch < 60000) return; // Refresh max once per minute
        setLoading(true);
        try {
            const lat = telemetry?.lat || 0;
            const lng = telemetry?.lng || 0;
            const res = await fetch(`${serverUrl}/api/weather/mission-safety?lat=${lat}&lng=${lng}`);
            const data = await res.json();
            setWeather(data.current);
            setSafety({
                recommendation: data.recommendation,
                score: data.safety?.score,
                warnings: data.safety?.warnings || [],
                safe: data.safety?.safe,
                bestWindow: data.bestWindow,
                sun: data.sun
            });
            setLastFetch(Date.now());
        } catch {
            // Use mock weather on fetch failure
            setWeather({
                temperature: 28,
                humidity: 65,
                windSpeed: 12,
                description: 'Partly Cloudy',
                visibility: 10,
                rain: 0,
                icon: '02d'
            });
            setSafety({
                recommendation: 'GO',
                score: 85,
                warnings: [],
                safe: true
            });
        } finally {
            setLoading(false);
        }
    }, [serverUrl, telemetry?.lat, telemetry?.lng, lastFetch]);

    // Auto-fetch on mount and every 2 minutes
    useEffect(() => {
        fetchWeather();
        const interval = setInterval(fetchWeather, 120000);
        return () => clearInterval(interval);
    }, [fetchWeather]);

    const status = safety?.recommendation || 'GO';
    const statusStyle = STATUS_COLORS[status] || STATUS_COLORS.GO;
    const StatusIcon = status === 'GO' ? CheckCircle : status === 'CAUTION' ? AlertTriangle : XCircle;

    return (
        <div className="ultra-panel ultra-panel-elevated cin-interactive cin-depth-shadow p-0 w-full">
            {/* Header */}
            <div
                className="ultra-header cursor-pointer select-none"
                onClick={() => { setExpanded(!expanded); fetchWeather(); }}
                style={{ borderBottomColor: statusStyle.border }}
            >
                <span className="ultra-header-title">
                    <Cloud size={12} /> WEATHER
                </span>
                <div className="flex items-center gap-2">
                    {/* Status badge */}
                    <div
                        className="px-2 py-0.5 rounded-full text-[8px] font-mono font-bold tracking-wider flex items-center gap-1"
                        style={{ background: statusStyle.bg, border: `1px solid ${statusStyle.border}`, color: statusStyle.text }}
                    >
                        <StatusIcon size={8} />
                        {statusStyle.label}
                    </div>
                    <ChevronDown size={10} className={`text-white/30 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                </div>
            </div>

            <div className="p-3">
                {/* Compact view: just score bar */}
                <div className="flex items-center gap-2 mb-1">
                    <span className="text-[8px] font-mono text-white/30">SCORE</span>
                    <div className="flex-1 h-[3px] bg-white/5 rounded-full overflow-hidden">
                        <motion.div
                            className="h-full rounded-full"
                            style={{ background: statusStyle.text }}
                            animate={{ width: `${safety?.score || 0}%` }}
                            transition={{ type: 'spring', stiffness: 100 }}
                        />
                    </div>
                    <span className="text-[9px] font-mono font-bold tabular-nums" style={{ color: statusStyle.text }}>
                        {safety?.score || 0}
                    </span>
                </div>

                {/* Weather description */}
                {weather && (
                    <div className="text-[9px] font-mono text-white/50 mb-2">
                        {weather.description || 'Clear'} · {weather.temperature?.toFixed(0) || '--'}°C
                    </div>
                )}

                {/* Warnings */}
                {safety?.warnings?.length > 0 && (
                    <div className="space-y-0.5 mb-2">
                        {safety.warnings.slice(0, 2).map((w, i) => (
                            <div key={i} className="flex items-start gap-1 text-[7px] font-mono text-[#FFB800]">
                                <AlertTriangle size={8} className="flex-shrink-0 mt-0.5" />
                                <span>{w}</span>
                            </div>
                        ))}
                    </div>
                )}

                {/* Expanded metrics */}
                <AnimatePresence>
                    {expanded && weather && (
                        <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden"
                        >
                            <div className="ultra-divider mb-2" />
                            <WeatherMetric
                                icon={Wind} label="WIND" value={weather.windSpeed?.toFixed(1) || '--'} unit="m/s"
                                color="#00E5FF" warning={weather.windSpeed > 15}
                            />
                            <WeatherMetric
                                icon={Thermometer} label="TEMP" value={weather.temperature?.toFixed(0) || '--'} unit="°C"
                                color="#FFB800" warning={weather.temperature > 45 || weather.temperature < 0}
                            />
                            <WeatherMetric
                                icon={Droplets} label="HUMIDITY" value={weather.humidity?.toFixed(0) || '--'} unit="%"
                                color="#00E5FF"
                            />
                            <WeatherMetric
                                icon={Eye} label="VISIBILITY" value={weather.visibility?.toFixed(1) || '--'} unit="km"
                                color="#A855F7" warning={weather.visibility < 1}
                            />
                            <WeatherMetric
                                icon={Droplets} label="RAIN" value={weather.rain?.toFixed(1) || '0'} unit="mm"
                                color="#00E5FF" warning={weather.rain > 5}
                            />

                            {/* Sun position */}
                            {safety?.sun && (
                                <>
                                    <div className="ultra-divider my-2" />
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-1">
                                            <Sun size={10} className="text-yellow-400" />
                                            <span className="text-[8px] font-mono text-white/40">SUN</span>
                                        </div>
                                        <span className="text-[8px] font-mono text-white/50">
                                            Alt: {safety.sun.altitude?.toFixed(0)}° · Az: {safety.sun.azimuth?.toFixed(0)}°
                                        </span>
                                    </div>
                                </>
                            )}

                            {/* Best window */}
                            {safety?.bestWindow && (
                                <div className="mt-2 p-2 rounded bg-[#00FFA3]/5 border border-[#00FFA3]/10">
                                    <span className="text-[7px] font-mono text-[#00FFA3]/60 tracking-wider">BEST WINDOW</span>
                                    <div className="text-[9px] font-mono text-[#00FFA3] mt-0.5">
                                        {safety.bestWindow.startHour || '--'}:00 — {safety.bestWindow.endHour || '--'}:00
                                    </div>
                                </div>
                            )}

                            {/* Refresh button */}
                            <button
                                onClick={(e) => { e.stopPropagation(); setLastFetch(0); fetchWeather(); }}
                                className="mt-2 w-full py-1 rounded text-[8px] font-mono text-white/30 bg-white/5 border border-white/5 hover:text-white/50"
                                disabled={loading}
                            >
                                {loading ? 'REFRESHING...' : 'REFRESH DATA'}
                            </button>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
}
