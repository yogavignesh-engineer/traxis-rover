/**
 * ═══════════════════════════════════════════════════════════════════
 * 👁️ VISION OVERLAY — Computer Vision Bounding Box Renderer
 * ═══════════════════════════════════════════════════════════════════
 * 
 * Draws object detection bounding boxes over the camera feed.
 * Supports both live CV endpoint and demo mode with simulated detections.
 * 
 * Usage: Place as a sibling/overlay on top of the video canvas
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Cpu } from 'lucide-react';

const DETECTION_COLORS = {
    person: '#FF003C',
    vehicle: '#00E5FF',
    vegetation: '#00FFA3',
    animal: '#FFB800',
    obstacle: '#A855F7',
    unknown: '#FFFFFF'
};

function BoundingBox({ detection, containerWidth, containerHeight, sourceWidth, sourceHeight }) {
    const scaleX = containerWidth / (sourceWidth || 640);
    const scaleY = containerHeight / (sourceHeight || 480);
    
    const x = (detection.bbox?.x || 0) * scaleX;
    const y = (detection.bbox?.y || 0) * scaleY;
    const w = (detection.bbox?.width || 0) * scaleX;
    const h = (detection.bbox?.height || 0) * scaleY;
    const color = detection.color || DETECTION_COLORS[detection.label] || DETECTION_COLORS.unknown;
    const confidence = ((detection.confidence || 0) * 100).toFixed(0);

    return (
        <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.15 }}
            style={{
                position: 'absolute',
                left: x,
                top: y,
                width: w,
                height: h,
                border: `1.5px solid ${color}`,
                boxShadow: `0 0 8px ${color}40, inset 0 0 8px ${color}10`,
                pointerEvents: 'none'
            }}
        >
            {/* Top-left corner brackets */}
            <div style={{ position: 'absolute', top: -1, left: -1, width: 8, height: 8, borderTop: `2px solid ${color}`, borderLeft: `2px solid ${color}` }} />
            <div style={{ position: 'absolute', top: -1, right: -1, width: 8, height: 8, borderTop: `2px solid ${color}`, borderRight: `2px solid ${color}` }} />
            <div style={{ position: 'absolute', bottom: -1, left: -1, width: 8, height: 8, borderBottom: `2px solid ${color}`, borderLeft: `2px solid ${color}` }} />
            <div style={{ position: 'absolute', bottom: -1, right: -1, width: 8, height: 8, borderBottom: `2px solid ${color}`, borderRight: `2px solid ${color}` }} />

            {/* Label */}
            <div
                style={{
                    position: 'absolute',
                    top: -16,
                    left: 0,
                    background: `${color}CC`,
                    padding: '1px 6px',
                    borderRadius: '2px 2px 0 0',
                    whiteSpace: 'nowrap'
                }}
            >
                <span style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '8px',
                    fontWeight: 700,
                    color: '#000',
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase'
                }}>
                    {detection.label} {confidence}%
                </span>
            </div>
        </motion.div>
    );
}

export default function VisionOverlay({ socket, containerRef, enabled: externalEnabled }) {
    const [detections, setDetections] = useState([]);
    const [enabled, setEnabled] = useState(externalEnabled !== undefined ? externalEnabled : true);
    const [stats, setStats] = useState({ fps: 0, objects: 0, processingMs: 0 });
    const [containerSize, setContainerSize] = useState({ width: 640, height: 480 });
    const [demoMode, setDemoMode] = useState(true); // Default to demo until real camera connected
    const demoIntervalRef = useRef(null);

    // Watch container size
    useEffect(() => {
        if (!containerRef?.current) return;
        const observer = new ResizeObserver(entries => {
            const { width, height } = entries[0].contentRect;
            setContainerSize({ width, height });
        });
        observer.observe(containerRef.current);
        return () => observer.disconnect();
    }, [containerRef]);

    // Listen for detections from server (Socket.IO)
    useEffect(() => {
        if (!socket || !enabled) return;

        const handleDetections = (data) => {
            if (!data?.detections) return;
            setDetections(data.detections);
            setStats({
                fps: 1000 / (data.processingTimeMs || 50),
                objects: data.detections.length,
                processingMs: data.processingTimeMs || 0
            });
            setDemoMode(false); // Got real detections
        };

        socket.on('vision-detections', handleDetections);
        return () => socket.off('vision-detections', handleDetections);
    }, [socket, enabled]);

    // Demo mode: simulate detections when no camera is connected
    useEffect(() => {
        if (!enabled || !demoMode) {
            if (demoIntervalRef.current) clearInterval(demoIntervalRef.current);
            return;
        }

        const generateDemo = () => {
            const objects = [
                { label: 'person', confidence: 0.85 + Math.random() * 0.12 },
                { label: 'vehicle', confidence: 0.7 + Math.random() * 0.15 },
                { label: 'vegetation', confidence: 0.9 + Math.random() * 0.08 },
                { label: 'obstacle', confidence: 0.65 + Math.random() * 0.2 },
            ];

            const count = 1 + Math.floor(Math.random() * 3);
            const selected = objects.sort(() => Math.random() - 0.5).slice(0, count);

            const demoDetections = selected.map(obj => ({
                label: obj.label,
                confidence: obj.confidence,
                bbox: {
                    x: 50 + Math.random() * 400,
                    y: 30 + Math.random() * 300,
                    width: 80 + Math.random() * 160,
                    height: 80 + Math.random() * 200
                },
                color: DETECTION_COLORS[obj.label]
            }));

            setDetections(demoDetections);
            setStats({ fps: 20 + Math.random() * 10, objects: count, processingMs: 30 + Math.random() * 40 });
        };

        generateDemo();
        demoIntervalRef.current = setInterval(generateDemo, 2000);
        return () => clearInterval(demoIntervalRef.current);
    }, [enabled, demoMode]);

    if (!enabled) return null;

    return (
        <>
            {/* Bounding boxes overlay */}
            <div
                className="absolute inset-0 pointer-events-none z-10"
                style={{ overflow: 'hidden' }}
            >
                {/* 🛡️ ELITE FIX: Removed AnimatePresence — bbox keys change every detection cycle causing full exit+enter animation churn */}
                    {detections.map((det, i) => (
                        <BoundingBox
                            key={`${det.label}-${i}`}
                            detection={det}
                            containerWidth={containerSize.width}
                            containerHeight={containerSize.height}
                            sourceWidth={640}
                            sourceHeight={480}
                        />
                    ))}
            </div>

            {/* HUD info strip */}
            <div className="absolute top-1 left-1 z-20 flex items-center gap-2 pointer-events-none">
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/60 backdrop-blur-sm">
                    <Cpu size={8} className="text-[#00E5FF]" />
                    <span className="text-[7px] font-mono text-[#00E5FF] tracking-wider">
                        CV {demoMode ? 'DEMO' : 'LIVE'}
                    </span>
                </div>
                <div className="px-1.5 py-0.5 rounded bg-black/60 backdrop-blur-sm">
                    <span className="text-[7px] font-mono text-white/40">
                        {stats.objects} obj · {(stats.processingMs ?? 0).toFixed(0)}ms
                    </span>
                </div>
            </div>

            {/* Toggle button */}
            <button
                onClick={() => setEnabled(!enabled)}
                className="absolute top-1 right-1 z-20 p-1 rounded bg-black/60 backdrop-blur-sm hover:bg-black/80 transition-colors pointer-events-auto"
                title="Toggle CV overlay"
            >
                {enabled ? <Eye size={10} className="text-[#00E5FF]" /> : <EyeOff size={10} className="text-white/30" />}
            </button>
        </>
    );
}
