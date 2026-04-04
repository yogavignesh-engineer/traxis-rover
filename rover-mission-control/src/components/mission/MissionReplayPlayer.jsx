import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, FastForward, X, Activity, Battery, Compass, ShieldAlert, Clock, Database } from 'lucide-react';
import { motion } from 'framer-motion';

export default function MissionReplayPlayer({ missionId, onClose, onFrameUpdate }) {
    const [frames, setFrames] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isPlaying, setIsPlaying] = useState(true);
    const [speed, setSpeed] = useState(1);
    const [loading, setLoading] = useState(true);
    const [noData, setNoData] = useState(false);

    // Stable refs to prevent useEffect re-triggers from inline callbacks
    const onCloseRef = useRef(onClose);
    useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

    // 1. Fetch the Forensic Data from the SQLite Database
    useEffect(() => {
        let cancelled = false;
        const fetchMissionData = async () => {
            try {
                const res = await fetch(`http://localhost:3001/api/export/mission/${missionId}`);
                const data = await res.json();
                if (cancelled) return;

                if (data.telemetry && data.telemetry.length > 0) {
                    setFrames(data.telemetry);
                    setLoading(false);
                } else {
                    console.warn("[SYS] No telemetry frames for mission:", missionId);
                    setNoData(true);
                    setLoading(false);
                }
            } catch (err) {
                if (cancelled) return;
                console.warn("[SYS] Failed to fetch Black Box data:", err.message);
                setNoData(true);
                setLoading(false);
            }
        };
        fetchMissionData();
        return () => { cancelled = true; };
    }, [missionId]);

    // 2. The Playback Engine (Time-Travel Loop)
    useEffect(() => {
        let interval;
        if (isPlaying && frames.length > 0) {
            interval = setInterval(() => {
                setCurrentIndex((prev) => {
                    if (prev >= frames.length - 1) {
                        setIsPlaying(false);
                        return prev;
                    }
                    return prev + 1;
                });
            }, 1000 / speed); // Updates based on 1x, 2x, or 5x speed
        }
        return () => clearInterval(interval);
    }, [isPlaying, speed, frames.length]);

    // 3. Sync the Ghost Rover on the Map
    useEffect(() => {
        if (frames.length > 0 && frames[currentIndex]) {
            // This sends the historical GPS coordinates back to MissionControl.jsx to draw the Ghost!
            onFrameUpdate(frames[currentIndex]);
        }
    }, [currentIndex, frames]); // removed onFrameUpdate from dependency array to prevent infinite re-renders

    // Handle Timeline Scrubbing
    const handleSeek = (e) => {
        setCurrentIndex(parseInt(e.target.value));
        setIsPlaying(false); // Pause when scrubbing
    };

    if (loading) {
        return (
            <div className="bg-[#060B14]/90 border border-[#FFB000] p-4 text-[#FFB000] font-display flex items-center justify-center animate-pulse">
                <Database className="animate-spin mr-3" size={18} />
                DECRYPTING BLACK BOX DATA...
            </div>
        );
    }

    if (noData) {
        return (
            <div className="bg-[#060B14]/90 border border-[#FF003C]/40 p-4 text-white/60 font-mono text-xs flex items-center justify-between">
                <span className="flex items-center gap-2">
                    <Database size={14} className="text-[#FF003C]/60" />
                    NO TELEMETRY DATA FOR THIS MISSION
                </span>
                <button onClick={onClose} className="text-white/40 hover:text-white transition-colors">
                    <X size={16} />
                </button>
            </div>
        );
    }

    const currentData = frames[currentIndex] || {};
    const progressPercent = ((currentIndex / (frames.length - 1)) * 100).toFixed(1);

    return (
        <motion.div 
            initial={{ opacity: 0, y: 50, rotateX: -20 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 200, damping: 20 }}
            className="bg-[#060B14]/95 backdrop-blur-xl border-t-2 border-l-2 border-[#FFB000] p-5 shadow-[0_0_30px_rgba(255,176,0,0.15)] clip-chamfer text-white"
            style={{ perspective: 1000 }}
        >

            {/* Header */}
            <div className="flex justify-between items-center mb-4 border-b border-[#FFB000]/30 pb-2">
                <div className="flex items-center gap-3 text-[#FFB000]">
                    <Database size={18} className="animate-pulse" />
                    <span className="font-display font-bold tracking-[0.2em] text-sm">FORENSIC REPLAY ACTIVE</span>
                </div>
                <button onClick={onClose} className="text-white/50 hover:text-[#FF003C] transition-colors">
                    <X size={20} />
                </button>
            </div>

            {/* Historical Telemetry Readouts */}
            <div className="grid grid-cols-4 gap-2 mb-4">
                <div className="bg-black/50 border border-white/10 p-2 text-center">
                    <Battery size={14} className="text-[#00E5FF] mx-auto mb-1" />
                    <div className="text-xs font-mono">{currentData.battery ? currentData.battery.toFixed(0) : '99'}%</div>
                </div>
                <div className="bg-black/50 border border-white/10 p-2 text-center">
                    <Activity size={14} className="text-[#00FFA3] mx-auto mb-1" />
                    <div className="text-xs font-mono">{currentData.speed ? currentData.speed.toFixed(1) : '0.0'} m/s</div>
                </div>
                <div className="bg-black/50 border border-white/10 p-2 text-center">
                    <Compass size={14} className="text-[#FFB000] mx-auto mb-1" />
                    <div className="text-xs font-mono">{currentData.heading ? currentData.heading.toFixed(0) : '0'}°</div>
                </div>
                <div className="bg-black/50 border border-white/10 p-2 text-center">
                    <ShieldAlert size={14} className="text-[#FF003C] mx-auto mb-1" />
                    <div className="text-xs font-mono">{currentData.obstacleDist || '>200'} cm</div>
                </div>
            </div>

            {/* Timeline Scrubber */}
            <div className="mb-4">
                <div className="flex justify-between text-[10px] font-mono text-[#FFB000] mb-1">
                    <span>T-MINUS 00:00</span>
                    <span>{progressPercent}%</span>
                </div>
                <input
                    type="range"
                    min="0"
                    max={frames.length - 1}
                    value={currentIndex}
                    onChange={handleSeek}
                    className="w-full h-1 bg-gray-800 rounded-lg appearance-none cursor-pointer accent-[#FFB000]"
                />
            </div>

            {/* VCR Playback Controls */}
            <div className="flex items-center justify-between">
                <div className="text-xs font-mono text-white/50 flex items-center gap-2">
                    <Clock size={12} />
                    {new Date(currentData.timestamp || Date.now()).toLocaleTimeString()}
                </div>

                <div className="flex gap-2">
                    <button
                        onClick={() => setIsPlaying(!isPlaying)}
                        className="bg-[#FFB000]/20 hover:bg-[#FFB000]/40 border border-[#FFB000] text-[#FFB000] p-2 rounded transition-colors"
                    >
                        {isPlaying ? <Pause size={16} /> : <Play size={16} />}
                    </button>

                    <button
                        onClick={() => setSpeed(s => s === 5 ? 1 : s === 1 ? 2 : 5)}
                        className="bg-black/50 border border-white/20 text-white p-2 rounded hover:bg-white/10 font-mono text-xs w-12 flex items-center justify-center"
                    >
                        {speed}x
                    </button>
                </div>
            </div>

        </motion.div>
    );
}
