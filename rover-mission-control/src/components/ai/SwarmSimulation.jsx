/**
 * ═══════════════════════════════════════════════════════════════════
 * 🤖 SWARM FORMATION SIMULATOR — Virtual Companion Rovers
 * ═══════════════════════════════════════════════════════════════════
 * 
 * Simulates a fleet of companion rovers in formation around the leader.
 * Formations: V-shape, Line, Diamond, Circle
 * Renders companion markers on the Leaflet map.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Marker, Popup, Polyline } from 'react-leaflet';
import L from 'leaflet';
import { motion, AnimatePresence } from 'framer-motion';
import { Users, ChevronDown, Radio } from 'lucide-react';

const FORMATIONS = [
    { key: 'V', label: 'V-FORMATION', icon: '⟨' },
    { key: 'line', label: 'LINE', icon: '|' },
    { key: 'diamond', label: 'DIAMOND', icon: '◇' },
    { key: 'circle', label: 'CIRCLE', icon: '○' }
];

// Generate companion rover Leaflet icons
const companionIcon = (name, color = '#A855F7') => new L.DivIcon({
    className: '',
    html: `<div style="position:relative;width:28px;height:28px">
        <div style="position:absolute;inset:0;border-radius:50%;background:rgba(168,85,247,0.12);border:1.5px solid ${color};animation:ping 2.5s cubic-bezier(0,0,0.2,1) infinite"></div>
        <div style="position:absolute;top:5px;left:5px;width:18px;height:18px;border-radius:50%;background:radial-gradient(circle at 35% 35%,${color},#6B21A8);border:2px solid rgba(255,255,255,0.8);box-shadow:0 0 12px ${color}"></div>
        <div style="position:absolute;top:-10px;left:50%;transform:translateX(-50%);font:bold 7px 'JetBrains Mono',monospace;color:${color};white-space:nowrap;text-shadow:0 0 4px ${color}">${name}</div>
    </div>`,
    iconSize: [28, 28], iconAnchor: [14, 14]
});

// Calculate formation positions client-side (backup for when backend isn't available)
function calculateFormation(leaderLat, leaderLng, heading, formation, count, spacing) {
    const positions = [];
    const headingRad = (heading || 0) * Math.PI / 180;
    const mToLat = 1 / 111320;
    const mToLng = 1 / (111320 * Math.cos(leaderLat * Math.PI / 180));

    for (let i = 0; i < count; i++) {
        let oBack = 0, oSide = 0;
        switch (formation) {
            case 'V':
                oBack = -(i + 1) * spacing;
                oSide = (i % 2 === 0 ? 1 : -1) * Math.ceil((i + 1) / 2) * spacing;
                break;
            case 'line':
                oBack = -(i + 1) * spacing;
                break;
            case 'diamond':
                if (i === 0) { oBack = -spacing; }
                else if (i === 1) { oSide = -spacing; }
                else if (i === 2) { oSide = spacing; }
                else { oBack = -(i - 1) * spacing; oSide = (i % 2 === 0 ? 1 : -1) * spacing; }
                break;
            case 'circle':
                const angle = (2 * Math.PI * i) / count;
                oBack = Math.cos(angle) * spacing;
                oSide = Math.sin(angle) * spacing;
                break;
        }

        const rX = oSide * Math.cos(headingRad) - oBack * Math.sin(headingRad);
        const rY = oSide * Math.sin(headingRad) + oBack * Math.cos(headingRad);

        positions.push({
            id: `comp-${i}`,
            name: `TRAXIS-${String.fromCharCode(66 + i)}`,
            lat: leaderLat + rY * mToLat,
            lng: leaderLng + rX * mToLng,
            heading,
            battery: 85 - i * 3
        });
    }
    return positions;
}

// ═══ MAP MARKERS SUB-COMPONENT ═══
export function SwarmMapMarkers({ companions, leaderPosition, formation }) {
    if (!companions || companions.length === 0) return null;

    // Formation lines from leader to each companion
    const formationLines = companions.map(c => [
        [leaderPosition.lat, leaderPosition.lng],
        [c.lat, c.lng]
    ]).filter(line => line[1][0] && line[1][1]);

    return (
        <>
            {/* Formation connection lines */}
            {formationLines.map((line, i) => (
                <Polyline
                    key={`swarm-line-${i}`}
                    positions={line}
                    pathOptions={{
                        color: '#A855F7',
                        weight: 1,
                        opacity: 0.3,
                        dashArray: '4,8'
                    }}
                />
            ))}

            {/* Companion markers */}
            {companions.map((c, i) => c.lat && c.lng ? (
                <Marker
                    key={c.id || `comp-${i}`}
                    position={[c.lat, c.lng]}
                    icon={companionIcon(c.name || `C${i + 1}`)}
                >
                    <Popup>
                        <div className="font-mono text-xs">
                            <div className="font-bold text-purple-400">{c.name}</div>
                            <div className="text-white/60 mt-1">
                                Battery: {c.battery?.toFixed(0)}%<br />
                                Status: {c.status || 'FORMATION'}
                            </div>
                        </div>
                    </Popup>
                </Marker>
            ) : null)}
        </>
    );
}

// ═══ CONTROL PANEL ═══
export default function SwarmControl({ socket, telemetry, serverUrl, onUpdate }) {
    const [enabled, setEnabled] = useState(false);
    const [formation, setFormation] = useState('V');
    const [count, setCount] = useState(3);
    const [spacing, setSpacing] = useState(5);
    const [companions, setCompanions] = useState([]);
    const [showConfig, setShowConfig] = useState(false);

    // Listen for swarm position updates from server
    useEffect(() => {
        if (!socket) return;

        const handleSwarmPositions = (data) => {
            setCompanions(data.companions || []);
        };
        const handleSwarmUpdate = (data) => {
            setCompanions(data.companions || []);
            setFormation(data.formation || 'V');
        };

        socket.on('swarm-positions', handleSwarmPositions);
        socket.on('swarm-update', handleSwarmUpdate);

        return () => {
            socket.off('swarm-positions', handleSwarmPositions);
            socket.off('swarm-update', handleSwarmUpdate);
        };
    }, [socket]);

    // Local simulation fallback (if backend swarm API not responding)
    useEffect(() => {
        if (!enabled || !telemetry?.lat || !telemetry?.lng) {
            if (!enabled) setCompanions([]);
            return;
        }

        const interval = setInterval(() => {
            const positions = calculateFormation(
                telemetry.lat, telemetry.lng,
                telemetry.heading || 0,
                formation, count, spacing
            );
            setCompanions(positions);
        }, 1000);

        return () => clearInterval(interval);
    }, [enabled, formation, count, spacing, telemetry?.lat, telemetry?.lng, telemetry?.heading]);

    const toggleSwarm = useCallback(() => {
        const newState = !enabled;
        setEnabled(newState);

        if (socket) {
            // Try to configure on server too
            fetch(`${serverUrl}/api/swarm/configure`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ enabled: newState, formation, count, spacing })
            }).catch(() => {}); // Silent fail — local simulation works as fallback
        }
    }, [enabled, socket, formation, count, spacing, serverUrl]);

    // Notify parent of state changes
    useEffect(() => {
        if (onUpdate) onUpdate({ enabled, companions, formation });
    }, [enabled, companions, formation, onUpdate]);

    return (
            <div className="ultra-panel ultra-panel-elevated cin-interactive cin-depth-shadow p-0 w-full">
                <div
                    className="ultra-header cursor-pointer select-none"
                    onClick={() => setShowConfig(!showConfig)}
                >
                    <span className="ultra-header-title" style={{ color: enabled ? '#A855F7' : undefined }}>
                        <Users size={12} /> SWARM
                    </span>
                    <div className="flex items-center gap-2">
                        {enabled && (
                            <span className="text-[8px] font-mono text-purple-400 animate-pulse">{count} ACTIVE</span>
                        )}
                        <ChevronDown size={10} className={`text-white/30 transition-transform ${showConfig ? 'rotate-180' : ''}`} />
                    </div>
                </div>

                <div className="p-3">
                    {/* Toggle */}
                    <button
                        onClick={toggleSwarm}
                        className={`w-full py-1.5 rounded text-[9px] font-mono font-bold tracking-wider transition-all ${
                            enabled
                                ? 'bg-purple-500/20 border border-purple-500/40 text-purple-400 shadow-[0_0_15px_rgba(168,85,247,0.2)]'
                                : 'bg-white/5 border border-white/10 text-white/40 hover:text-white/60'
                        }`}
                    >
                        {enabled ? '■ DEACTIVATE SWARM' : '▶ ACTIVATE SWARM'}
                    </button>

                    <AnimatePresence>
                        {showConfig && (
                            <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                className="overflow-hidden"
                            >
                                <div className="mt-3 space-y-2">
                                    {/* Formation select */}
                                    <div className="flex gap-1">
                                        {FORMATIONS.map(f => (
                                            <button
                                                key={f.key}
                                                onClick={() => setFormation(f.key)}
                                                className={`flex-1 py-1 rounded text-[7px] font-mono tracking-wider transition-all ${
                                                    formation === f.key
                                                        ? 'bg-purple-500/20 border border-purple-500/40 text-purple-300'
                                                        : 'bg-white/5 border border-white/5 text-white/30 hover:text-white/50'
                                                }`}
                                            >
                                                <span className="text-[10px]">{f.icon}</span>
                                                <span className="block">{f.key.toUpperCase()}</span>
                                            </button>
                                        ))}
                                    </div>

                                    {/* Count */}
                                    <div className="flex items-center justify-between">
                                        <span className="text-[8px] font-mono text-white/30">COMPANIONS</span>
                                        <div className="flex items-center gap-1">
                                            {[2, 3, 4, 5].map(n => (
                                                <button
                                                    key={n}
                                                    onClick={() => setCount(n)}
                                                    className={`w-6 h-5 rounded text-[8px] font-mono ${
                                                        count === n
                                                            ? 'bg-purple-500/30 text-purple-300'
                                                            : 'bg-white/5 text-white/30'
                                                    }`}
                                                >
                                                    {n}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Spacing */}
                                    <div className="flex items-center justify-between">
                                        <span className="text-[8px] font-mono text-white/30">SPACING</span>
                                        <span className="text-[9px] font-mono text-white/50">{spacing}m</span>
                                    </div>
                                    <input
                                        type="range"
                                        min="2" max="15" step="1"
                                        value={spacing}
                                        onChange={(e) => setSpacing(parseInt(e.target.value))}
                                        className="w-full h-1 appearance-none bg-white/10 rounded-full accent-purple-500"
                                    />

                                    {/* Companion statuses */}
                                    {enabled && companions.length > 0 && (
                                        <div className="mt-2 space-y-1">
                                            {companions.map((c, i) => (
                                                <div key={i} className="flex items-center justify-between text-[8px] font-mono">
                                                    <div className="flex items-center gap-1">
                                                        <Radio size={8} className="text-purple-400" />
                                                        <span className="text-purple-300">{c.name}</span>
                                                    </div>
                                                    <span className="text-white/30">
                                                        {c.battery?.toFixed(0)}% | {c.status || 'READY'}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
    );
}
