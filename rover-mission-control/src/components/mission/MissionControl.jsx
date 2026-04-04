import React, { useState, useEffect, useRef, useCallback, Component, lazy, Suspense } from 'react';
import { io } from 'socket.io-client';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMapEvents, useMap, Circle } from 'react-leaflet';
import {
    Navigation, Radio, Crosshair, Power, Terminal, Play, Square, Locate,
    ArrowUp, ArrowDown, ArrowLeft, ArrowRight, CircleStop, Home,
    Gauge, Satellite, Zap, Shield, Eye, MapPin, ChevronUp, X, Compass, Clock
} from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// ═══ SERVER CONFIG ═══
import { SERVER_URL, CAM_STREAM_URL } from '../../config/serverConfig';

import soundEffects from '../../utils/soundEffects';
import useRoverStore from '../../stores/useRoverStore';

import { motion, AnimatePresence } from 'framer-motion';
import SciFiButton from '../ui/SciFiButton';
import RadarOverlay from '../RadarOverlay';
import '../../styles/elite-v2.css';
import '../../styles/ultra-premium.css';
import '../../styles/cinematic-dramatic.css';
import '../../styles/design-system-2026.css';

import CircularGauge from '../ui/CircularGauge';
import HeartbeatWaveform from '../ui/HeartbeatWaveform';

const AmbientParticles = lazy(() => import('../visuals/AmbientParticles'));
const HUDOverlays = lazy(() => import('../HUDOverlays'));
const Rover3DElite = lazy(() => import('../visuals/Rover3DElite'));
const VoiceCommands = lazy(() => import('../VoiceCommands'));

const MissionReplayPlayer = lazy(() => import('./MissionReplayPlayer'));
const MissionReportExport = lazy(() => import('../MissionReportExport'));
const MechManualOverride = lazy(() => import('../MechManualOverride'));
const VideoUpscaler = lazy(() => import('../VideoUpscaler'));
const GlitchHUD = lazy(() => import('../visuals/GlitchHUD'));
const HealthDiagnostics = lazy(() => import('../telemetry/HealthDiagnostics'));
const GhostPathPreview = lazy(() => import('../GhostPathPreview'));
const MagneticCursor = lazy(() => import('../ui/MagneticCursor'));
import SpringNumber from '../ui/SpringNumber';
import NeuralPing from '../ui/NeuralPing';

// ═══ NEW: 10/10 UPGRADE IMPORTS ═══
const TelemetryCharts = lazy(() => import('../telemetry/TelemetryCharts'));
const PerlinWeatherOverlay = lazy(() => import('../visuals/PerlinWeatherOverlay'));
const MapHeatmapOverlay = lazy(() => import('./MapHeatmapOverlay'));

const DEFAULT_HOME = [10.04800, 78.14775];

// ═══ DYNAMIC MAP FOV VIEWPORT ═══
// Reads speed directly from Zustand -> mutates DOM ref to tilt/zoom map
function DynamicMapViewport({ children, isReplay }) {
    const mapRef = useRef(null);
    useEffect(() => {
        let frame;
        const updateViewport = () => {
            if (!mapRef.current) return;
            const speed = useRoverStore.getState().telemetry.speed || 0;
            
            if (isReplay) {
                // Phase 9: Theater Mode (Dramatic 45deg tilt and locked zoom for replay cinematic feel)
                mapRef.current.style.transform = `scale(1.15) rotateX(45deg)`;
            } else {
                // Max speed 5 m/s. Base scale 1.0, scales up to 1.1. Base rotateX 0deg, tilts to 20deg.
                const scale = 1 + Math.min(speed / 5, 1) * 0.1;
                const tilt = Math.min(speed / 5, 1) * 20;
                mapRef.current.style.transform = `scale(${scale}) rotateX(${tilt}deg)`;
            }
            
            mapRef.current.style.transition = 'transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1)';
            frame = requestAnimationFrame(updateViewport);
        };
        frame = requestAnimationFrame(updateViewport);
        return () => cancelAnimationFrame(frame);
    }, []);

    return (
        <div style={{ perspective: '1000px', width: '100%', height: '100%' }}>
            <div ref={mapRef} style={{ width: '100%', height: '100%', transformOrigin: 'bottom center' }}>
                {children}
            </div>
        </div>
    );
}

// ═══ CUSTOM MAP ICONS ═══
// Rover icon with heading arrow (rotated via CSS transform)
const createRoverIcon = (heading = 0) => new L.DivIcon({
    className: '',
    html: `<div class="rover-live-marker" style="position:relative;width:44px;height:44px;transform:rotate(${heading}deg)">
        <div style="position:absolute;inset:0;border-radius:50%;background:rgba(0,229,255,0.12);border:2px solid rgba(0,229,255,0.3);animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite"></div>
        <div style="position:absolute;top:4px;left:4px;width:36px;height:36px;border-radius:50%;background:radial-gradient(circle at 40% 30%,#00E5FF,#0077CC);border:3px solid #fff;box-shadow:0 0 20px #00E5FF,0 0 40px rgba(0,229,255,0.4)"></div>
        <div style="position:absolute;top:-6px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-bottom:12px solid #00E5FF;filter:drop-shadow(0 0 6px #00E5FF)"></div>
    </div>`,
    iconSize: [44, 44], iconAnchor: [22, 22]
});

const waypointIcon = (i) => new L.DivIcon({
    className: '',
    html: `<div style="width:32px;height:32px;border-radius:50%;border:2px solid #FF3366;background:rgba(255,51,102,0.15);box-shadow:0 0 20px rgba(255,51,102,0.6);display:flex;align-items:center;justify-content:center;font:900 13px 'JetBrains Mono',monospace;color:#FFF;backdrop-filter:blur(4px)">${i + 1}</div>`,
    iconSize: [32, 32], iconAnchor: [16, 16]
});

const homeIcon = new L.DivIcon({
    className: '',
    html: `<div style="width:28px;height:28px;border-radius:8px;border:2px solid #00FF9D;background:rgba(0,255,157,0.15);display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 0 15px rgba(0,255,157,0.4)">🏠</div>`,
    iconSize: [28, 28], iconAnchor: [14, 14]
});

const userIcon = new L.DivIcon({
    className: '',
    html: `<div style="position:relative;width:32px;height:32px">
        <div style="position:absolute;inset:0;border-radius:50%;border:2px solid rgba(0,255,157,0.4);animation:ping 2s cubic-bezier(0,0,0.2,1) infinite"></div>
        <div style="position:absolute;top:6px;left:6px;width:20px;height:20px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#00FF9D,#00CC7A);border:2.5px solid #fff;box-shadow:0 0 15px #00FF9D"></div>
    </div>`,
    iconSize: [32, 32], iconAnchor: [16, 16]
});

// The Holographic Ghost Icon
const ghostIcon = new L.DivIcon({
    className: '',
    html: `<div style="position:relative;width:32px;height:32px;opacity:0.8;mix-blend-mode:screen;">
        <div style="position:absolute;inset:0;border-radius:50%;background:rgba(255,176,0,0.15);border:2px dashed rgba(255,176,0,0.6);animation:spin 4s linear infinite"></div>
        <div style="position:absolute;top:6px;left:6px;width:20px;height:20px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#FFB000,#FF6B00);border:2.5px solid #fff;box-shadow:0 0 20px #FFB000"></div>
    </div>`,
    iconSize: [32, 32], iconAnchor: [16, 16]
});

// ═══ SOCKET ═══
const socket = io(SERVER_URL, {
    transports: ['websocket', 'polling'], // FIX-SOCK-01: polling fallback for corporate firewalls / captive portals
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 3000,
    reconnectionAttempts: 50,
    auth: { role: 'pilot' }
});


// ═══ ELITE UI UTILITIES ═══
const CircularProgress = ({ value, max, colorClass, icon: Icon, size = 46, strokeWidth = 3 }) => {
    const radius = (size - strokeWidth) / 2;
    const dasho = radius * 2 * Math.PI;
    const offset = dasho - (Math.min(value, max) / max) * dasho;
    return (
        <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
            <svg className="absolute inset-0 transform -rotate-90" width={size} height={size}>
                <circle cx={size / 2} cy={size / 2} r={radius} fill="none" className="stroke-slate-800" strokeWidth={strokeWidth} />
                <circle cx={size / 2} cy={size / 2} r={radius} fill="none" className={`transition-all duration-500 ease-out ${colorClass}`} strokeWidth={strokeWidth} strokeLinecap="round" strokeDasharray={dasho} strokeDashoffset={offset} />
            </svg>
            <Icon size={size * 0.4} className={colorClass.replace('stroke-', 'text-')} />
        </div>
    );
};

// ═══ MAP UTILITIES ═══
const isValidLatLng = (coords) => {
    return Array.isArray(coords) &&
        coords.length === 2 &&
        typeof coords[0] === 'number' && !isNaN(coords[0]) &&
        typeof coords[1] === 'number' && !isNaN(coords[1]);
};

// ═══ SMOOTH ROVER MARKER (Rapido/Uber-style live tracking) ═══
function SmoothRoverMarker({ position, heading, satellites, speed }) {
    const markerRef = useRef(null);
    const prevPos = useRef(null);
    const iconRef = useRef(createRoverIcon(heading || 0));
    const isZooming = useRef(false);
    const map = useMap();

    // 🛡️ FIX: Disable CSS transition during zoom so Leaflet can instantly
    // reposition the marker. Without this, the 0.8s transition makes the
    // marker visually drift to a wrong position when zooming in/out.
    useEffect(() => {
        const onZoomStart = () => {
            isZooming.current = true;
            const el = markerRef.current?.getElement();
            if (el) el.style.transition = 'none';
        };
        const onZoomEnd = () => {
            isZooming.current = false;
        };
        map.on('zoomstart', onZoomStart);
        map.on('zoomend', onZoomEnd);
        return () => {
            map.off('zoomstart', onZoomStart);
            map.off('zoomend', onZoomEnd);
        };
    }, [map]);

    // Smoothly slide marker to new position (like Rapido delivery tracking)
    // 🛡️ AUDIT FIX V5: Only recreate Leaflet DivIcon when heading changes by ≥1° (was allocating a new icon every position tick)
    const prevHeadingRef = useRef(null);
    useEffect(() => {
        const marker = markerRef.current;
        if (!marker || !position) return;

        // Update icon rotation for heading — only if it actually changed
        const roundedHeading = Math.round(heading || 0);
        if (prevHeadingRef.current !== roundedHeading) {
            prevHeadingRef.current = roundedHeading;
            iconRef.current = createRoverIcon(roundedHeading);
            marker.setIcon(iconRef.current);
        }

        if (prevPos.current && !isZooming.current) {
            // Smooth CSS transition slide (Rapido-style) — only between telemetry ticks
            const el = marker.getElement();
            if (el) {
                el.style.transition = 'transform 0.8s cubic-bezier(0.25, 0.46, 0.45, 0.94)';
                // Clear transition after it completes so zoom isn't affected
                setTimeout(() => { if (el) el.style.transition = 'none'; }, 850);
            }
            marker.setLatLng(position);
        } else {
            marker.setLatLng(position);
        }
        prevPos.current = position;
    }, [position, heading]);

    return (
        <Marker
            ref={markerRef}
            position={position}
            icon={iconRef.current}
            zIndexOffset={2000}
        >
            <Popup>
                <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '11px' }}>
                    <div style={{ color: '#00FFA3', fontWeight: 'bold', letterSpacing: '0.15em', marginBottom: '4px' }}>
                        🛰️ TRAXIS LIVE (GPS LOCKED)
                    </div>
                    <div style={{ color: '#ccc' }}>Satellites: {satellites || 0}</div>
                    <div style={{ color: '#ccc' }}>Speed: {speed?.toFixed(2) || '0.00'} m/s</div>
                    <div style={{ color: '#ccc' }}>Heading: {Math.round(heading || 0)}°</div>
                    <div style={{ color: '#00E5FF', fontSize: '9px', marginTop: '4px' }}>
                        {(position?.[0] ?? 0).toFixed(6)}, {(position?.[1] ?? 0).toFixed(6)}
                    </div>
                </div>
            </Popup>
        </Marker>
    );
}

function FollowRover({ position, shouldFollow }) {
    const map = useMap();
    const lastPos = useRef(null);
    useEffect(() => {
        if (!shouldFollow || !isValidLatLng(position)) return;

        const size = map.getSize();
        if (size.x === 0 || size.y === 0) {
            // Map renderer not fully painted yet, fallback to setView immediately to avoid division by zero interpolation
            map.setView(position, 19);
            lastPos.current = position;
            return;
        }

        if (!lastPos.current) {
            try { map.flyTo(position, 19, { duration: 1.5 }); }
            catch { map.setView(position, 19); }
            lastPos.current = position;
        }
        else {
            const [lat, lng] = position;
            const [pLat, pLng] = lastPos.current;
            if (Math.abs(lat - pLat) > 0.00001 || Math.abs(lng - pLng) > 0.00001) {
                try { map.setView(position, map.getZoom(), { animate: false }); }
                catch { map.setView(position, 19); }
                lastPos.current = position;
            }
        }
    }, [position, shouldFollow, map]);
    return null;
}

// Fly map to user's GPS location on first detection (since MapContainer center is only read on mount)
function FlyToOnGPS({ center }) {
    const map = useMap();
    const hasFlewRef = useRef(false);
    useEffect(() => {
        if (!hasFlewRef.current && isValidLatLng(center) &&
            (center[0] !== DEFAULT_HOME[0] || center[1] !== DEFAULT_HOME[1])) {

            const size = map.getSize();
            if (size.x > 0 && size.y > 0) {
                try { map.flyTo(center, 19, { duration: 1.5 }); }
                catch { map.setView(center, 19); }
            } else {
                map.setView(center, 19);
            }

            hasFlewRef.current = true;
        }
    }, [center, map]);
    return null;
}

// Ultra-fast non-blocking hexadecimal data stream (micro-interaction)
// 🛡️ AUDIT FIX V1: Eliminated 20 React re-renders/sec — now writes directly to DOM via ref
const HexDataStream = ({ color = '#00E5FF' }) => {
    const spanRef = useRef(null);
    useEffect(() => {
        const interval = setInterval(() => {
            if (spanRef.current) {
                const randomHex = Math.floor(Math.random() * 0xffffffff).toString(16).toUpperCase().padStart(8, '0');
                spanRef.current.textContent = `0x${randomHex}`;
            }
        }, 200);
        return () => clearInterval(interval);
    }, []);
    return <span ref={spanRef} className="font-mono text-[8px] opacity-70 tracking-widest" style={{ color }}>0x00000000</span>;
}
function MapClickHandler({ onAdd, disabled }) {
    useMapEvents({ click(e) { if (!disabled) onAdd(e.latlng.lat, e.latlng.lng); } });
    return null;
}

// Forces Leaflet to recalculate internal geometry after CSS animations finish (prevents black screen)
function MapInvalidator() {
    const map = useMap();
    useEffect(() => {
        const timer = setTimeout(() => {
            map.invalidateSize();
        }, 1600); // 1.6s ensures Framer Motion has finished its 1.5s transition
        return () => clearTimeout(timer);
    }, [map]);
    return null;
}

// 🗣️ The J.A.R.V.I.S. Voice Synthesizer
const speakTactical = (text) => {
    if (!("speechSynthesis" in window)) return;
    // Only cancel our own utterances, not system TTS
    const utterances = window.speechSynthesis.getUtterances();
    const ourUtterances = utterances.filter(u => u._traxis);
    ourUtterances.forEach(u => window.speechSynthesis.cancel());
    
    const utterance = new SpeechSynthesisUtterance(text);
    utterance._traxis = true; // Mark as ours
    utterance.pitch = 0.8;
    utterance.rate = 1.1;
    const voices = window.speechSynthesis.getVoices();
    const techVoice = voices.find(v => v.name.includes("Google UK English Male") || v.name.includes("Microsoft Hazel"));
    if (techVoice) utterance.voice = techVoice;
    window.speechSynthesis.speak(utterance);
};


// ═══════════════════════════════════════════════════════════════════
// 🛡️ AUDIT FIX V4: Dpad extracted to module scope — React treats it as a
// stable component type so touch event handlers survive parent re-renders.
// ═══════════════════════════════════════════════════════════════════
const DpadButton = ({ dir, icon: Icon, size = 26, className = "w-[72px] h-[72px]", sendCommand, stopRover, activeControl }) => (
    <button
        onMouseDown={() => sendCommand(dir)} onMouseUp={stopRover} onMouseLeave={stopRover}
        onTouchStart={() => sendCommand(dir)} onTouchEnd={stopRover}
        className={`relative rounded-[30%] flex items-center justify-center transition-all duration-200 touch-none overflow-hidden
            ${activeControl === dir
                ? 'scale-90 bg-gradient-to-br from-[#00E5FF] to-[#0099FF] shadow-[0_0_25px_rgba(0,229,255,0.7)]'
                : 'bg-[#1A1F2E]/80 border border-white/5 shadow-[inset_0_2px_10px_rgba(255,255,255,0.03),0_4px_12px_rgba(0,0,0,0.5)] active:bg-[#2A3143]'
            } ${className}`}
    >
        <div className={`absolute inset-0 bg-gradient-to-t from-black/20 to-transparent ${activeControl === dir ? 'opacity-100' : 'opacity-0'}`} />
        <Icon size={size} strokeWidth={activeControl === dir ? 3 : 2} className={`relative z-10 ${activeControl === dir ? 'text-white drop-shadow-md' : 'text-[#00E5FF] opacity-80'}`} />
    </button>
);

// ═══ PHASE 2: ORCHESTRATED GRID REVEAL — Clip-Path Mask Animations ═══
// Left/Right panels use CSS clip-path "sliding glass door" reveals.
// Framer Motion animates clipPath from fully masked → fully revealed.
const containerVariants = {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { staggerChildren: 0.15, delayChildren: 0.2 } },
    shake: {
        x: [0, -10, 10, -10, 10, -5, 5, 0],
        y: [0, -10, 10, -10, 10, -5, 5, 0],
        transition: { duration: 0.5 }
    }
};

// LEFT PANEL: Unmasks from right edge inward (sliding glass door opening left)
const slideLeft = { 
    hidden: { clipPath: 'inset(0 100% 0 0)', opacity: 0 }, 
    visible: { 
        clipPath: 'inset(0 0% 0 0)', 
        opacity: 1, 
        transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: 0.1 } 
    } 
};

// RIGHT PANEL: Unmasks from left edge inward (sliding glass door opening right)
const slideRight = { 
    hidden: { clipPath: 'inset(0 0 0 100%)', opacity: 0 }, 
    visible: { 
        clipPath: 'inset(0 0 0 0%)', 
        opacity: 1, 
        transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: 0.2 } 
    } 
};

// TOP BAR: Drops from above with overshoot spring
const slideDown = { 
    hidden: { y: -80, opacity: 0 }, 
    visible: { y: 0, opacity: 1, transition: { type: 'spring', damping: 12, stiffness: 90 } } 
};

// BOTTOM: Rises with spring
const slideUp = { 
    hidden: { y: 60, opacity: 0 }, 
    visible: { y: 0, opacity: 1, transition: { type: 'spring', damping: 14, stiffness: 80, delay: 0.3 } } 
};

// ═══════════════════════════════════════════════════════════════════
// ═══ MAIN COMPONENT ══════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════════

class ErrorBoundary extends Component {
    constructor(props) { super(props); this.state = { hasError: false, error: null }; }
    static getDerivedStateFromError(error) { return { hasError: true, error }; }
    componentDidCatch(error, errorInfo) { console.error("Error Boundary Caught:", error, errorInfo); window.LAST_ERR = error; }
    render() {
        if (this.state.hasError) { return <div className="p-10 text-red-500 bg-black z-50 absolute inset-0"><h2>CRASH: {this.state.error?.message}</h2><pre className="text-xs">{this.state.error?.stack}</pre></div>; }
        return this.props.children;
    }
}

export default function MissionControl() {
    // ═══ ZUSTAND ATOMIC STATE: Telemetry + connection from global store ═══
    // MissionControl subscribes to the full telemetry object (it uses ~30 fields).
    // Child components (Rover3DElite, GlitchHUD, TelemetryCharts, HealthDiagnostics)
    // subscribe to ONLY 1-2 fields each via their own selectors — zero wasted re-renders.
    const telemetry = useRoverStore(s => s.telemetry);
    const connected = useRoverStore(s => s.connected);
    const storeActions = useRef(useRoverStore.getState());
    const [mode, setMode] = useState("AUTO");
    const [targets, setTargets] = useState([]);
    const [missionActive, setMissionActive] = useState(false);
    const [logs, setLogs] = useState(["SYSTEM ONLINE"]);
    const [followRover, setFollowRover] = useState(true);
    const realRoverConnected = useRoverStore(s => s.realRoverConnected);
    const [activeControl, setActiveControl] = useState(null);
    const [userLocation, setUserLocation] = useState(null);
    const [userAccuracy, setUserAccuracy] = useState(null);
    const [rthActive, setRthActive] = useState(false);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [mapCenter, setMapCenter] = useState(DEFAULT_HOME);

    const [geofenceRadius, setGeofenceRadius] = useState(200); // 200 meters safe zone
    const [isShaking, setIsShaking] = useState(false);
    const initialLocationSet = useRef(false);

    // ═══ ELITE V2 STATE ═══
    const [ghostPreviewTarget, setGhostPreviewTarget] = useState(null);
    const [showGhostPreview, setShowGhostPreview] = useState(false);

    // ═══ 10/10 UPGRADE STATE ═══
    const videoContainerRef = useRef(null);

    // 🍞 Breadcrumb Navigation state
    const [followRoads, setFollowRoads] = useState(false);
    const [roadBreadcrumbs, setRoadBreadcrumbs] = useState([]); // Or A* actual path
    const [roadFullRoute, setRoadFullRoute] = useState([]); // Full detail for visual
    const [breadcrumbProgress, setBreadcrumbProgress] = useState({ current: 0, total: 0 });
    const [roadRouteInfo, setRoadRouteInfo] = useState(null);
    const [isLoadingRoute, setIsLoadingRoute] = useState(false);
    
    // 🛡️ Phase 8: A* Search Visualization
    const [exploredHexes, setExploredHexes] = useState([]);
    const [rfWarning, setRfWarning] = useState(null);
    const [activeHeatmap, setActiveHeatmap] = useState(null); // 'rf' | 'friction' | null

    // 📼 Black Box Replay State
    const [activeReplayId, setActiveReplayId] = useState(null);
    const [replayFrame, setReplayFrame] = useState(null);

    const addLog = useCallback((msg) => {
        setLogs(prev => [`[${new Date().toLocaleTimeString('en-US', { hour12: false })}] ${msg}`, ...prev.slice(0, 20)]);
    }, []);

    // Fetch the most recent mission from the SQLite Database
    const loadLastMissionReplay = async () => {
        try {
            const res = await fetch(`${SERVER_URL}/api/missions?limit=1`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();

            if (data.missions && data.missions.length > 0) {
                setActiveReplayId(data.missions[0].session_id);
                addLog("📼 BLACK BOX: Replay initialized.");
                speakTactical("Accessing black box telemetry. Replay initialized.");
            } else {
                addLog("⚠️ NO MISSIONS IN DATABASE");
            }
        } catch (err) {
            console.warn('[BlackBox] Backend offline:', err.message);
            addLog("⚠️ BACKEND OFFLINE — Start server first");
        }
    };

    // ═══ SATELLITE LOCK TRACKER ═══
    const prevGpsLock = useRef(false);
    useEffect(() => {
        const hasLock = !!telemetry.gpsLock && telemetry.lat !== 0 && telemetry.lng !== 0;
        if (hasLock && !prevGpsLock.current) {
            addLog(`🛰️ SATELLITE LOCK ACQUIRED — ${telemetry.satellites || '?'} sats`);
            speakTactical("Satellite uplink secured. Traxis online.");
        } else if (!hasLock && prevGpsLock.current) {
            addLog("⚠ SATELLITE SIGNAL LOST");
            speakTactical("Warning. Satellite signal lost.");
        }
        prevGpsLock.current = hasLock;
    }, [telemetry.lat, telemetry.lng, telemetry.gpsLock]);

    // ═══ USER DEVICE GPS ═══
    useEffect(() => {
        if (!navigator.geolocation) { addLog("⚠ NO GPS"); return; }

        const handleError = (err) => {
            if (window.isSecureContext === false) {
                addLog("⚠ GPS BLOCKED: NEEDS HTTPS");
            } else {
                addLog("⚠ GPS: " + err.message);
            }
        };

        // Throttle dashboard-gps emissions to every 3s (prevents flooding server)
        let lastGpsEmit = 0;
        const emitDashboardGps = (lat, lng, accuracy) => {
            const now = Date.now();
            if (now - lastGpsEmit < 3000) return;
            lastGpsEmit = now;
            socket.emit('dashboard-gps', { lat, lng, accuracy });
        };

        const watchId = navigator.geolocation.watchPosition(
            (pos) => {
                const coords = [pos.coords.latitude, pos.coords.longitude];
                setUserLocation(coords);
                setUserAccuracy(pos.coords.accuracy);
                emitDashboardGps(coords[0], coords[1], pos.coords.accuracy);
            },
            handleError,
            { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
        );
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const coords = [pos.coords.latitude, pos.coords.longitude];
                setUserLocation(coords);
                setUserAccuracy(pos.coords.accuracy);
                addLog(`📱 YOUR GPS: ±${Math.round(pos.coords.accuracy)}m`);

                // Auto-set map center to user's REAL location
                if (!initialLocationSet.current) {
                    setMapCenter(coords);
                    initialLocationSet.current = true;
                    addLog("📍 MAP CENTERED ON YOUR REAL LOCATION");
                    // Tell server where you are (sim rover will start here) — send immediately
                    socket.emit('dashboard-gps', { lat: coords[0], lng: coords[1], accuracy: pos.coords.accuracy });
                    lastGpsEmit = Date.now();
                }
            }, handleError, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
        );
        return () => navigator.geolocation.clearWatch(watchId);
    }, []);

    // ═══ EMERGENCY STOP (must be before socket useEffect) ═══
    const emergencyStop = useCallback(() => {
        setIsShaking(true);
        setTimeout(() => setIsShaking(false), 500);
        activeCommand.current = null;
        missionLockRef.current = false;
        socket.emit('emergency-stop');
        socket.emit('command', { type: 'STOP' });
        setMissionActive(false);
        setRthActive(false);
        setActiveControl(null);
        addLog("🚨 E-STOP");
        speakTactical("Emergency stop engaged.");
    }, [addLog]);

    // ═══ SOCKET ═══
    useEffect(() => {
        // Use refs to avoid stale closures in socket handlers
        const missionActiveRef = useRef(missionActive);
        const targetsRef = useRef(targets);
        const userLocationRef = useRef(userLocation);
        const rthActiveRef = useRef(rthActive);
        const geofenceRadiusRef = useRef(geofenceRadius);
        const telemetryRef = useRef(telemetry);

        missionActiveRef.current = missionActive;
        targetsRef.current = targets;
        userLocationRef.current = userLocation;
        rthActiveRef.current = rthActive;
        geofenceRadiusRef.current = geofenceRadius;
        telemetryRef.current = telemetry;

        const handleConnect = () => {
            useRoverStore.getState().setConnected(true);
            socket.emit('identify', 'dashboard');
            addLog("✅ UPLINK");
            speakTactical("Uplink secured.");
        };
        const handleDisconnect = () => {
            useRoverStore.getState().setConnected(false);
            addLog("❌ OFFLINE");
            speakTactical("Warning. Uplink disconnected.");
        };
        let lastTelemetryUpdate = 0;
        const handleRoverData = (d) => {
            const now = Date.now();
            if (now - lastTelemetryUpdate < 250) return;
            lastTelemetryUpdate = now;
            useRoverStore.getState().batchUpdateTelemetry(d);
            if (d.status === "ONLINE") useRoverStore.getState().setRealRoverConnected(true);
        };
        socket.on('rover-data', handleRoverData);
        socket.on('telemetry',  handleRoverData);

        const handleMissionUpdate = (d) => {
            if (d.missionStatus === "COMPLETED" || d.status === "COMPLETED") {
                setMissionActive(false);
                setRthActive(false);
                missionLockRef.current = false;
                setRoadBreadcrumbs([]);
                setRoadFullRoute([]);
                setExploredHexes([]);
                setRfWarning(null);
                setBreadcrumbProgress({ current: 0, total: 0 });
                setRoadRouteInfo(null);
                addLog("🎯 COMPLETE");
                speakTactical("Mission accomplished. Holding position.");
            }
        };

        const handleRoadRouteVisual = (d) => {
            addLog(`🛣️ ROAD: ${d.fullRoute?.length || d.breadcrumbs?.length} pts | ${d.distanceText}`);
            setRoadFullRoute(d.fullRoute || d.breadcrumbs || []);
            setRoadBreadcrumbs(d.breadcrumbs || []);
            setRoadRouteInfo({ distanceText: d.distanceText, durationText: d.durationText });
            setIsLoadingRoute(false);
        };
        const handleOptimalPathComputed = (d) => {
            addLog(`🧠 A* PATH: ${d.pathPoints} pts`);
            if (d.rfWarning) {
                setRfWarning(d.rfWarning);
                addLog(`⚠️ RF WARNING: DEAD ZONES DETECTED`);
                speakTactical("Warning. Path traverses known RF dead zones. Signal loss probable.");
            } else {
                setRfWarning(null);
            }
            setRoadFullRoute(d.path || []);
            setRoadBreadcrumbs(d.path || []);
            setExploredHexes(d.exploredHexes || []);
            setIsLoadingRoute(false);
        };
        const handleBreadcrumbProgress = (d) => {
            setBreadcrumbProgress(d);
            addLog(`🍞 ${d.current + 1}/${d.total}`);
        };
        const handleRoadRouteError = (d) => {
            addLog(`❌ ROUTE: ${d.error}`);
            setIsLoadingRoute(false);
        };
        const handleBreadcrumbStatus = (d) => {
            addLog(`🤖 PATH: ${d.status}`);
        };
        const handleAutoRthAlert = (d) => {
            setRthActive(true);
            addLog(`🏠 AUTO-RTH: ${d.reason}`);
            speakTactical(`Critical alert. ${d.reason}. Auto return to base initiated.`);
            setMissionActive(false);
        };

        socket.on('connect', handleConnect);
        socket.on('disconnect', handleDisconnect);
        socket.on('connect_error', (err) => {
            const msg = err.message || 'connection refused';
            console.warn(`[TRAXIS] Uplink unreachable (${msg}). Start the backend server to connect.`);
            addLog(`⚠️ UPLINK UNAVAILABLE: ${msg}`);
        });
        socket.on('mission-update', handleMissionUpdate);
        socket.on('road-route-visual', handleRoadRouteVisual);
        socket.on('optimal-path-computed', handleOptimalPathComputed);
        socket.on('breadcrumb-progress', handleBreadcrumbProgress);
        socket.on('road-route-error', handleRoadRouteError);
        socket.on('breadcrumb-status', handleBreadcrumbStatus);
        socket.on('auto-rth-alert', handleAutoRthAlert);
        socket.on('emergency-stop', () => {
            emergencyStop();
            addLog("🚨 SERVER TRIGGERED E-STOP");
        });

        if (!socket.connected) socket.connect();
        else handleConnect();

        return () => {
            socket.off('connect', handleConnect);
            socket.off('disconnect', handleDisconnect);
            socket.off('connect_error');
            socket.off('rover-data', handleRoverData);
            socket.off('telemetry',  handleRoverData);
            socket.off('mission-update', handleMissionUpdate);
            socket.off('road-route-visual', handleRoadRouteVisual);
            socket.off('optimal-path-computed', handleOptimalPathComputed);
            socket.off('breadcrumb-progress', handleBreadcrumbProgress);
            socket.off('road-route-error', handleRoadRouteError);
            socket.off('breadcrumb-status', handleBreadcrumbStatus);
            socket.off('auto-rth-alert', handleAutoRthAlert);
            socket.off('emergency-stop');
        };
    }, [addLog, emergencyStop]);


    // ═══ STATE-BASED COMMAND SYSTEM (zero traffic jams) ═══
    const activeCommand = useRef(null); // Tracks currently active command
    const missionLockRef = useRef(false); // Spam click shield for autonomous launches

    const sendCommand = useCallback((type) => {
        // Only emit if not already driving in this direction
        if (activeCommand.current === type) return;
        activeCommand.current = type;
        socket.emit('command', { type, speed: 200 });
        console.log(`📡 [RC] SENT: ${type} (Latency killed)`);
        setActiveControl(type);
    }, []);

    const stopRover = useCallback(() => {
        // Only emit STOP if currently driving
        if (activeCommand.current === null) return;
        activeCommand.current = null;
        socket.emit('command', { type: 'STOP' });
        console.log(`🛑 [RC] SENT: STOP`);
        setActiveControl(null);
    }, []);

    // WASD listener has been moved to MechManualOverride.jsx

    // ═══ ACTIONS ═══
    const handleAddWaypoint = (lat, lng) => {
        if (missionActive) return;
        setTargets(p => {
            addLog(`📌 WP${p.length + 1}`);
            return [...p, { lat, lng }];
        });

        // 🔊 Haptic + sound feedback on waypoint add
        try { soundEffects.waypointAdded(); soundEffects.hapticFeedback('medium'); } catch (e) { }

        // 👻 GHOST MODE: Trigger predictive path preview
        setGhostPreviewTarget({ lat, lng });
        setShowGhostPreview(true);

        // 🍞 If Follow Roads is ON, request road route from server
        if (followRoads) {
            setIsLoadingRoute(true);
            const startLat = telemetry.lat || DEFAULT_HOME[0];
            const startLng = telemetry.lng || DEFAULT_HOME[1];
            socket.emit('request-road-route', { startLat, startLng, endLat: lat, endLng: lng });
            addLog('🛣️ REQUESTING ROAD...');
        } else {
            // 🧠 Phase 8: Emit A* compute request
            setIsLoadingRoute(true);
            const startLat = telemetry.lat || DEFAULT_HOME[0];
            const startLng = telemetry.lng || DEFAULT_HOME[1];
            socket.emit('compute-optimal-path', {
                startLat, startLng, 
                waypoints: [...targets, {lat, lng}]
            });
            addLog('🧠 A* COMPUTING...');
        }
    };
    const toggleMission = () => {
        if (missionActive) {
            socket.emit('abort-mission');
            setMissionActive(false);
            missionLockRef.current = false;
            addLog("⏹ ABORT");
            speakTactical("Mission aborted. Standing by.");
        }
        else {
            // 1. THE SHIELD: If already active, ignore the click completely.
            if (missionLockRef.current) {
                console.warn("⚠️ [SYS] Mission already dispatched. Ignoring spam click.");
                return;
            }
            if (!targets.length) { addLog("⚠ ADD WAYPOINTS"); return; }

            // 2. Lock the button instantly
            missionLockRef.current = true;

            // 3. Send exact payload ONCE
            socket.emit('start-mission', { waypoints: targets });
            setMissionActive(true);
            console.log("🚀 [SYS] MISSION DISPATCHED: Single Payload Sent.");
            addLog(`🚀 GO (${targets.length}WP)`);
            speakTactical("Route calculated. Autonomous dispatch engaged.");
        }
    };
    const returnToMe = () => {
        if (!userLocation) { addLog("⚠ ENABLE GPS"); return; }
        socket.emit('set-home', { lat: userLocation[0], lng: userLocation[1] });
        socket.emit('return-to-home', { lat: userLocation[0], lng: userLocation[1] });
        setRthActive(true);
        addLog(`🏠 RTH`);
        speakTactical("Returning to base.");
    };

    // 🎤 VOICE COMMAND HANDLER
    // 🛡️ AUDIT FIX V3: Ref-based callback pattern — eliminates stale closure dependency chain
    const voiceHandlerRef = useRef(null);
    voiceHandlerRef.current = { emergencyStop, toggleMission, returnToMe, missionActive };
    const handleVoiceCommand = useCallback((cmd) => {
        const h = voiceHandlerRef.current;
        if (cmd === 'emergency') h.emergencyStop();
        else if (cmd === 'start' && !h.missionActive) h.toggleMission();
        else if (cmd === 'abort' && h.missionActive) h.toggleMission();
        else if (cmd === 'rth') h.returnToMe();
    }, []);

    const isValidCoord = (c) => typeof c === 'number' && !isNaN(c) && c !== 0;
    const hasPos = isValidCoord(telemetry.lat) && isValidCoord(telemetry.lng) && telemetry.gpsLock;
    const roverPos = hasPos ? [telemetry.lat, telemetry.lng] : null;
    const fmt = (v, d = 1) => typeof v === 'number' ? v.toFixed(d) : '—';
    const batLevel = telemetry.battery || 0;
    const obsLevel = telemetry.obstacleDist || 999;

    // 🛰️ ROVER TRAIL (breadcrumb history for live tracking like delivery apps)
    const roverTrailRef = useRef([]);
    useEffect(() => {
        if (!roverPos) return;
        const trail = roverTrailRef.current;
        const last = trail[trail.length - 1];
        // Only add if rover moved > 1 meter (avoids GPS jitter clutter)
        if (!last || Math.abs(roverPos[0] - last[0]) > 0.00001 || Math.abs(roverPos[1] - last[1]) > 0.00001) {
            trail.push([...roverPos]);
            // Keep last 200 trail points (~3 min at 1Hz)
            if (trail.length > 200) trail.shift();
        }
    }, [roverPos]);

    // ⚠️ SONAR THREAT WARNING (JARVIS)
    const warningSpamShield = useRef(false);
    useEffect(() => {
        if (obsLevel < 40 && !warningSpamShield.current && connected) {
            warningSpamShield.current = true;
            setIsShaking(true);
            setTimeout(() => setIsShaking(false), 500);
            speakTactical("Warning. Obstacle proximity alert. Evasive logic engaged.");
            setTimeout(() => { warningSpamShield.current = false; }, 5000); // 5 second voice cooldown
        }
    }, [obsLevel, connected]);

    // 🚨 GEOFENCE BREACH DETECTION
    const geofenceBreachRef = useRef(false);
    useEffect(() => {
        if (!userLocation || !telemetry.lat || !telemetry.lng) return;
        if (telemetry.lat === 0 || telemetry.lng === 0 || userLocation[0] === 0 || userLocation[1] === 0) return;
        const R = 6371e3;
        const lat1 = userLocation[0] * Math.PI / 180;
        const lat2 = telemetry.lat * Math.PI / 180;
        const deltaLat = (telemetry.lat - userLocation[0]) * Math.PI / 180;
        const deltaLng = (telemetry.lng - userLocation[1]) * Math.PI / 180;
        const a = Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
            Math.cos(lat1) * Math.cos(lat2) *
            Math.sin(deltaLng / 2) * Math.sin(deltaLng / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distanceToRover = R * c;
        if (distanceToRover > geofenceRadius && missionActive && !isNaN(distanceToRover) && !geofenceBreachRef.current) {
            geofenceBreachRef.current = true;
            addLog(`🚨 CRITICAL: GEOFENCE BREACH (${Math.round(distanceToRover)}m)`);
            speakTactical("Critical Alert. Rover has breached the geofence perimeter. Initiating emergency stop.");
            emergencyStop();
            setTimeout(() => { geofenceBreachRef.current = false; }, 10000);
        }
    }, [telemetry.lat, telemetry.lng, userLocation, missionActive, geofenceRadius, emergencyStop]);

    // ═══ QUANTUM D-PAD BUTTON ═══
    // 🛡️ AUDIT FIX V4: Dpad extracted to module scope (see DpadButton above component)

    // 🛡️ AUDIT FIX V6: Motion variants hoisted to module scope (see above component)

    return (
        <div className={`fixed inset-0 w-full h-screen bg-[var(--tx-obsidian,#05070A)] overflow-hidden grid-pattern ${isShaking ? 'animate-shake' : ''} ${telemetry.obstacleDist < 30 ? 'chromatic-stress-high' : telemetry.obstacleDist < 60 ? 'chromatic-stress-low' : ''}`}>
            {/* ── PHASE 3: INTERACTIVE HUD LAYERS ── */}
            <NeuralPing telemetry={telemetry} enabled={connected} />
            <div className={`dashboard-edge-glow ${telemetry.obstacleDist < 50 || telemetry.battery < 15 ? 'edge-glow-active-red' : 'edge-glow-active-cyan'}`} />
            <motion.div
                initial="hidden"
                animate={isShaking ? "shake" : "visible"}
                variants={containerVariants}
                className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-[var(--tx-obsidian,#05070A)] select-none cin-breathing-bg flex"
            >
                {/* CINEMATIC DRAMATIC LAYERS -- Volumetric Lighting & Atmosphere */}
                <div className="aurora-nebula" aria-hidden="true" />
                <div className="noise-texture" aria-hidden="true" />
                <div className="volumetric-spotlight" aria-hidden="true" />
                <div className="god-rays" aria-hidden="true" />
                <div className="light-leak" aria-hidden="true" />
                <div className="anamorphic-flare" aria-hidden="true" />
                <div className="chromatic-aberration" aria-hidden="true" />

                {/* ULTRA-PREMIUM HUD LAYERS */}
                <Suspense fallback={null}>
                    <HUDOverlays />
                    <AmbientParticles />
                </Suspense>

                {/* Edge Glow Accent Lines + Cinematic Side Edges */}
                <div className="edge-glow-top" />
                <div className="edge-glow-bottom" />
                <div className="cin-edge-left" aria-hidden="true" />
                <div className="cin-edge-right" aria-hidden="true" />

                {/* Atmospheric Light Spill */}
                <div className="atmosphere-left" />
                <div className="atmosphere-right" />

                {/* Holographic Interference */}
                <div className="holo-interference" aria-hidden="true" />

                {/* CINEMATIC MULTI-LAYER VIGNETTE -- Deep dramatic edge darkening + letterbox */}
                <div className="cin-vignette" aria-hidden="true" />
                <div className="absolute inset-0 z-40 pointer-events-none shadow-[inset_0_0_80px_rgba(0,0,0,0.4)]" />

                {/* FILM GRAIN OVERLAY -- Photorealistic noise texture */}
                <div className="film-grain" aria-hidden="true" />

                {/* MAP LAYER */}
                <motion.div initial={{ opacity: 0, scale: 1.05 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.5 }} className="absolute inset-0 z-0">
                    {/* Tactical Map Overlays — 2026 */}
                    <div className="map-tactical-vignette" />
                    <div className="map-scanline-overlay" />
                    <div className="map-noise-overlay" />
                    <div className="center-reticle" />
                    <Suspense fallback={null}>
                        <PerlinWeatherOverlay />
                    </Suspense>
                    <div className="map-readout" style={{ top: 80, left: 280 }}>
                        LAT {fmt(telemetry.lat, 5)} // LNG {fmt(telemetry.lng, 5)}
                    </div>
                    <div className="map-readout" style={{ bottom: 30, right: 280 }}>
                        HDG {fmt(telemetry.heading, 0)}° // SPD {fmt(telemetry.speed, 1)}m/s
                    </div>

                    <DynamicMapViewport isReplay={!!activeReplayId}>
                        <MapContainer center={mapCenter} zoom={19} zoomControl={false} attributionControl={false} maxZoom={22} className="w-full h-full" style={{ background: '#020617' }}>
                            <MapInvalidator />
                            <TileLayer url="https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}" maxZoom={22} maxNativeZoom={19} className="map-tiles-vibrant" />
                            <FlyToOnGPS center={mapCenter} />
                            <MapClickHandler onAdd={handleAddWaypoint} disabled={missionActive} />
                            {roverPos && <FollowRover position={roverPos} shouldFollow={followRover} />}
                            {userLocation && <>
                                <Marker position={userLocation} icon={userIcon}><Popup>📱 COMMAND CENTER (YOU)<br />±{Math.round(userAccuracy || 0)}m</Popup></Marker>
                                {userAccuracy && <Circle center={userLocation} radius={userAccuracy} pathOptions={{ color: '#00FF9D', fillColor: '#00FF9D', fillOpacity: 0.05, weight: 1, dashArray: '4,6' }} />}
                                {/* 🛡️ THE GEOFENCE PERIMETER */}
                                <Circle
                                    center={userLocation}
                                    radius={geofenceRadius}
                                    pathOptions={{
                                        color: '#FF003C',
                                        fillColor: '#FF003C',
                                        fillOpacity: 0.05,
                                        weight: 2,
                                        dashArray: '10, 10'
                                    }}
                                />
                            </>}
                        {/* 🤖 THE ROVER — SMOOTH LIVE TRACKING (Rapido-style) */}
                        {roverPos && (
                            <SmoothRoverMarker
                                position={roverPos}
                                heading={telemetry.heading}
                                satellites={telemetry.satellites}
                                speed={telemetry.speed}
                            />
                        )}

                        {/* 📍 ROVER TRAIL (shows where rover has been) */}
                        {roverTrailRef.current.length > 1 && (
                            <Polyline
                                positions={roverTrailRef.current}
                                pathOptions={{
                                    color: '#00E5FF',
                                    weight: 3,
                                    opacity: 0.4,
                                    lineCap: 'round',
                                    lineJoin: 'round',
                                    dashArray: '4,8'
                                }}
                            />
                        )}

                        {/* 👻 THE GHOST ROVER (Black Box Replay) */}
                        {replayFrame && replayFrame.lat && replayFrame.lng && (
                            <Marker position={[replayFrame.lat, replayFrame.lng]} icon={ghostIcon} zIndexOffset={1000}>
                                <Popup>
                                    <div className="font-display font-bold text-[#FFB000] tracking-widest">
                                        📼 MISSION REPLAY GHOST
                                    </div>
                                    <div className="text-xs font-mono text-white/70 mt-1">
                                        Speed: {replayFrame.speed?.toFixed(2) ?? '—'} m/s<br />
                                        Battery: {replayFrame.battery?.toFixed(0) ?? '—'}%<br />
                                        Obstacle Dist: {replayFrame.obstacleDist ?? '—'} cm
                                    </div>
                                </Popup>
                            </Marker>
                        )}

                        {targets.map((t, i) => <Marker key={i} position={[t.lat, t.lng]} icon={waypointIcon(i)}><Popup>📌 WP{i + 1}</Popup></Marker>)}
                        {targets.length > 1 && <Polyline positions={targets.map(t => [t.lat, t.lng])} color="#FF3366" dashArray="8,12" weight={3} opacity={0.8} />}
                        {/* Direct dashed line from rover to waypoint */}
                        {roverPos && targets.length > 0 && <Polyline positions={[roverPos, [targets[0].lat, targets[0].lng]]} color="#00E5FF" dashArray="6,8" weight={2.5} opacity={0.6} />}
                        {rthActive && userLocation && roverPos && <Polyline positions={[roverPos, userLocation]} color="#00FF9D" dashArray="6,10" weight={3} opacity={0.8} />}

                        {/* 🛡️ Phase 8: Visualizing A* Algorithmic Tree Search */}
                        {exploredHexes.map((hex, i) => (
                            <Circle 
                                key={`hex-${i}`}
                                center={[hex.lat, hex.lng]}
                                radius={10} 
                                pathOptions={{ 
                                    color: '#00E5FF', 
                                    fillColor: '#00E5FF', 
                                    fillOpacity: 0.15, 
                                    weight: 1, 
                                    className: 'animate-ping opacity-50' 
                                }}
                            />
                        ))}

                        {/* 🍞 1. THE TRENCH (Dark thick border underneath to make it pop) */}
                        {roadFullRoute.length > 1 && (
                            <Polyline
                                positions={roadFullRoute.map(b => [b.lat, b.lng])}
                                pathOptions={{
                                    color: '#040b17', // Very dark blue/black
                                    weight: 12,
                                    opacity: 0.8,
                                    lineCap: 'round',
                                    lineJoin: 'round'
                                }}
                            />
                        )}

                        {/* 🍞 2. THE NEON TUBE (Solid cyan glowing track) */}
                        {roadFullRoute.length > 1 && (
                            <Polyline
                                positions={roadFullRoute.map(b => [b.lat, b.lng])}
                                pathOptions={{
                                    color: '#00E5FF',
                                    weight: 4,
                                    opacity: 0.3, // Semi-transparent so the pulse shines through
                                    lineCap: 'round',
                                    lineJoin: 'round'
                                }}
                            />
                        )}

                        {/* 🍞 3. THE ENERGY PULSE (White-hot traveling beam) */}
                        {roadFullRoute.length > 1 && (
                            <Polyline
                                positions={roadFullRoute.map(b => [b.lat, b.lng])}
                                pathOptions={{
                                    color: '#FFFFFF',
                                    weight: 4,
                                    opacity: 1,
                                    lineCap: 'round',
                                    lineJoin: 'round'
                                }}
                            />
                        )}

                        {/* 👻 GHOST PATH PREVIEW — Predictive path when waypoint is added */}
                        <Suspense fallback={null}>
                            <GhostPathPreview
                                roverPosition={roverPos}
                                targetWaypoint={ghostPreviewTarget}
                                obstacleDist={telemetry.obstacleDist || 999}
                                isActive={showGhostPreview}
                                onDismiss={() => { setShowGhostPreview(false); setGhostPreviewTarget(null); }}
                            />
                            <MapHeatmapOverlay activeType={activeHeatmap} />
                        </Suspense>

                        {/* 🛡️ Phase 8: RF Dead Zone Warning Banner overlay on Map */}
                        {rfWarning && (
                            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[1000] pointer-events-none">
                                <div className="bg-[#FF003C]/90 border border-[#FF003C] px-4 py-2 rounded-sm text-white font-mono text-[10px] tracking-widest shadow-[0_0_20px_rgba(255,0,60,0.5)]">
                                    <span className="animate-pulse mr-2">⚠️</span> {rfWarning}
                                </div>
                            </div>
                        )}

                        </MapContainer>
                    </DynamicMapViewport>
                </motion.div>

                {/* ⚠️ SATELLITE LOCK WARNING — 2026 Thin Vibrating Line */}
                {(!telemetry || !telemetry.gpsLock) && (
                    <>
                        <div className="sat-warning-line" />
                        <div className="sat-warning-label">AWAITING SAT-LOCK</div>
                    </>
                )}

                {/* 🗺️ PHASE 8: SPATIAL HEATMAP TOGGLES */}
                <div className="absolute left-6 bottom-24 z-[1000] flex flex-col gap-2 pointer-events-auto">
                    <button 
                        onClick={() => setActiveHeatmap(h => h === 'rf' ? null : 'rf')}
                        className={`text-[10px] font-mono px-3 py-1.5 border backdrop-blur transition-all outline-none ${activeHeatmap === 'rf' ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-[#00E5FF] shadow-[0_0_15px_rgba(0,229,255,0.3)]' : 'bg-black/40 border-white/10 text-white/50 hover:bg-white/10'}`}
                    >
                        RF TOPOLOGY
                    </button>
                    <button 
                        onClick={() => setActiveHeatmap(h => h === 'friction' ? null : 'friction')}
                        className={`text-[10px] font-mono px-3 py-1.5 border backdrop-blur transition-all outline-none ${activeHeatmap === 'friction' ? 'bg-[#FFAC00]/20 border-[#FFAC00] text-[#FFAC00] shadow-[0_0_15px_rgba(255,172,0,0.3)]' : 'bg-black/40 border-white/10 text-white/50 hover:bg-white/10'}`}
                    >
                        TERRAIN FRICTION
                    </button>
                </div>



                {/* 📼 MISSION REPLAY UI PLAYER */}
                <AnimatePresence>
                    {activeReplayId && (
                        <motion.div
                            initial={{ opacity: 0, y: 50 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 50 }}
                            className="absolute bottom-24 left-1/2 -translate-x-1/2 z-[1000] w-[400px] shadow-[0_0_50px_rgba(255,176,0,0.15)]"
                        >
                            <Suspense fallback={null}>
                                <MissionReplayPlayer
                                    missionId={activeReplayId}
                                    onClose={() => { setActiveReplayId(null); setReplayFrame(null); }}
                                    onFrameUpdate={setReplayFrame}
                                />
                            </Suspense>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* TACTICAL CORNER BRACKETS — 2026 Premium Animated Frame */}
                <div className="absolute top-0 left-0 w-full h-full z-10 pointer-events-none">
                    <div className="corner-bracket-2026 tl"><div className="bracket-dot" /></div>
                    <div className="corner-bracket-2026 tr"><div className="bracket-dot" /></div>
                    <div className="corner-bracket-2026 bl"><div className="bracket-dot" /></div>
                    <div className="corner-bracket-2026 br"><div className="bracket-dot" /></div>
                </div>

                {/* 🖥️ TOP HUD: 2026 Command Arch */}
                <motion.div variants={slideDown} className="absolute top-0 left-0 right-0 z-[1000] pointer-events-none flex justify-center w-full">
                    <div className="command-arch flex items-center justify-between gap-4 sm:gap-10 pointer-events-auto max-w-4xl w-full mx-auto">
                        {/* System Status — 2026 */}
                        <div className="flex items-center gap-3 relative z-10">
                            <div className="flex flex-col items-end">
                                <span className="microcopy">TRAXIS UGV</span>
                                <span className={`text-[11px] font-mono font-bold tracking-[0.25em] ${connected ? 'text-[var(--tx-emerald)]' : 'text-[var(--tx-crimson)]'}`}
                                      style={{ textShadow: connected ? '0 0 10px var(--tx-emerald-glow)' : '0 0 10px var(--tx-crimson-glow)' }}>
                                    {connected ? 'LINK SECURE' : 'OFFLINE'}
                                </span>
                            </div>
                            <div className={`status-beacon ${connected ? 'status-beacon-online' : 'status-beacon-offline'}`} />
                        </div>

                        {/* Mode Toggles & Voice Control — 2026 Pills */}
                        <div className="flex items-center gap-4 relative z-10">
                            <Suspense fallback={null}><VoiceCommands socket={socket} onCommand={handleVoiceCommand} onLog={addLog} /></Suspense>
                            <div className="mode-pill-group-2026">
                                <button className={`mode-pill-2026 ${mode === 'AUTO' ? 'active' : ''}`}
                                    onClick={() => { setMode('AUTO'); }}>
                                    AUTO
                                </button>
                                <button className={`mode-pill-2026 ${mode === 'MANUAL' ? 'active' : ''}`}
                                    onClick={() => { setMode('MANUAL'); }}>
                                    MANUAL
                                </button>
                            </div>
                        </div>
                    </div>
                </motion.div>



                {/* 🌌 ATMOSPHERIC LIGHTING (Phase 2) */}
                <div className="atmospheric-glow-left" />

                {/* LEFT PANEL: 2026 Floating Island Hologram */}
                <motion.aside variants={slideLeft} className="parallax-layer-2 absolute left-0 md:left-0 top-0 bottom-0 w-72 h-full z-50 hidden md:flex flex-col p-4 overflow-y-auto holo-scrollbar pointer-events-auto">
                    <div className={`holo-panel floating-island hover-cast-glow w-64 pointer-events-auto ${obsLevel < 50 ? 'danger-flicker' : ''}`}>
                        <div className="holo-panel-lightbar" />

                        {/* Panel Header */}
                        <div className="holo-header">
                            <span className="holo-header-title">
                                <Gauge size={12} /> TELEMETRY
                            </span>
                            <span className={connected ? 'holo-badge-live' : 'holo-badge-idle'}>
                                {connected ? 'LIVE' : 'IDLE'}
                            </span>
                        </div>

                        <div className="relative z-10 w-full p-4">
                            {/* Radar */}
                            <div className="flex justify-center mb-4">
                                <RadarOverlay radarAngle={telemetry.servoAngle ?? 90} obstacleDist={telemetry.obstacleDist ?? 200} />
                            </div>

                            <div className="holo-divider" />

                            {/* Velocity */}
                            <div className="mt-3">
                                <div className="metric-row-2026">
                                    <span className="metric-label-2026 text-[8px]">VELOCITY</span>
                                    <span className="metric-value-2026 text-[var(--tx-cyan)]">
                                        <SpringNumber value={telemetry.speed || 0} decimals={1} suffix=" m/s" enableKinetic />
                                    </span>
                                </div>
                                <div className="liquid-bar mt-1">
                                    <div
                                        className="liquid-bar-fill"
                                        style={{ transform: `scaleX(${Math.min((telemetry.speed ?? 0) / 2.5, 1)})` }}
                                    />
                                </div>
                            </div>

                            {/* Power Core & Sonar (Side-by-side Circle Gauges) */}
                            <div className="mt-6 flex justify-between gap-2 px-2">
                                <CircularGauge
                                    value={batLevel}
                                    max={100}
                                    label="POWER CORE"
                                    unit="%"
                                    size={90}
                                    dangerThreshold={0.2}
                                    invertDanger={true}
                                />
                                <CircularGauge
                                    value={obsLevel}
                                    max={300}
                                    label="SONAR"
                                    unit="cm"
                                    size={90}
                                    colorStart="var(--tx-cyan)"
                                    colorEnd="var(--tx-emerald)"
                                    dangerThreshold={0.25}
                                />
                            </div>

                            <div className="ultra-divider mt-4" />

                            {/* GPS Coordinates */}
                            <div className="mt-3">
                                <div className="metric-row">
                                    <span className="metric-label flex items-center gap-1"><Satellite size={10} /> GPS</span>
                                    <span className="text-[9px] font-mono text-white/25 tabular-nums">{telemetry.gpsLock ? 'LOCKED' : 'SEARCHING'}</span>
                                </div>
                                <div className="grid grid-cols-2 gap-2 mt-1">
                                    <div className="text-[9px] font-mono text-white/40">
                                        <span className="text-white/20">LAT</span> <span className="text-white/60">{fmt(telemetry.lat, 5)}</span>
                                    </div>
                                    <div className="text-[9px] font-mono text-white/40">
                                        <span className="text-white/20">LNG</span> <span className="text-white/60">{fmt(telemetry.lng, 5)}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Heading & Distance */}
                            <div className="mt-3 grid grid-cols-2 gap-3">
                                <div>
                                    <span className="text-[8px] font-mono text-white/25 tracking-wider">HEADING</span>
                                    <div className="text-[12px] font-mono font-bold text-white/70 flex items-center gap-1">
                                        <Compass size={10} className="text-[var(--ultra-arctic)]" />
                                        {fmt(telemetry.heading, 0)}°
                                    </div>
                                </div>
                                <div>
                                    <span className="text-[8px] font-mono text-white/25 tracking-wider">DIST</span>
                                    <div className="text-[12px] font-mono font-bold text-white/70">
                                        {fmt(telemetry.distance ?? 0, 1)}m
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>


                    {/* 🫀 HEALTH SELF-DIAGNOSTICS (Life Support) */}
                    <div className="pointer-events-auto mt-4">
                        <Suspense fallback={null}>
                            <HealthDiagnostics />
                        </Suspense>
                    </div>

                    {/* 📊 REAL-TIME TELEMETRY CHARTS (10/10 Upgrade) */}
                    <div className="pointer-events-auto hidden sm:block">
                        <Suspense fallback={null}>
                            <TelemetryCharts />
                        </Suspense>
                    </div>
                </motion.aside>

                {/* 🎮 BOTTOM PANEL: Manual Override (Moved to MechManualOverride Fullscreen component) */}

                {/* 🌌 ATMOSPHERIC LIGHTING (Phase 2) */}
                <div className="atmospheric-glow-right pointer-events-none" />

                {/* ═══ DESKTOP ONLY: RIGHT PANEL — 2026 Floating Islands ═══ */}
                <motion.aside variants={slideRight} className="parallax-layer-2 absolute right-0 md:right-0 top-0 bottom-0 w-44 sm:w-52 md:w-60 z-50 flex flex-col pt-16 md:pt-20 p-4 overflow-y-auto holo-scrollbar pointer-events-auto">

                    {/* 3D DIGITAL TWIN */}
                    <div className="h-56 pointer-events-auto holo-panel floating-island hover-cast-glow">
                        <Suspense fallback={<div className="w-full h-full bg-black/50 flex items-center justify-center text-[var(--ultra-lime)]/30 text-[8px] font-mono tracking-widest">LOADING TWIN...</div>}>
                            <Rover3DElite />
                        </Suspense>
                    </div>

                    {/* 🎥 VIDEO UPSCALER */}
                        <div className="pointer-events-auto relative" ref={videoContainerRef}>
                        <Suspense fallback={null}>
                            {/* FIX-SOCK-05: stream URL moved to serverConfig.CAM_STREAM_URL — no longer hardcoded to 192.168.4.1 */}
                            <VideoUpscaler
                                streamUrl={CAM_STREAM_URL}
                                socket={socket}
                            />
                        </Suspense>
                    </div>




                    {mode === "MANUAL" ? (
                        <div className="holo-panel floating-island p-4 pointer-events-auto border-[#FF2A4A]/50" style={{ boxShadow: '0 0 40px rgba(255,42,74,0.1)' }}>
                            <div className="holo-header" style={{ margin: '-1px -1px 0 -1px', borderRadius: 'var(--radius-panel) var(--radius-panel) 0 0' }}>
                                <span className="holo-header-title text-[var(--tx-crimson)]">
                                    <Shield size={12} /> MECH OVERRIDE
                                </span>
                            </div>
                            <div className="text-center text-[var(--tx-crimson)] text-[10px] font-mono animate-pulse mt-4 tracking-[0.2em]">
                                FULL SCREEN TAKEOVER
                            </div>
                        </div>
                    ) : (
                        <div className="holo-panel floating-island hover-cast-glow p-0 pointer-events-auto">
                            {/* Panel Header */}
                            <div className="holo-header">
                                <span className="holo-header-title" style={{ color: 'var(--tx-emerald)' }}>
                                    <Navigation size={12} /> MISSION_CTRL
                                </span>
                                {missionActive && (
                                    <span className="holo-badge-live">EXEC</span>
                                )}
                            </div>

                            <div className="p-4 space-y-3">
                                {/* Status Metrics */}
                                <div className="metric-row-2026">
                                    <span className="metric-label-2026">STATE</span>
                                    <span className={`text-[11px] font-mono font-bold ${missionActive ? 'text-[var(--tx-emerald)] animate-pulse' : 'text-[var(--tx-cyan)]'}`}>
                                        {missionActive ? "EXECUTING" : "STANDBY"}
                                    </span>
                                </div>
                                <div className="metric-row-2026">
                                    <span className="metric-label-2026">WAYPOINTS</span>
                                    <span className="metric-value-2026 text-[var(--tx-orange)]">{targets.length}</span>
                                </div>

                                <div className="holo-divider" />

                                {/* Road Mode Toggle */}
                                <button
                                    onClick={() => setFollowRoads(!followRoads)}
                                    className={`circuit-btn circuit-btn-primary ${followRoads ? 'opacity-100' : 'opacity-60'}`}
                                >
                                    {followRoads ? '🌐 ROAD TRACKING' : '⚠️ STRAIGHT-LINE'}
                                </button>

                                {/* Primary Action */}
                                {!missionActive ? (
                                    <button onClick={toggleMission} className="circuit-btn circuit-btn-success magnetic-target" data-magnetic>
                                        <Play size={14} /> INITIATE MISSION
                                    </button>
                                ) : (
                                    <button onClick={toggleMission} className="circuit-btn circuit-btn-danger magnetic-target" data-magnetic>
                                        <Square size={14} /> ABORT
                                    </button>
                                )}

                                {/* Secondary Actions */}
                                <button
                                    onClick={() => { setTargets([]); setRoadBreadcrumbs([]); setRoadFullRoute([]); setRoadRouteInfo(null); addLog("🗑 CLR"); }}
                                    disabled={missionActive}
                                    className="circuit-btn circuit-btn-primary disabled:opacity-20"
                                >
                                    CLEAR PATH
                                </button>

                                <button
                                    onClick={loadLastMissionReplay}
                                    disabled={missionActive || activeReplayId}
                                    className="circuit-btn circuit-btn-primary disabled:opacity-20"
                                    style={{ color: 'var(--tx-orange)' }}
                                >
                                    <Clock size={12} /> BLACK BOX REPLAY
                                </button>
                            </div>

                            {/* 📄 PDF MISSION REPORT EXPORT */}
                            {activeReplayId && (
                                <div className="mt-2">
                                    <Suspense fallback={null}>
                                        <MissionReportExport missionId={activeReplayId} logs={logs} />
                                    </Suspense>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Map Lock Command - Stops the map from teleporting back to rover */}
                    <div className="floating-island">
                        <button
                            onClick={() => setFollowRover(!followRover)}
                            className={`circuit-btn ${followRover ? 'circuit-btn-primary' : ''}`}
                            style={{ opacity: followRover ? 1 : 0.6 }}
                        >
                            <Locate size={14} className={followRover ? 'animate-pulse' : ''} />
                            <span>{followRover ? 'MAP LOCKED' : 'FREE ROAM'}</span>
                        </button>
                    </div>

                    {/* RTB Command - Award Winning Homing Beacon */}
                    <div className="floating-island">
                        <button
                            onClick={returnToMe}
                            disabled={!userLocation || rthActive}
                            className={`circuit-btn circuit-btn-rtb pointer-events-auto ${!userLocation && !rthActive ? 'opacity-40 cursor-not-allowed' : ''}`}
                        >
                            <span className="relative z-10 flex items-center gap-2">
                                <Home size={14} className={rthActive ? 'animate-pulse' : ''} />
                                <span>{rthActive ? 'RETURNING' : userLocation ? 'RTB COMMAND' : 'NO SIGNAL'}</span>
                            </span>
                        </button>
                    </div>

                    {/* E-STOP - Award Winning Cinematic Danger */}
                    <div className="floating-island">
                        <button
                            onClick={emergencyStop}
                            className="circuit-btn circuit-btn-estop pointer-events-auto magnetic-target"
                            data-magnetic
                        >
                            <span className="relative z-10 flex items-center gap-2">
                                <Power size={16} strokeWidth={3} />
                                <span>EMERGENCY STOP</span>
                            </span>
                        </button>
                    </div>
                </motion.aside>

                {/* 🚀 THE MECH COCKPIT */}
                <AnimatePresence>
                    {mode === 'MANUAL' && (
                        <Suspense fallback={null}>
                            <MechManualOverride
                                socket={socket}
                                isActive={mode === 'MANUAL'}
                                onDeactivate={() => setMode('AUTO')}
                            />
                        </Suspense>
                    )}
                </AnimatePresence>


                {/* 🚨 GLITCH HUD — Danger Red System Stress (obstacleDist < 50) */}
                <Suspense fallback={null}>
                    <GlitchHUD isActive={connected} />
                </Suspense>


                {/* 🧲 MAGNETIC CURSOR — Intelligent Snapping */}
                <Suspense fallback={null}>
                    <MagneticCursor />
                </Suspense>

                {/* BOTTOM DATA TICKER with cinematic bottom bar */}
                <div className="cin-bottom-bar" aria-hidden="true" />
                <div className="absolute bottom-0 left-0 right-0 z-30 pointer-events-none" aria-hidden="true">
                    <div className="data-ticker-2026">
                        <div className="ticker-content">
                            <span>SYS_NOMINAL</span>
                            <span>UPLINK_10HZ</span>
                            <span>LAT:{fmt(telemetry.lat, 5)}</span>
                            <span>LNG:{fmt(telemetry.lng, 5)}</span>
                            <span>HDG:{fmt(telemetry.heading, 0)}°</span>
                            <span>SPD:{fmt(telemetry.speed, 2)}m/s</span>
                            <span>BAT:{batLevel}%</span>
                            <span>OBS:{obsLevel}cm</span>
                            <span>MODE:{mode}</span>
                            <span>WP:{targets.length}</span>
                            <span>TRAXIS_OS_v10.0</span>
                            {/* Duplicate for seamless loop */}
                            <span>SYS_NOMINAL</span>
                            <span>UPLINK_10HZ</span>
                            <span>LAT:{fmt(telemetry.lat, 5)}</span>
                            <span>LNG:{fmt(telemetry.lng, 5)}</span>
                            <span>HDG:{fmt(telemetry.heading, 0)}°</span>
                            <span>SPD:{fmt(telemetry.speed, 2)}m/s</span>
                            <span>BAT:{batLevel}%</span>
                            <span>OBS:{obsLevel}cm</span>
                            <span>MODE:{mode}</span>
                            <span>WP:{targets.length}</span>
                            <span>TRAXIS_OS_v10.0</span>
                        </div>
                    </div>
                </div>

            </motion.div>
        </div>
    );
}
