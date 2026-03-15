/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * 🔋 BATTERY PREDICTION WIDGET — Shows estimated time remaining
 * ═══════════════════════════════════════════════════════════════════════════════
 * ENHANCEMENT 14: Displays "Estimated X min remaining" from firmware drain rate
 */

import React from 'react';
import { Battery, BatteryLow, BatteryWarning, Clock, Zap, TrendingDown } from 'lucide-react';

export default function BatteryPredictionWidget({ telemetry }) {
    const battery = telemetry?.battery ?? 0;
    const batteryMinutes = telemetry?.batteryMinutes ?? -1;
    const batteryVoltage = telemetry?.batteryVoltage ?? 0;
    const obstaclesFound = telemetry?.obstaclesFound ?? 0;

    const getBatteryColor = () => {
        if (battery > 60) return 'text-green-400';
        if (battery > 30) return 'text-yellow-400';
        if (battery > 15) return 'text-orange-400';
        return 'text-red-400';
    };

    const getBatteryIcon = () => {
        if (battery > 30) return Battery;
        if (battery > 15) return BatteryLow;
        return BatteryWarning;
    };

    const BattIcon = getBatteryIcon();

    const formatTime = (minutes) => {
        if (minutes < 0) return 'Calculating...';
        if (minutes > 120) return `${Math.round(minutes / 60)}h ${Math.round(minutes % 60)}m`;
        return `${Math.round(minutes)} min`;
    };

    return (
        <div className="bg-white/5 backdrop-blur-md rounded-xl p-3 border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <BattIcon size={16} className={getBatteryColor()} />
                    <span className={`text-lg font-bold ${getBatteryColor()}`}>{(battery ?? 0).toFixed(0)}%</span>
                </div>
                {batteryVoltage > 0 && (
                    <span className="text-white/40 text-xs font-mono">{(batteryVoltage ?? 0).toFixed(2)}V</span>
                )}
            </div>

            {/* Battery bar */}
            <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                    className={`h-full rounded-full transition-all duration-1000 ${battery > 60 ? 'bg-green-400' : battery > 30 ? 'bg-yellow-400' : battery > 15 ? 'bg-orange-400' : 'bg-red-400'
                        }`}
                    style={{ width: `${battery}%` }}
                />
            </div>

            {/* Time prediction */}
            <div className="flex items-center gap-1.5 text-xs">
                <Clock size={12} className="text-cyan-400" />
                <span className="text-white/70">
                    {batteryMinutes >= 0 ? (
                        <><span className="text-white font-semibold">{formatTime(batteryMinutes)}</span> remaining</>
                    ) : (
                        <span className="text-white/40">Estimating...</span>
                    )}
                </span>
            </div>

            {/* Obstacles found */}
            {obstaclesFound > 0 && (
                <div className="flex items-center gap-1.5 text-xs">
                    <TrendingDown size={12} className="text-orange-400" />
                    <span className="text-white/60">{obstaclesFound} obstacles mapped</span>
                </div>
            )}
        </div>
    );
}
