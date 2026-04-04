/**
 * ═══════════════════════════════════════════════════════════════════
 * 👻 GHOST PATH PREVIEW — Predictive "What-If" Waypoint Animation
 * ═══════════════════════════════════════════════════════════════════
 * When a waypoint is clicked, instead of just a line:
 * - A "ghost" rover animates along the predicted path
 * - If obstacles detected, path splits into Option A (Faster) / Option B (Safer)
 * - The ghost fades after preview completes
 */

import { useState, useEffect, useRef } from 'react';
import { Polyline, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import { motion } from 'framer-motion';

// Ghost rover icon — holographic orange/amber
const ghostMarkerIcon = new L.DivIcon({
  className: '',
  html: `<div style="position:relative;width:32px;height:32px;opacity:0.9;mix-blend-mode:screen;">
    <div style="position:absolute;inset:0;border-radius:50%;background:rgba(204,255,0,0.1);border:1px solid rgba(204,255,0,0.3);animation:ping 2s cubic-bezier(0, 0, 0.2, 1) infinite"></div>
    <div style="position:absolute;inset:0;border-radius:50%;background:rgba(204,255,0,0.15);border:2px dashed rgba(204,255,0,0.5);animation:spin 4s linear infinite"></div>
    <div style="position:absolute;top:6px;left:6px;width:20px;height:20px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#ccff00,#88cc00);border:2px solid rgba(255,255,255,1);box-shadow:0 0 30px #ccff00, inset 0 0 10px rgba(0,0,0,0.5)"></div>
    <div style="position:absolute;top:-10px;left:50%;transform:translateX(-50%);font-size:8px;font-family:monospace;color:#ccff00;text-shadow:0 0 5px #ccff00;white-space:nowrap;font-weight:bold;letter-spacing:1px;">PREDICTIVE_GHOST_v2</div>
  </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16]
});

/**
 * Interpolate between two lat/lng points
 */
function interpolate(start, end, t) {
  return [
    start[0] + (end[0] - start[0]) * t,
    start[1] + (end[1] - start[1]) * t
  ];
}

/**
 * Generate a slightly offset path (for the "safer" alternative route)
 */
function generateAlternativePath(start, end, offset = 0.0003) {
  const mid = interpolate(start, end, 0.5);
  // Perpendicular offset
  const dx = end[1] - start[1];
  const dy = end[0] - start[0];
  const len = Math.sqrt(dx * dx + dy * dy);
  const offsetMid = [
    mid[0] + (dx / len) * offset,
    mid[1] - (dy / len) * offset
  ];
  return [start, offsetMid, end];
}

export default function GhostPathPreview({
  roverPosition,      // [lat, lng] current rover position
  targetWaypoint,      // { lat, lng } where the waypoint was just placed
  obstacleDist = 999,  // Current obstacle distance
  isActive = false,    // Whether to show the ghost preview
  onDismiss            // Callback when preview finishes
}) {
  const [ghostPos, setGhostPos] = useState(null);
  const [progress, setProgress] = useState(0);
  const [showSplit, setShowSplit] = useState(false);
  const [selectedPath, setSelectedPath] = useState(null); // 'A' or 'B'
  const animRef = useRef(null);
  const startTimeRef = useRef(null);

  const start = roverPosition;
  const end = targetWaypoint ? [targetWaypoint.lat, targetWaypoint.lng] : null;

  // Main path (direct line)
  const mainPath = start && end ? [start, end] : [];
  // Alternative path (curved to avoid)
  const altPath = start && end ? generateAlternativePath(start, end) : [];

  // Animate ghost along the path
  const startLatRef = useRef(start?.[0]);
  const startLngRef = useRef(start?.[1]);
  const endLatRef = useRef(end?.[0]);
  const endLngRef = useRef(end?.[1]);
  const obDistRef = useRef(obstacleDist);
  const onDismissRef = useRef(onDismiss);

  // Keep refs up to date
  startLatRef.current = start?.[0];
  startLngRef.current = start?.[1];
  endLatRef.current = end?.[0];
  endLngRef.current = end?.[1];
  obDistRef.current = obstacleDist;
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!isActive || !start || !end) return;

    const s = [startLatRef.current, startLngRef.current];
    const e = [endLatRef.current, endLngRef.current];
    let showSplitLocal = false;

    setProgress(0);
    setGhostPos(s);
    setShowSplit(false);
    setSelectedPath(null);
    startTimeRef.current = Date.now();

    const DURATION = 3000;
    const SPLIT_POINT = 0.4;

    const animate = () => {
      const elapsed = Date.now() - startTimeRef.current;
      const t = Math.min(elapsed / DURATION, 1);
      setProgress(t);

      const pos = interpolate(s, e, t);
      setGhostPos(pos);

      if (t > SPLIT_POINT && obDistRef.current < 100 && !showSplitLocal) {
        showSplitLocal = true;
        setShowSplit(true);
      }

      if (t < 1) {
        animRef.current = requestAnimationFrame(animate);
      } else {
        // 🛡️ ELITE FIX: track dismiss timeout for cleanup
        dismissTid = setTimeout(() => {
          onDismissRef.current?.();
        }, 2000);
      }
    };

    let dismissTid = null;
    animRef.current = requestAnimationFrame(animate);

    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      if (dismissTid) clearTimeout(dismissTid);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  if (!isActive || !start || !end) return null;

  return (
    <>
      {/* Ghost trail — main path (dashed lime) */}
      <Polyline
        positions={mainPath}
        pathOptions={{
          color: selectedPath === 'B' ? '#ffffff22' : '#ccff00',
          weight: 4,
          opacity: selectedPath === 'B' ? 0.2 : 0.8,
          dashArray: '1, 12',
          lineCap: 'round',
          className: 'ghost-path-glow'
        }}
      />

      {/* Alternative path — only shown during path split */}
      {showSplit && (
        <Polyline
          positions={altPath}
          pathOptions={{
            color: selectedPath === 'A' ? '#ffffff22' : '#ff00ff',
            weight: 2.5,
            opacity: selectedPath === 'A' ? 0.2 : 0.5,
            dashArray: '6, 10',
            className: 'ghost-path-b'
          }}
        />
      )}

      {/* Ghost rover marker */}
      {ghostPos && (
        <Marker position={ghostPos} icon={ghostMarkerIcon} zIndexOffset={2000}>
          <Popup className="ghost-popup">
            <div className="font-display font-bold text-[#ccff00] text-xs tracking-widest">
              👻 PATH PREVIEW
            </div>
            <div className="text-[10px] text-white/60 font-mono mt-1">
              Progress: {Math.round(progress * 100)}%
            </div>
          </Popup>
        </Marker>
      )}

      {/* Path split decision overlay */}
      {showSplit && !selectedPath && (
        <PathSplitDecision
          onSelectA={() => setSelectedPath('A')}
          onSelectB={() => setSelectedPath('B')}
          obstacleDist={obstacleDist}
        />
      )}
    </>
  );
}

/**
 * The "Recalculating..." split decision UI
 */
function PathSplitDecision({ onSelectA, onSelectB, obstacleDist }) {
  return (
    <div className="fixed bottom-32 left-1/2 -translate-x-1/2 z-1100 pointer-events-auto">
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.95 }}
        className="glass-v2 p-4 rounded-xl border border-[#ccff00]/30 shadow-[0_0_40px_rgba(204,255,0,0.15)] max-w-sm"
      >
        <div className="flex items-center gap-2 mb-3">
          <div className="w-2 h-2 rounded-full bg-[#ff00ff] animate-pulse" />
          <span className="text-[10px] font-display text-[#ff00ff] tracking-[0.3em] font-bold">
            RECALCULATING
          </span>
        </div>

        <p className="text-xs text-white/60 mb-3 font-mono">
          Obstacle detected at {obstacleDist}cm. Select evasion strategy:
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={onSelectA}
            className="px-3 py-2 bg-[#ccff00]/10 border border-[#ccff00]/40 text-[#ccff00] text-[10px] font-display font-bold tracking-wider hover:bg-[#ccff00]/20 transition-all heavy-click rounded"
          >
            ⚡ OPTION A<br />
            <span className="text-[8px] text-white/40 font-mono">FASTER (Direct)</span>
          </button>
          <button
            onClick={onSelectB}
            className="px-3 py-2 bg-[#ff00ff]/10 border border-[#ff00ff]/40 text-[#ff00ff] text-[10px] font-display font-bold tracking-wider hover:bg-[#ff00ff]/20 transition-all heavy-click rounded"
          >
            🛡️ OPTION B<br />
            <span className="text-[8px] text-white/40 font-mono">SAFER (Detour)</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
