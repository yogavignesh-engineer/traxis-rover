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

import { useState, useEffect, useRef, useMemo } from 'react';
import SpringNumber from '../ui/SpringNumber';
import useRoverStore from '../../stores/useRoverStore';
import HeartbeatWaveform from '../ui/HeartbeatWaveform';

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
  if (value >= thresholds.good) return { label: 'NOMINAL', color: 'var(--tx-cyan)', bg: 'rgba(0,242,255,0.15)' };
  if (value >= thresholds.warn) return { label: 'WARNING', color: 'var(--tx-orange)', bg: 'rgba(255,172,0,0.15)' };
  return { label: 'CRITICAL', color: 'var(--tx-crimson)', bg: 'rgba(255,42,74,0.15)' };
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
      <div className="liquid-bar mt-1 bg-white/5">
        <div
          className="liquid-bar-fill"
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
  const status = useRoverStore(s => s.telemetry.status) ?? 'IDLE';
  
  // Phase 8 + 9: Cinematic Physical Sensors
  const terrainRoughness = useRoverStore(s => s.telemetry.terrainRoughness) ?? 0;
  const [roughnessHistory, setRoughnessHistory] = useState(() => Array(20).fill(0));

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

  // Seismograph tracking (high frequency)
  useEffect(() => {
    let frameId;
    let lastUpdate = 0;
    const updateRoughness = () => {
       const now = Date.now();
       if (now - lastUpdate > 100) { // Update at 10Hz
         lastUpdate = now;
         const currentRough = useRoverStore.getState().telemetry.terrainRoughness || 0;
         setRoughnessHistory(prev => [...prev.slice(-19), currentRough]);
       }
       frameId = requestAnimationFrame(updateRoughness);
    };
    frameId = requestAnimationFrame(updateRoughness);
    return () => cancelAnimationFrame(frameId);
  }, []);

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

  // Kinematic Stress (Slip Ratio)
  // If moving, we expect ~0.4m/s. The slower we actually go while moving, the higher the slip.
  let slipRatio = 0;
  if (status === 'MOVING' && speed >= 0) {
     slipRatio = Math.max(0, Math.min(100, (1.0 - (speed / 0.4)) * 100));
     if (slipRatio > 95) slipRatio = 95; // cap to 95% unless completely stuck
  } else if (status === 'STUCK') {
     slipRatio = 100;
  }

  // Overall system health % for heartbeat rate
  const systemHealth = Math.min(battery, signalQuality, motorHealth, thermalStatus);
  
  // SVG Seismograph Path Generator
  const seismoPath = useMemo(() => {
      const w = 200;
      const h = 40;
      const len = roughnessHistory.length;
      // Roughness is typically 0-5 for smooth, >15 for high vibration
      const maxRough = 20; 
      
      return roughnessHistory.map((val, i) => {
          const x = (i / (len - 1)) * w;
          const clamped = Math.min(val, maxRough);
          const y = h - (clamped / maxRough) * h;
          return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
      }).join(' ');
  }, [roughnessHistory]);

  return (
    <div className="holo-panel hover-cast-glow p-4 space-y-3 relative overflow-hidden">
      {/* Ambient pulse */}
      <div className="absolute -top-10 -right-10 w-24 h-24 rounded-full opacity-20 blur-2xl pointer-events-none"
        style={{ background: `radial-gradient(circle, ${battery > 30 ? 'var(--tx-cyan)' : 'var(--tx-crimson)'}, transparent)` }} />

      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--tx-cyan)]/20 pb-2">
        <div className="flex items-center gap-3">
          <HeartbeatWaveform health={systemHealth} color="var(--tx-cyan)" width={32} height={16} />
          <span className="text-[9px] font-display text-[var(--tx-cyan)] tracking-[0.3em] font-bold uppercase phosphor-text">
            Life Support
          </span>
        </div>
        {/* TTE Badge */}
        <div className="flex items-center gap-1.5 bg-black/50 px-2 py-1 rounded border border-white/10 shadow-[0_0_10px_var(--tx-cyan-ambient)]">
          <span className="text-[8px] text-[var(--tx-text-secondary)] font-mono">TTE</span>
          <span className={`text-xs font-mono font-bold ${tte < 15 ? 'text-[var(--tx-crimson)] animate-pulse shadow-[0_0_8px_var(--tx-crimson-glow)]' : tte < 30 ? 'text-[var(--tx-orange)]' : 'text-[var(--tx-cyan)]'}`}>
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
        <div className="mt-2 pt-2 border-t border-[var(--tx-cyan-subtle)]">
          <div className="text-[8px] text-[var(--tx-text-secondary)] font-mono tracking-wider mb-1">DRAIN RATE HISTORY</div>
          <div className="flex items-end gap-px h-6">
            {drainHistory.slice(-20).map((drain, i) => (
              <div
                key={i}
                className="flex-1 rounded-t-[1px] transition-all duration-300"
                style={{
                  height: `${Math.min(drain * 50, 100)}%`,
                  minHeight: '2px',
                  background: drain > 1.5 ? 'var(--tx-crimson)' : drain > 0.8 ? 'var(--tx-orange)' : 'var(--tx-cyan)',
                  opacity: 0.4 + (i / 20) * 0.6
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* 🛡️ Phase 8: Kinematic Stress & Roughness Seismograph */}
      <div className="mt-4 pt-2 border-t border-white/10 relative">
        <div className="flex justify-between items-center mb-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-display text-[var(--tx-orange)] tracking-[0.2em] font-bold uppercase">
              KINEMATIC STRESS
            </span>
            {slipRatio > 50 && (
              <span className="text-[8px] bg-red-500/20 text-red-400 px-1 py-0.5 rounded animate-pulse border border-red-500/40">
                TRACTION LOSS
              </span>
            )}
          </div>
          <span className="text-[10px] font-mono text-[var(--tx-orange)] font-bold">
            <SpringNumber value={slipRatio} decimals={0} suffix="% SLIP" />
          </span>
        </div>
        
        {/* Slip Ratio Progress Bar */}
        <div className="liquid-bar bg-white/5 h-1.5 rounded-full overflow-hidden mb-3">
          <div
            className="h-full rounded-full transition-transform duration-500"
            style={{
              transform: `scaleX(${slipRatio / 100})`,
              transformOrigin: 'left',
              background: `linear-gradient(90deg, rgba(255,172,0,0.5), ${slipRatio > 60 ? 'var(--tx-crimson)' : 'var(--tx-orange)'})`
            }}
          />
        </div>

        {/* Real-time Seismograph SVG Plot */}
        <div className="h-10 bg-black/40 rounded border border-white/10 relative overflow-hidden flex items-end">
           <div className="absolute top-1 left-1 text-[7px] font-mono text-white/30 truncate">
             TERRAIN ROUGHNESS VAR: {terrainRoughness.toFixed(1)}
           </div>
           
           <svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 200 40">
              {/* Background grid lines */}
              <line x1="0" y1="20" x2="200" y2="20" stroke="rgba(255,255,255,0.05)" strokeWidth="1"/>
              
              <path
                d={seismoPath}
                fill="none"
                stroke={terrainRoughness > 10 ? "var(--tx-crimson)" : "var(--tx-cyan)"}
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
                className="transition-colors duration-300"
              />
              
              {/* Filled area under the curve */}
              <path
                d={`${seismoPath} L 200 40 L 0 40 Z`}
                fill={terrainRoughness > 10 ? "rgba(255,42,74,0.1)" : "rgba(0,242,255,0.1)"}
                className="transition-colors duration-300"
              />
           </svg>
        </div>
      </div>
    </div>
  );
}
