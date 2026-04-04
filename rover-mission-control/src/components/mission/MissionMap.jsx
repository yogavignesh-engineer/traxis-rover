import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents, Polyline, Circle } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import {
    Crosshair,
    Zap,
    Radio,
    AlertTriangle,
    Settings,
    Volume2,
    VolumeX,
    Target,
    Locate,
    Loader,
    Layers,
    Search,
    MapPin,
    X,
    Gauge,
    Sparkles,
    Monitor,
    Moon,
    Sun,
    Palette,
    RotateCcw,
    Menu,
    Map,
    Navigation,
    Activity,
    Compass,
    Play,
    Square,
    ChevronUp
} from 'lucide-react';
import io from 'socket.io-client';

// Components
import MissionPanel from './MissionPanel';
import CompassIndicator from '../telemetry/CompassIndicator';
import RadarOverlay from '../RadarOverlay';
import MissionStats from '../MissionStats';
import { useNotification } from '../NotificationSystem';
import BootSequence from '../boot/BootSequence';
import VoiceCommander from '../ai/VoiceCommander';
import ParticleField, { GlitchText } from '../visuals/ParticleField';
import LiveCameraFeedElite from '../LiveCameraFeedElite';
import VideoUpscaler from '../VideoUpscaler';
import WeatherMapShader from './WeatherMapShader';

// Utils
import soundEffects from '../../utils/soundEffects';

// Elite animations
import '../../styles/elite-animations.css';

import { SERVER_URL } from '../../config/serverConfig';
const socket = io(SERVER_URL, { transports: ['websocket'], query: { type: 'pilot' } });

// --- CUSTOM ICONS ---
// Use DivIcon instead of PNG imports for Vite compatibility
const DefaultIcon = new L.DivIcon({
    className: '',
    html: `<div style="width:25px;height:41px;position:relative">
        <div style="position:absolute;top:0;left:0;width:24px;height:24px;border-radius:50% 50% 50% 0;background:#00E5FF;transform:rotate(-45deg);border:2px solid #fff;box-shadow:0 0 10px rgba(0,229,255,0.8)"></div>
    </div>`,
    iconSize: [25, 41],
    iconAnchor: [12, 41]
});
L.Marker.prototype.options.icon = DefaultIcon;

// Rover Icon - Glowing Cyan Dot
const roverIcon = new L.DivIcon({
    className: 'custom-icon',
    html: `
        <div class="relative">
            <div class="absolute inset-0 w-6 h-6 bg-cyan-400 rounded-full animate-ping opacity-40"></div>
            <div class="relative w-6 h-6 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-full border-2 border-white shadow-[0_0_20px_rgba(0,240,255,0.8)]"></div>
            <div class="absolute inset-0 w-6 h-6 flex items-center justify-center">
                <div class="w-2 h-2 bg-white rounded-full"></div>
            </div>
        </div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
});

// Create waypoint icon factory
const createWaypointIcon = (index, isActive, isCompleted) => {
    const bgColor = isCompleted ? '#00ff88' : isActive ? '#00f0ff' : '#a855f7';
    const glowColor = isCompleted ? 'rgba(0,255,136,0.6)' : isActive ? 'rgba(0,240,255,0.8)' : 'rgba(168,85,247,0.5)';

    return new L.DivIcon({
        className: 'waypoint-icon',
        html: `
            <div class="flex items-center justify-center w-8 h-8 rounded-full text-white text-xs font-bold border-2 border-white transition-all duration-300" 
                 style="background: ${bgColor}; box-shadow: 0 0 20px ${glowColor}; ${isActive ? 'animation: pulse 1.5s infinite;' : ''}">
                ${isCompleted ? '✓' : index + 1}
            </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16]
    });
};

// Controller Icon - Glowing Blue Pulsing Dot
const controllerIcon = new L.DivIcon({
    className: 'custom-icon',
    html: `
        <div class="relative">
            <div class="absolute inset-0 w-5 h-5 bg-blue-500 rounded-full animate-ping opacity-60"></div>
            <div class="relative w-5 h-5 bg-gradient-to-br from-blue-400 to-blue-600 rounded-full border-2 border-white shadow-[0_0_15px_rgba(59,130,246,0.8)]"></div>
            <div class="absolute inset-0 w-5 h-5 flex items-center justify-center">
                <div class="w-1.5 h-1.5 bg-white rounded-full"></div>
            </div>
        </div>
    `,
    iconSize: [20, 20],
    iconAnchor: [10, 10]
});

// --- MAP EVENT HANDLERS ---
function MapClickHandler({ onMapClick, disabled }) {
    useMapEvents({
        click(e) {
            if (!disabled) {
                const { lat, lng } = e.latlng;
                onMapClick({ lat, lng, id: Date.now() });
            }
        },
    });
    return null;
}

function RecenterMap({ lat, lng, shouldRecenter }) {
    const map = useMap();
    useEffect(() => {
        if (shouldRecenter && lat && lng) {
            map.flyTo([lat, lng], map.getZoom(), { duration: 1 });
        }
    }, [lat, lng, shouldRecenter]);
    return null;
}

// Map controller to get map reference
function MapController({ mapRef }) {
    const map = useMap();
    useEffect(() => {
        if (mapRef) {
            mapRef.current = map;
        }
    }, [map, mapRef]);
    return null;
}

// --- UTILITY FUNCTIONS ---
function calculateDistance(lat1, lng1, lat2, lng2) {
    const R = 6371000; // Earth radius in meters
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

function calculateBearing(lat1, lng1, lat2, lng2) {
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δλ = (lng2 - lng1) * Math.PI / 180;
    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    const θ = Math.atan2(y, x);
    return ((θ * 180 / Math.PI) + 360) % 360;
}

// --- MAIN COMPONENT ---
export default function MissionMap({ soundEnabled = true }) {
    // Notifications
    const notify = useNotification();

    // Rover state
    const [roverData, setRoverData] = useState({
        lat: 10.047871,
        lng: 78.147971,
        battery: 85,
        status: "CONNECTING...",
        signal: -60,
        speed: 0,
        heading: 0,
        gpsAccuracy: 2.5
    });

    // Controller's specific GPS Location state
    const [controllerLocation, setControllerLocation] = useState({
        lat: null,
        lng: null,
        tracking: false
    });

    // Mission state
    const [waypoints, setWaypoints] = useState([]);
    const [activeWaypointIndex, setActiveWaypointIndex] = useState(0);
    const [missionStatus, setMissionStatus] = useState('IDLE');
    const [shouldRecenter, setShouldRecenter] = useState(true);
    const [elapsedTime, setElapsedTime] = useState(0);
    const [totalDistance, setTotalDistance] = useState(0);

    // 🍞 Breadcrumb Navigation state
    const [followRoads, setFollowRoads] = useState(false);
    const [roadBreadcrumbs, setRoadBreadcrumbs] = useState([]);
    const [breadcrumbProgress, setBreadcrumbProgress] = useState({ current: 0, total: 0 });
    const [roadRouteInfo, setRoadRouteInfo] = useState(null); // { distanceText, durationText }
    const [isLoadingRoute, setIsLoadingRoute] = useState(false);

    // Simulation Demo state (for pathfinding visualization)
    const [demoObstacles, setDemoObstacles] = useState([]);
    const [plannedPath, setPlannedPath] = useState([]);
    const [avoidedObstacles, setAvoidedObstacles] = useState([]);
    const [showDemoMode, setShowDemoMode] = useState(false);

    // UI state
    const [showSettings, setShowSettings] = useState(false);
    const [soundOn, setSoundOn] = useState(soundEnabled);
    const [showRadar, setShowRadar] = useState(true);
    const [isLocating, setIsLocating] = useState(false);
    const [mapStyle, setMapStyle] = useState('google'); // 'esri', 'google', 'osm', 'carto'
    const [showParticles, setShowParticles] = useState(true);
    const [units, setUnits] = useState('metric'); // 'metric' or 'imperial'
    const [theme, setTheme] = useState('cyber'); // 'cyber', 'military', 'minimal'
    const [viewMode, setViewMode] = useState('OUTDOOR'); // 'OUTDOOR' (Map) or 'INDOOR' (Cam only)

    // Mobile state
    const [isMobile, setIsMobile] = useState(false);
    const [mobilePanel, setMobilePanel] = useState('map'); // 'map', 'telemetry', 'mission', 'compass'
    const [showMobileMenu, setShowMobileMenu] = useState(false);

    // Detect mobile and reduce effects for performance
    useEffect(() => {
        const checkMobile = () => {
            const mobile = window.innerWidth < 768;
            setIsMobile(mobile);
            // Disable heavy effects on mobile for performance
            if (mobile) {
                setShowParticles(false);
                setShowRadar(false);
            }
        };
        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    // 🚨 GLOBAL HARDWARE INTERRUPT (E-STOP)
    useEffect(() => {
        const handleGlobalEmergencyStop = (e) => {
            // Ignore if you are typing a city into the Search bar
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

            const key = e.key.toLowerCase();
            // Trigger on 'S' key or 'Spacebar'
            if (key === 's' || e.code === 'Space') {
                e.preventDefault();
                console.log("[SAFETY] 🛑 GLOBAL KEYBOARD E-STOP TRIGGERED!");

                // Fire Volatile Kill Command
                socket.emit('emergency-stop');
                setMissionStatus('IDLE');
                if (soundOn) soundEffects.missionAbort();
                notify.warning('EMERGENCY STOP', 'Keyboard hardware interrupt triggered.');
            }
        };

        window.addEventListener('keydown', handleGlobalEmergencyStop);
        return () => window.removeEventListener('keydown', handleGlobalEmergencyStop);
    }, [socket, soundOn, notify]);

    // Map tile layer configurations (FREE options - sorted by freshness)
    const MAP_STYLES = {
        google: {
            name: '🌍 Google Satellite (2023-2024)',
            url: 'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
            attribution: '&copy; Google',
            maxNativeZoom: 21,
            maxZoom: 22
        },
        googleHybrid: {
            name: '🗺️ Google Hybrid (2023-2024)',
            url: 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
            attribution: '&copy; Google',
            maxNativeZoom: 21,
            maxZoom: 22
        },
        googleTerrain: {
            name: '⛰️ Google Terrain',
            url: 'https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
            attribution: '&copy; Google',
            maxNativeZoom: 20,
            maxZoom: 22
        },
        esriClarity: {
            name: '✨ Esri Clarity (Latest)',
            url: 'https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            attribution: '&copy; Esri Clarity',
            maxNativeZoom: 19,
            maxZoom: 22
        },
        esri: {
            name: '🛰️ Esri World Imagery',
            url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            attribution: '&copy; Esri',
            maxNativeZoom: 19,
            maxZoom: 22
        },
        osm: {
            name: '📍 OpenStreetMap (Live)',
            url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
            attribution: '&copy; OpenStreetMap',
            maxNativeZoom: 19,
            maxZoom: 22
        },
        cartoDark: {
            name: '🌙 Carto Dark Mode',
            url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
            attribution: '&copy; Carto',
            maxNativeZoom: 20,
            maxZoom: 22
        },
        cartoVoyager: {
            name: '🎨 Carto Voyager',
            url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
            attribution: '&copy; Carto',
            maxNativeZoom: 20,
            maxZoom: 22
        }
    };

    // Boot Sequence State
    const [isBooting, setIsBooting] = useState(true);

    // Search state
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [isSearching, setIsSearching] = useState(false);
    const [showSearchResults, setShowSearchResults] = useState(false);
    const searchTimeoutRef = useRef(null);
    const mapRef = useRef(null);

    // Search location function using Nominatim (free geocoding)
    const searchLocation = useCallback(async (query) => {
        if (!query || query.length < 3) {
            setSearchResults([]);
            return;
        }

        setIsSearching(true);
        try {
            const response = await fetch(
                `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&addressdetails=1`,
                { headers: { 'Accept-Language': 'en' } }
            );
            const data = await response.json();
            setSearchResults(data);
            setShowSearchResults(true);
        } catch (error) {
            console.error('Search error:', error);
            setSearchResults([]);
        } finally {
            setIsSearching(false);
        }
    }, []);

    // Debounced search
    const handleSearchChange = useCallback((e) => {
        const query = e.target.value;
        setSearchQuery(query);

        if (searchTimeoutRef.current) {
            clearTimeout(searchTimeoutRef.current);
        }

        searchTimeoutRef.current = setTimeout(() => {
            searchLocation(query);
        }, 500);
    }, [searchLocation]);

    // Go to location
    const goToLocation = useCallback((result) => {
        const lat = parseFloat(result.lat);
        const lng = parseFloat(result.lon);

        if (mapRef.current) {
            mapRef.current.flyTo([lat, lng], 18, { duration: 1.5 });
        }

        setSearchQuery(result.display_name.split(',')[0]);
        setShowSearchResults(false);
        setShouldRecenter(false);

        if (soundOn) soundEffects.click();
    }, [soundOn]);

    // Refs for tracking changes
    const prevBatteryRef = useRef(roverData.battery);
    const prevWaypointIndexRef = useRef(0);
    const missionStartTimeRef = useRef(null);
    const geoWatchIdRef = useRef(null);



    const hasWelcomedRef = useRef(false);

    // Play startup sound on boot completion
    useEffect(() => {
        if (!isBooting && !hasWelcomedRef.current) {
            if (soundOn) {
                soundEffects.connectionRestored(); // Playing a "welcome" sound
            }
            notify.success('System Online', 'Neural Link Established');
            hasWelcomedRef.current = true;
        }
    }, [isBooting, soundOn, notify]);

    // Use browser's real GPS location (Tracking mode)
    const handleUseMyLocation = useCallback(() => {
        if (!navigator.geolocation) {
            notify.error('Geolocation Not Supported', 'Your browser does not support GPS');
            return;
        }

        // Toggle tracking off
        if (controllerLocation.tracking) {
            setControllerLocation(prev => ({ ...prev, tracking: false }));
            if (geoWatchIdRef.current) {
                navigator.geolocation.clearWatch(geoWatchIdRef.current);
                geoWatchIdRef.current = null;
            }
            notify.info('Location Tracking Stopped', 'Your device location is no longer being updated.');
            return;
        }

        setIsLocating(true);

        // First, get an immediate position to snap the camera
        navigator.geolocation.getCurrentPosition(
            (position) => {
                const { latitude, longitude } = position.coords;

                // Update controller state
                setControllerLocation({
                    lat: latitude,
                    lng: longitude,
                    tracking: true
                });

                // Send controller location to backend (so others could see it, optionally)
                socket.emit('set-controller-position', { lat: latitude, lng: longitude });

                // Fly camera to controller location initially
                if (mapRef.current) {
                    mapRef.current.flyTo([latitude, longitude], 18, { duration: 1.5 });
                }

                setShouldRecenter(false); // Stop auto-centering on rover
                setIsLocating(false);
                notify.success('Tracking Started', `Showing your device location.`);
                if (soundOn) soundEffects.connectionRestored();

                // Then, set up a watch for continuous updates
                geoWatchIdRef.current = navigator.geolocation.watchPosition(
                    (pos) => {
                        const { latitude: watchLat, longitude: watchLng } = pos.coords;

                        // 🛡️ THE FIX: Move collision-prone network emission OUTSIDE the state setter
                        socket.emit('set-controller-position', { lat: watchLat, lng: watchLng });

                        setControllerLocation(prev => {
                            // Only update if currently tracking
                            if (!prev.tracking) return prev;

                            return {
                                ...prev,
                                lat: watchLat,
                                lng: watchLng
                            };
                        });
                    },
                    (error) => {
                        console.error("Watch Position Error:", error);
                    },
                    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
                );
            },
            (error) => {
                setIsLocating(false);
                notify.error('Location Error', error.message);
            },
            { enableHighAccuracy: true, timeout: 10000 }
        );
    }, [controllerLocation.tracking, notify, soundOn]);

    // Summon rover to my location (Return Home)
    const handleReturnHome = useCallback(() => {
        if (!navigator.geolocation) {
            notify.error('Not Supported', 'Geolocation is not supported by your browser');
            return;
        }

        // Get current position
        navigator.geolocation.getCurrentPosition(
            (position) => {
                const { latitude, longitude } = position.coords;
                const homeWaypoint = {
                    lat: latitude,
                    lng: longitude,
                    id: 'home-' + Date.now()
                };

                // Clear existing waypoints and set home as single target
                setWaypoints([homeWaypoint]);
                setActiveWaypointIndex(0);
                setMissionStatus('RUNNING');
                setElapsedTime(0);
                missionStartTimeRef.current = Date.now();

                // Send to backend
                socket.emit('set-waypoints', [homeWaypoint]);
                socket.emit('start-mission', { waypoints: [homeWaypoint] });

                notify.success('Recall Initiated', 'Rover returning to your location');
                if (soundOn) soundEffects.missionStart();
            },
            (error) => {
                notify.error('Location Error', 'Could not get your location');
            },
            { enableHighAccuracy: true }
        );
    }, [notify, soundOn]);

    // Cleanup watch position on unmount
    useEffect(() => {
        return () => {
            if (geoWatchIdRef.current) {
                navigator.geolocation.clearWatch(geoWatchIdRef.current);
            }
        };
    }, []);

    // Socket connection
    useEffect(() => {
        // 🛡️ UI RENDER THROTTLE (Prevents CPU Overload & Lag)
        let lastRenderTime = 0;
        const handleRoverData = (data) => {
            const now = Date.now();
            if (now - lastRenderTime > 100) { // Limit to 10 Updates per second max
                setRoverData(prev => ({ ...prev, ...data }));
                lastRenderTime = now;
            }
        };

        const handleMissionUpdate = (data) => {
            if (data.activeWaypointIndex !== undefined) setActiveWaypointIndex(data.activeWaypointIndex);
            if (data.missionStatus) setMissionStatus(data.missionStatus);
        };

        const handleDemoObstacles = (obstacles) => {
            console.log('🎮 Demo obstacles received:', obstacles.length);
            setDemoObstacles(obstacles);
            setShowDemoMode(true);
        };

        const handlePlannedPath = (data) => {
            console.log('🗺️ Planned path received:', data.path?.length, 'points');
            setPlannedPath(data.path || []);
            setAvoidedObstacles(data.avoidedObstacles || []);
            if (data.totalDistance) setTotalDistance(data.totalDistance);
        };

        const handleWaypointReached = (data) => {
            console.log('✅ Waypoint reached:', data.index);
            setActiveWaypointIndex(data.index);
            if (soundOn) soundEffects.waypointReached();
        };

        const handleMissionComplete = (data) => {
            console.log('🎉 Mission complete!', data);
            setMissionStatus('COMPLETE');
            setPlannedPath([]);
            setRoadBreadcrumbs([]);
            setBreadcrumbProgress({ current: 0, total: 0 });
            setRoadRouteInfo(null);
            notify.success('Mission Complete!', `Distance: ${data.distanceTraveled?.toFixed(0)}m`);
            if (soundOn) soundEffects.missionComplete();
        };

        const handleRoadRouteVisual = (data) => {
            console.log('🛣️ Road route received:', data.breadcrumbs?.length, 'breadcrumbs');
            setRoadBreadcrumbs(data.breadcrumbs || []);
            setRoadRouteInfo({ distanceText: data.distanceText, durationText: data.durationText });
            setIsLoadingRoute(false);
            if (soundOn) soundEffects.waypointAdded?.();
            notify.success('Road Route Loaded', `${data.distanceText} | ${data.durationText}`);
        };

        const handleBreadcrumbProgress = (data) => {
            console.log(`🍞 Breadcrumb: ${data.current + 1}/${data.total}`);
            setBreadcrumbProgress(data);
        };

        const handleRoadRouteError = (data) => {
            console.error('❌ Road route error:', data.error);
            setIsLoadingRoute(false);
            notify.error('Route Error', data.error);
        };

        const handleBreadcrumbStatus = (data) => {
            console.log('🍞 Rover breadcrumb status:', data);
            if (data.status === 'loaded') {
                notify.info('Rover Ready', `${data.count} breadcrumbs loaded into rover`);
            }
        };

        // Ensure socket is connected (defensive — handles remount after prior cleanup)
        if (!socket.connected) socket.connect();

        socket.on('rover-data', handleRoverData);
        socket.on('mission-update', handleMissionUpdate);
        socket.on('demo-obstacles', handleDemoObstacles);
        socket.on('planned-path', handlePlannedPath);
        socket.on('waypoint-reached', handleWaypointReached);
        socket.on('mission-complete', handleMissionComplete);
        socket.on('road-route-visual', handleRoadRouteVisual);
        socket.on('breadcrumb-progress', handleBreadcrumbProgress);
        socket.on('road-route-error', handleRoadRouteError);
        socket.on('breadcrumb-status', handleBreadcrumbStatus);

        return () => {
            // 🛡️ ELITE FIX: Kill ALL listeners AND sever the connection on unmount
            socket.off('rover-data', handleRoverData);
            socket.off('mission-update', handleMissionUpdate);
            socket.off('demo-obstacles', handleDemoObstacles);
            socket.off('planned-path', handlePlannedPath);
            socket.off('waypoint-reached', handleWaypointReached);
            socket.off('mission-complete', handleMissionComplete);
            socket.off('road-route-visual', handleRoadRouteVisual);
            socket.off('breadcrumb-progress', handleBreadcrumbProgress);
            socket.off('road-route-error', handleRoadRouteError);
            socket.off('breadcrumb-status', handleBreadcrumbStatus);
            socket.disconnect();
        };
    }, [soundOn, notify]);

    // Calculate distances for waypoints
    const waypointsWithDistance = useMemo(() => {
        return waypoints.map(wp => ({
            ...wp,
            distance: calculateDistance(roverData.lat, roverData.lng, wp.lat, wp.lng)
        }));
    }, [waypoints, roverData.lat, roverData.lng]);

    // Current target calculations
    const currentTarget = waypoints[activeWaypointIndex];
    const distanceToTarget = currentTarget
        ? calculateDistance(roverData.lat, roverData.lng, currentTarget.lat, currentTarget.lng)
        : null;
    const bearingToTarget = currentTarget
        ? calculateBearing(roverData.lat, roverData.lng, currentTarget.lat, currentTarget.lng)
        : null;
    const eta = distanceToTarget && roverData.speed > 0
        ? distanceToTarget / roverData.speed
        : null;

    // 🛡️ INJECT THIS REF ABOVE YOUR HANDLERS (Around Line 630)
    const latestRoverData = useRef(roverData);
    useEffect(() => { latestRoverData.current = roverData; }, [roverData]);

    // Event handlers
    const handleMapClick = useCallback((newWaypoint) => {
        setWaypoints(prev => [...prev, newWaypoint]);
        socket.emit('set-waypoints', [...waypoints, newWaypoint]);
        if (soundOn) soundEffects.waypointAdded();

        // 🍞 If Follow Roads is ON, request a road route from Google
        if (followRoads) {
            setIsLoadingRoute(true);
            socket.emit('request-road-route', {
                startLat: latestRoverData.current.lat,
                startLng: latestRoverData.current.lng,
                endLat: newWaypoint.lat,
                endLng: newWaypoint.lng
            });
            console.log('🛣️ Requesting road route to', newWaypoint.lat.toFixed(5), newWaypoint.lng.toFixed(5));
        }
    }, [waypoints, soundOn, followRoads]); // 🛡️ REMOVED roverData FROM DEPENDENCIES!

    const handleRemoveWaypoint = useCallback((index) => {
        setWaypoints(prev => {
            const updated = prev.filter((_, i) => i !== index);
            socket.emit('set-waypoints', updated);
            return updated;
        });
        if (soundOn) soundEffects.waypointRemoved();
    }, [soundOn]);

    const handleClearAll = useCallback(() => {
        setWaypoints([]);
        setActiveWaypointIndex(0);
        setMissionStatus('IDLE');
        setElapsedTime(0);
        setRoadBreadcrumbs([]);
        setBreadcrumbProgress({ current: 0, total: 0 });
        setRoadRouteInfo(null);
        socket.emit('clear-mission');
        if (soundOn) soundEffects.click();
    }, [soundOn]);

    const handleReorderWaypoint = useCallback((fromIndex, toIndex) => {
        setWaypoints(prev => {
            const updated = [...prev];
            const [moved] = updated.splice(fromIndex, 1);
            updated.splice(toIndex, 0, moved);
            socket.emit('set-waypoints', updated);
            return updated;
        });
        if (soundOn) soundEffects.click();
    }, [soundOn]);

    const handleStartMission = useCallback(() => {
        setMissionStatus('RUNNING');
        setActiveWaypointIndex(0);
        setElapsedTime(0);
        missionStartTimeRef.current = Date.now();
        socket.emit('start-mission', { waypoints });
        if (soundOn) soundEffects.missionStart();
        notify.missionStart();
    }, [waypoints, soundOn, notify]);

    const handleAbortMission = useCallback(() => {
        setMissionStatus('IDLE');
        socket.emit('abort-mission');
        if (soundOn) soundEffects.missionAbort();
        notify.warning('Mission Aborted', 'Navigation stopped');
    }, [soundOn, notify]);

    const handleSkipWaypoint = useCallback(() => {
        if (activeWaypointIndex < waypoints.length - 1) {
            const skippedIndex = activeWaypointIndex;
            const nextIndex = activeWaypointIndex + 1;
            setActiveWaypointIndex(nextIndex);
            socket.emit('skip-waypoint');
            if (soundOn) soundEffects.click();
            notify.info(
                `Waypoint ${skippedIndex + 1} Skipped`,
                `Recalculating route to Waypoint ${nextIndex + 1}...`
            );
        }
    }, [activeWaypointIndex, waypoints.length, soundOn, notify]);

    // Timer for elapsed time
    useEffect(() => {
        let interval;
        if (missionStatus === 'RUNNING') {
            interval = setInterval(() => {
                setElapsedTime(prev => prev + 1);
            }, 1000);
        }
        return () => clearInterval(interval);
    }, [missionStatus]);

    // Waypoint reached detection
    useEffect(() => {
        if (activeWaypointIndex > prevWaypointIndexRef.current && missionStatus === 'RUNNING') {
            if (soundOn) soundEffects.waypointReached();
            notify.waypoint(prevWaypointIndexRef.current + 1);
        }
        prevWaypointIndexRef.current = activeWaypointIndex;
    }, [activeWaypointIndex, missionStatus, soundOn, notify]);

    const notifiedCompleteRef = useRef(false);

    // Reset notification flag when mission starts
    useEffect(() => {
        if (missionStatus === 'RUNNING') {
            notifiedCompleteRef.current = false;
        }
    }, [missionStatus]);

    // Mission complete detection
    useEffect(() => {
        if (missionStatus === 'COMPLETED' && !notifiedCompleteRef.current) {
            if (soundOn) soundEffects.missionComplete();
            notify.missionComplete();
            notifiedCompleteRef.current = true;
        }
    }, [missionStatus, soundOn, notify]);

    // Low battery warning
    useEffect(() => {
        if (roverData.battery < 20 && prevBatteryRef.current >= 20) {
            if (soundOn) soundEffects.warning();
            notify.lowBattery(Math.round(roverData.battery));
        }
        prevBatteryRef.current = roverData.battery;
    }, [roverData.battery, soundOn, notify]);

    // Calculate total mission distance
    useEffect(() => {
        if (waypoints.length > 0) {
            let total = calculateDistance(roverData.lat, roverData.lng, waypoints[0].lat, waypoints[0].lng);
            for (let i = 0; i < waypoints.length - 1; i++) {
                total += calculateDistance(waypoints[i].lat, waypoints[i].lng, waypoints[i + 1].lat, waypoints[i + 1].lng);
            }
            setTotalDistance(total);
        } else {
            setTotalDistance(0);
        }
    }, [waypoints, roverData.lat, roverData.lng]);

    // Build polyline path (Rover -> Current Target -> Next Targets)
    const pathPositions = useMemo(() => {
        if (waypoints.length === 0) return [];
        if (activeWaypointIndex >= waypoints.length) return [];

        // Start from rover position
        const positions = [[roverData.lat, roverData.lng]];

        // Add only remaining waypoints (from active index onwards)
        for (let i = activeWaypointIndex; i < waypoints.length; i++) {
            positions.push([waypoints[i].lat, waypoints[i].lng]);
        }

        return positions;
    }, [waypoints, activeWaypointIndex, roverData.lat, roverData.lng]);

    // Voice Command Handler
    const handleVoiceCommand = useCallback((cmd) => {
        if (cmd === 'START') handleStartMission();
        else if (cmd === 'ABORT') handleAbortMission();
        else if (cmd === 'RETURN_HOME') handleReturnHome();
    }, [handleStartMission, handleAbortMission, handleReturnHome]);

    return (
        <div className="fixed inset-0 w-full h-screen bg-[var(--bg-void)] overflow-hidden grid-pattern">
            {/* --- CINEMATIC BOOT SEQUENCE --- */}
            {isBooting && <BootSequence onComplete={() => setIsBooting(false)} />}

            {/* Particle Field Overlay */}
            {showParticles && (
                <div className="absolute inset-0 z-[50] pointer-events-none">
                    <ParticleField particleCount={40} connectionDistance={120} interactive={false} />
                </div>
            )}

            {/* Scan Line Effect */}
            <div className="scan-line absolute inset-0 z-[51] pointer-events-none opacity-20" />

            {/* Map Container - Only shown in OUTDOOR mode */}
            {viewMode === 'OUTDOOR' && (
                <MapContainer
                    center={[10.047871, 78.147971]}
                    zoom={18}
                    maxZoom={22}
                    minZoom={3}
                    style={{ width: '100%', height: '100%' }}
                    zoomControl={false}
                    doubleClickZoom={false}
                    className="animate-fadeIn"
                >
                    <WeatherMapShader type="wind" intensity={0.6} />
                    {/* Map Tiles - Dynamic based on selection */}
                    <TileLayer
                        key={mapStyle}
                        attribution={MAP_STYLES[mapStyle].attribution}
                        url={MAP_STYLES[mapStyle].url}
                        maxNativeZoom={MAP_STYLES[mapStyle].maxNativeZoom}
                        maxZoom={MAP_STYLES[mapStyle].maxZoom}
                    />

                    {/* Click Handler */}
                    <MapClickHandler
                        onMapClick={handleMapClick}
                        disabled={missionStatus === 'RUNNING'}
                    />

                    {/* Map Reference Controller */}
                    <MapController mapRef={mapRef} />

                    {/* Auto recenter */}
                    <RecenterMap
                        lat={roverData.lat}
                        lng={roverData.lng}
                        shouldRecenter={shouldRecenter}
                    />

                    {/* GPS Accuracy Circle */}
                    <Circle
                        center={[roverData.lat, roverData.lng]}
                        radius={roverData.gpsAccuracy || 2}
                        pathOptions={{
                            color: '#00f0ff',
                            fillColor: '#00f0ff',
                            fillOpacity: 0.1,
                            weight: 1,
                            dashArray: '4, 4'
                        }}
                    />

                    {/* Mission Path Polyline */}
                    {pathPositions.length > 1 && (
                        <Polyline
                            positions={pathPositions}
                            pathOptions={{
                                color: '#00f0ff',
                                weight: 4,
                                opacity: 0.9,
                                lineCap: 'round',
                                lineJoin: 'round',
                                className: 'animate-pulse-glow'
                            }}
                        />
                    )}

                    {/* 🍞 Road Route Polyline (Google Directions) */}
                    {roadBreadcrumbs.length > 1 && (
                        <Polyline
                            positions={roadBreadcrumbs.map(b => [b.lat, b.lng])}
                            pathOptions={{
                                color: '#4285F4',
                                weight: 6,
                                opacity: 0.85,
                                lineCap: 'round',
                                lineJoin: 'round',
                                className: 'animate-pulse-glow'
                            }}
                        />
                    )}
                    {/* Road breadcrumb dot markers */}
                    {roadBreadcrumbs.length > 0 && roadBreadcrumbs.map((b, i) => (
                        <Circle
                            key={`bc-${i}`}
                            center={[b.lat, b.lng]}
                            radius={1}
                            pathOptions={{
                                color: i < breadcrumbProgress.current ? '#00ff88' : i === breadcrumbProgress.current ? '#00f0ff' : '#4285F4',
                                fillColor: i < breadcrumbProgress.current ? '#00ff88' : i === breadcrumbProgress.current ? '#00f0ff' : '#4285F4',
                                fillOpacity: i === breadcrumbProgress.current ? 1 : 0.6,
                                weight: i === breadcrumbProgress.current ? 3 : 1
                            }}
                        />
                    ))}

                    {/* Completed path (solid) */}
                    {missionStatus === 'RUNNING' && activeWaypointIndex > 0 && (
                        <Polyline
                            positions={pathPositions.slice(0, activeWaypointIndex + 1)}
                            pathOptions={{
                                color: '#00ff88',
                                weight: 4,
                                opacity: 1,
                                lineCap: 'round'
                            }}
                        />
                    )}

                    {/* Rover Marker */}
                    <Marker position={[roverData.lat, roverData.lng]} icon={roverIcon}>
                        <Popup>
                            <div className="text-center p-2">
                                <div className="text-cyan-500 font-bold text-lg mb-1">ROVER-01</div>
                                <div className="text-xs text-gray-600">
                                    {roverData.lat.toFixed(6)}, {roverData.lng.toFixed(6)}
                                </div>
                            </div>
                        </Popup>
                    </Marker>

                    {/* Controller Marker */}
                    {controllerLocation.tracking && controllerLocation.lat && controllerLocation.lng && (
                        <Marker position={[controllerLocation.lat, controllerLocation.lng]} icon={controllerIcon} zIndexOffset={1000}>
                            <Popup>
                                <div className="text-center p-2">
                                    <div className="text-blue-500 font-bold text-lg mb-1">CONTROLLER</div>
                                    <div className="text-xs text-gray-600">
                                        Your Device Location
                                    </div>
                                </div>
                            </Popup>
                        </Marker>
                    )}

                    {/* ═══════════════════════════════════════════════════════════
                    SIMULATION DEMO VISUALIZATION
                    Shows obstacles, planned path, and pathfinding results
                ═══════════════════════════════════════════════════════════ */}

                    {/* Demo Obstacles - Buildings, Trees, Water, Rocks */}
                    {showDemoMode && demoObstacles.map((obstacle, index) => {
                        // Colors based on obstacle type
                        const obstacleColors = {
                            building: { color: '#ff4444', fillColor: '#ff4444', fillOpacity: 0.3 },
                            tree: { color: '#22c55e', fillColor: '#22c55e', fillOpacity: 0.4 },
                            water: { color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.5 },
                            rock: { color: '#a1a1aa', fillColor: '#a1a1aa', fillOpacity: 0.4 }
                        };
                        const style = obstacleColors[obstacle.type] || obstacleColors.rock;

                        // Check if this obstacle was avoided by pathfinding
                        const wasAvoided = avoidedObstacles.some(ao => ao.id === obstacle.id);

                        return (
                            <Circle
                                key={`obstacle-${obstacle.id || index}`}
                                center={[obstacle.lat, obstacle.lng]}
                                radius={obstacle.radius}
                                pathOptions={{
                                    ...style,
                                    weight: wasAvoided ? 3 : 2,
                                    dashArray: wasAvoided ? '5, 5' : undefined,
                                    className: wasAvoided ? 'animate-pulse' : ''
                                }}
                            >
                                <Popup>
                                    <div className="text-center p-2">
                                        <div className="font-bold" style={{ color: style.color }}>
                                            {obstacle.type === 'building' ? '🏢' :
                                                obstacle.type === 'tree' ? '🌳' :
                                                    obstacle.type === 'water' ? '💧' : '🪨'} {obstacle.name || obstacle.type}
                                        </div>
                                        <div className="text-xs text-gray-600">
                                            Radius: {obstacle.radius}m
                                        </div>
                                        {wasAvoided && (
                                            <div className="text-xs text-orange-500 font-bold mt-1">
                                                ⚠️ Route avoided this obstacle!
                                            </div>
                                        )}
                                    </div>
                                </Popup>
                            </Circle>
                        );
                    })}

                    {/* A* Planned Path - Shows the calculated optimal route */}
                    {plannedPath.length > 1 && (
                        <Polyline
                            positions={plannedPath.map(p => [p.lat, p.lng])}
                            pathOptions={{
                                color: '#f59e0b',
                                weight: 3,
                                opacity: 0.8,
                                dashArray: '10, 5',
                                lineCap: 'round',
                                lineJoin: 'round'
                            }}
                        />
                    )}

                    {/* Direct path comparison (if obstacles were avoided) */}
                    {avoidedObstacles.length > 0 && waypoints.length > 0 && (
                        <Polyline
                            positions={[
                                [roverData.lat, roverData.lng],
                                ...waypoints.map(wp => [wp.lat, wp.lng])
                            ]}
                            pathOptions={{
                                color: '#ef4444',
                                weight: 2,
                                opacity: 0.4,
                                dashArray: '3, 6',
                                className: 'pointer-events-none'
                            }}
                        >
                            <Popup>
                                <div className="text-center p-2 text-red-500">
                                    ❌ Direct route blocked
                                </div>
                            </Popup>
                        </Polyline>
                    )}

                    {/* Waypoint Markers */}
                    {waypoints.map((wp, index) => (
                        <Marker
                            key={wp.id || index}
                            position={[wp.lat, wp.lng]}
                            icon={createWaypointIcon(
                                index,
                                index === activeWaypointIndex && missionStatus === 'RUNNING',
                                index < activeWaypointIndex && missionStatus === 'RUNNING'
                            )}
                        >
                            <Popup>
                                <div className="text-center p-2">
                                    <div className="font-bold text-purple-600 mb-1">
                                        Waypoint {index + 1}
                                    </div>
                                    <div className="text-xs text-gray-600">
                                        {wp.lat.toFixed(6)}, {wp.lng.toFixed(6)}
                                    </div>
                                </div>
                            </Popup>
                        </Marker>
                    ))}
                </MapContainer>
            )}

            {/* Indoor Mode Background */}
            {viewMode === 'INDOOR' && (
                <div className="absolute inset-0 z-[50] bg-gradient-to-br from-gray-900 via-black to-gray-900">
                    <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, rgba(0,240,255,0.15) 1px, transparent 0)', backgroundSize: '40px 40px' }} />
                    <div className="absolute inset-0 flex items-center justify-center">
                        <div className="text-cyan-500/20 text-[200px] font-black tracking-widest">INDOOR</div>
                    </div>
                </div>
            )}

            {/* TOP HEADER BAR */}
            <div className={`absolute top-0 left-0 right-0 z-[400] ${isMobile ? 'h-14' : 'h-16'} pointer-events-none cinematic-hidden animate-cinematicHeader entry-delay-1`}>
                {/* Aurora gradient background */}
                {!isMobile && <div className="absolute inset-0 aurora-bg opacity-50" />}
                <div className="absolute inset-0 bg-gradient-to-b from-black/90 via-black/60 to-transparent" />

                <div className={`relative h-full max-w-7xl mx-auto ${isMobile ? 'px-3' : 'px-6'} flex items-center justify-between pointer-events-auto`}>
                    {/* Logo / Title */}
                    <div className="flex items-center gap-2 md:gap-3 group">
                        <div className={`${isMobile ? 'w-8 h-8' : 'w-10 h-10'} rounded-xl bg-gradient-to-br from-cyan-400 to-cyan-600 flex items-center justify-center shadow-[0_0_20px_rgba(0,240,255,0.5)] ${!isMobile && 'animate-breathe'} group-hover:shadow-[0_0_30px_rgba(0,240,255,0.8)] transition-shadow duration-300`}>
                            <Zap size={isMobile ? 16 : 20} className="text-black" />
                        </div>
                        <div>
                            <h1 className={`${isMobile ? 'text-sm' : 'text-lg'} font-bold text-white tracking-wide`}>
                                {isMobile ? 'TRAXIS' : <GlitchText>TRAXIS</GlitchText>}
                            </h1>
                            {!isMobile && <p className="text-[10px] text-cyan-400 uppercase tracking-widest animate-pulse">Waypoint Navigation System</p>}
                        </div>
                        {/* Demo Mode Badge */}
                        {showDemoMode && (
                            <div className="ml-2 px-2 py-1 bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-500/50 rounded-lg animate-pulse">
                                <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                                    🎮 SIMULATION
                                </span>
                            </div>
                        )}
                    </div>

                    {/* SEARCH BAR - Hidden on mobile, shown in mobile menu */}
                    {!isMobile && (
                        <div className="relative flex-1 max-w-md mx-8">
                            <div className="relative">
                                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={handleSearchChange}
                                    onFocus={() => searchResults.length > 0 && setShowSearchResults(true)}
                                    placeholder="Search location... (e.g., Chennai, Madurai)"
                                    className="w-full pl-10 pr-10 py-2.5 bg-black/60 backdrop-blur-xl border border-white/20 rounded-xl text-white text-sm placeholder-white/40 focus:outline-none focus:border-cyan-500/50 focus:ring-2 focus:ring-cyan-500/20 transition-all"
                                />
                                {isSearching && (
                                    <Loader size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-cyan-400 animate-spin" />
                                )}
                                {searchQuery && !isSearching && (
                                    <button
                                        onClick={() => { setSearchQuery(''); setSearchResults([]); setShowSearchResults(false); }}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white transition-colors"
                                    >
                                        <X size={16} />
                                    </button>
                                )}
                            </div>

                            {/* Search Results Dropdown */}
                            {showSearchResults && searchResults.length > 0 && (
                                <div className="absolute top-full mt-2 left-0 right-0 bg-black/95 backdrop-blur-xl border border-white/20 rounded-xl shadow-2xl overflow-hidden z-50">
                                    {searchResults.map((result, index) => (
                                        <button
                                            key={result.place_id || index}
                                            onClick={() => goToLocation(result)}
                                            className="w-full flex items-start gap-3 px-4 py-3 hover:bg-cyan-500/20 transition-colors text-left border-b border-white/5 last:border-0"
                                        >
                                            <MapPin size={16} className="text-cyan-400 mt-0.5 shrink-0" />
                                            <div className="min-w-0">
                                                <div className="text-white text-sm font-medium truncate">
                                                    {result.display_name.split(',')[0]}
                                                </div>
                                                <div className="text-white/50 text-xs truncate">
                                                    {result.display_name.split(',').slice(1, 3).join(',')}
                                                </div>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* --- VOICE COMMANDER (Desktop only) --- */}
                    {!isMobile && <VoiceCommander socket={socket} onCommand={handleVoiceCommand} />}

                    {/* Connection Status & Controls - Desktop */}
                    {!isMobile && (
                        <div className="flex items-center gap-3">

                            {/* 🚨 ZERO-LATENCY EMERGENCY STOP */}
                            <button
                                onPointerDown={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    socket.emit('emergency-stop');
                                    setMissionStatus('IDLE');
                                    if (soundOn) soundEffects.missionAbort();
                                }}
                                className="btn-elite px-4 py-2 rounded-lg border-2 border-red-500 bg-red-600/80 text-white font-black animate-pulse hover:bg-red-500 active:scale-95 shadow-[0_0_20px_rgba(255,0,0,0.6)]"
                                title="Halt all motors immediately"
                            >
                                🛑 STOP ROVER
                            </button>

                            {/* Follow Rover Button */}
                            <button
                                onClick={() => {
                                    setShouldRecenter(true);
                                    if (mapRef.current && roverData.lat) {
                                        mapRef.current.flyTo([roverData.lat, roverData.lng], 18, { duration: 1 });
                                    }
                                }}
                                className={`btn-elite px-3 py-2 rounded-lg border transition-all flex items-center gap-2 ${shouldRecenter
                                    ? 'bg-cyan-500/20 border-cyan-500/50 hover:bg-cyan-500/30 text-cyan-400'
                                    : 'bg-white/5 border-white/10 hover:bg-white/20 text-white/70'
                                    }`}
                                title="Center camera on Rover"
                            >
                                <Crosshair size={14} className={shouldRecenter ? "animate-spin-slow" : ""} />
                                <span className="text-xs font-medium">Follow Rover</span>
                            </button>

                            {/* Use My Location Button */}
                            <button
                                onClick={handleUseMyLocation}
                                disabled={isLocating}
                                className={`btn-elite px-3 py-2 rounded-lg border transition-all flex items-center gap-2 ${controllerLocation.tracking
                                    ? 'bg-blue-500/20 border-blue-500/50 hover:bg-blue-500/30 shadow-[0_0_10px_rgba(59,130,246,0.5)] text-blue-400'
                                    : isLocating
                                        ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                                        : 'bg-white/5 border-white/10 hover:bg-white/20 text-white/70 hover:text-white'
                                    }`}
                                title={controllerLocation.tracking ? "Stop tracking device location" : "Show my device location on map"}
                            >
                                {isLocating ? (
                                    <Loader size={14} className="animate-spin" />
                                ) : (
                                    <MapPin size={14} className={controllerLocation.tracking ? "animate-bounce" : ""} />
                                )}
                                <span className="text-xs font-medium">
                                    {isLocating ? 'Locating...' : controllerLocation.tracking ? 'Tracking Me' : 'Locate Me'}
                                </span>
                            </button>

                            {/* 🍞 Follow Roads Toggle */}
                            <button
                                onClick={() => {
                                    setFollowRoads(prev => !prev);
                                    if (soundOn) soundEffects.click();
                                }}
                                className={`btn-elite px-3 py-2 rounded-lg border transition-all flex items-center gap-2 ${followRoads
                                    ? 'bg-green-500/20 border-green-500/50 hover:bg-green-500/30 shadow-[0_0_10px_rgba(34,197,94,0.5)] text-green-400'
                                    : 'bg-white/5 border-white/10 hover:bg-white/20 text-white/70 hover:text-white'
                                    }`}
                                title={followRoads ? 'Road mode ON: Click map → follows roads' : 'Direct mode: Click map → straight line'}
                            >
                                <Navigation size={14} className={followRoads ? 'animate-pulse' : ''} />
                                <span className="text-xs font-medium">
                                    {isLoadingRoute ? 'Loading...' : followRoads ? 'Roads ON' : 'Follow Roads'}
                                </span>
                            </button>

                            {/* Road Route Info Badge */}
                            {roadRouteInfo && (
                                <div className="px-2 py-1 bg-blue-500/10 border border-blue-500/30 rounded-lg flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-[#4285F4] animate-pulse" />
                                    <span className="text-[10px] text-blue-400 font-medium">
                                        {roadRouteInfo.distanceText} • {roadRouteInfo.durationText}
                                    </span>
                                    {breadcrumbProgress.total > 0 && (
                                        <span className="text-[10px] text-green-400 font-bold ml-1">
                                            {breadcrumbProgress.current + 1}/{breadcrumbProgress.total}
                                        </span>
                                    )}
                                </div>
                            )}

                            {/* Map Style Selector */}
                            <div className="relative group">
                                <button
                                    className="btn-elite p-2 rounded-lg border bg-purple-500/10 border-purple-500/30 hover:bg-purple-500/20 hover:scale-110 transition-all flex items-center gap-2"
                                    title="Change map style"
                                >
                                    <Layers size={16} className="text-purple-400" />
                                </button>
                                {/* Dropdown */}
                                <div className="absolute right-0 top-full mt-2 w-44 bg-black/90 backdrop-blur-xl border border-white/10 rounded-lg shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 z-50">
                                    <div className="p-2 space-y-1">
                                        <div className="text-[10px] text-white/40 uppercase tracking-wider px-2 py-1">Map Style</div>
                                        {Object.entries(MAP_STYLES).map(([key, style]) => (
                                            <button
                                                key={key}
                                                onClick={() => setMapStyle(key)}
                                                className={`w-full text-left px-3 py-2 rounded text-xs transition-all ${mapStyle === key
                                                    ? 'bg-cyan-500/30 text-cyan-400 border border-cyan-500/50'
                                                    : 'text-white/70 hover:bg-white/10 hover:text-white'
                                                    }`}
                                            >
                                                {style.name}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Sound Toggle */}
                            <button
                                onClick={() => setSoundOn(!soundOn)}
                                className={`btn-elite p-2 rounded-lg border transition-all hover:scale-110 ${soundOn
                                    ? 'bg-cyan-500/10 border-cyan-500/30 hover:bg-cyan-500/20'
                                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                                    }`}
                            >
                                {soundOn ? (
                                    <Volume2 size={16} className="text-cyan-400" />
                                ) : (
                                    <VolumeX size={16} className="text-white/40" />
                                )}
                            </button>

                            {/* Radar Toggle */}
                            <button
                                onClick={() => setShowRadar(!showRadar)}
                                className={`btn-elite p-2 rounded-lg border transition-all hover:scale-110 ${showRadar
                                    ? 'bg-cyan-500/10 border-cyan-500/30 hover:bg-cyan-500/20'
                                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                                    }`}
                            >
                                <Target size={16} className={showRadar ? 'text-cyan-400' : 'text-white/40'} />
                            </button>

                            {/* Indoor/Outdoor Mode Toggle */}
                            <button
                                onClick={() => setViewMode(viewMode === 'OUTDOOR' ? 'INDOOR' : 'OUTDOOR')}
                                className={`btn-elite px-3 py-1.5 rounded-lg border transition-all hover:scale-105 font-bold text-xs ${viewMode === 'INDOOR'
                                    ? 'bg-purple-500/20 border-purple-500/50 text-purple-400'
                                    : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                                    }`}
                            >
                                {viewMode === 'OUTDOOR' ? '🏠 INDOOR' : '🌍 MAP'}
                            </button>

                            {/* Connection Status */}
                            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all animate-fadeIn ${roverData.status !== 'OFFLINE'
                                ? 'bg-green-500/10 border-green-500/30 neon-border-subtle'
                                : 'bg-red-500/10 border-red-500/30'
                                }`}>
                                <div className={`w-2 h-2 rounded-full ${roverData.status !== 'OFFLINE' ? 'bg-green-400 animate-ping' : 'bg-red-400'
                                    }`} />
                                <span className="text-xs font-mono text-white/70">
                                    {roverData.status !== 'OFFLINE' ? 'CONNECTED' : 'DISCONNECTED'}
                                </span>
                            </div>

                            {/* Settings */}
                            <button
                                onClick={() => setShowSettings(!showSettings)}
                                className={`btn-elite p-2 rounded-lg border transition-all hover:scale-110 ${showSettings
                                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                                    }`}
                            >
                                <Settings size={18} className={`transition-transform duration-500 ${showSettings ? 'rotate-90 text-cyan-400' : 'text-white/60'}`} />
                            </button>
                        </div>
                    )}

                    {/* Mobile Header Controls */}
                    {isMobile && (
                        <div className="flex items-center gap-2">
                            {/* Connection indicator */}
                            <div className={`w-2.5 h-2.5 rounded-full ${roverData.status !== 'OFFLINE' ? 'bg-green-400 animate-pulse' : 'bg-red-400'}`} />

                            {/* Settings button */}
                            <button
                                onClick={() => setShowSettings(!showSettings)}
                                className="p-2 rounded-lg bg-white/10 border border-white/20"
                            >
                                <Settings size={16} className="text-white/70" />
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* SETTINGS PANEL */}
            {showSettings && (
                <div className={`absolute ${isMobile ? 'top-14 left-2 right-2' : 'top-20 right-6'} z-[600] pointer-events-auto animate-fadeIn`}>
                    <div className={`${isMobile ? 'w-full' : 'w-80'} bg-black/95 backdrop-blur-xl border border-cyan-500/30 rounded-xl overflow-hidden shadow-2xl`}>
                        {/* Header */}
                        <div className="flex items-center justify-between px-4 py-3 border-b border-cyan-500/20 bg-gradient-to-r from-cyan-500/10 to-transparent">
                            <div className="flex items-center gap-2">
                                <Settings size={18} className="text-cyan-400" />
                                <span className="font-bold text-white tracking-wider text-sm">SETTINGS</span>
                            </div>
                            <button
                                onClick={() => setShowSettings(false)}
                                className="p-1 hover:bg-white/10 rounded transition-colors"
                            >
                                <X size={16} className="text-white/60" />
                            </button>
                        </div>

                        {/* Settings Content */}
                        <div className="p-4 space-y-4 max-h-[60vh] overflow-y-auto">

                            {/* Sound Toggle */}
                            <div className="flex items-center justify-between p-3 bg-white/5 rounded-lg border border-white/10 hover:border-cyan-500/30 transition-colors">
                                <div className="flex items-center gap-3">
                                    {soundOn ? <Volume2 size={18} className="text-cyan-400" /> : <VolumeX size={18} className="text-white/40" />}
                                    <div>
                                        <p className="text-sm font-medium text-white">Sound Effects</p>
                                        <p className="text-xs text-white/40">UI feedback sounds</p>
                                    </div>
                                </div>
                                <button
                                    onClick={() => setSoundOn(!soundOn)}
                                    className={`w-12 h-6 rounded-full transition-all duration-300 ${soundOn ? 'bg-cyan-500' : 'bg-white/20'}`}
                                >
                                    <div className={`w-5 h-5 rounded-full bg-white shadow-lg transform transition-transform duration-300 ${soundOn ? 'translate-x-6' : 'translate-x-0.5'}`} />
                                </button>
                            </div>

                            {/* Radar Toggle */}
                            <div className="flex items-center justify-between p-3 bg-white/5 rounded-lg border border-white/10 hover:border-cyan-500/30 transition-colors">
                                <div className="flex items-center gap-3">
                                    <Target size={18} className={showRadar ? 'text-cyan-400' : 'text-white/40'} />
                                    <div>
                                        <p className="text-sm font-medium text-white">Radar Overlay</p>
                                        <p className="text-xs text-white/40">Scanning animation</p>
                                    </div>
                                </div>
                                <button
                                    onClick={() => setShowRadar(!showRadar)}
                                    className={`w-12 h-6 rounded-full transition-all duration-300 ${showRadar ? 'bg-cyan-500' : 'bg-white/20'}`}
                                >
                                    <div className={`w-5 h-5 rounded-full bg-white shadow-lg transform transition-transform duration-300 ${showRadar ? 'translate-x-6' : 'translate-x-0.5'}`} />
                                </button>
                            </div>

                            {/* Particles Toggle */}
                            <div className="flex items-center justify-between p-3 bg-white/5 rounded-lg border border-white/10 hover:border-cyan-500/30 transition-colors">
                                <div className="flex items-center gap-3">
                                    <Sparkles size={18} className={showParticles ? 'text-cyan-400' : 'text-white/40'} />
                                    <div>
                                        <p className="text-sm font-medium text-white">Particle Effects</p>
                                        <p className="text-xs text-white/40">Floating particles overlay</p>
                                    </div>
                                </div>
                                <button
                                    onClick={() => setShowParticles(!showParticles)}
                                    className={`w-12 h-6 rounded-full transition-all duration-300 ${showParticles ? 'bg-cyan-500' : 'bg-white/20'}`}
                                >
                                    <div className={`w-5 h-5 rounded-full bg-white shadow-lg transform transition-transform duration-300 ${showParticles ? 'translate-x-6' : 'translate-x-0.5'}`} />
                                </button>
                            </div>

                            {/* Units Selector */}
                            <div className="p-3 bg-white/5 rounded-lg border border-white/10">
                                <div className="flex items-center gap-3 mb-3">
                                    <Gauge size={18} className="text-cyan-400" />
                                    <div>
                                        <p className="text-sm font-medium text-white">Distance Units</p>
                                        <p className="text-xs text-white/40">Measurement system</p>
                                    </div>
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => setUnits('metric')}
                                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-all ${units === 'metric'
                                            ? 'bg-cyan-500 text-white'
                                            : 'bg-white/10 text-white/60 hover:bg-white/20'
                                            }`}
                                    >
                                        Metric (m/km)
                                    </button>
                                    <button
                                        onClick={() => setUnits('imperial')}
                                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium transition-all ${units === 'imperial'
                                            ? 'bg-cyan-500 text-white'
                                            : 'bg-white/10 text-white/60 hover:bg-white/20'
                                            }`}
                                    >
                                        Imperial (ft/mi)
                                    </button>
                                </div>
                            </div>

                            {/* Theme Selector */}
                            <div className="p-3 bg-white/5 rounded-lg border border-white/10">
                                <div className="flex items-center gap-3 mb-3">
                                    <Palette size={18} className="text-cyan-400" />
                                    <div>
                                        <p className="text-sm font-medium text-white">UI Theme</p>
                                        <p className="text-xs text-white/40">Dashboard appearance</p>
                                    </div>
                                </div>
                                <div className="grid grid-cols-3 gap-2">
                                    {[
                                        { id: 'cyber', label: 'Cyber', color: 'from-cyan-500 to-blue-500' },
                                        { id: 'military', label: 'Military', color: 'from-green-500 to-emerald-600' },
                                        { id: 'minimal', label: 'Minimal', color: 'from-gray-400 to-gray-600' }
                                    ].map(t => (
                                        <button
                                            key={t.id}
                                            onClick={() => setTheme(t.id)}
                                            className={`py-2 px-2 rounded-lg text-xs font-medium transition-all border ${theme === t.id
                                                ? `bg-gradient-to-r ${t.color} text-white border-transparent`
                                                : 'bg-white/5 text-white/60 border-white/10 hover:border-white/30'
                                                }`}
                                        >
                                            {t.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Map Style in Settings */}
                            <div className="p-3 bg-white/5 rounded-lg border border-white/10">
                                <div className="flex items-center gap-3 mb-3">
                                    <Layers size={18} className="text-cyan-400" />
                                    <div>
                                        <p className="text-sm font-medium text-white">Map Style</p>
                                        <p className="text-xs text-white/40">Satellite imagery source</p>
                                    </div>
                                </div>
                                <select
                                    value={mapStyle}
                                    onChange={(e) => setMapStyle(e.target.value)}
                                    className="w-full bg-black/50 border border-white/20 rounded-lg px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none cursor-pointer"
                                >
                                    {Object.entries(MAP_STYLES).map(([key, style]) => (
                                        <option key={key} value={key} className="bg-gray-900">
                                            {style.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* Reset Button */}
                            <button
                                onClick={() => {
                                    setSoundOn(true);
                                    setShowRadar(true);
                                    setShowParticles(true);
                                    setUnits('metric');
                                    setTheme('cyber');
                                    setMapStyle('google');
                                }}
                                className="w-full flex items-center justify-center gap-2 py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-white/60 hover:text-white transition-all text-sm"
                            >
                                <RotateCcw size={14} />
                                Reset to Defaults
                            </button>
                        </div>

                        {/* Footer */}
                        <div className="px-4 py-2 border-t border-white/10 bg-white/5">
                            <p className="text-[10px] text-white/30 text-center font-mono">
                                TRAXIS v2.0 • Settings auto-save
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* LEFT SIDEBAR CONTAINER - Desktop Only */}
            {!isMobile && (
                <div className="absolute top-20 left-6 bottom-8 w-80 flex flex-col justify-between pointer-events-none z-[400]">

                    {/* Compass - Bottom Left */}
                    <div className="pointer-events-auto cinematic-hidden animate-explosiveScale entry-delay-4">
                        <CompassIndicator
                            heading={roverData.heading}
                            targetBearing={bearingToTarget}
                        />
                    </div>
                </div>
            )}

            {/* RIGHT SIDEBAR CONTAINER - Desktop Only */}
            {!isMobile && (
                <div className="absolute top-20 right-6 bottom-6 w-80 flex flex-col gap-4 pointer-events-none z-[400]">
                    {/* Mission Queue - Takes available space */}
                    <div className="flex-1 min-h-0 pointer-events-auto overflow-hidden flex flex-col panel-elite cinematic-hidden animate-slamRight entry-delay-3">
                        <MissionPanel
                            waypoints={waypointsWithDistance}
                            activeWaypointIndex={activeWaypointIndex}
                            missionStatus={missionStatus}
                            onRemoveWaypoint={handleRemoveWaypoint}
                            onClearAll={handleClearAll}
                            onReorderWaypoint={handleReorderWaypoint}
                            onReturnHome={handleReturnHome}
                            onStartMission={handleStartMission}
                            onAbortMission={handleAbortMission}
                            onSkipWaypoint={handleSkipWaypoint}
                        />
                    </div>

                    {/* Mission Stats - Stacks at bottom */}
                    <div className="shrink-0 pointer-events-auto panel-elite cinematic-hidden animate-dramaticRise entry-delay-5">
                        <MissionStats
                            waypoints={waypoints}
                            activeWaypointIndex={activeWaypointIndex}
                            missionStatus={missionStatus}
                            totalDistance={totalDistance}
                            elapsedTime={elapsedTime}
                            averageSpeed={roverData.speed}
                            roverData={roverData}
                        />
                    </div>

                    {/* Demo Mode Legend */}
                    {showDemoMode && (
                        <div className="shrink-0 pointer-events-auto panel-elite mt-2 p-3 animate-fadeIn">
                            <div className="text-xs font-bold text-amber-400 mb-2 flex items-center gap-2">
                                <span>🎮</span> SIMULATION MODE LEGEND
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-[10px]">
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-red-500/50 border border-red-500" />
                                    <span className="text-white/70">Building</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-green-500/50 border border-green-500" />
                                    <span className="text-white/70">Tree</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-blue-500/50 border border-blue-500" />
                                    <span className="text-white/70">Water</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-gray-400/50 border border-gray-400" />
                                    <span className="text-white/70">Rock</span>
                                </div>
                            </div>
                            <div className="mt-2 pt-2 border-t border-white/10 text-[10px]">
                                <div className="flex items-center gap-2 mb-1">
                                    <div className="w-6 h-0.5 bg-amber-500" style={{ borderBottom: '2px dashed #f59e0b' }} />
                                    <span className="text-white/70">A* Planned Path</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="w-6 h-0.5 bg-red-500/40" style={{ borderBottom: '2px dashed #ef4444' }} />
                                    <span className="text-white/70">Blocked Direct Route</span>
                                </div>
                            </div>
                            {avoidedObstacles.length > 0 && (
                                <div className="mt-2 pt-2 border-t border-white/10 text-[10px] text-amber-400">
                                    🚧 A* avoided {avoidedObstacles.length} obstacle{avoidedObstacles.length > 1 ? 's' : ''}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* ============ MOBILE UI ============ */}
            {isMobile && (
                <>
                    {/* Mobile Quick Stats Bar */}
                    <div className="absolute top-14 left-0 right-0 z-[350] bg-black/80 backdrop-blur-sm border-b border-white/10 px-3 py-2">
                        <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-3">
                                <div className="flex items-center gap-1">
                                    <div className={`w-2 h-2 rounded-full ${roverData.battery > 20 ? 'bg-green-400' : 'bg-red-400'}`} />
                                    <span className="text-white/70">{roverData.battery}%</span>
                                </div>
                                <div className="text-cyan-400 font-mono">{roverData.speed.toFixed(1)} m/s</div>
                                <div className="text-white/50">{roverData.heading}°</div>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-white/50">WP: {waypoints.length}</span>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${missionStatus === 'RUNNING' ? 'bg-green-500/20 text-green-400' :
                                    missionStatus === 'PAUSED' ? 'bg-yellow-500/20 text-yellow-400' :
                                        'bg-white/10 text-white/50'
                                    }`}>
                                    {missionStatus}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Mobile Panel Overlay */}
                    {mobilePanel !== 'map' && (
                        <div className="absolute top-24 left-2 right-2 bottom-20 z-[450] bg-black/95 backdrop-blur-xl rounded-xl border border-cyan-500/30 overflow-hidden animate-fadeIn">
                            <div className="h-full overflow-y-auto">
                                {mobilePanel === 'mission' && (
                                    <MissionPanel
                                        waypoints={waypointsWithDistance}
                                        activeWaypointIndex={activeWaypointIndex}
                                        missionStatus={missionStatus}
                                        onRemoveWaypoint={handleRemoveWaypoint}
                                        onClearAll={handleClearAll}
                                        onReorderWaypoint={handleReorderWaypoint}
                                        onReturnHome={handleReturnHome}
                                        onStartMission={handleStartMission}
                                        onAbortMission={handleAbortMission}
                                        onSkipWaypoint={handleSkipWaypoint}
                                    />
                                )}
                                {mobilePanel === 'compass' && (
                                    <div className="p-4 flex flex-col items-center justify-center h-full">
                                        <CompassIndicator
                                            heading={roverData.heading}
                                            targetBearing={bearingToTarget}
                                        />
                                        <div className="mt-4 text-center">
                                            <MissionStats
                                                waypoints={waypoints}
                                                activeWaypointIndex={activeWaypointIndex}
                                                missionStatus={missionStatus}
                                                totalDistance={totalDistance}
                                                elapsedTime={elapsedTime}
                                                averageSpeed={roverData.speed}
                                                roverData={roverData}
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Mobile Bottom Navigation */}
                    <div className="absolute bottom-0 left-0 right-0 z-[500] bg-black/95 backdrop-blur-xl border-t border-cyan-500/30 safe-area-inset-bottom">
                        <div className="flex items-center justify-around py-2 px-2">
                            {/* Map Tab */}
                            <button
                                onClick={() => setMobilePanel('map')}
                                className={`flex flex-col items-center gap-1 px-4 py-2 rounded-xl transition-all ${mobilePanel === 'map'
                                    ? 'bg-cyan-500/20 text-cyan-400'
                                    : 'text-white/50 active:bg-white/10'
                                    }`}
                            >
                                <Map size={20} />
                                <span className="text-[10px] font-medium">MAP</span>
                            </button>

                            {/* Mission Control Button - Large Center */}
                            <button
                                onClick={() => {
                                    if (missionStatus === 'RUNNING') {
                                        handleAbortMission();
                                    } else if (waypoints.length > 0) {
                                        handleStartMission();
                                    }
                                }}
                                className={`flex items-center justify-center w-14 h-14 rounded-full shadow-lg transition-all transform active:scale-95 ${missionStatus === 'RUNNING'
                                    ? 'bg-red-500 shadow-red-500/50'
                                    : waypoints.length > 0
                                        ? 'bg-gradient-to-br from-cyan-400 to-cyan-600 shadow-cyan-500/50'
                                        : 'bg-gray-600'
                                    }`}
                            >
                                {missionStatus === 'RUNNING' ? (
                                    <Square size={24} className="text-white" fill="white" />
                                ) : (
                                    <Play size={24} className="text-white ml-1" fill="white" />
                                )}
                            </button>

                            {/* Mission Tab */}
                            <button
                                onClick={() => setMobilePanel('mission')}
                                className={`flex flex-col items-center gap-1 px-4 py-2 rounded-xl transition-all relative ${mobilePanel === 'mission'
                                    ? 'bg-cyan-500/20 text-cyan-400'
                                    : 'text-white/50 active:bg-white/10'
                                    }`}
                            >
                                <Navigation size={20} />
                                <span className="text-[10px] font-medium">MISSION</span>
                                {waypoints.length > 0 && (
                                    <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-cyan-500 text-[9px] text-white flex items-center justify-center font-bold">
                                        {waypoints.length}
                                    </div>
                                )}
                            </button>

                            {/* Compass Tab */}
                            <button
                                onClick={() => setMobilePanel('compass')}
                                className={`flex flex-col items-center gap-1 px-4 py-2 rounded-xl transition-all ${mobilePanel === 'compass'
                                    ? 'bg-cyan-500/20 text-cyan-400'
                                    : 'text-white/50 active:bg-white/10'
                                    }`}
                            >
                                <Compass size={20} />
                                <span className="text-[10px] font-medium">COMPASS</span>
                            </button>
                        </div>
                    </div>

                    {/* Mobile Location Buttons */}
                    <div className="absolute bottom-24 right-3 z-[400] flex flex-col gap-3">
                        {/* Auto-Center on Rover */}
                        <button
                            onClick={() => {
                                setShouldRecenter(true);
                                if (mapRef.current && roverData.lat) {
                                    mapRef.current.flyTo([roverData.lat, roverData.lng], 18, { duration: 1 });
                                }
                            }}
                            className={`w-12 h-12 rounded-full shadow-lg flex items-center justify-center active:scale-95 transition-transform ${shouldRecenter ? 'bg-cyan-500 text-white' : 'bg-black/80 text-cyan-400 border border-cyan-500/50'}`}
                            title="Center on Rover"
                        >
                            <Crosshair size={20} className={shouldRecenter ? 'animate-spin-slow' : ''} />
                        </button>

                        {/* Locate Controller */}
                        <button
                            onClick={handleUseMyLocation}
                            disabled={isLocating}
                            className={`w-12 h-12 rounded-full shadow-lg flex items-center justify-center active:scale-95 transition-transform ${controllerLocation.tracking ? 'bg-blue-500 text-white ring-2 ring-blue-300' : 'bg-black/80 text-white/80 border border-white/20'}`}
                            title="Show My Location"
                        >
                            {isLocating ? (
                                <Loader size={20} className="animate-spin" />
                            ) : (
                                <MapPin size={20} />
                            )}
                        </button>
                    </div>
                </>
            )}

            {/* EMERGENCY ALERT OVERLAY */}
            {
                roverData.status === "OBSTACLE" && (
                    <div className={`absolute inset-0 z-[500] flex items-center justify-center bg-red-500/20 backdrop-blur-sm pointer-events-none animate-fadeIn ${isMobile ? 'p-4' : ''}`}>
                        <div className={`glass-panel neon-glow-red text-center ${isMobile ? 'p-4' : 'p-8'} max-w-md animate-scaleIn emergency-glow`}>
                            <AlertTriangle size={isMobile ? 48 : 64} className="text-red-500 mx-auto mb-4 animate-bounce" />
                            <h1 className={`${isMobile ? 'text-xl' : 'text-3xl'} font-black text-red-500 tracking-widest mb-2 animate-pulse`}>⚠️ OBSTACLE DETECTED</h1>
                            <p className="text-white/70 font-mono text-sm">
                                Autonomous halt engaged. Manual intervention may be required.
                            </p>
                        </div>
                    </div>
                )
            }

            {/* Instructions Tooltip - Desktop Only */}
            {
                !isMobile && waypoints.length === 0 && missionStatus === 'IDLE' && (
                    <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-[400] glass-panel-subtle px-6 py-3 cinematic-hidden animate-dramaticRise entry-delay-6 neon-border-subtle">
                        <div className="flex items-center gap-3">
                            <Crosshair size={18} className="text-cyan-400 animate-pulse" />
                            <span className="text-sm text-white/70">
                                Click anywhere on the map to add waypoints
                            </span>
                        </div>
                    </div>
                )
            }

            {/* 🎥 Live Camera Feed - ESP32-CAM */}
            <LiveCameraFeedElite fullscreenOverride={viewMode === 'INDOOR'} />

            {/* 🎬 Real-Time Video Upscaler with Predator Drone HUD */}
            <div className="relative rounded-2xl overflow-hidden border border-white/10 group">
                <VideoUpscaler className="w-full h-full object-cover" />

                {/* 🎯 The Drone HUD Overlay */}
                <div className="absolute inset-0 pointer-events-none">
                    {/* Corner Brackets */}
                    <div className="absolute top-4 left-4 w-8 h-8 border-t-2 border-l-2 border-[#00E5FF]/70" />
                    <div className="absolute top-4 right-4 w-8 h-8 border-t-2 border-r-2 border-[#00E5FF]/70" />
                    <div className="absolute bottom-4 left-4 w-8 h-8 border-b-2 border-l-2 border-[#00E5FF]/70" />
                    <div className="absolute bottom-4 right-4 w-8 h-8 border-b-2 border-r-2 border-[#00E5FF]/70" />

                    {/* Center Reticle */}
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
                        <div className="w-12 h-12 border border-[#FF003C]/50 rounded-full" />
                        <div className="absolute top-1/2 left-[-10px] w-4 h-[1px] bg-[#FF003C]/70" />
                        <div className="absolute top-1/2 right-[-10px] w-4 h-[1px] bg-[#FF003C]/70" />
                        <div className="absolute top-[-10px] left-1/2 w-[1px] h-4 bg-[#FF003C]/70" />
                        <div className="absolute bottom-[-10px] left-1/2 w-[1px] h-4 bg-[#FF003C]/70" />
                    </div>

                    {/* Flashing REC Status */}
                    <div className="absolute top-6 left-6 flex items-center gap-2">
                        <div className="w-3 h-3 bg-[#FF003C] rounded-full animate-pulse shadow-[0_0_10px_#FF003C]" />
                        <span className="text-[#FF003C] font-mono text-xs font-bold tracking-widest">REC // LIVE FEED</span>
                    </div>
                </div>
            </div>

            {/* 🎮 Manual Controls - WASD Driving (Enabled in Indoor Mode) */}
            <ManualControls socket={socket} enabled={viewMode === 'INDOOR'} />
        </div >
    );
}