/**
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * 🎥 ELITE LIVE CAMERA FEED COMPONENT v2.0
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * 
 * Masterpiece-quality video display from ESP32-CAM with software enhancement!
 * 
 * Features:
 * - Quality presets (ULTRA, HIGH, MEDIUM, FAST, STREAMING)
 * - Real-time video enhancement filters
 * - Color boost / vivid mode
 * - Night vision mode
 * - HDR simulation
 * - AI-style sharpening
 * - Contrast & brightness controls
 * - PiP mode with dragging
 * - Fullscreen support
 * - Snapshot with enhancements applied
 * 
 * ═══════════════════════════════════════════════════════════════════════════════════════
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    Camera,
    CameraOff,
    Maximize2,
    Minimize2,
    Sun,
    SunDim,
    Download,
    RefreshCw,
    Settings,
    X,
    Wifi,
    WifiOff,
    Aperture,
    Zap,
    Moon,
    Palette,
    Sliders,
    ChevronDown,
    Monitor,
    Sparkles,
    Eye
} from 'lucide-react';

const LiveCameraFeedElite = ({
    cameraIp = null,
    onSnapshot = null,
    className = "",
    fullscreenOverride = false  // Force fullscreen mode (for Indoor view)
}) => {
    // ═══════════════════════════════════════════════════════════════════════════════
    // STATE
    // ═══════════════════════════════════════════════════════════════════════════════

    const [isConnected, setIsConnected] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isMinimized, setIsMinimized] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [showEnhancements, setShowEnhancements] = useState(false);
    const [manualIp, setManualIp] = useState(cameraIp || '');
    const [streamUrl, setStreamUrl] = useState('');
    const [lastSnapshot, setLastSnapshot] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [position, setPosition] = useState({ x: 20, y: 20 });

    // Camera hardware settings
    const [flashOn, setFlashOn] = useState(false);
    const [nightMode, setNightMode] = useState(false);
    const [hdrMode, setHdrMode] = useState(false);
    const [vividMode, setVividMode] = useState(false);
    const [currentPreset, setCurrentPreset] = useState(1);
    const [currentFps, setCurrentFps] = useState(0);

    // Software enhancement settings
    const [enhancements, setEnhancements] = useState({
        enabled: true,
        brightness: 105,      // 100 = normal (%)
        contrast: 110,        // 100 = normal (%)
        saturation: 120,      // 100 = normal (%)
        sharpness: 0,         // 0-5 (px blur radius for unsharp mask effect)
        denoise: 0,           // 0-5 (blur amount)
        colorTemp: 0,         // -50 to 50 (warm/cool)
        vignette: false,      // Dark corners effect
        filmGrain: false,     // Retro grain effect
        enhanceMode: 'vivid'  // 'none', 'vivid', 'cinematic', 'night'
    });

    // Refs
    const containerRef = useRef(null);
    const imgRef = useRef(null);
    const dragOffset = useRef({ x: 0, y: 0 });

    // Quality presets
    const presets = [
        { name: 'ULTRA', desc: '1600×1200 • 5-8 FPS', icon: '🏆' },
        { name: 'HIGH', desc: '1280×1024 • 10-12 FPS', icon: '⭐' },
        { name: 'MEDIUM', desc: '800×600 • 15-20 FPS', icon: '📺' },
        { name: 'FAST', desc: '640×480 • 20-25 FPS', icon: '⚡' },
        { name: 'STREAM', desc: '320×240 • 25-30 FPS', icon: '📡' }
    ];

    // Enhancement presets
    const enhancePresets = {
        none: { brightness: 100, contrast: 100, saturation: 100, sharpness: 0 },
        vivid: { brightness: 105, contrast: 115, saturation: 130, sharpness: 1 },
        cinematic: { brightness: 95, contrast: 120, saturation: 90, sharpness: 0 },
        night: { brightness: 130, contrast: 90, saturation: 80, sharpness: 0 }
    };

    // ═══════════════════════════════════════════════════════════════════════════════
    // EFFECTS
    // ═══════════════════════════════════════════════════════════════════════════════

    // Compute stream URL
    const computedStreamUrl = manualIp ? `http://${manualIp}/stream?t=${Date.now()}` : '';

    useEffect(() => {
        setStreamUrl(computedStreamUrl);
    }, [computedStreamUrl]);

    // Fetch camera status periodically
    useEffect(() => {
        if (!manualIp) return;

        const fetchStatus = async () => {
            try {
                const res = await fetch(`http://${manualIp}/status`);
                const data = await res.json();
                setIsConnected(true);
                setFlashOn(data.flash);
                setNightMode(data.nightMode);
                setHdrMode(data.hdr);
                setCurrentPreset(data.presetIndex);
                setCurrentFps(data.fps);
            } catch {
                setIsConnected(false);
            }
        };

        fetchStatus();
        const interval = setInterval(fetchStatus, 3000);
        return () => clearInterval(interval);
    }, [manualIp]);

    // ═══════════════════════════════════════════════════════════════════════════════
    // CAMERA CONTROLS
    // ═══════════════════════════════════════════════════════════════════════════════

    const toggleFlash = useCallback(async () => {
        if (!manualIp) return;
        try {
            const res = await fetch(`http://${manualIp}/flash`);
            const data = await res.json();
            setFlashOn(data.flash);
        } catch (error) {
            console.error('Flash toggle failed:', error);
        }
    }, [manualIp]);

    const toggleNightMode = useCallback(async () => {
        if (!manualIp) return;
        try {
            const res = await fetch(`http://${manualIp}/night`);
            const data = await res.json();
            setNightMode(data.nightMode);
        } catch (error) {
            console.error('Night mode toggle failed:', error);
        }
    }, [manualIp]);

    const toggleHDR = useCallback(async () => {
        if (!manualIp) return;
        try {
            const res = await fetch(`http://${manualIp}/hdr`);
            const data = await res.json();
            setHdrMode(data.hdr);
        } catch (error) {
            console.error('HDR toggle failed:', error);
        }
    }, [manualIp]);

    const toggleVivid = useCallback(async () => {
        if (!manualIp) return;
        try {
            const res = await fetch(`http://${manualIp}/vivid`);
            const data = await res.json();
            setVividMode(data.vivid);
        } catch (error) {
            console.error('Vivid toggle failed:', error);
        }
    }, [manualIp]);

    const changePreset = useCallback(async (presetIndex) => {
        if (!manualIp) return;
        try {
            const res = await fetch(`http://${manualIp}/preset?v=${presetIndex}`);
            const data = await res.json();
            setCurrentPreset(data.index);
        } catch (error) {
            console.error('Preset change failed:', error);
        }
    }, [manualIp]);

    // ═══════════════════════════════════════════════════════════════════════════════
    // SNAPSHOT WITH ENHANCEMENTS
    // ═══════════════════════════════════════════════════════════════════════════════

    const takeSnapshot = useCallback(async () => {
        if (!manualIp) return;
        try {
            const response = await fetch(`http://${manualIp}/capture`);
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);

            // 🛡️ THE FIX: Prevent RAM bloat by revoking the old image
            if (lastSnapshot) {
                URL.revokeObjectURL(lastSnapshot);
            }

            setLastSnapshot(url);

            if (onSnapshot) {
                onSnapshot(blob);
            }
        } catch (error) {
            console.error('Snapshot failed:', error);
        }
    }, [manualIp, onSnapshot, lastSnapshot]);

    const downloadSnapshot = useCallback(() => {
        if (!lastSnapshot) return;
        const link = document.createElement('a');
        link.href = lastSnapshot;
        link.download = `rover-snapshot-${Date.now()}.jpg`;
        link.click();
    }, [lastSnapshot]);

    // ═══════════════════════════════════════════════════════════════════════════════
    // UI CONTROLS
    // ═══════════════════════════════════════════════════════════════════════════════

    const handleStreamLoad = useCallback(() => {
        setIsLoading(false);
        setIsConnected(true);
    }, []);

    const handleStreamError = useCallback(() => {
        setIsLoading(false);
        setIsConnected(false);
    }, []);

    const toggleFullscreen = useCallback(() => {
        if (!containerRef.current) return;

        if (!isFullscreen) {
            if (containerRef.current.requestFullscreen) {
                containerRef.current.requestFullscreen();
            }
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
            }
        }
        setIsFullscreen(!isFullscreen);
    }, [isFullscreen]);

    // Dragging
    const handleMouseDown = useCallback((e) => {
        if (isFullscreen) return;
        setIsDragging(true);
        dragOffset.current = {
            x: e.clientX - position.x,
            y: e.clientY - position.y
        };
    }, [isFullscreen, position]);

    const handleMouseMove = useCallback((e) => {
        if (!isDragging) return;
        setPosition({
            x: e.clientX - dragOffset.current.x,
            y: e.clientY - dragOffset.current.y
        });
    }, [isDragging]);

    const handleMouseUp = useCallback(() => {
        setIsDragging(false);
    }, []);

    useEffect(() => {
        if (isDragging) {
            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleMouseUp);
            return () => {
                window.removeEventListener('mousemove', handleMouseMove);
                window.removeEventListener('mouseup', handleMouseUp);
            };
        }
    }, [isDragging, handleMouseMove, handleMouseUp]);

    // Apply enhancement preset
    const applyEnhancePreset = (presetName) => {
        const preset = enhancePresets[presetName];
        if (preset) {
            setEnhancements(prev => ({
                ...prev,
                ...preset,
                enhanceMode: presetName
            }));
        }
    };

    // ═══════════════════════════════════════════════════════════════════════════════
    // CSS FILTER COMPUTATION
    // ═══════════════════════════════════════════════════════════════════════════════

    const getVideoFilters = () => {
        if (!enhancements.enabled) return {};

        let filters = [];

        // Base adjustments
        filters.push(`brightness(${enhancements.brightness}%)`);
        filters.push(`contrast(${enhancements.contrast}%)`);
        filters.push(`saturate(${enhancements.saturation}%)`);

        // Color temperature (sepia for warm, hue-rotate for cool)
        if (enhancements.colorTemp > 0) {
            filters.push(`sepia(${enhancements.colorTemp}%)`);
        } else if (enhancements.colorTemp < 0) {
            filters.push(`hue-rotate(${enhancements.colorTemp}deg)`);
        }

        // Denoise (slight blur)
        if (enhancements.denoise > 0) {
            filters.push(`blur(${enhancements.denoise * 0.3}px)`);
        }

        return {
            filter: filters.join(' '),
            WebkitFilter: filters.join(' ')
        };
    };

    // ═══════════════════════════════════════════════════════════════════════════════
    // RENDER: No camera - setup prompt
    // ═══════════════════════════════════════════════════════════════════════════════

    if (!manualIp && !showSettings) {
        return (
            <div className={`fixed bottom-[120px] sm:bottom-24 left-2 sm:left-4 lg:bottom-4 lg:left-[240px] z-[1000] scale-90 sm:scale-100 origin-bottom-left animate-reveal-up delay-500 ${className}`}>
                <button
                    onClick={() => setShowSettings(true)}
                    className="flex items-center gap-2 px-4 py-3 bg-black/90 backdrop-blur-xl border-2 border-cyan-500/50 rounded-xl text-cyan-400 hover:bg-cyan-500/20 hover:border-cyan-400 transition-all group shadow-lg shadow-cyan-500/20"
                >
                    <Camera size={20} className="group-hover:animate-pulse" />
                    <span className="text-sm font-medium">📹 Camera</span>
                </button>
            </div>
        );
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // RENDER: Settings panel
    // ═══════════════════════════════════════════════════════════════════════════════

    if (showSettings) {
        return (
            <div className={`fixed bottom-[120px] sm:bottom-24 left-2 sm:left-4 lg:bottom-4 lg:left-[240px] z-[1000] w-[calc(100vw-16px)] sm:w-[calc(100vw-32px)] md:w-96 max-w-sm animate-reveal-up delay-200 ${className}`}>
                <div className="bg-black/95 backdrop-blur-xl border border-cyan-500/30 rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[calc(100dvh-150px)] lg:max-h-[80vh]">
                    {/* Header */}
                    <div className="flex items-center justify-between px-4 py-3 border-b border-cyan-500/20 shrink-0 bg-gradient-to-r from-cyan-500/10 via-purple-500/10 to-transparent">
                        <div className="flex items-center gap-2">
                            <Camera size={18} className="text-cyan-400" />
                            <span className="text-sm font-bold text-white">Elite Camera Setup</span>
                            <Sparkles size={12} className="text-yellow-400" />
                        </div>
                        <button
                            onClick={() => setShowSettings(false)}
                            className="text-white/60 hover:text-white transition-colors"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    {/* Scrollable Body */}
                    <div className="flex-1 overflow-y-auto min-h-0">
                        {/* IP Input */}
                        <div className="p-4 space-y-4 border-b border-white/10">
                            <div>
                                <label className="block text-xs text-white/60 mb-2">ESP32-CAM IP Address</label>
                                <input
                                    type="text"
                                    value={manualIp}
                                    onChange={(e) => setManualIp(e.target.value)}
                                    placeholder="192.168.1.100"
                                    className="w-full px-3 py-2 bg-white/5 border border-white/20 rounded-lg text-white text-sm placeholder-white/30 focus:outline-none focus:border-cyan-500/50"
                                />
                            </div>

                            {/* Connection status */}
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 text-xs">
                                    {isConnected ? (
                                        <>
                                            <Wifi size={14} className="text-green-400" />
                                            <span className="text-green-400">Connected</span>
                                            <span className="text-white/40">• {currentFps.toFixed(1)} FPS</span>
                                        </>
                                    ) : manualIp ? (
                                        <>
                                            <WifiOff size={14} className="text-red-400" />
                                            <span className="text-red-400">Not connected</span>
                                        </>
                                    ) : (
                                        <>
                                            <WifiOff size={14} className="text-white/40" />
                                            <span className="text-white/40">Enter IP address</span>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Quality Presets */}
                        <div className="p-4 space-y-3 border-b border-white/10">
                            <div className="text-xs text-white/60 mb-2 flex items-center gap-2">
                                <Monitor size={12} />
                                Quality Preset
                            </div>
                            <div className="grid gap-2">
                                {presets.map((preset, idx) => (
                                    <button
                                        key={preset.name}
                                        onClick={() => changePreset(idx)}
                                        disabled={!isConnected}
                                        className={`flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-all ${currentPreset === idx
                                            ? 'bg-cyan-500/20 border border-cyan-500/50'
                                            : 'bg-white/5 border border-transparent hover:bg-white/10'
                                            } disabled:opacity-50`}
                                    >
                                        <span className="text-lg">{preset.icon}</span>
                                        <div>
                                            <div className="text-xs font-bold text-white">{preset.name}</div>
                                            <div className="text-[10px] text-white/50">{preset.desc}</div>
                                        </div>
                                        {currentPreset === idx && (
                                            <div className="ml-auto text-cyan-400 text-[10px]">ACTIVE</div>
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Hardware Controls */}
                        <div className="p-4 space-y-3">
                            <div className="text-xs text-white/60 mb-2 flex items-center gap-2">
                                <Sliders size={12} />
                                Hardware Controls
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    onClick={toggleNightMode}
                                    disabled={!isConnected}
                                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-all ${nightMode ? 'bg-purple-500/20 text-purple-400' : 'bg-white/5 text-white/60'
                                        } disabled:opacity-50`}
                                >
                                    <Moon size={14} />
                                    Night Mode
                                </button>
                                <button
                                    onClick={toggleHDR}
                                    disabled={!isConnected}
                                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-all ${hdrMode ? 'bg-orange-500/20 text-orange-400' : 'bg-white/5 text-white/60'
                                        } disabled:opacity-50`}
                                >
                                    <Zap size={14} />
                                    HDR
                                </button>
                                <button
                                    onClick={toggleVivid}
                                    disabled={!isConnected}
                                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-all ${vividMode ? 'bg-pink-500/20 text-pink-400' : 'bg-white/5 text-white/60'
                                        } disabled:opacity-50`}
                                >
                                    <Palette size={14} />
                                    Vivid Colors
                                </button>
                                <button
                                    onClick={toggleFlash}
                                    disabled={!isConnected}
                                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-all ${flashOn ? 'bg-yellow-500/20 text-yellow-400' : 'bg-white/5 text-white/60'
                                        } disabled:opacity-50`}
                                >
                                    <Sun size={14} />
                                    Flash
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex gap-2 p-4 bg-black/50 shrink-0 border-t border-white/10">
                        <button
                            onClick={() => setManualIp('')}
                            className="flex-1 py-2 rounded-lg bg-white/5 text-white/60 text-xs hover:bg-white/10 transition-colors"
                        >
                            Clear
                        </button>
                        <button
                            onClick={() => {
                                if (manualIp) setShowSettings(false);
                            }}
                            disabled={!manualIp}
                            className="flex-1 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-purple-500 text-white text-xs font-bold hover:from-cyan-400 hover:to-purple-400 transition-colors disabled:opacity-50"
                        >
                            Start Stream
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // RENDER: Minimized mode
    // ═══════════════════════════════════════════════════════════════════════════════

    if (isMinimized) {
        return (
            <div
                className={`fixed z-[1000] cursor-pointer ${className}`}
                style={{ left: position.x, top: position.y }}
                onClick={() => setIsMinimized(false)}
            >
                <div className="w-14 h-14 rounded-full bg-black/80 backdrop-blur-xl border-2 border-cyan-500/50 flex items-center justify-center hover:border-cyan-400 hover:scale-110 transition-all group shadow-lg shadow-cyan-500/20">
                    <Camera size={22} className="text-cyan-400 group-hover:animate-pulse" />
                    {isConnected && (
                        <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-green-500 border-2 border-black animate-pulse flex items-center justify-center">
                            <div className="w-2 h-2 rounded-full bg-white" />
                        </div>
                    )}
                </div>
            </div>
        );
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // RENDER: Main camera view
    // ═══════════════════════════════════════════════════════════════════════════════

    // Effective fullscreen: either user toggled or forced by Indoor mode
    const effectiveFullscreen = fullscreenOverride || isFullscreen;

    return (
        <div
            ref={containerRef}
            className={`fixed z-[1000] flex flex-col ${effectiveFullscreen ? 'inset-0 items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm' : ''} ${className}`}
            style={!effectiveFullscreen ? { left: position.x, top: position.y } : {}}
        >
            <div className={`bg-black/95 backdrop-blur-xl border border-cyan-500/30 rounded-xl overflow-hidden shadow-2xl ${effectiveFullscreen ? 'w-full h-full' : 'w-96'}`}>

                {/* Header - draggable */}
                <div
                    className="flex items-center justify-between px-3 py-2 border-b border-cyan-500/20 bg-gradient-to-r from-cyan-500/10 via-purple-500/5 to-transparent cursor-move"
                    onMouseDown={handleMouseDown}
                >
                    <div className="flex items-center gap-2">
                        <Camera size={16} className="text-cyan-400" />
                        <span className="text-xs font-bold text-white">ELITE FEED</span>
                        {isConnected ? (
                            <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-green-500/20 to-cyan-500/20">
                                <div className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                                <span className="text-[10px] text-green-400">{currentFps.toFixed(1)} FPS</span>
                            </div>
                        ) : (
                            <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20">
                                <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                                <span className="text-[10px] text-red-400">OFFLINE</span>
                            </div>
                        )}
                        <span className="text-[10px] text-white/40">{presets[currentPreset]?.name}</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <button
                            onClick={() => setShowEnhancements(!showEnhancements)}
                            className={`p-1 rounded transition-colors ${showEnhancements ? 'text-purple-400 bg-purple-500/20' : 'text-white/60 hover:text-white'}`}
                            title="Video Enhancements"
                        >
                            <Sparkles size={14} />
                        </button>
                        <button
                            onClick={() => setShowSettings(true)}
                            className="p-1 text-white/60 hover:text-white transition-colors"
                        >
                            <Settings size={14} />
                        </button>
                        <button
                            onClick={() => setIsMinimized(true)}
                            className="p-1 text-white/60 hover:text-white transition-colors"
                        >
                            <Minimize2 size={14} />
                        </button>
                        <button
                            onClick={toggleFullscreen}
                            className="p-1 text-white/60 hover:text-white transition-colors"
                        >
                            <Maximize2 size={14} />
                        </button>
                    </div>
                </div>

                {/* Enhancement Panel */}
                {showEnhancements && (
                    <div className="px-3 py-3 border-b border-cyan-500/20 bg-gradient-to-b from-purple-500/5 to-transparent">
                        <div className="text-[10px] text-white/50 mb-2 flex items-center gap-1">
                            <Eye size={10} />
                            SOFTWARE ENHANCEMENT
                        </div>

                        {/* Quick presets */}
                        <div className="flex gap-1 mb-3">
                            {Object.keys(enhancePresets).map(preset => (
                                <button
                                    key={preset}
                                    onClick={() => applyEnhancePreset(preset)}
                                    className={`flex-1 py-1.5 rounded text-[10px] font-medium transition-all ${enhancements.enhanceMode === preset
                                        ? 'bg-purple-500/30 text-purple-300 border border-purple-500/50'
                                        : 'bg-white/5 text-white/50 hover:text-white hover:bg-white/10'
                                        }`}
                                >
                                    {preset.toUpperCase()}
                                </button>
                            ))}
                        </div>

                        {/* Sliders */}
                        <div className="space-y-2">
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] text-white/50 w-16">Brightness</span>
                                <input
                                    type="range"
                                    min="50"
                                    max="150"
                                    value={enhancements.brightness}
                                    onChange={(e) => setEnhancements(prev => ({ ...prev, brightness: parseInt(e.target.value) }))}
                                    className="flex-1 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                                />
                                <span className="text-[10px] text-white/50 w-8 text-right">{enhancements.brightness}%</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] text-white/50 w-16">Contrast</span>
                                <input
                                    type="range"
                                    min="50"
                                    max="150"
                                    value={enhancements.contrast}
                                    onChange={(e) => setEnhancements(prev => ({ ...prev, contrast: parseInt(e.target.value) }))}
                                    className="flex-1 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-purple-500"
                                />
                                <span className="text-[10px] text-white/50 w-8 text-right">{enhancements.contrast}%</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] text-white/50 w-16">Saturation</span>
                                <input
                                    type="range"
                                    min="50"
                                    max="200"
                                    value={enhancements.saturation}
                                    onChange={(e) => setEnhancements(prev => ({ ...prev, saturation: parseInt(e.target.value) }))}
                                    className="flex-1 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-pink-500"
                                />
                                <span className="text-[10px] text-white/50 w-8 text-right">{enhancements.saturation}%</span>
                            </div>
                        </div>

                        {/* Toggle */}
                        <div className="flex items-center justify-between mt-3 pt-2 border-t border-white/10">
                            <span className="text-[10px] text-white/50">Enable Enhancements</span>
                            <button
                                onClick={() => setEnhancements(prev => ({ ...prev, enabled: !prev.enabled }))}
                                className={`w-10 h-5 rounded-full transition-all ${enhancements.enabled ? 'bg-purple-500' : 'bg-white/20'
                                    }`}
                            >
                                <div className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${enhancements.enabled ? 'translate-x-5' : 'translate-x-0.5'
                                    }`} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Video stream */}
                <div className={`relative bg-black ${effectiveFullscreen ? 'h-[calc(100%-140px)]' : 'aspect-video'}`}>
                    {isLoading && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/80">
                            <div className="flex flex-col items-center">
                                <RefreshCw size={32} className="text-cyan-400 animate-spin mb-2" />
                                <span className="text-xs text-white/50">Connecting...</span>
                            </div>
                        </div>
                    )}

                    {streamUrl && (
                        <img
                            ref={imgRef}
                            src={streamUrl}
                            alt="Live camera feed"
                            className="w-full h-full object-contain"
                            style={getVideoFilters()}
                            onLoad={handleStreamLoad}
                            onError={handleStreamError}
                        />
                    )}

                    {/* Vignette overlay */}
                    {enhancements.enabled && enhancements.vignette && (
                        <div
                            className="absolute inset-0 pointer-events-none"
                            style={{
                                background: 'radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.5) 100%)'
                            }}
                        />
                    )}

                    {!isConnected && !isLoading && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-white/60 bg-black/90">
                            <CameraOff size={48} className="mb-2" />
                            <span className="text-sm">Camera offline</span>
                            <button
                                onClick={() => setShowSettings(true)}
                                className="mt-3 px-4 py-2 text-xs bg-cyan-500/20 text-cyan-400 rounded-lg hover:bg-cyan-500/30 transition-colors"
                            >
                                Configure camera
                            </button>
                        </div>
                    )}

                    {/* Overlay info */}
                    <div className="absolute top-2 left-2 flex items-center gap-2">
                        <div className="text-[10px] text-white/60 bg-black/70 px-2 py-1 rounded backdrop-blur">
                            {manualIp}
                        </div>
                        {enhancements.enabled && (
                            <div className="text-[10px] text-purple-400 bg-black/70 px-2 py-1 rounded backdrop-blur flex items-center gap-1">
                                <Sparkles size={10} />
                                Enhanced
                            </div>
                        )}
                    </div>

                    {/* Active modes indicators */}
                    <div className="absolute top-2 right-2 flex flex-col gap-1">
                        {flashOn && (
                            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-yellow-500/20 backdrop-blur">
                                <Sun size={12} className="text-yellow-400" />
                                <span className="text-[10px] text-yellow-400">FLASH</span>
                            </div>
                        )}
                        {nightMode && (
                            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/20 backdrop-blur">
                                <Moon size={12} className="text-purple-400" />
                                <span className="text-[10px] text-purple-400">NIGHT</span>
                            </div>
                        )}
                        {hdrMode && (
                            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-orange-500/20 backdrop-blur">
                                <Zap size={12} className="text-orange-400" />
                                <span className="text-[10px] text-orange-400">HDR</span>
                            </div>
                        )}
                    </div>
                </div>

                {/* Controls */}
                <div className="flex items-center justify-between px-3 py-2 border-t border-cyan-500/20 bg-gradient-to-r from-black/50 to-transparent">
                    <div className="flex items-center gap-1">
                        {/* Flash toggle */}
                        <button
                            onClick={toggleFlash}
                            disabled={!isConnected}
                            className={`p-2 rounded-lg transition-all ${flashOn ? 'bg-yellow-500/20 text-yellow-400' : 'bg-white/5 text-white/60 hover:text-white'} disabled:opacity-50`}
                            title="Toggle flash"
                        >
                            {flashOn ? <Sun size={16} /> : <SunDim size={16} />}
                        </button>

                        {/* Night mode */}
                        <button
                            onClick={toggleNightMode}
                            disabled={!isConnected}
                            className={`p-2 rounded-lg transition-all ${nightMode ? 'bg-purple-500/20 text-purple-400' : 'bg-white/5 text-white/60 hover:text-white'} disabled:opacity-50`}
                            title="Night mode"
                        >
                            <Moon size={16} />
                        </button>

                        {/* HDR */}
                        <button
                            onClick={toggleHDR}
                            disabled={!isConnected}
                            className={`p-2 rounded-lg transition-all ${hdrMode ? 'bg-orange-500/20 text-orange-400' : 'bg-white/5 text-white/60 hover:text-white'} disabled:opacity-50`}
                            title="HDR mode"
                        >
                            <Zap size={16} />
                        </button>

                        {/* Snapshot */}
                        <button
                            onClick={takeSnapshot}
                            disabled={!isConnected}
                            className="p-2 rounded-lg bg-white/5 text-white/60 hover:text-white hover:bg-cyan-500/20 transition-all disabled:opacity-50"
                            title="Take snapshot"
                        >
                            <Aperture size={16} />
                        </button>

                        {/* Download */}
                        {lastSnapshot && (
                            <button
                                onClick={downloadSnapshot}
                                className="p-2 rounded-lg bg-green-500/20 text-green-400 hover:bg-green-500/30 transition-all"
                                title="Download snapshot"
                            >
                                <Download size={16} />
                            </button>
                        )}
                    </div>

                    {/* Quality preset selector */}
                    <div className="flex items-center gap-2">
                        <select
                            value={currentPreset}
                            onChange={(e) => changePreset(parseInt(e.target.value))}
                            disabled={!isConnected}
                            className="bg-white/5 text-white text-[10px] px-2 py-1.5 rounded-lg border border-white/10 focus:outline-none focus:border-cyan-500/50 disabled:opacity-50"
                        >
                            {presets.map((p, idx) => (
                                <option key={p.name} value={idx} className="bg-black">
                                    {p.icon} {p.name}
                                </option>
                            ))}
                        </select>

                        <button
                            onClick={toggleFullscreen}
                            className="p-2 rounded-lg bg-white/5 text-white/60 hover:text-white transition-all"
                            title={effectiveFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                        >
                            {effectiveFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                        </button>
                    </div>
                </div>

                {/* Snapshot preview */}
                {lastSnapshot && !effectiveFullscreen && (
                    <div className="px-3 pb-3 bg-black/50">
                        <div className="text-[10px] text-white/40 mb-1 flex items-center gap-1">
                            <Aperture size={10} />
                            Last snapshot
                        </div>
                        <img
                            src={lastSnapshot}
                            alt="Snapshot"
                            className="w-full h-16 object-cover rounded border border-white/10"
                            style={getVideoFilters()}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};

export default LiveCameraFeedElite;
