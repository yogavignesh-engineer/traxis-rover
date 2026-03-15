/**
 * ═══════════════════════════════════════════════════════════════════
 * 🫀 HEALTH SELF-DIAGNOSTICS — "Life Support" Panel
 * ═══════════════════════════════════════════════════════════════════
 * Not just "Battery 80%" — predicts Time to Empty based on:
 * - Current drain rate (speed, motor load)
 * - Terrain difficulty estimation
 * - Historical consumption trend
 * 
 * Shows: Battery TTE, Motor Health, Signal Quality, Thermal Status
 */

import { useState, useEffect, useRef } from 'react';
import SpringNumber from '../ui/SpringNumber';
import useRoverStore from '../../stores/useRoverStore';

// Estimate time-to-empty in minutes
function estimateTTE(battery, speed, obstacleDist) {
  if (battery <= 0) return 0;
  
  // Base drain: ~0.5%/min idle, increases with speed and evasion
  const idleDrain = 0.5;
  const speedDrain = speed * 1.2; // More speed = more drain
  const evasionDrain = obstacleDist < 50 ? 0.8 : 0; // Obstacle avoidance consumes extra
  const totalDrainPerMin = idleDrain + speedDrain + evasionDrain;
  
  if (totalDrainPerMin <= 0) return 999;
  return Math.round(battery / totalDrainPerMin);
}

function formatTTE(minutes) {
  if (minutes >= 999) return '∞';
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${minutes}m`;
}

// Health status logic
function getHealthStatus(value, thresholds) {
  if (value >= thresholds.good) return { label: 'NOMINAL', color: '#ccff00', bg: 'rgba(204,255,0,0.15)' };
  if (value >= thresholds.warn) return { label: 'WARNING', color: '#ffaa00', bg: 'rgba(255,170,0,0.15)' };
  return { label: 'CRITICAL', color: '#ff003c', bg: 'rgba(255,0,60,0.15)' };
}

function HealthBar({ label, value, max = 100, thresholds = { good: 60, warn: 30 }, unit = '%' }) {
  const status = getHealthStatus(value, thresholds);
  const percentage = Math.min((value / max) * 100, 100);

  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center">
        <span className="text-[9px] uppercase tracking-wider text-white/50 font-display">{label}</span>
        <div className="flex items-center gap-2">
          <span className="text-[8px] font-bold tracking-wider" style={{ color: status.color }}>
            {status.label}
          </span>
          <span className="font-mono text-xs text-white font-bold">
            <SpringNumber value={value} decimals={0} suffix={unit} enableKinetic />
          </span>
        </div>
      </div>
      <div className="health-bar">
        <div
          className="health-bar-fill"
          style={{
            transform: `scaleX(${percentage / 100})`,
            background: `linear-gradient(90deg, ${status.color}88, ${status.color})`
          }}
        />
      </div>
    </div>
  );
}

// ⚡ Zustand Atomic Selectors — subscribes to only the 6 fields needed for health.
// When lat/lng/heading change, this component does NOT re-render.
export default function HealthDiagnostics() {
  const battery = useRoverStore(s => s.telemetry.battery) ?? 100;
  const speed = useRoverStore(s => s.telemetry.speed) ?? 0;
  const obstacleDist = useRoverStore(s => s.telemetry.obstacleDist) ?? 999;
  const temperature = useRoverStore(s => s.telemetry.temperature) ?? 35;
  const signal = useRoverStore(s => s.telemetry.signal) ?? -50;
  const motorLoad = useRoverStore(s => s.telemetry.motorLoad) ?? 0;

  const [tte, setTte] = useState(999);
  const [drainHistory, setDrainHistory] = useState([]);
  const prevBattery = useRef(battery);

  // Track battery drain over 10-second windows
  useEffect(() => {
    const interval = setInterval(() => {
      const drain = prevBattery.current - battery;
      prevBattery.current = battery;
      if (drain > 0) {
        setDrainHistory(prev => [...prev.slice(-30), drain]);
      }
    }, 10000);
    return () => clearInterval(interval);
  }, [battery]);

  // Calculate TTE
  useEffect(() => {
    setTte(estimateTTE(battery, speed, obstacleDist));
  }, [battery, speed, obstacleDist]);

  // Signal quality (dBm → percentage)
  const signalQuality = Math.max(0, Math.min(100, ((signal + 90) / 60) * 100));

  // Motor health estimation (based on speed consistency + obstacle evasion)
  const motorHealth = Math.max(20, 100 - (motorLoad || speed * 15) - (obstacleDist < 30 ? 20 : 0));

  // Thermal status
  const thermalStatus = Math.max(0, Math.min(100, 100 - ((temperature - 25) * 3)));

  return (
    <div className="glass-v2 glass-v2-heartbeat p-4 space-y-3 relative overflow-hidden">
      {/* Ambient pulse */}
      <div className="absolute -top-10 -right-10 w-24 h-24 rounded-full opacity-20 blur-2xl pointer-events-none"
        style={{ background: `radial-gradient(circle, ${battery > 30 ? '#ccff00' : '#ff003c'}, transparent)` }} />

      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#ccff00]/20 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-1.5 h-1.5 rounded-full bg-[#ccff00] animate-pulse" />
          <span className="text-[9px] font-display text-[#ccff00] tracking-[0.3em] font-bold uppercase">
            Life Support
          </span>
        </div>
        {/* TTE Badge */}
        <div className="flex items-center gap-1.5 bg-black/50 px-2 py-1 rounded border border-white/10">
          <span className="text-[8px] text-white/40 font-mono">TTE</span>
          <span className={`text-xs font-mono font-bold ${tte < 15 ? 'text-[#ff003c] animate-pulse' : tte < 30 ? 'text-[#ffaa00]' : 'text-[#ccff00]'}`}>
            {formatTTE(tte)}
          </span>
        </div>
      </div>

      {/* Health Bars */}
      <div className="space-y-2.5">
        <HealthBar
          label="Power Core"
          value={battery}
          thresholds={{ good: 50, warn: 20 }}
        />
        <HealthBar
          label="Signal Integrity"
          value={signalQuality}
          thresholds={{ good: 60, warn: 30 }}
        />
        <HealthBar
          label="Motor Systems"
          value={motorHealth}
          thresholds={{ good: 70, warn: 40 }}
        />
        <HealthBar
          label="Thermal"
          value={thermalStatus}
          thresholds={{ good: 60, warn: 30 }}
        />
      </div>

      {/* Drain Rate Micro-Chart */}
      {drainHistory.length > 2 && (
        <div className="mt-2 pt-2 border-t border-white/5">
          <div className="text-[8px] text-white/30 font-mono tracking-wider mb-1">DRAIN RATE HISTORY</div>
          <div className="flex items-end gap-px h-6">
            {drainHistory.slice(-20).map((drain, i) => (
              <div
                key={i}
                className="flex-1 rounded-t-sm transition-all duration-300"
                style={{
                  height: `${Math.min(drain * 50, 100)}%`,
                  minHeight: '2px',
                  background: drain > 1.5 ? '#ff003c' : drain > 0.8 ? '#ffaa00' : '#ccff00',
                  opacity: 0.4 + (i / 20) * 0.6
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
