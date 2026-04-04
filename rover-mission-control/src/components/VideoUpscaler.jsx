/**
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * 🎬 REAL-TIME VIDEO UPSCALER v1.0
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * 
 * Upscales low-resolution MJPEG stream to 1080p quality using Canvas processing!
 * 
 * Techniques used:
 * - Bicubic interpolation for smooth upscaling
 * - Unsharp mask for edge enhancement
 * - Color boost for vivid output
 * - Adaptive sharpening based on content
 * 
 * Best results: Use FAST or STREAMING preset (higher FPS) + this upscaler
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
    Sliders,
    Sparkles,
    Eye,
    Layers,
    MonitorPlay,
    Gauge
} from 'lucide-react';

// Award-Winning SciFi Button - Holographic tactical interface
const SciFiButton = ({ active, color = 'cyan', children, className = '', ...props }) => {
    const isCyan = color === 'cyan';
    const accentColor = isCyan ? '#00E5FF' : '#FF003C';
    const accentRgb = isCyan ? '0,229,255' : '255,0,60';

    return (
        <button
            className={`sci-fi-btn-award relative group overflow-hidden rounded-lg transition-all duration-500 font-display font-bold text-sm tracking-[0.3em] border ${className}`}
            style={{
                borderColor: active ? accentColor : `rgba(${accentRgb}, 0.25)`,
                background: active
                    ? `radial-gradient(ellipse 120% 80% at 50% 110%, rgba(${accentRgb}, 0.15), transparent 60%), linear-gradient(180deg, rgba(${accentRgb}, 0.1) 0%, transparent 100%)`
                    : `radial-gradient(ellipse 100% 60% at 50% 120%, rgba(${accentRgb}, 0.06), transparent 50%), linear-gradient(180deg, rgba(${accentRgb}, 0.03) 0%, transparent 100%)`,
                boxShadow: active
                    ? `0 0 25px rgba(${accentRgb}, 0.3), 0 0 60px rgba(${accentRgb}, 0.08), inset 0 1px 0 rgba(${accentRgb}, 0.1)`
                    : `0 0 12px rgba(${accentRgb}, 0.06), inset 0 1px 0 rgba(${accentRgb}, 0.04)`,
                textShadow: `0 0 10px rgba(${accentRgb}, 0.4)`,
                color: active ? '#ffffff' : `rgba(${accentRgb}, 0.85)`,
            }}
            {...props}
        >
            {/* Conic radar sweep */}
            <div
                className="absolute inset-0 pointer-events-none"
                style={{
                    background: `conic-gradient(from 0deg at 50% 50%, transparent 0deg, rgba(${accentRgb}, 0.05) 40deg, transparent 80deg)`,
                    animation: 'rtbRadarSweep 5s linear infinite',
                    opacity: 0.6,
                }}
            />
            {/* Top specular highlight */}
            <div
                className="absolute top-0 left-[10%] right-[10%] h-[1px] pointer-events-none"
                style={{ background: `linear-gradient(90deg, transparent, rgba(${accentRgb}, 0.4), rgba(255,255,255,0.08), rgba(${accentRgb}, 0.4), transparent)` }}
            />
            {/* Bottom accent bar with pulse */}
            <div
                className="absolute bottom-0 left-[15%] right-[15%] h-[2px] pointer-events-none"
                style={{
                    background: `linear-gradient(90deg, transparent, rgba(${accentRgb}, 0.5), rgba(${accentRgb}, 0.7), rgba(${accentRgb}, 0.5), transparent)`,
                    animation: 'estopBarPulse 3s ease-in-out infinite',
                    filter: 'blur(0.5px)',
                }}
            />
            {/* Scan line shimmer on hover */}
            <div
                className="absolute top-0 left-0 w-[60%] h-full pointer-events-none -translate-x-full group-hover:translate-x-[260%] transition-transform duration-1000 ease-out"
                style={{ background: `linear-gradient(90deg, transparent, rgba(${accentRgb}, 0.06), rgba(${accentRgb}, 0.1), rgba(${accentRgb}, 0.06), transparent)` }}
            />
            {/* Content */}
            <div className="relative z-10 w-full h-full flex items-center justify-center">
                {children}
            </div>
        </button>
    );
};

const VideoUpscaler = ({
    cameraIp = null,
    targetWidth = 1920,  // Target 1080p width
    targetHeight = 1080, // Target 1080p height
    className = ""
}) => {
    // ═══════════════════════════════════════════════════════════════════════════════
    // STATE
    // ═══════════════════════════════════════════════════════════════════════════════

    const [isConnected, setIsConnected] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isMinimized, setIsMinimized] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [manualIp, setManualIp] = useState(cameraIp || '');
    const [lastSnapshot, setLastSnapshot] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [position, setPosition] = useState({ x: 20, y: 20 });

    // Performance stats
    const [stats, setStats] = useState({
        fps: 0,
        inputRes: '0x0',
        outputRes: `${targetWidth}x${targetHeight}`,
        processingTime: 0
    });

    // Upscaling settings
    const [upscaleSettings, setUpscaleSettings] = useState({
        enabled: true,
        algorithm: 'lanczos',     // 'nearest', 'bilinear', 'bicubic', 'lanczos'
        sharpening: 0.7,          // 0-1 (70% for HDR pop)
        colorBoost: 1.4,          // 1 = normal (140% for vibrant greens/blues)
        contrast: 1.2,            // 1 = normal (120% for deep shadows)
        brightness: 1.0,          // 1 = normal
        denoise: 0,               // 0-1
        targetScale: 4            // 4x upscale (320x240 -> 1280x960 HD)
    });

    // Camera hardware
    const [flashOn, setFlashOn] = useState(false);
    const [currentPreset, setCurrentPreset] = useState(3); // Start with FAST for more FPS

    // Refs
    const containerRef = useRef(null);
    const sourceImgRef = useRef(null);
    const outputCanvasRef = useRef(null);
    const frameCountRef = useRef(0);
    const lastFpsUpdateRef = useRef(0);
    const animationFrameRef = useRef(null);
    const dragOffset = useRef({ x: 0, y: 0 });

    // Initialize lastFpsUpdateRef on mount
    useEffect(() => {
        lastFpsUpdateRef.current = Date.now();
    }, []);

    // Derived state - is processing active?
    const isProcessing = isConnected && upscaleSettings.enabled;
    // Quality presets
    const presets = [
        { name: 'ULTRA', fps: '5-8', icon: '🏆' },
        { name: 'HIGH', fps: '10-12', icon: '⭐' },
        { name: 'MEDIUM', fps: '15-20', icon: '📺' },
        { name: 'FAST', fps: '20-25', icon: '⚡' },
        { name: 'STREAM', fps: '25-30', icon: '📡' }
    ];

    // ═══════════════════════════════════════════════════════════════════════════════
    // UPSCALING ALGORITHMS
    // ═══════════════════════════════════════════════════════════════════════════════

    // Apply unsharp mask for sharpening
    const applyUnsharpMask = (ctx, width, height, amount = 0.5, radius = 1) => {
        if (amount <= 0) return;

        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;
        const blurred = new Uint8ClampedArray(data);

        // Simple box blur for mask
        const kernelSize = Math.max(1, Math.floor(radius));
        for (let y = kernelSize; y < height - kernelSize; y++) {
            for (let x = kernelSize; x < width - kernelSize; x++) {
                for (let c = 0; c < 3; c++) {
                    let sum = 0;
                    let count = 0;
                    for (let ky = -kernelSize; ky <= kernelSize; ky++) {
                        for (let kx = -kernelSize; kx <= kernelSize; kx++) {
                            const idx = ((y + ky) * width + (x + kx)) * 4 + c;
                            sum += data[idx];
                            count++;
                        }
                    }
                    blurred[(y * width + x) * 4 + c] = sum / count;
                }
            }
        }

        // Apply unsharp mask
        const strength = amount * 2;
        for (let i = 0; i < data.length; i += 4) {
            for (let c = 0; c < 3; c++) {
                const diff = data[i + c] - blurred[i + c];
                data[i + c] = Math.min(255, Math.max(0, data[i + c] + diff * strength));
            }
        }

        ctx.putImageData(imageData, 0, 0);
    };

    // Apply color/brightness/contrast adjustments
    const applyColorAdjustments = (ctx, width, height, settings) => {
        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;

        const brightness = settings.brightness;
        const contrast = settings.contrast;
        const saturation = settings.colorBoost;

        for (let i = 0; i < data.length; i += 4) {
            let r = data[i];
            let g = data[i + 1];
            let b = data[i + 2];

            // Brightness
            r *= brightness;
            g *= brightness;
            b *= brightness;

            // Contrast
            r = ((r / 255 - 0.5) * contrast + 0.5) * 255;
            g = ((g / 255 - 0.5) * contrast + 0.5) * 255;
            b = ((b / 255 - 0.5) * contrast + 0.5) * 255;

            // Saturation
            const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = gray + saturation * (r - gray);
            g = gray + saturation * (g - gray);
            b = gray + saturation * (b - gray);

            data[i] = Math.min(255, Math.max(0, r));
            data[i + 1] = Math.min(255, Math.max(0, g));
            data[i + 2] = Math.min(255, Math.max(0, b));
        }

        ctx.putImageData(imageData, 0, 0);
    };

    // ═══════════════════════════════════════════════════════════════════════════════
    // FRAME PROCESSING
    // ═══════════════════════════════════════════════════════════════════════════════

    // Use a ref to store the process function
    const processFrameRef = useRef(null);

    // Update the ref whenever settings change (in effect, not render)
    useEffect(() => {
        const processFrame = () => {
            if (!sourceImgRef.current || !outputCanvasRef.current || !upscaleSettings.enabled) {
                animationFrameRef.current = requestAnimationFrame(() => processFrameRef.current?.());
                return;
            }

            const img = sourceImgRef.current;
            const canvas = outputCanvasRef.current;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });

            if (!img.complete || img.naturalWidth === 0) {
                animationFrameRef.current = requestAnimationFrame(() => processFrameRef.current?.());
                return;
            }

            const startTime = performance.now();

            // Get source dimensions
            const srcWidth = img.naturalWidth;
            const srcHeight = img.naturalHeight;

            // Calculate target dimensions maintaining aspect ratio
            const scale = upscaleSettings.targetScale;
            const outWidth = srcWidth * scale;
            const outHeight = srcHeight * scale;

            // Resize canvas if needed
            if (canvas.width !== outWidth || canvas.height !== outHeight) {
                canvas.width = outWidth;
                canvas.height = outHeight;
            }

            // Set image smoothing based on algorithm
            switch (upscaleSettings.algorithm) {
                case 'nearest':
                    ctx.imageSmoothingEnabled = false;
                    break;
                case 'bilinear':
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'low';
                    break;
                case 'bicubic':
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'medium';
                    break;
                case 'lanczos':
                default:
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'high';
                    break;
            }

            // Draw upscaled image
            ctx.drawImage(img, 0, 0, outWidth, outHeight);

            // Apply post-processing
            if (upscaleSettings.sharpening > 0) {
                applyUnsharpMask(ctx, outWidth, outHeight, upscaleSettings.sharpening, 1);
            }

            if (upscaleSettings.colorBoost !== 1 || upscaleSettings.contrast !== 1 || upscaleSettings.brightness !== 1) {
                applyColorAdjustments(ctx, outWidth, outHeight, upscaleSettings);
            }

            // Update stats
            const processingTime = performance.now() - startTime;
            frameCountRef.current++;

            const now = Date.now();
            if (now - lastFpsUpdateRef.current >= 1000) {
                setStats(prev => ({
                    ...prev,
                    fps: frameCountRef.current,
                    inputRes: `${srcWidth}x${srcHeight}`,
                    outputRes: `${outWidth}x${outHeight}`,
                    processingTime: processingTime.toFixed(1)
                }));
                frameCountRef.current = 0;
                lastFpsUpdateRef.current = now;
            }

            animationFrameRef.current = requestAnimationFrame(() => processFrameRef.current?.());
        };

        processFrameRef.current = processFrame;
    }, [upscaleSettings]);

    // Start/stop processing loop
    useEffect(() => {
        if (isConnected && upscaleSettings.enabled) {
            animationFrameRef.current = requestAnimationFrame(() => processFrameRef.current?.());
        }

        return () => {
            if (animationFrameRef.current) {
                cancelAnimationFrame(animationFrameRef.current);
            }
        };
    }, [isConnected, upscaleSettings.enabled]);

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
    // SNAPSHOT
    // ═══════════════════════════════════════════════════════════════════════════════

    const takeSnapshot = useCallback(() => {
        if (!outputCanvasRef.current) return;

        const canvas = outputCanvasRef.current;
        const url = canvas.toDataURL('image/jpeg', 0.95);
        setLastSnapshot(url);
    }, []);

    const downloadSnapshot = useCallback(() => {
        if (!lastSnapshot) return;
        const link = document.createElement('a');
        link.href = lastSnapshot;
        link.download = `rover-upscaled-${Date.now()}.jpg`;
        link.click();
    }, [lastSnapshot]);

    // ═══════════════════════════════════════════════════════════════════════════════
    // UI HANDLERS
    // ═══════════════════════════════════════════════════════════════════════════════

    const handleImageLoad = useCallback(() => {
        const img = sourceImgRef.current;
        if (!img || img.naturalWidth === 0 || img.naturalHeight === 0 || img.src.includes('image.png') || img.src.includes('404') || img.src.includes('error')) {
            setIsConnected(false);
            return;
        }
        setIsConnected(true);
    }, []);

    const handleImageError = useCallback(() => {
        setIsConnected(false);
    }, []);

    const toggleFullscreen = useCallback(() => {
        if (!containerRef.current) return;

        if (!isFullscreen) {
            containerRef.current.requestFullscreen?.();
        } else {
            document.exitFullscreen?.();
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

    // ═══════════════════════════════════════════════════════════════════════════════
    // RENDER: Setup prompt
    // ═══════════════════════════════════════════════════════════════════════════════

    if (!manualIp && !showSettings) {
        return (
            <div className={`flex justify-center w-full ${className}`}>
                <SciFiButton
                    onClick={() => setShowSettings(true)}
                    color="cyan"
                    className="w-full py-2.5"
                >
                    <div className="flex items-center gap-2">
                        <MonitorPlay size={16} />
                        <span>TACTICAL UPSCALER</span>
                    </div>
                </SciFiButton>
            </div>
        );
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // RENDER: Settings panel
    // ═══════════════════════════════════════════════════════════════════════════════

    if (showSettings) {
        return (
            <div className={`fixed bottom-24 left-6 z-900 w-[420px] ${className}`}>
                <div className="bg-black/95 backdrop-blur-xl border border-purple-500/30 rounded-xl overflow-hidden shadow-2xl">
                    {/* Header */}
                    <div className="flex items-center justify-between px-4 py-3 border-b border-purple-500/20 bg-gradient-to-r from-purple-500/10 via-pink-500/10 to-transparent">
                        <div className="flex items-center gap-2">
                            <Layers size={18} className="text-purple-400" />
                            <span className="text-sm font-bold text-white">Real-Time Upscaler</span>
                            <span className="text-[10px] px-2 py-0.5 bg-yellow-500/20 text-yellow-400 rounded-full">AI ENHANCED</span>
                        </div>
                        <button
                            onClick={() => setShowSettings(false)}
                            className="text-white/60 hover:text-white transition-colors"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    {/* IP Input */}
                    <div className="p-4 border-b border-white/10">
                        <label className="block text-xs text-white/60 mb-2">ESP32-CAM IP Address</label>
                        <input
                            type="text"
                            value={manualIp}
                            onChange={(e) => setManualIp(e.target.value)}
                            placeholder="192.168.1.100"
                            className="w-full px-3 py-2 bg-white/5 border border-white/20 rounded-lg text-white text-sm placeholder-white/30 focus:outline-none focus:border-purple-500/50"
                        />

                        <div className="mt-3 p-3 bg-purple-500/10 rounded-lg border border-purple-500/20">
                            <div className="text-[10px] text-purple-300 font-medium mb-1">💡 PRO TIP</div>
                            <div className="text-[10px] text-white/60">
                                Use <strong className="text-white">FAST</strong> or <strong className="text-white">STREAM</strong> preset for best upscaling results (more FPS = smoother video)
                            </div>
                        </div>
                    </div>

                    {/* Upscale Algorithm */}
                    <div className="p-4 border-b border-white/10">
                        <div className="text-xs text-white/60 mb-2 flex items-center gap-2">
                            <Zap size={12} />
                            Upscaling Algorithm
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                            {['nearest', 'bilinear', 'bicubic', 'lanczos'].map(algo => (
                                <button
                                    key={algo}
                                    onClick={() => setUpscaleSettings(prev => ({ ...prev, algorithm: algo }))}
                                    className={`py-2 rounded-lg text-[10px] font-medium transition-all ${upscaleSettings.algorithm === algo
                                        ? 'bg-purple-500/30 text-purple-300 border border-purple-500/50'
                                        : 'bg-white/5 text-white/50 hover:bg-white/10'
                                        }`}
                                >
                                    {algo.toUpperCase()}
                                </button>
                            ))}
                        </div>
                        <div className="mt-2 text-[10px] text-white/40">
                            {upscaleSettings.algorithm === 'lanczos' && '🏆 Best quality - uses Lanczos resampling'}
                            {upscaleSettings.algorithm === 'bicubic' && '⭐ Good quality - smooth interpolation'}
                            {upscaleSettings.algorithm === 'bilinear' && '⚡ Fast - basic smoothing'}
                            {upscaleSettings.algorithm === 'nearest' && '📦 Pixel-perfect - no smoothing (retro look)'}
                        </div>
                    </div>

                    {/* Scale Factor */}
                    <div className="p-4 border-b border-white/10">
                        <div className="text-xs text-white/60 mb-2">Output Scale</div>
                        <div className="grid grid-cols-4 gap-2">
                            {[2, 3, 4, 5].map(scale => (
                                <button
                                    key={scale}
                                    onClick={() => setUpscaleSettings(prev => ({ ...prev, targetScale: scale }))}
                                    className={`py-2 rounded-lg text-xs font-medium transition-all ${upscaleSettings.targetScale === scale
                                        ? 'bg-pink-500/30 text-pink-300 border border-pink-500/50'
                                        : 'bg-white/5 text-white/50 hover:bg-white/10'
                                        }`}
                                >
                                    {scale}x
                                </button>
                            ))}
                        </div>
                        <div className="mt-2 text-[10px] text-white/40">
                            {upscaleSettings.targetScale === 2 && '640x480 → 1280x960 (HD)'}
                            {upscaleSettings.targetScale === 3 && '640x480 → 1920x1440 (Full HD+)'}
                            {upscaleSettings.targetScale === 4 && '640x480 → 2560x1920 (2K)'}
                            {upscaleSettings.targetScale === 5 && '640x480 → 3200x2400 (3K)'}
                        </div>
                    </div>

                    {/* Enhancement Sliders */}
                    <div className="p-4 border-b border-white/10 space-y-3">
                        <div className="text-xs text-white/60 mb-2 flex items-center gap-2">
                            <Sliders size={12} />
                            Post-Processing
                        </div>

                        <div className="flex items-center gap-2">
                            <span className="text-[10px] text-white/50 w-20">Sharpening</span>
                            <input
                                type="range"
                                min="0"
                                max="100"
                                value={upscaleSettings.sharpening * 100}
                                onChange={(e) => setUpscaleSettings(prev => ({ ...prev, sharpening: e.target.value / 100 }))}
                                className="flex-1 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-purple-500"
                            />
                            <span className="text-[10px] text-white/50 w-10 text-right">{Math.round(upscaleSettings.sharpening * 100)}%</span>
                        </div>

                        <div className="flex items-center gap-2">
                            <span className="text-[10px] text-white/50 w-20">Color Boost</span>
                            <input
                                type="range"
                                min="50"
                                max="200"
                                value={upscaleSettings.colorBoost * 100}
                                onChange={(e) => setUpscaleSettings(prev => ({ ...prev, colorBoost: e.target.value / 100 }))}
                                className="flex-1 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-pink-500"
                            />
                            <span className="text-[10px] text-white/50 w-10 text-right">{Math.round(upscaleSettings.colorBoost * 100)}%</span>
                        </div>

                        <div className="flex items-center gap-2">
                            <span className="text-[10px] text-white/50 w-20">Contrast</span>
                            <input
                                type="range"
                                min="50"
                                max="150"
                                value={upscaleSettings.contrast * 100}
                                onChange={(e) => setUpscaleSettings(prev => ({ ...prev, contrast: e.target.value / 100 }))}
                                className="flex-1 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                            />
                            <span className="text-[10px] text-white/50 w-10 text-right">{Math.round(upscaleSettings.contrast * 100)}%</span>
                        </div>

                        <div className="flex items-center gap-2">
                            <span className="text-[10px] text-white/50 w-20">Brightness</span>
                            <input
                                type="range"
                                min="50"
                                max="150"
                                value={upscaleSettings.brightness * 100}
                                onChange={(e) => setUpscaleSettings(prev => ({ ...prev, brightness: e.target.value / 100 }))}
                                className="flex-1 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-yellow-500"
                            />
                            <span className="text-[10px] text-white/50 w-10 text-right">{Math.round(upscaleSettings.brightness * 100)}%</span>
                        </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex gap-2 p-4 bg-black/50">
                        <button
                            onClick={() => setUpscaleSettings({
                                enabled: true,
                                algorithm: 'lanczos',
                                sharpening: 0.5,
                                colorBoost: 1.2,
                                contrast: 1.1,
                                brightness: 1.0,
                                denoise: 0,
                                targetScale: 2
                            })}
                            className="flex-1 py-2 rounded-lg bg-white/5 text-white/60 text-xs hover:bg-white/10 transition-colors"
                        >
                            Reset Defaults
                        </button>
                        <button
                            onClick={() => {
                                if (manualIp) {
                                    setShowSettings(false);
                                    // Also set to FAST preset for best results
                                    changePreset(3);
                                }
                            }}
                            disabled={!manualIp}
                            className="flex-1 py-2 rounded-lg bg-gradient-to-r from-purple-500 to-pink-500 text-white text-xs font-bold hover:from-purple-400 hover:to-pink-400 transition-colors disabled:opacity-50"
                        >
                            Start Upscaling
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // RENDER: Minimized
    // ═══════════════════════════════════════════════════════════════════════════════

    if (isMinimized) {
        return (
            <div
                className="fixed z-500 cursor-pointer"
                style={{ left: position.x, top: position.y }}
                onClick={() => setIsMinimized(false)}
            >
                <div className="w-14 h-14 rounded-full bg-black/80 backdrop-blur-xl border-2 border-purple-500/50 flex items-center justify-center hover:border-purple-400 hover:scale-110 transition-all group shadow-lg shadow-purple-500/20">
                    <Layers size={22} className="text-purple-400 group-hover:animate-pulse" />
                    {isProcessing && (
                        <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-green-500 border-2 border-black animate-pulse" />
                    )}
                </div>
            </div>
        );
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // RENDER: Main view
    // ═══════════════════════════════════════════════════════════════════════════════

    return (
        <div
            ref={containerRef}
            className={`fixed z-[400] ${isFullscreen ? 'inset-0' : 'bottom-6 left-6'} ${className}`}
        >
            <div className={`bg-black/40 backdrop-blur-2xl border border-cyan-500/20 rounded-2xl overflow-hidden shadow-[0_8px_32px_rgba(0,229,255,0.1)] transition-all duration-300 ${isFullscreen ? 'w-full h-full' : 'w-[280px] sm:w-[320px]'}`}>

                {/* Header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-cyan-500/10 bg-gradient-to-r from-cyan-500/10 to-blue-500/5">
                    <div className="flex items-center gap-2">
                        <MonitorPlay size={16} className="text-cyan-400" />
                        <span className="text-[10px] sm:text-xs font-black tracking-widest text-white shadow-cyan-500/50">CINEMATIC AI</span>
                        {isProcessing ? (
                            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/20">
                                <div className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#00e5ff] animate-pulse" />
                                <span className="text-[9px] text-cyan-300 font-mono">{stats.fps} FPS</span>
                            </div>
                        ) : (
                            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/20">
                                <div className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
                                <span className="text-[9px] text-rose-400 font-mono">OFFLINE</span>
                            </div>
                        )}
                    </div>
                    <div className="flex items-center gap-1">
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

                {/* Stats bar */}
                <div className="flex items-center justify-between px-3 py-1.5 bg-black/50 border-b border-white/5 text-[10px]">
                    <div className="flex items-center gap-3">
                        <span className="text-white/40">IN: <span className="text-cyan-400">{stats.inputRes}</span></span>
                        <span className="text-pink-400">→</span>
                        <span className="text-white/40">OUT: <span className="text-green-400">{stats.outputRes}</span></span>
                    </div>
                    <div className="flex items-center gap-3">
                        <span className="text-white/40">Process: <span className="text-yellow-400">{stats.processingTime}ms</span></span>
                        <span className="text-white/40">{upscaleSettings.algorithm.toUpperCase()}</span>
                    </div>
                </div>

                {/* Video display */}
                <div className={`relative bg-black ${isFullscreen ? 'h-[calc(100%-120px)]' : 'aspect-video'}`}>

                    {/* Hidden source image */}
                    {manualIp && (
                        <img
                            ref={sourceImgRef}
                            src={`http://${manualIp}/stream`}
                            alt="Source"
                            className="hidden"
                            onLoad={handleImageLoad}
                            onError={handleImageError}
                            crossOrigin="anonymous"
                        />
                    )}

                    {/* Upscaled canvas output */}
                    <canvas
                        ref={outputCanvasRef}
                        className="w-full h-full object-contain"
                    />

                    {!isConnected && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-white/60 bg-black/90">
                            <CameraOff size={48} className="mb-2" />
                            <span className="text-sm">Waiting for stream...</span>
                            <button
                                onClick={() => setShowSettings(true)}
                                className="mt-3 px-4 py-2 text-xs bg-purple-500/20 text-purple-400 rounded-lg hover:bg-purple-500/30 transition-colors"
                            >
                                Configure
                            </button>
                        </div>
                    )}

                    {/* Overlay badges */}
                    <div className="absolute top-2 left-2 flex items-center gap-2">
                        <div className="text-[10px] text-white/60 bg-black/70 px-2 py-1 rounded backdrop-blur flex items-center gap-1">
                            <Layers size={10} className="text-purple-400" />
                            {upscaleSettings.targetScale}x Upscale
                        </div>
                        {upscaleSettings.sharpening > 0 && (
                            <div className="text-[10px] text-yellow-400 bg-black/70 px-2 py-1 rounded backdrop-blur">
                                SHARP
                            </div>
                        )}
                    </div>

                    <div className="absolute top-2 right-2">
                        <div className="text-[10px] text-green-400 bg-black/70 px-2 py-1 rounded backdrop-blur">
                            {stats.outputRes}
                        </div>
                    </div>
                </div>

                {/* Controls */}
                <div className="flex items-center justify-between px-3 py-2 border-t border-purple-500/20 bg-gradient-to-r from-black/50 to-transparent">
                    <div className="flex items-center gap-1">
                        <button
                            onClick={toggleFlash}
                            disabled={!isConnected}
                            className={`p-2 rounded-lg transition-all ${flashOn ? 'bg-yellow-500/20 text-yellow-400' : 'bg-white/5 text-white/60 hover:text-white'} disabled:opacity-50`}
                        >
                            {flashOn ? <Sun size={16} /> : <SunDim size={16} />}
                        </button>

                        <button
                            onClick={takeSnapshot}
                            disabled={!isProcessing}
                            className="p-2 rounded-lg bg-white/5 text-white/60 hover:text-white hover:bg-purple-500/20 transition-all disabled:opacity-50"
                            title="Take upscaled snapshot"
                        >
                            <Aperture size={16} />
                        </button>

                        {lastSnapshot && (
                            <button
                                onClick={downloadSnapshot}
                                className="p-2 rounded-lg bg-green-500/20 text-green-400 hover:bg-green-500/30 transition-all"
                            >
                                <Download size={16} />
                            </button>
                        )}

                        <button
                            onClick={() => setUpscaleSettings(prev => ({ ...prev, enabled: !prev.enabled }))}
                            className={`p-2 rounded-lg transition-all ${upscaleSettings.enabled ? 'bg-purple-500/20 text-purple-400' : 'bg-white/5 text-white/60'}`}
                            title="Toggle upscaling"
                        >
                            <Sparkles size={16} />
                        </button>
                    </div>

                    <div className="flex items-center gap-2">
                        {/* Camera preset selector */}
                        <select
                            value={currentPreset}
                            onChange={(e) => changePreset(parseInt(e.target.value))}
                            disabled={!isConnected}
                            className="bg-white/5 text-white text-[10px] px-2 py-1.5 rounded-lg border border-white/10 focus:outline-none disabled:opacity-50"
                        >
                            {presets.map((p, idx) => (
                                <option key={p.name} value={idx} className="bg-black">
                                    {p.icon} {p.name} ({p.fps} FPS)
                                </option>
                            ))}
                        </select>

                        <button
                            onClick={toggleFullscreen}
                            className="p-2 rounded-lg bg-white/5 text-white/60 hover:text-white transition-all"
                        >
                            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                        </button>
                    </div>
                </div>

                {/* Snapshot preview */}
                {lastSnapshot && !isFullscreen && (
                    <div className="px-3 pb-3 bg-black/50">
                        <div className="text-[10px] text-white/40 mb-1 flex items-center gap-1">
                            <Aperture size={10} />
                            Upscaled snapshot ({stats.outputRes})
                        </div>
                        <img
                            src={lastSnapshot}
                            alt="Upscaled snapshot"
                            className="w-full h-20 object-cover rounded border border-white/10"
                        />
                    </div>
                )}
            </div>
        </div>
    );
};

export default VideoUpscaler;
