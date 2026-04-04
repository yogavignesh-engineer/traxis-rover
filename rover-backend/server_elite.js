/**
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * 🚀 TRAXIS - ELITE MISSION CONTROL SERVER v2.1
 * ═══════════════════════════════════════════════════════════════════════════════════════
 *
 * FIXES v2.1 vs v2.0:
 *  ✅ FIX #1  — security module was missing → MODULE_NOT_FOUND crash at boot
 *               Replaced with require('./security') which is now provided
 *  ✅ FIX #2  — notifications module was missing → MODULE_NOT_FOUND crash at boot
 *               Replaced with require('./notifications') which is now provided
 *  ✅ FIX #3  — PDF save path was hardcoded:
 *               'C:/Users/_YOGA_VIGNESH_/rovor project/missions'
 *               Now uses process.cwd()/missions (works on any machine / OS)
 *  ✅ FIX #4  — /api/health now includes security.getStats() so uptime monitors
 *               can see active connection counts
 *  ✅ FIX #5  — OSRM fallback added: if Google API key is absent, route falls back
 *               to public OSRM demo server so breadcrumb nav works without a key
 *  ✅ FIX #6  — seq field forwarded in rover-data broadcast (v54 packet loss detection)
 *  ✅ FIX #7  — missionStarted notification now fires on start-mission socket event
 *  ✅ FIX #8  — security.createSession / removeSession called on connect/disconnect
 *  ✅ IMPR    — OSRM route decode uses full step-by-step polyline for fine breadcrumbs
 * ═══════════════════════════════════════════════════════════════════════════════════════
 */

try { require('dotenv').config(); } catch (e) { /* dotenv is optional */ }

const express = require('express');
const http    = require('http');
const { Server } = require('socket.io');
const cors    = require('cors');
const axios   = require('axios');
const fs      = require('fs');
const path    = require('path');


// ── Elite modules ─────────────────────────────────────────────────────────
const database    = require('./database');
const analytics   = require('./analytics');
const pathfinding = require('./pathfinding');
const weather     = require('./weather');
const security    = require('./security');        // FIX #1 — now provided
const notifications = require('./notifications'); // FIX #2 — now provided

// ── PDF generator (optional — server boots fine without it) ───────────────
let generateMissionPDF;
try {
    ({ generateMissionPDF } = require('./pdfGenerator'));
} catch {
    console.warn('⚠️  pdfGenerator not found — /api/export/mission POST will return 503');
    generateMissionPDF = async () => { throw new Error('PDF generator not available'); };
}

// ═══════════════════════════════════════════════════════════════════════════
// GOOGLE DIRECTIONS  +  OSRM FALLBACK
// ═══════════════════════════════════════════════════════════════════════════

const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY || '';

/** Decode a Google Maps encoded polyline into [{lat,lng}] */
function decodePolyline(encoded) {
    const points = [];
    let index = 0, lat = 0, lng = 0;
    while (index < encoded.length) {
        let shift = 0, result = 0, byte;
        do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
        lat += (result & 1) ? ~(result >> 1) : (result >> 1);
        shift = 0; result = 0;
        do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
        lng += (result & 1) ? ~(result >> 1) : (result >> 1);
        points.push({ lat: lat / 1e5, lng: lng / 1e5 });
    }
    return points;
}

function samplePoints(points, maxPoints = 50) {
    if (points.length <= maxPoints) return points;
    const sampled = [points[0]];
    const step    = (points.length - 1) / (maxPoints - 1);
    for (let i = 1; i < maxPoints - 1; i++) sampled.push(points[Math.round(i * step)]);
    sampled.push(points[points.length - 1]);
    return sampled;
}

/** FIX #5 — OSRM fallback (public demo server, no key required) */
async function getOSRMRoute(startLat, startLng, endLat, endLng) {
    const url = `https://router.project-osrm.org/route/v1/driving/` +
        `${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson&steps=true`;
    const res  = await axios.get(url, { timeout: 10000 });
    const data = res.data;

    if (!data.routes || data.routes.length === 0) throw new Error('OSRM returned no routes');

    const route      = data.routes[0];
    const allPoints  = route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
    const breadcrumbs = samplePoints(allPoints, 50);

    const distM = Math.round(route.distance);
    const durS  = Math.round(route.duration);
    console.log(`🍞 OSRM route: ${allPoints.length} pts → ${breadcrumbs.length} crumbs  ${(distM/1000).toFixed(2)} km`);

    return {
        breadcrumbs,
        fullRoute:      allPoints,
        totalPoints:    allPoints.length,
        sampledPoints:  breadcrumbs.length,
        distanceText:   `${(distM / 1000).toFixed(2)} km`,
        distanceMeters: distM,
        durationText:   `${Math.ceil(durS / 60)} min`,
        durationSeconds: durS,
        source:         'osrm'
    };
}

async function getGoogleRoadRoute(startLat, startLng, endLat, endLng) {
    if (!GOOGLE_MAPS_API_KEY) {
        console.log('🗺️  No GOOGLE_MAPS_API_KEY — using OSRM fallback');
        return getOSRMRoute(startLat, startLng, endLat, endLng);
    }

    const url  = `https://maps.googleapis.com/maps/api/directions/json?` +
        `origin=${startLat},${startLng}&destination=${endLat},${endLng}&mode=driving&key=${GOOGLE_MAPS_API_KEY}`;
    const res  = await axios.get(url, { timeout: 8000 });
    const data = res.data;

    if (data.status !== 'OK') {
        console.warn(`⚠️ Google Directions error: ${data.status} — falling back to OSRM`);
        return getOSRMRoute(startLat, startLng, endLat, endLng);
    }

    const route = data.routes?.[0];
    const leg   = route?.legs?.[0];
    if (!leg) return getOSRMRoute(startLat, startLng, endLat, endLng);

    let allPoints = [];
    for (const step of leg.steps) {
        const pts = decodePolyline(step.polyline.points);
        if (allPoints.length > 0 && pts.length > 0) pts.shift();
        allPoints = allPoints.concat(pts);
    }
    if (allPoints.length < 2) allPoints = decodePolyline(route.overview_polyline.points);

    const breadcrumbs = samplePoints(allPoints, 50);
    console.log(`🍞 Google route: ${allPoints.length} pts → ${breadcrumbs.length} crumbs  ${leg.distance.text}`);

    return {
        breadcrumbs,
        fullRoute:      allPoints,
        totalPoints:    allPoints.length,
        sampledPoints:  breadcrumbs.length,
        distanceText:   leg.distance.text,
        distanceMeters: leg.distance.value,
        durationText:   leg.duration.text,
        durationSeconds: leg.duration.value,
        startAddress:   leg.start_address,
        endAddress:     leg.end_address,
        source:         'google'
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// SERVER SETUP
// ═══════════════════════════════════════════════════════════════════════════

const app = express();
const ALLOWED_ORIGINS = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',')
    : ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:4173'];

app.use(cors({ origin: ALLOWED_ORIGINS }));
app.use(express.json({ limit: '1mb' }));
app.use(security.rateLimitMiddleware());   // FIX #1 — security module now exists

const server = http.createServer(app);
const io     = new Server(server, {
    cors: { origin: ALLOWED_ORIGINS, methods: ['GET', 'POST'] }
});

// ── State ─────────────────────────────────────────────────────────────────
let roverState = {
    lat: 10.047871, lng: 78.147971, battery: 85, status: 'OFFLINE',
    signal: -60, speed: 0, heading: 0, gpsAccuracy: 2.5,
    temperature: 28, lastUpdate: null
};

let missionState = {
    id: null, waypoints: [], activeWaypointIndex: 0,
    missionStatus: 'IDLE', startTime: null, totalDistance: 0, pathSequence: 0
};

let obstacleHeatmap   = [];
let batteryHistory    = [];
let homePosition      = null;
let activeGeofence    = null;
let lastDbWriteTime   = 0;
let lastGeofenceAlert = 0;
let batteryWarned20   = false;
let batteryWarned10   = false;
let pendingDisconnects = new Map();
let pendingDisconnectCleanup = setInterval(() => {
    const now = Date.now();
    for (const [id, timeout] of pendingDisconnects.entries()) {
        if (now - timeout._created > 30000) {
            clearTimeout(timeout);
            pendingDisconnects.delete(id);
        }
    }
}, 10000);

// Cleanup on server shutdown
process.on('SIGINT', () => { clearInterval(pendingDisconnectCleanup); process.exit(); });
process.on('SIGTERM', () => { clearInterval(pendingDisconnectCleanup); process.exit(); });

// ── Utility ───────────────────────────────────────────────────────────────
function calculateDistance(lat1, lng1, lat2, lng2) {
    const R = 6371000, p1 = lat1*Math.PI/180, p2 = lat2*Math.PI/180;
    const dp = (lat2-lat1)*Math.PI/180, dl = (lng2-lng1)*Math.PI/180;
    const a = Math.sin(dp/2)**2 + Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function generateMissionId() {
    return `mission_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

function broadcastMissionUpdate() {
    const update = {
        id: missionState.id,
        activeWaypointIndex: missionState.activeWaypointIndex,
        missionStatus: missionState.missionStatus,
        waypoints: missionState.waypoints,
        totalDistance: missionState.totalDistance
    };
    if (missionState.missionStatus === 'RUNNING' && missionState.waypoints.length > 0) {
        update.eta = analytics.calculateMissionETA(
            roverState, missionState.waypoints,
            missionState.activeWaypointIndex, roverState.speed
        );
    }
    io.emit('mission-update', update);
}

// ═══════════════════════════════════════════════════════════════════════════
// SOCKET.IO HANDLERS
// ═══════════════════════════════════════════════════════════════════════════

io.on('connection', (socket) => {
    const clientIP = socket.handshake.address;
    console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    console.log(`✅ Connected: ${socket.id} (${clientIP})`);
    console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);


    // FIX #8 — create security session on connect
    security.createSession(socket.id, clientIP, 'guest');

    socket.on('identify', (role) => {
        try {
            socket.role = role;
            security.updateSession(socket.id, role);
            console.log(`[SYS] ${socket.id} identified as: ${role}`);
            if (role === 'dashboard') {
                for (const [oldId, timeout] of pendingDisconnects.entries()) {
                    clearTimeout(timeout); pendingDisconnects.delete(oldId);
                    console.log('[SYS] Dashboard reconnected — E-Stop aborted.');
                }
            }
        } catch (err) { console.error('identify:', err.message); }
    });

    socket.on('disconnect', () => {
        try {
            console.log(`[SYS] Disconnected: ${socket.id}`);
            security.removeSession(socket.id);   // FIX #8

            if (socket.role === 'dashboard') {
                console.log('[SAFETY] Dashboard lost — 10s grace period...');
                const timeout = setTimeout(() => {
                    if (missionState.missionStatus === 'RUNNING') {
                        console.log('[SAFETY] Dashboard timeout — Broadcasting E-Stop (mission active)');
                        io.emit('emergency-stop');
                    } else {
                        console.log('[SAFETY] Dashboard timeout — no active mission. No E-Stop.');
                    }
                    pendingDisconnects.delete(socket.id);
                }, 10000);
                timeout._created = Date.now();
                pendingDisconnects.set(socket.id, timeout);
            }
        } catch (err) { console.error('disconnect:', err.message); }
    });

    notifications.subscribe(socket);    // FIX #2 — notifications module now exists

    // Send initial state
    socket.emit('rover-data', roverState);
    socket.emit('mission-update', {
        id: missionState.id,
        activeWaypointIndex: missionState.activeWaypointIndex,
        missionStatus: missionState.missionStatus,
        waypoints: missionState.waypoints,
        totalDistance: missionState.totalDistance
    });

    // ── ROVER TELEMETRY ──────────────────────────────────────────────────

    socket.on('esp32-update', async (data) => {
        try {
            if (!data || typeof data !== 'object' ||
                typeof data.lat !== 'number' || typeof data.lng !== 'number') return;

            const lat = roverState.overrideActive ? roverState.lat : data.lat;
            const lng = roverState.overrideActive ? roverState.lng : data.lng;

            roverState = {
                ...roverState, ...data,
                lat, lng,
                status:     data.status    || 'ONLINE',
                signal:     (data.signal != null) ? data.signal : -45,
                lastUpdate: Date.now()
            };

            // Battery history
            batteryHistory.push({ percent: data.battery, voltage: data.batteryVoltage, timestamp: Date.now() });
            if (batteryHistory.length > 500) batteryHistory.shift();

            // Obstacle heatmap + A* dynamic injection
            if (data.obstacleDist && data.obstacleDist < 40 &&
                security.isValidCoord(data.lat, data.lng)) {
                obstacleHeatmap.push({ lat: data.lat, lng: data.lng, distance: data.obstacleDist, timestamp: Date.now() });
                if (obstacleHeatmap.length > 200) obstacleHeatmap.shift();

                if (!global.lastAStarCalc || Date.now() - global.lastAStarCalc > 2000) {
                    const headingRad = (data.heading || 0) * Math.PI / 180;
                    const distM      = (data.obstacleDist || 40) / 100;
                    const cosLat     = Math.cos(data.lat * Math.PI / 180);
                    const obsLat     = data.lat + (distM * Math.cos(headingRad) / 111320);
                    const obsLng     = data.lng + (distM * Math.sin(headingRad) / (111320 * cosLat));

                    if (!global.dynamicObstacles) global.dynamicObstacles = [];

                    const isDuplicate = global.dynamicObstacles.some(o =>
                        calculateDistance(obsLat, obsLng, o.lat, o.lng) < 2.0
                    );

                    if (!isDuplicate) {
                        if (global.dynamicObstacles.length >= 100) global.dynamicObstacles.shift();
                        global.dynamicObstacles.push({ lat: obsLat, lng: obsLng, radius: 2.0, time: Date.now() });

            if (missionState.missionStatus === 'RUNNING' && missionState.waypoints.length > 0) {
                global.lastAStarCalc = Date.now();
                const target = missionState.waypoints[missionState.activeWaypointIndex];
                if (target) {
                    // Run A* in setImmediate to avoid blocking event loop
                    setImmediate(() => {
                        pathfinding.findPath(data.lat, data.lng, target.lat, target.lng, { smoothPath: true })
                            .then(result => {
                                if (result.success && result.path.length > 0) {
                                    io.emit('receive-route', { breadcrumbs: result.path });
                                    io.emit('road-route-visual', { fullRoute: result.path, breadcrumbs: result.path, distanceText: 'A* Recalc', durationText: 'Dynamic' });
                                    console.log(`[A*] ${result.path.length} evasive crumbs dispatched`);
                                }
                            })
                            .catch(err => console.error('[A*] Recalc error:', err.message));
                    });
                }
            }
                    }
                }
            }

            // DB write (throttled 1 Hz)
            if (missionState.id && missionState.missionStatus === 'RUNNING') {
                if (Date.now() - lastDbWriteTime > 1000) {
                    lastDbWriteTime = Date.now();
                    database.recordTelemetry(missionState.id, roverState).catch(e => console.error('DB:', e));
                    database.recordPathPoint(missionState.id, missionState.pathSequence++, roverState).catch(e => console.error('DB:', e));
                }
            }

            // Battery warnings with hysteresis
            if (roverState.battery <= 20 && !batteryWarned20) {
                batteryWarned20 = true;
                notifications.batteryWarning(roverState.battery, false).catch(console.error);
            } else if (roverState.battery > 23) { batteryWarned20 = false; } // FIX-BAT-01: hysteresis 25→23%; prevents permanent suppression on noisy batteries


            if (roverState.battery <= 10 && !batteryWarned10) {
                batteryWarned10 = true;
                notifications.batteryWarning(roverState.battery, true).catch(console.error);
            } else if (roverState.battery > 15) { batteryWarned10 = false; }

            // Geofence check
            if (activeGeofence && security.isValidCoord(roverState.lat, roverState.lng)) {
                const distToCenter = calculateDistance(roverState.lat, roverState.lng,
                    activeGeofence.centerLat, activeGeofence.centerLng);
                if (distToCenter > activeGeofence.radius) {
                    io.emit('geofence-violation', { lat: roverState.lat, lng: roverState.lng, distance: distToCenter });
                    if (Date.now() - lastGeofenceAlert > 30000) {
                        lastGeofenceAlert = Date.now();
                        notifications.geofenceViolation({ lat: roverState.lat, lng: roverState.lng }, activeGeofence.name)
                            .catch(console.error);
                    }
                }
            }

            // FIX #6 — forward seq field so dashboard detects packet loss
            io.volatile.emit('rover-data', roverState);

            // Analytics session update
            if (missionState.id) {
                const sessionUpdate = analytics.updateSession(missionState.id, roverState);
                if (sessionUpdate?.anomalies?.length > 0) io.emit('anomaly-detected', sessionUpdate.anomalies);
            }

        } catch (err) { console.error('esp32-update:', err.message); }
    });

    // ── DASHBOARD / CONTROLLER POSITION ─────────────────────────────────
    socket.on('dashboard-gps', (data) => {
        try {
            if (!data || typeof data.lat !== 'number' || typeof data.lng !== 'number') return;
            if (!security.isValidCoord(data.lat, data.lng)) return;
            io.volatile.emit('dashboard-gps', { lat: data.lat, lng: data.lng, accuracy: data.accuracy ?? null, ts: Date.now() });
        } catch (err) { console.error('dashboard-gps:', err.message); }
    });

    socket.on('set-controller-position', (data) => {
        try {
            if (!data || typeof data.lat !== 'number' || typeof data.lng !== 'number') return;
            if (!security.isValidCoord(data.lat, data.lng)) return;
            io.volatile.emit('controller-position', { lat: data.lat, lng: data.lng, ts: Date.now(), from: socket.id });
        } catch (err) { console.error('set-controller-position:', err.message); }
    });

    // ── POSITION OVERRIDE ───────────────────────────────────────────────

    socket.on('set-rover-position', (data) => {
        try {
            if (!data || !security.isValidCoord(data.lat, data.lng)) {
                socket.emit('error', { message: 'Invalid position' }); return;
            }
            roverState = { ...roverState, lat: data.lat, lng: data.lng,
                heading: data.heading || roverState.heading,
                gpsAccuracy: data.gpsAccuracy || 2, status: 'ONLINE', overrideActive: true };
            io.volatile.emit('rover-data', roverState);
            io.emit('position-updated', { lat: data.lat, lng: data.lng });
        } catch (err) { console.error('set-rover-position:', err.message); }
    });

    socket.on('release-rover-position', () => {
        try { roverState.overrideActive = false; } catch (err) { console.error('release-rover-position:', err.message); }
    });

    // ── MISSION MANAGEMENT ──────────────────────────────────────────────

    socket.on('set-waypoints', (waypoints) => {
        try {
            if (!Array.isArray(waypoints)) { socket.emit('error', { message: 'waypoints array required' }); return; }
            // Only allow waypoint staging when not actively running a mission
            if (missionState.missionStatus === 'RUNNING' || missionState.missionStatus === 'RETURN_HOME') {
                socket.emit('error', { message: 'Cannot set waypoints while mission is active' }); return;
            }
            const capped = waypoints.slice(0, 20).map((wp, i) => ({ lat: wp.lat, lng: wp.lng, id: wp.id || `wp-${i}-${Date.now()}` }));
            for (const wp of capped) {
                if (!security.isValidCoord(wp.lat, wp.lng)) {
                    socket.emit('error', { message: 'Invalid waypoint coordinates' }); return;
                }
            }
            missionState.waypoints = capped;
            missionState.activeWaypointIndex = 0;
            missionState.totalDistance = 0;
            broadcastMissionUpdate();
        } catch (err) { console.error('set-waypoints:', err.message); }
    });

    socket.on('clear-mission', () => {
        try {
            if (missionState.missionStatus === 'RUNNING') {
                socket.emit('error', { message: 'Cannot clear a running mission — use abort-mission' }); return;
            }
            missionState = { ...missionState, missionStatus: 'IDLE', id: null, waypoints: [], activeWaypointIndex: 0, totalDistance: 0, pathSequence: 0, startTime: null };
            obstacleHeatmap = [];
            broadcastMissionUpdate();
        } catch (err) { console.error('clear-mission:', err.message); }
    });

    socket.on('start-mission', async (data) => {
        try {
            if (!data?.waypoints?.length) {
                socket.emit('error', { message: 'waypoints array required' }); return;
            }

            const waypointCount = Math.min(data.waypoints.length, 20);
            const waypoints     = data.waypoints.slice(0, waypointCount).map((wp, i) => ({
                lat: wp.lat, lng: wp.lng,
                id:  `wp-${i}-${Date.now()}`
            }));

            for (const wp of waypoints) {
                if (!security.isValidCoord(wp.lat, wp.lng)) {
                    socket.emit('error', { message: `Invalid waypoint coordinates at index ${waypoints.indexOf(wp)}` });
                    return;
                }
            }

            missionState.id                  = generateMissionId();
            missionState.waypoints           = waypoints;
            missionState.activeWaypointIndex = 0;
            missionState.missionStatus       = 'RUNNING';
            missionState.startTime           = Date.now();
            missionState.totalDistance       = data.totalDistance || 0;
            missionState.pathSequence        = 0;

            await database.createMission(missionState.id, waypoints, {
                startLat: roverState.lat, startLng: roverState.lng,
                totalDistance: missionState.totalDistance, missionType: 'WAYPOINT'
            });
            analytics.startSession(missionState.id, { waypoints, startBattery: roverState.battery });

            // FIX #7 — fire notification on mission start
            notifications.missionStarted(waypointCount, missionState.id).catch(console.error);

            broadcastMissionUpdate();
            if (waypoints[0]) io.emit('mission-target', waypoints[0]);

        } catch (err) { console.error('start-mission:', err); socket.emit('server-error', { message: 'Mission start failed' }); }
    });

    socket.on('abort-mission', async () => {
        try {
            if (missionState.id) {
                await database.logEvent(missionState.id, 'MISSION_ABORTED', { position: { lat: roverState.lat, lng: roverState.lng } });
                analytics.endSession(missionState.id, { waypointCount: missionState.waypoints.length, battery: roverState.battery });
            }
            missionState = { ...missionState, missionStatus: 'IDLE', id: null, waypoints: [], activeWaypointIndex: 0, totalDistance: 0 };
            broadcastMissionUpdate();
            io.emit('mission-abort');
        } catch (err) {
            console.error('abort-mission:', err);
            missionState = { ...missionState, missionStatus: 'IDLE', id: null, waypoints: [], activeWaypointIndex: 0, totalDistance: 0 };
            broadcastMissionUpdate();
            io.emit('mission-abort');
        }
    });

    socket.on('pause-mission', async () => {
        try {
            missionState.missionStatus = 'PAUSED';
            if (missionState.id) await database.logEvent(missionState.id, 'MISSION_PAUSED', {});
            broadcastMissionUpdate(); io.emit('mission-pause');
        } catch (err) { console.error('pause-mission:', err); }
    });

    socket.on('resume-mission', async () => {
        try {
            missionState.missionStatus = 'RUNNING';
            if (missionState.id) await database.logEvent(missionState.id, 'MISSION_RESUMED', {});
            broadcastMissionUpdate();
            const target = missionState.waypoints[missionState.activeWaypointIndex];
            if (target) io.emit('mission-target', target);
        } catch (err) { console.error('resume-mission:', err); }
    });

    socket.on('skip-waypoint', async () => {
        try {
            if (missionState.activeWaypointIndex < missionState.waypoints.length) {
                if (missionState.id) await database.logEvent(missionState.id, 'WAYPOINT_SKIPPED', { index: missionState.activeWaypointIndex });
                missionState.activeWaypointIndex++;
                broadcastMissionUpdate(); io.emit('skip-waypoint');
                const next = missionState.waypoints[missionState.activeWaypointIndex];
                if (next) io.emit('mission-target', next);
            }
        } catch (err) { console.error('skip-waypoint:', err); }
    });

    socket.on('get-mission-replay', async (missionId) => {
        try {
            const data = await analytics.prepareMissionReplay(missionId);
            socket.emit('mission-replay-data', data);
        } catch (err) { console.error('get-mission-replay:', err); socket.emit('error', { message: 'Replay failed' }); }
    });

    // ── EMERGENCY & SAFETY ──────────────────────────────────────────────

    socket.on('emergency-stop', async () => {
        try {
            missionState.missionStatus = 'EMERGENCY_STOPPED';
            roverState.speed           = 0;
            if (missionState.id) await database.logEvent(missionState.id, 'EMERGENCY_STOP', { position: { lat: roverState.lat, lng: roverState.lng } }, 'CRITICAL');
            await notifications.emergencyStop('Manual', { lat: roverState.lat, lng: roverState.lng });
            io.emit('emergency-stop-activated');
            io.emit('emergency-stop');
            io.emit('mission-abort');
            broadcastMissionUpdate();
        } catch (err) {
            console.error('emergency-stop:', err);
            io.emit('emergency-stop-activated');
            io.emit('emergency-stop');
            io.emit('mission-abort');
        }
    });

    // ── MANUAL DRIVE ────────────────────────────────────────────────────

    socket.on('command', (data) => {
        try {
            if (!data || typeof data !== 'object') return;
            socket.volatile.broadcast.emit('command', data);
        } catch (err) { console.error('command:', err.message); }
    });

    // ── VOICE COMMANDS (map into standard command) ──────────────────────
    socket.on('rover-voice-move', (data) => {
        try {
            if (!data || typeof data !== 'object') return;
            // Translate some high-level voice intents into rover command stream.
            // Keep minimal: pass-through with a source tag so firmware can choose to ignore.
            socket.volatile.broadcast.emit('command', { ...data, source: 'voice' });
        } catch (err) { console.error('rover-voice-move:', err.message); }
    });

    socket.on('rover-voice-cmd', (data) => {
        try {
            if (!data || typeof data !== 'object') return;
            socket.volatile.broadcast.emit('command', { type: data.cmd, source: 'voice' });
        } catch (err) { console.error('rover-voice-cmd:', err.message); }
    });

    // ── ROAD ROUTING (socket wrapper around /api/road-route) ────────────
    socket.on('request-road-route', async (data) => {
        try {
            const startLat = (typeof data?.startLat === 'number') ? data.startLat : roverState.lat;
            const startLng = (typeof data?.startLng === 'number') ? data.startLng : roverState.lng;
            const endLat   = data?.endLat;
            const endLng   = data?.endLng;
            if (typeof endLat !== 'number' || typeof endLng !== 'number') {
                socket.emit('road-route-error', { error: 'endLat/endLng required' });
                return;
            }
            const route = await getGoogleRoadRoute(startLat, startLng, endLat, endLng);
            io.emit('road-route-visual', route);
        } catch (err) {
            console.error('request-road-route:', err.message);
            socket.emit('road-route-error', { error: err.message || 'route failed' });
        }
    });

    // ── FAILURE INJECTION (telemetry panel) ─────────────────────────────
    socket.on('inject-failure', (raw) => {
        try {
            // For sim/testing: broadcast to firmware clients if any are listening
            socket.volatile.broadcast.emit('inject-failure', raw);
        } catch (err) { console.error('inject-failure:', err.message); }
    });

    // ── RETURN TO HOME ──────────────────────────────────────────────────

    socket.on('return-to-home', async (homePos) => {
        try {
            const target = homePos || homePosition;
            if (!target || !security.isValidCoord(target.lat, target.lng)) {
                socket.emit('error', { message: 'Invalid or missing home position' }); return;
            }

            const rthPath = await pathfinding.calculateRTHPath(roverState.lat, roverState.lng, target.lat, target.lng);

            if (missionState.id) {
                analytics.endSession(missionState.id, { waypointCount: missionState.waypoints.length, battery: roverState.battery });
                await database.logEvent(missionState.id, 'MISSION_ABORTED_FOR_RTH', { position: { lat: roverState.lat, lng: roverState.lng } });
            }

            missionState.waypoints           = rthPath.path.map((p, i) => ({ lat: p.lat, lng: p.lng, id: `rth-${i}-${Date.now()}` }));
            missionState.activeWaypointIndex = 0;
            missionState.missionStatus       = 'RETURN_HOME';
            missionState.id                  = generateMissionId();

            await database.logEvent(missionState.id, 'RTH_INITIATED', { from: { lat: roverState.lat, lng: roverState.lng }, to: target });
            broadcastMissionUpdate();
            io.emit('mission-target', missionState.waypoints[0]);
            io.emit('rth-path', rthPath);
            notifications.autoRTH('Operator request').catch(console.error);
        } catch (err) { console.error('return-to-home:', err); socket.emit('server-error', { message: 'RTH failed' }); }
    });

    socket.on('set-home', (pos) => {
        try {
            if (!pos || !security.isValidCoord(pos.lat, pos.lng)) {
                socket.emit('error', { message: 'Invalid home position' }); return;
            }
            homePosition = pos;
            console.log('Home set:', pos);
            io.emit('home-position-set', pos);
        } catch (err) { console.error('set-home:', err.message); }
    });

    socket.on('set-geofence', async (gf) => {
        try {
            if (!gf || typeof gf.centerLat !== 'number' || typeof gf.centerLng !== 'number' || typeof gf.radius !== 'number') {
                socket.emit('error', { message: 'centerLat, centerLng, radius required' }); return;
            }
            activeGeofence = gf;
            await database.saveGeofence(gf.name || 'Default', gf.centerLat, gf.centerLng, gf.radius);
            io.emit('geofence-updated', gf);
        } catch (err) { console.error('set-geofence:', err); }
    });

    // ── PATHFINDING ──────────────────────────────────────────────────────

    socket.on('compute-optimal-path', async (data) => {
        try {
            if (!data?.waypoints?.length) { socket.emit('error', { message: 'waypoints array required' }); return; }
            const sLat = data.startLat ?? roverState.lat, sLng = data.startLng ?? roverState.lng;
            const pathResult = [];
            let allExploredHexes = [];
            let combinedRfWarning = null;
            let cLat = sLat, cLng = sLng;
            for (const wp of data.waypoints) {
                const r = await pathfinding.findPath(cLat, cLng, wp.lat, wp.lng, { smoothPath: true });
                pathResult.push(...r.path.slice(1));
                if (r.exploredHexes) allExploredHexes.push(...r.exploredHexes);
                if (r.rfWarning) combinedRfWarning = r.rfWarning;
                cLat = wp.lat; cLng = wp.lng;
            }
            socket.emit('optimal-path-computed', {
                path: pathResult, pathPoints: pathResult.length,
                distance: data.waypoints.reduce((acc, wp, i, arr) => {
                    if (i === 0) return calculateDistance(sLat, sLng, wp.lat, wp.lng);
                    return acc + calculateDistance(arr[i-1].lat, arr[i-1].lng, wp.lat, wp.lng);
                }, 0),
                orderOptimization: pathfinding.optimizeWaypointOrder(sLat, sLng, data.waypoints),
                exploredHexes: allExploredHexes,
                rfWarning: combinedRfWarning
            });
        } catch (err) { console.error('compute-optimal-path:', err); socket.emit('server-error', { message: 'Pathfinding failed' }); }
    });

    socket.on('optimize-waypoint-order', (data) => {
        try {
            if (!data?.waypoints?.length) { socket.emit('error', { message: 'waypoints required' }); return; }
            socket.emit('waypoint-order-optimized', pathfinding.optimizeWaypointOrder(data.startLat ?? roverState.lat, data.startLng ?? roverState.lng, data.waypoints));
        } catch (err) { console.error('optimize-waypoint-order:', err); socket.emit('server-error', { message: 'Optimization failed' }); }
    });

    // ── WEATHER ──────────────────────────────────────────────────────────

    socket.on('get-weather', async (loc) => {
        try {
            const lat = loc?.lat ?? roverState.lat, lng = loc?.lng ?? roverState.lng;
            const [current, sun] = await Promise.all([weather.getCurrentWeather(lat, lng), Promise.resolve(weather.getSunPosition(lat, lng))]);
            socket.emit('weather-data', { current, sun });
            if (!current.missionSafety.safe) notifications.weatherAlert(current, current.missionSafety.recommendation).catch(console.error);
        } catch (err) { console.error('get-weather:', err); }
    });

    socket.on('get-weather-forecast', async (loc) => {
        try {
            const lat = loc?.lat ?? roverState.lat, lng = loc?.lng ?? roverState.lng;
            const [forecast, bestWindow] = await Promise.all([weather.getHourlyForecast(lat, lng), weather.getBestMissionWindow(lat, lng)]);
            socket.emit('weather-forecast', { forecast, bestWindow });
        } catch (err) { console.error('get-weather-forecast:', err); }
    });

    // ── ANALYTICS ────────────────────────────────────────────────────────

    socket.on('get-mission-history', async (params) => {
        try {
            const [missions, totalCount] = await Promise.all([
                database.getMissions(params?.limit || 20, params?.offset || 0),
                database.getMissionCount()
            ]);
            socket.emit('mission-history', { missions, total: totalCount, limit: params?.limit || 20, offset: params?.offset || 0 });
        } catch (err) { console.error('get-mission-history:', err); }
    });

    socket.on('get-mission-details', async (missionId) => {
        try {
            const [mission, events] = await Promise.all([database.getMission(missionId), database.getMissionEvents(missionId)]);
            socket.emit('mission-details', { mission, events });
        } catch (err) { console.error('get-mission-details:', err); }
    });

    socket.on('get-analytics', async () => {
        try {
            const [stats, speed, batt] = await Promise.all([database.getOverallStats(), database.getSpeedStats(), database.getBatteryStats()]);
            socket.emit('analytics-data', { overall: stats, speed, battery: batt });
        } catch (err) { console.error('get-analytics:', err); }
    });

    socket.on('get-live-stats', () => {
        try {
            const sess = missionState.id ? analytics.activeSessions.get(missionState.id) : null;
            if (sess) socket.emit('live-stats', analytics.getSessionLiveStats(sess));
        } catch (err) { console.error('get-live-stats:', err); }
    });

    socket.on('get-eta', (target) => {
        try {
            if (!target || typeof target.lat !== 'number') { socket.emit('error', { message: 'Invalid target' }); return; }
            socket.emit('eta-data', analytics.calculateETA(roverState.lat, roverState.lng, target.lat, target.lng, roverState.speed));
        } catch (err) { console.error('get-eta:', err); }
    });

    socket.on('get-battery-prediction', (dist) => {
        try {
            socket.emit('battery-prediction', analytics.predictBatteryAfterMission(roverState.battery, dist || 0, roverState.speed));
        } catch (err) { console.error('get-battery-prediction:', err); }
    });

    // ── NOTIFICATIONS ────────────────────────────────────────────────────

    socket.on('configure-notifications', async (cfg) => {
        try {
            if (!cfg || typeof cfg !== 'object') { socket.emit('error', { message: 'Invalid config' }); return; }
            if (cfg.telegram) notifications.configureTelegram(cfg.telegram.botToken, cfg.telegram.chatId);
            if (cfg.discord)  notifications.configureDiscord(cfg.discord.webhookUrl);
            socket.emit('notifications-configured', { telegram: notifications.telegram.enabled, discord: notifications.discord.enabled });
        } catch (err) { console.error('configure-notifications:', err); socket.emit('server-error', { message: 'Configure failed' }); }
    });

    socket.on('test-notifications', async () => {
        try {
            socket.emit('notification-test-results', await notifications.testNotifications());
        } catch (err) { console.error('test-notifications:', err); socket.emit('notification-test-results', { error: 'Test failed' }); }
    });

    socket.on('get-notification-history', () => {
        try { socket.emit('notification-history', notifications.getHistory()); } catch (err) { console.error('notification-history:', err); }
    });

    // ── BREADCRUMB / ESP32 EVENTS ────────────────────────────────────────

    socket.on('breadcrumb-ack', (data) => {
        try {
            if (!data || typeof data !== 'object') return;
            console.log(`Rover ACK: ${data.loaded ?? '?'} crumbs loaded`);
            io.emit('breadcrumb-status', { status: 'loaded', count: data.loaded ?? 0 });
        } catch (err) { console.error('breadcrumb-ack:', err.message); }
    });

    socket.on('auto-rth', (data) => {
        try {
            if (!data || typeof data !== 'object') return;
            console.log(`AUTO-RTH: ${data.reason ?? 'unknown'}`);
            missionState.missionStatus = 'RETURN_HOME';
            broadcastMissionUpdate(); io.emit('auto-rth-alert', data);
        } catch (err) { console.error('auto-rth:', err.message); }
    });

    socket.on('breadcrumb-progress', (data) => {
        try {
            if (!data || typeof data !== 'object') return;
            io.emit('breadcrumb-progress', data);
        } catch (err) { console.error('breadcrumb-progress:', err.message); }
    });

    socket.on('waypoint-reached', async (data) => {
        try {
            if (missionState.missionStatus === 'RUNNING' && data && typeof data.index === 'number') {
                const next = data.index + 1;
                if (next <= missionState.waypoints.length) missionState.activeWaypointIndex = next;
                if (missionState.id) {
                    await database.logEvent(missionState.id, 'WAYPOINT_REACHED', { index: data.index, position: { lat: roverState.lat, lng: roverState.lng } });
                    const sess = analytics.activeSessions.get(missionState.id);
                    if (sess) sess.waypointsReached++;
                }
                notifications.waypointReached(data.index, missionState.waypoints.length, { lat: roverState.lat, lng: roverState.lng }).catch(console.error);
            }
            socket.broadcast.emit('waypoint-reached', data);
            broadcastMissionUpdate();
        } catch (err) { console.error('waypoint-reached:', err); }
    });

    socket.on('mission-update', async (data) => {
        try {
            if (!data) return;
            if (data.status === 'COMPLETED') {
                missionState.missionStatus = 'COMPLETED';
                if (missionState.id) {
                    const stats = analytics.endSession(missionState.id, { waypointCount: missionState.waypoints.length, battery: roverState.battery });
                    if (stats) await database.completeMission(missionState.id, {
                        totalDistance: stats.totalDistance, totalDuration: stats.totalDuration,
                        waypointsReached: stats.waypointsReached, averageSpeed: stats.averageSpeed,
                        maxSpeed: stats.maxSpeed, batteryEnd: stats.batteryEnd, efficiencyScore: stats.score?.score || 0
                    });
                    await database.logEvent(missionState.id, 'MISSION_COMPLETED', { finalBattery: roverState.battery }, 'SUCCESS');
                }
                broadcastMissionUpdate();
            }
            io.emit('mission-update', { ...data, id: missionState.id, missionStatus: data.status || missionState.missionStatus });
        } catch (err) { console.error('mission-update:', err); }
    });

    // ── SIM DEMO ─────────────────────────────────────────────────────────

    socket.on('sim-obstacles',      (obs)  => { try { if (Array.isArray(obs)) io.emit('demo-obstacles', obs); } catch (e) { console.error('sim-obstacles:', e.message); } });
    socket.on('sim-planned-path',   (data) => { try { if (data?.path) io.emit('planned-path', data); } catch (e) { console.error('sim-planned-path:', e.message); } });
    socket.on('sim-waypoint-reached',(data)=> { try { io.emit('waypoint-reached', data); } catch (e) { console.error('sim-waypoint-reached:', e.message); } });
    socket.on('sim-mission-complete',(data)=> { try { io.emit('mission-complete', data); } catch (e) { console.error('sim-mission-complete:', e.message); } });
});

// ═══════════════════════════════════════════════════════════════════════════
// REST API
// ═══════════════════════════════════════════════════════════════════════════

app.get('/api/health', (req, res) => {
    try {
        res.json({
            status:        'OK',
            version:       '2.1.0',
            uptime:        process.uptime(),
            roverStatus:   roverState.status,
            missionStatus: missionState.missionStatus,
            security:      security.getStats(),   // FIX #4
            timestamp:     new Date().toISOString()
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/state',    (req, res) => { try { res.json({ rover: roverState, mission: missionState, home: homePosition, geofence: activeGeofence }); } catch (e) { res.status(500).json({ error: e.message }); } });
app.get('/api/telemetry',(req, res) => { try { res.json(roverState); } catch (e) { res.status(500).json({ error: e.message }); } });

app.get('/api/obstacles/heatmap', async (req, res) => {
    try {
        const lat = parseFloat(req.query.lat) || roverState.lat;
        const lng = parseFloat(req.query.lng) || roverState.lng;
        const radius = parseFloat(req.query.radius) || 500;
        
        const dbObs = await database.getObstaclesInArea(lat, lng, radius);
        const all = [
            ...dbObs.map(o => ({ lat: o.lat, lng: o.lng, confidence: o.confidence, source: 'database' })),
            ...(obstacleHeatmap || []).map(o => ({ ...o, source: 'live' }))
        ];

        // 🛡️ ELITE OVERHAUL: O(N) Grid Snapping for Clustering
        const clusterMap = new Map();
        const GRID_SIZE = 0.00005; // Approx 5 meters

        for (const obs of all) {
            const gridX = Math.round(obs.lat / GRID_SIZE);
            const gridY = Math.round(obs.lng / GRID_SIZE);
            const key = `${gridX},${gridY}`;
            
            if (!clusterMap.has(key)) {
                clusterMap.set(key, { lat: obs.lat, lng: obs.lng, count: 1, intensity: 0.33 });
            } else {
                const c = clusterMap.get(key);
                c.count++;
                c.intensity = Math.min(c.count / 3, 1.0);
            }
        }

        res.json({ 
            obstacles: all, 
            clusters: Array.from(clusterMap.values()), 
            total: all.length, radius, center: { lat, lng } 
        });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// 🛡️ Phase 8 Virtual Sensors: Heatmap Endpoints
app.get('/api/heatmaps/rf', (req, res) => {
    try {
        const aggr = {};
        for (const [id, session] of analytics.activeSessions.entries()) {
            if (!session.heatmaps || !session.heatmaps.rf) continue;
            for (const [coord, values] of Object.entries(session.heatmaps.rf)) {
                if (!aggr[coord]) aggr[coord] = [];
                aggr[coord].push(...values);
            }
        }
        
        const result = Object.entries(aggr).map(([coord, values]) => {
            const [lat, lng] = coord.split(',').map(Number);
            const sum = values.reduce((a, b) => a + b, 0);
            return { lat, lng, avgSignal: sum / values.length, samples: values.length };
        });
        
        res.json({ data: result });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/heatmaps/friction', (req, res) => {
    try {
        const aggr = {};
        for (const [id, session] of analytics.activeSessions.entries()) {
            if (!session.heatmaps || !session.heatmaps.friction) continue;
            for (const [coord, values] of Object.entries(session.heatmaps.friction)) {
                if (!aggr[coord]) aggr[coord] = [];
                aggr[coord].push(...values);
            }
        }
        
        const result = Object.entries(aggr).map(([coord, values]) => {
            const [lat, lng] = coord.split(',').map(Number);
            const sum = values.reduce((a, b) => a + b, 0);
            return { lat, lng, avgDrainRate: sum / values.length, samples: values.length };
        });
        
        res.json({ data: result });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/mission', (req, res) => {
    try {
        res.json({ ...missionState, eta: missionState.missionStatus === 'RUNNING' ? analytics.calculateMissionETA(roverState, missionState.waypoints, missionState.activeWaypointIndex, roverState.speed) : null });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/analytics', async (req, res) => {
    try { res.json(await database.getOverallStats()); } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/missions', async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 20, offset = parseInt(req.query.offset) || 0;
        const [missions, total] = await Promise.all([database.getMissions(limit, offset), database.getMissionCount()]);
        res.json({ missions, total, limit, offset });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/missions/:id', async (req, res) => {
    try {
        const [mission, events] = await Promise.all([database.getMission(req.params.id), database.getMissionEvents(req.params.id)]);
        if (!mission) return res.status(404).json({ error: 'Not found' });
        res.json({ mission, events });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/missions/:id/replay', async (req, res) => {
    try {
        const d = await analytics.prepareMissionReplay(req.params.id);
        if (!d) return res.status(404).json({ error: 'Mission not found' });
        res.json(d);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/weather', async (req, res) => {
    try {
        const lat = isNaN(parseFloat(req.query.lat)) ? roverState.lat : parseFloat(req.query.lat);
        const lng = isNaN(parseFloat(req.query.lng)) ? roverState.lng : parseFloat(req.query.lng);
        const [current, sun] = await Promise.all([weather.getCurrentWeather(lat, lng), Promise.resolve(weather.getSunPosition(lat, lng))]);
        res.json({ current, sun });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/weather/forecast', async (req, res) => {
    try {
        const lat   = isNaN(parseFloat(req.query.lat)) ? roverState.lat : parseFloat(req.query.lat);
        const lng   = isNaN(parseFloat(req.query.lng)) ? roverState.lng : parseFloat(req.query.lng);
        const hours = parseInt(req.query.hours) || 12;
        res.json(await weather.getHourlyForecast(lat, lng, hours));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// FIX #5 — OSRM fallback built into this endpoint
app.post('/api/road-route', async (req, res) => {
    try {
        const { startLat, startLng, endLat, endLng } = req.body || {};
        if (endLat == null || endLng == null || typeof endLat !== 'number' || typeof endLng !== 'number')
            return res.status(400).json({ error: 'endLat and endLng required as numbers' });
        res.json(await getGoogleRoadRoute(startLat ?? roverState.lat, startLng ?? roverState.lng, endLat, endLng));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/pathfinding', async (req, res) => {
    try {
        const { startLat, startLng, endLat, endLng, options } = req.body;
        if (endLat == null || endLng == null) return res.status(400).json({ error: 'endLat/endLng required' });
        res.json(await pathfinding.findPath(startLat ?? roverState.lat, startLng ?? roverState.lng, endLat, endLng, options));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/optimize-waypoints', (req, res) => {
    try {
        if (!Array.isArray(req.body?.waypoints)) return res.status(400).json({ error: 'waypoints array required' });
        const { startLat, startLng, waypoints } = req.body;
        res.json(pathfinding.optimizeWaypointOrder(startLat ?? roverState.lat, startLng ?? roverState.lng, waypoints));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/eta', (req, res) => {
    try {
        const tLat = parseFloat(req.query.targetLat), tLng = parseFloat(req.query.targetLng);
        if (isNaN(tLat) || isNaN(tLng)) return res.status(400).json({ error: 'targetLat/targetLng required' });
        res.json(analytics.calculateETA(roverState.lat, roverState.lng, tLat, tLng, roverState.speed));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/notifications', (req, res) => {
    try { res.json(notifications.getHistory(parseInt(req.query.limit) || 50)); } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/export/mission/:id', async (req, res) => {
    try {
        const [mission, telemetry, pathData, events] = await Promise.all([
            database.getMission(req.params.id), database.getMissionTelemetry(req.params.id),
            database.getMissionPath(req.params.id), database.getMissionEvents(req.params.id)
        ]);
        res.setHeader('Content-Disposition', `attachment; filename=mission_${req.params.id}.json`);
        res.json({ mission, telemetry, path: pathData, events, exportedAt: new Date().toISOString() });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// FIX-ROUTE-01: second GET /api/obstacles/heatmap was removed — it shadowed the
// O(N) grid-snap implementation above (line 894) with an O(N²) brute-force version.
// The first registration matches in Express; the duplicate was dead and misleading.


app.get('/api/battery/analytics', async (req, res) => {
    try {
        const dbStats = await database.getBatteryStats();
        const live    = { currentPercent: roverState.battery, currentVoltage: roverState.batteryVoltage, estimatedMinutes: roverState.batteryMinutes, history: batteryHistory.slice(-100), drainRatePerMinute: null };
        if (batteryHistory.length >= 2) {
            const oldest = batteryHistory[0], newest = batteryHistory[batteryHistory.length-1];
            const tMin = (newest.timestamp - oldest.timestamp) / 60000;
            if (tMin > 0) live.drainRatePerMinute = (oldest.percent - newest.percent) / tMin;
        }
        const optMinutes = live.drainRatePerMinute > 0 ? Math.max(0, (roverState.battery - 20) / live.drainRatePerMinute) : null;
        res.json({ live, historical: dbStats, optimalMissionMinutes: optMinutes, recommendation: optMinutes != null ? (optMinutes > 30 ? 'EXCELLENT' : optMinutes > 15 ? 'GOOD' : optMinutes > 5 ? 'LOW' : 'CRITICAL') : 'CALCULATING' });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// PDF Export — FIX #3: path uses process.cwd() not hardcoded Windows path
app.post('/api/export/mission', express.json({ limit: '50mb' }), async (req, res) => {
    try {
        const missionData = req.body;
        if (!missionData?.missionId) return res.status(400).json({ error: 'Missing missionId' });

        const pdfBuffer = await generateMissionPDF(missionData);

        // FIX-PDF-01: was fs.writeFile (fire-and-forget). Now awaited so the file
        // is guaranteed written before any subsequent response or process exit.
        const missionsDir = path.resolve(process.cwd(), 'missions');
        if (!fs.existsSync(missionsDir)) fs.mkdirSync(missionsDir, { recursive: true });
        const pdfPath = path.join(missionsDir, `mission_${missionData.missionId}.pdf`);
        try {

            await fs.promises.writeFile(pdfPath, pdfBuffer);
            console.log(`PDF saved: ${pdfPath}`);
        } catch (err) {
            console.error('PDF save error:', err);
        }

        res.setHeader('Content-Type', 'application/pdf');

        res.setHeader('Content-Disposition', `attachment; filename=TRAXIS_AAR_${missionData.missionId}.pdf`);
        res.send(pdfBuffer);
    } catch (err) {
        console.error('PDF generation error:', err);
        if (err.message.includes('not available')) return res.status(503).json({ error: 'PDF generator module not installed' });
        res.status(500).json({ error: 'PDF generation failed' });
    }
});

// 404 handler
app.use((req, res) => res.status(404).json({ error: 'Not found', path: req.path }));

// Global error handler (Express 5)
app.use((err, req, res, next) => {
    console.error('Unhandled route error:', err.message);
    res.status(err.status || 500).json({ error: 'Internal server error' });
});

// ═══════════════════════════════════════════════════════════════════════════
// SERVER START
// ═══════════════════════════════════════════════════════════════════════════

const PORT = process.env.PORT || 3001;

async function startServer() {
    try {
        await database.init();       console.log('Database ready');
        await analytics.init();      console.log('Analytics ready');

        // 1-minute maintenance interval
        setInterval(() => {
            security.cleanupSessions();
            database.updateHourlyAnalytics().catch(e => console.error('Analytics background:', e.message));

            // Prune expired dynamic obstacles
            if (global.dynamicObstacles) {
                const before = global.dynamicObstacles.length;
                global.dynamicObstacles = global.dynamicObstacles.filter(o => Date.now() - o.time < 120000);
                if (before !== global.dynamicObstacles.length)
                    console.log(`[A*] Pruned ${before - global.dynamicObstacles.length} expired obstacles`);
            }

            analytics.cleanupStaleSessions();
            weather.cleanExpiredCache();
            pathfinding.cleanExpiredCache();
        }, 60000);

        // 6-hour DB maintenance
        setInterval(() => {
            database.cleanOldData(30).catch(e => console.error('DB cleanup:', e.message));
        }, 6 * 60 * 60_000);

        server.listen(PORT, () => {
            console.log('');
            console.log('╔════════════════════════════════════════════════════════════════════╗');
            console.log('║   TRAXIS ELITE MISSION CONTROL SERVER v2.1                         ║');
            console.log('╠════════════════════════════════════════════════════════════════════╣');
            console.log(`║   http://localhost:${PORT}                                              ║`);
            console.log('║   Socket.IO: Ready  |  SQLite: Active                              ║');
            console.log('║   Routing: Google + OSRM fallback  |  A*: Active                   ║');
            console.log('║   Notifications: Telegram + Discord  |  Weather: Active            ║');
            console.log('║   Security: Rate limiting + session management                     ║');
            console.log('╚════════════════════════════════════════════════════════════════════╝');
            console.log('');
        });
    } catch (err) {
        console.error('Server failed to start:', err);
        process.exit(1);
    }
}

// Graceful shutdown
const gracefulShutdown = async (signal) => {
    console.log(`\n${signal} — shutting down...`);
    const force = setTimeout(() => { console.error('Force exit after 5s'); process.exit(1); }, 5000);
    force.unref();
    try {
        await new Promise(r => io.close(r));
        await new Promise(r => server.close(r));
        await database.close();
    } catch (e) { console.error('Shutdown error:', e.message); }
    process.exit(0);
};

process.on('SIGINT',  () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('uncaughtException',  err => { console.error('Uncaught exception (survived):', err.message, err.stack); });
process.on('unhandledRejection', reason => { console.error('Unhandled rejection (survived):', reason); });

startServer();
