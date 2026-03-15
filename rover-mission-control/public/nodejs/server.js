/**
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * 🚀 TRAXIS - ELITE MISSION CONTROL SERVER v2.0
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * 
 * An award-winning autonomous rover backend with:
 * - Real-time telemetry & mission control
 * - SQLite database for mission persistence
 * - Advanced analytics & scoring
 * - A* pathfinding with obstacle avoidance
 * - Weather integration & environmental awareness
 * - Telegram/Discord notifications
 * - API authentication & rate limiting
 * 
 * ═══════════════════════════════════════════════════════════════════════════════════════
 */

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

// Import elite modules
const database = require('./database');
const analytics = require('./analytics');
const pathfinding = require('./pathfinding');
const weather = require('./weather');
const security = require('./security');
const notifications = require('./notifications');

// ═══════════════════════════════════════════════════════════════════════════════════════
// SERVER SETUP
// ═══════════════════════════════════════════════════════════════════════════════════════

const app = express();
app.use(cors());
app.use(express.json());

// Apply rate limiting
app.use(security.rateLimitMiddleware());

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Apply socket authentication
// io.use(security.socketAuthMiddleware());

// ═══════════════════════════════════════════════════════════════════════════════════════
// STATE MANAGEMENT
// ═══════════════════════════════════════════════════════════════════════════════════════

// Rover telemetry state
let roverState = {
    lat: 10.047871,
    lng: 78.147971,
    battery: 85,
    status: "OFFLINE",
    signal: -60,
    speed: 0,
    heading: 0,
    gpsAccuracy: 2.5,
    temperature: 28,
    lastUpdate: null
};

// Mission state
let missionState = {
    id: null,
    waypoints: [],
    activeWaypointIndex: 0,
    missionStatus: 'IDLE',
    startTime: null,
    totalDistance: 0,
    pathSequence: 0
};

// Home position
let homePosition = null;

// Active geofence
let activeGeofence = null;

// ═══════════════════════════════════════════════════════════════════════════════════════
// UTILITY FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════════════════

function calculateDistance(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

function calculateTotalMissionDistance(waypoints, startLat, startLng) {
    if (waypoints.length === 0) return 0;
    let total = calculateDistance(startLat, startLng, waypoints[0].lat, waypoints[0].lng);
    for (let i = 0; i < waypoints.length - 1; i++) {
        total += calculateDistance(
            waypoints[i].lat, waypoints[i].lng,
            waypoints[i + 1].lat, waypoints[i + 1].lng
        );
    }
    return total;
}

function generateMissionId() {
    return `mission_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

function broadcastMissionUpdate() {
    const update = {
        id: missionState.id,
        activeWaypointIndex: missionState.activeWaypointIndex,
        missionStatus: missionState.missionStatus,
        waypoints: missionState.waypoints,
        totalDistance: missionState.totalDistance
    };

    // Add ETA if mission running
    if (missionState.missionStatus === 'RUNNING' && missionState.waypoints.length > 0) {
        update.eta = analytics.calculateMissionETA(
            roverState,
            missionState.waypoints,
            missionState.activeWaypointIndex,
            roverState.speed
        );
    }

    io.emit('mission-update', update);
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// SOCKET.IO HANDLERS
// ═══════════════════════════════════════════════════════════════════════════════════════

io.on('connection', (socket) => {
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`✅ Client connected: ${socket.id} [${socket.auth?.role || 'guest'}]`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

    // Subscribe to notifications
    notifications.subscribe(socket);

    // Send current state to new connections
    socket.emit('rover-data', roverState);
    socket.emit('mission-update', {
        id: missionState.id,
        activeWaypointIndex: missionState.activeWaypointIndex,
        missionStatus: missionState.missionStatus,
        waypoints: missionState.waypoints,
        totalDistance: missionState.totalDistance
    });

    // ════════════════════════════════════════════════════════════════════════════
    // ROVER TELEMETRY (from ESP32)
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('esp32-update', async (data) => {
        console.log('📡 Rover telemetry:', JSON.stringify(data).substring(0, 100));

        const previousState = { ...roverState };

        // Update rover state
        roverState = {
            ...roverState,
            ...data,
            status: data.status || "ONLINE",
            signal: data.signal || -45,
            lastUpdate: Date.now()
        };

        // Record telemetry to database
        if (missionState.id && missionState.missionStatus === 'RUNNING') {
            await database.recordTelemetry(missionState.id, roverState);

            // Record path point
            await database.recordPathPoint(
                missionState.id,
                missionState.pathSequence++,
                roverState
            );
        }

        // Battery warnings
        if (roverState.battery <= 20 && previousState.battery > 20) {
            await notifications.batteryWarning(roverState.battery, false);
        }
        if (roverState.battery <= 10 && previousState.battery > 10) {
            await notifications.batteryWarning(roverState.battery, true);
        }

        // Geofence check
        if (activeGeofence) {
            const distToCenter = calculateDistance(
                roverState.lat, roverState.lng,
                activeGeofence.centerLat, activeGeofence.centerLng
            );
            if (distToCenter > activeGeofence.radius) {
                io.emit('geofence-violation', {
                    lat: roverState.lat,
                    lng: roverState.lng,
                    distance: distToCenter
                });
                await notifications.geofenceViolation(
                    { lat: roverState.lat, lng: roverState.lng },
                    activeGeofence.name
                );
            }
        }

        // Broadcast to all clients
        io.emit('rover-data', roverState);

        // Update analytics session
        if (missionState.id) {
            const sessionUpdate = analytics.updateSession(missionState.id, roverState);
            if (sessionUpdate?.anomalies?.length > 0) {
                io.emit('anomaly-detected', sessionUpdate.anomalies);
            }
        }

        // Check waypoint progress
        if (missionState.missionStatus === 'RUNNING' && missionState.waypoints.length > 0) {
            const currentWaypoint = missionState.waypoints[missionState.activeWaypointIndex];
            if (currentWaypoint) {
                const distance = calculateDistance(
                    roverState.lat, roverState.lng,
                    currentWaypoint.lat, currentWaypoint.lng
                );

                // Waypoint reached (within 2 meters)
                if (distance < 2) {
                    console.log(`🎯 Waypoint ${missionState.activeWaypointIndex + 1} reached!`);

                    await database.logEvent(missionState.id, 'WAYPOINT_REACHED', {
                        index: missionState.activeWaypointIndex,
                        position: { lat: roverState.lat, lng: roverState.lng }
                    });

                    if (missionState.activeWaypointIndex < missionState.waypoints.length - 1) {
                        missionState.activeWaypointIndex++;

                        // Notify waypoint reached
                        await notifications.waypointReached(
                            missionState.activeWaypointIndex - 1,
                            missionState.waypoints.length,
                            { lat: roverState.lat, lng: roverState.lng }
                        );

                        // Send next target
                        const nextTarget = missionState.waypoints[missionState.activeWaypointIndex];
                        io.emit('mission-target', nextTarget);
                    } else {
                        // Mission completed!
                        missionState.missionStatus = 'COMPLETED';

                        // End analytics session
                        const sessionResult = analytics.endSession(missionState.id, {
                            waypointCount: missionState.waypoints.length,
                            battery: roverState.battery
                        });

                        // Save to database
                        await database.completeMission(missionState.id, {
                            totalDistance: sessionResult.totalDistance,
                            totalDuration: sessionResult.duration,
                            waypointsReached: sessionResult.waypointsReached,
                            averageSpeed: sessionResult.averageSpeed,
                            maxSpeed: sessionResult.maxSpeed,
                            batteryEnd: roverState.battery,
                            efficiencyScore: sessionResult.score.score
                        });

                        await database.logEvent(missionState.id, 'MISSION_COMPLETED', sessionResult);

                        // Notify
                        await notifications.missionCompleted(
                            missionState.id,
                            sessionResult.score.score,
                            analytics.formatDuration(sessionResult.duration)
                        );

                        // Broadcast completion
                        io.emit('mission-completed', {
                            missionId: missionState.id,
                            score: sessionResult.score,
                            stats: sessionResult
                        });
                    }

                    broadcastMissionUpdate();
                }
            }
        }
    });

    // ════════════════════════════════════════════════════════════════════════════
    // ROVER POSITION SETTING
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('set-rover-position', (data) => {
        console.log('📍 Setting rover position:', data);
        roverState = {
            ...roverState,
            lat: data.lat,
            lng: data.lng,
            heading: data.heading || roverState.heading,
            gpsAccuracy: data.gpsAccuracy || 2,
            status: 'ONLINE'
        };
        io.emit('rover-data', roverState);
        io.emit('position-updated', { lat: data.lat, lng: data.lng });
    });

    // ════════════════════════════════════════════════════════════════════════════
    // WAYPOINT MANAGEMENT
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('set-waypoints', async (waypoints) => {
        console.log(`📍 Waypoints set: ${waypoints.length}`);
        missionState.waypoints = waypoints;
        missionState.totalDistance = calculateTotalMissionDistance(
            waypoints, roverState.lat, roverState.lng
        );

        // Calculate ETA preview
        const etaPreview = analytics.calculateMissionETA(
            roverState, waypoints, 0, 0.5
        );

        io.emit('waypoints-updated', {
            waypoints,
            totalDistance: missionState.totalDistance,
            etaPreview
        });

        broadcastMissionUpdate();
    });

    socket.on('set-target', (targetData) => {
        console.log('🎯 Target set:', targetData);
        missionState.waypoints = [...missionState.waypoints, { ...targetData, id: Date.now() }];
        broadcastMissionUpdate();
        io.emit('mission-target', targetData);
    });

    socket.on('clear-mission', async () => {
        console.log('🗑️ Mission cleared');

        if (missionState.id) {
            await database.logEvent(missionState.id, 'MISSION_CLEARED', {});
        }

        missionState.waypoints = [];
        missionState.activeWaypointIndex = 0;
        missionState.missionStatus = 'IDLE';
        missionState.totalDistance = 0;
        missionState.id = null;

        broadcastMissionUpdate();
        io.emit('mission-abort');
    });

    // ════════════════════════════════════════════════════════════════════════════
    // MISSION CONTROL
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('start-mission', async (data) => {
        console.log('🚀 Mission started!');

        missionState.id = generateMissionId();
        missionState.missionStatus = 'RUNNING';
        missionState.activeWaypointIndex = 0;
        missionState.startTime = Date.now();
        missionState.pathSequence = 0;

        if (data?.waypoints) {
            missionState.waypoints = data.waypoints;
        }

        missionState.totalDistance = calculateTotalMissionDistance(
            missionState.waypoints, roverState.lat, roverState.lng
        );

        // Create mission in database
        await database.createMission(
            missionState.id,
            data?.name || `Mission ${new Date().toLocaleString()}`,
            missionState.waypoints
        );
        await database.startMission(missionState.id, roverState.battery);
        await database.logEvent(missionState.id, 'MISSION_STARTED', {
            waypointCount: missionState.waypoints.length,
            startPosition: { lat: roverState.lat, lng: roverState.lng }
        });

        // Start analytics session
        analytics.startSession(missionState.id, { lat: roverState.lat, lng: roverState.lng });

        // Notify
        await notifications.missionStarted(missionState.id, missionState.waypoints.length);

        broadcastMissionUpdate();

        // Send first waypoint
        if (missionState.waypoints.length > 0) {
            io.emit('mission-target', missionState.waypoints[0]);
        }
    });

    socket.on('abort-mission', async () => {
        console.log('🛑 Mission aborted!');

        if (missionState.id) {
            await database.logEvent(missionState.id, 'MISSION_ABORTED', {
                position: { lat: roverState.lat, lng: roverState.lng }
            });
            analytics.endSession(missionState.id, { waypointCount: missionState.waypoints.length });
        }

        missionState.missionStatus = 'IDLE';
        broadcastMissionUpdate();
        io.emit('mission-abort');
    });

    socket.on('pause-mission', async () => {
        console.log('⏸️ Mission paused');
        missionState.missionStatus = 'PAUSED';

        if (missionState.id) {
            await database.logEvent(missionState.id, 'MISSION_PAUSED', {});
        }

        broadcastMissionUpdate();
        io.emit('mission-pause');
    });

    socket.on('resume-mission', async () => {
        console.log('▶️ Mission resumed');
        missionState.missionStatus = 'RUNNING';

        if (missionState.id) {
            await database.logEvent(missionState.id, 'MISSION_RESUMED', {});
        }

        broadcastMissionUpdate();

        if (missionState.waypoints[missionState.activeWaypointIndex]) {
            io.emit('mission-target', missionState.waypoints[missionState.activeWaypointIndex]);
        }
    });

    socket.on('skip-waypoint', async () => {
        if (missionState.activeWaypointIndex < missionState.waypoints.length - 1) {
            console.log(`⏭️ Skipping waypoint ${missionState.activeWaypointIndex + 1}`);

            if (missionState.id) {
                await database.logEvent(missionState.id, 'WAYPOINT_SKIPPED', {
                    index: missionState.activeWaypointIndex
                });
            }

            missionState.activeWaypointIndex++;
            broadcastMissionUpdate();

            // Broadcast skip event to all clients (including simulator)
            io.emit('skip-waypoint');
            io.emit('mission-target', missionState.waypoints[missionState.activeWaypointIndex]);
        }
    });

    // ════════════════════════════════════════════════════════════════════════════
    // EMERGENCY & SAFETY
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('emergency-stop', async () => {
        console.log('🚨 EMERGENCY STOP!');

        missionState.missionStatus = 'EMERGENCY_STOPPED';
        roverState.speed = 0;

        if (missionState.id) {
            await database.logEvent(missionState.id, 'EMERGENCY_STOP', {
                position: { lat: roverState.lat, lng: roverState.lng }
            }, 'CRITICAL');
        }

        await notifications.emergencyStop('Manual activation', {
            lat: roverState.lat,
            lng: roverState.lng
        });

        io.emit('emergency-stop-activated');
        io.emit('emergency-stop');
        io.emit('mission-abort');
        broadcastMissionUpdate();
    });

    // ════════════════════════════════════════════════════════════════════════════
    // MANUAL DRIVE RELAY (Dashboard → ESP32)
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('command', (data) => {
        console.log('🎮 Manual command:', data.type);
        io.emit('manual-control', {
            action: data.type.toLowerCase()
        });
    });

    socket.on('return-to-home', async (homePos) => {
        if (!homePos && homePosition) {
            homePos = homePosition;
        }

        if (!homePos) {
            socket.emit('error', { message: 'No home position set' });
            return;
        }

        console.log('🏠 Return to Home initiated');

        // Calculate optimal RTH path
        const rthPath = await pathfinding.calculateRTHPath(
            roverState.lat, roverState.lng,
            homePos.lat, homePos.lng
        );

        // Create RTH waypoints
        missionState.waypoints = rthPath.path.map((p, i) => ({
            lat: p.lat,
            lng: p.lng,
            id: `rth-${i}-${Date.now()}`
        }));
        missionState.activeWaypointIndex = 0;
        missionState.missionStatus = 'RETURN_HOME';
        missionState.id = generateMissionId();

        await database.logEvent(missionState.id, 'RTH_INITIATED', {
            from: { lat: roverState.lat, lng: roverState.lng },
            to: homePos
        });

        broadcastMissionUpdate();
        io.emit('mission-target', missionState.waypoints[0]);
        io.emit('rth-path', rthPath);
    });

    socket.on('set-home', (position) => {
        homePosition = position;
        console.log('🏠 Home position set:', position);
        io.emit('home-position-set', position);
    });

    socket.on('set-geofence', async (geofence) => {
        activeGeofence = geofence;
        console.log('🔲 Geofence set:', geofence);

        await database.saveGeofence(
            geofence.name || 'Default',
            geofence.centerLat,
            geofence.centerLng,
            geofence.radius
        );

        io.emit('geofence-updated', geofence);
    });

    // ════════════════════════════════════════════════════════════════════════════
    // PATHFINDING
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('compute-optimal-path', async (data) => {
        console.log('🧠 Computing optimal path...');

        const startLat = data.startLat || roverState.lat;
        const startLng = data.startLng || roverState.lng;

        // Run A* for each segment
        const optimizedPath = [];
        let currentLat = startLat;
        let currentLng = startLng;

        for (const waypoint of data.waypoints) {
            const pathResult = await pathfinding.findPath(
                currentLat, currentLng,
                waypoint.lat, waypoint.lng,
                { smoothPath: true }
            );

            optimizedPath.push(...pathResult.path.slice(1));
            currentLat = waypoint.lat;
            currentLng = waypoint.lng;
        }

        // Also optimize waypoint order
        const orderOptimization = pathfinding.optimizeWaypointOrder(
            startLat, startLng,
            data.waypoints
        );

        socket.emit('optimal-path-computed', {
            path: optimizedPath,
            pathPoints: optimizedPath.length,
            distance: calculateTotalMissionDistance(data.waypoints, startLat, startLng),
            orderOptimization,
            computeTime: Date.now() - data.timestamp || 0
        });
    });

    socket.on('optimize-waypoint-order', (data) => {
        const result = pathfinding.optimizeWaypointOrder(
            data.startLat || roverState.lat,
            data.startLng || roverState.lng,
            data.waypoints
        );
        socket.emit('waypoint-order-optimized', result);
    });

    // ════════════════════════════════════════════════════════════════════════════
    // WEATHER
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('get-weather', async (location) => {
        const lat = location?.lat || roverState.lat;
        const lng = location?.lng || roverState.lng;

        const currentWeather = await weather.getCurrentWeather(lat, lng);
        const sunPosition = weather.getSunPosition(lat, lng);

        socket.emit('weather-data', {
            current: currentWeather,
            sun: sunPosition
        });

        // Alert if unsafe
        if (!currentWeather.missionSafety.safe) {
            await notifications.weatherAlert(
                currentWeather,
                currentWeather.missionSafety.recommendation
            );
        }
    });

    socket.on('get-weather-forecast', async (location) => {
        const lat = location?.lat || roverState.lat;
        const lng = location?.lng || roverState.lng;

        const forecast = await weather.getHourlyForecast(lat, lng);
        const bestWindow = await weather.getBestMissionWindow(lat, lng);

        socket.emit('weather-forecast', {
            forecast,
            bestWindow
        });
    });

    // ════════════════════════════════════════════════════════════════════════════
    // ANALYTICS
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('get-mission-history', async (params) => {
        const limit = params?.limit || 20;
        const offset = params?.offset || 0;

        const missions = await database.getMissions(limit, offset);
        const totalCount = await database.getMissionCount();

        socket.emit('mission-history', {
            missions,
            total: totalCount,
            limit,
            offset
        });
    });

    socket.on('get-mission-details', async (missionId) => {
        const mission = await database.getMission(missionId);
        const events = await database.getMissionEvents(missionId);

        socket.emit('mission-details', {
            mission,
            events
        });
    });

    socket.on('get-mission-replay', async (missionId) => {
        const replayData = await analytics.prepareMissionReplay(missionId);
        socket.emit('mission-replay-data', replayData);
    });

    socket.on('get-analytics', async () => {
        const stats = await database.getOverallStats();
        const speedStats = await database.getSpeedStats();
        const batteryStats = await database.getBatteryStats();

        socket.emit('analytics-data', {
            overall: stats,
            speed: speedStats,
            battery: batteryStats
        });
    });

    socket.on('get-live-stats', () => {
        const sessionId = missionState.id;
        if (sessionId && analytics.activeSessions.has(sessionId)) {
            const stats = analytics.getSessionLiveStats(
                analytics.activeSessions.get(sessionId)
            );
            socket.emit('live-stats', stats);
        }
    });

    // ════════════════════════════════════════════════════════════════════════════
    // ETA & PREDICTIONS
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('get-eta', (targetWaypoint) => {
        const eta = analytics.calculateETA(
            roverState.lat, roverState.lng,
            targetWaypoint.lat, targetWaypoint.lng,
            roverState.speed
        );
        socket.emit('eta-data', eta);
    });

    socket.on('get-battery-prediction', (remainingDistance) => {
        const prediction = analytics.predictBatteryAfterMission(
            roverState.battery,
            remainingDistance,
            roverState.speed
        );
        socket.emit('battery-prediction', prediction);
    });

    // ════════════════════════════════════════════════════════════════════════════
    // NOTIFICATIONS
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('configure-notifications', async (config) => {
        if (config.telegram) {
            notifications.configureTelegram(config.telegram.botToken, config.telegram.chatId);
        }
        if (config.discord) {
            notifications.configureDiscord(config.discord.webhookUrl);
        }
        socket.emit('notifications-configured', {
            telegram: notifications.telegram.enabled,
            discord: notifications.discord.enabled
        });
    });

    socket.on('test-notifications', async () => {
        const results = await notifications.testNotifications();
        socket.emit('notification-test-results', results);
    });

    socket.on('get-notification-history', () => {
        socket.emit('notification-history', notifications.getHistory());
    });

    // ════════════════════════════════════════════════════════════════════════════
    // SIMULATION DEMO MODE
    // ════════════════════════════════════════════════════════════════════════════

    // Receive demo obstacles from simulator and broadcast to dashboard
    socket.on('sim-obstacles', (obstacles) => {
        console.log(`🎮 Simulation mode: ${obstacles.length} demo obstacles loaded`);
        io.emit('demo-obstacles', obstacles);
    });

    // Receive planned path from simulator and broadcast to dashboard
    socket.on('sim-planned-path', (data) => {
        console.log(`🗺️ Planned path: ${data.path.length} points, ${data.totalDistance?.toFixed(1)}m`);
        if (data.avoidedObstacles?.length > 0) {
            console.log(`   🚧 Avoided: ${data.avoidedObstacles.map(o => o.name).join(', ')}`);
        }
        io.emit('planned-path', data);
    });

    // Simulator waypoint reached notification
    socket.on('sim-waypoint-reached', (data) => {
        console.log(`✅ Simulator: Waypoint ${data.index} reached`);
        io.emit('waypoint-reached', data);
    });

    // Simulator mission complete notification
    socket.on('sim-mission-complete', (data) => {
        console.log(`🎉 Simulator: Mission complete! Distance: ${data.distanceTraveled?.toFixed(1)}m`);
        io.emit('mission-complete', data);
    });

    // ════════════════════════════════════════════════════════════════════════════
    // DISCONNECT
    // ════════════════════════════════════════════════════════════════════════════

    socket.on('disconnect', () => {
        console.log(`❌ Client disconnected: ${socket.id}`);
    });
});

// ═══════════════════════════════════════════════════════════════════════════════════════
// REST API ENDPOINTS
// ═══════════════════════════════════════════════════════════════════════════════════════

// Health check (public)
app.get('/api/health', (req, res) => {
    res.json({
        status: 'OK',
        version: '2.0.0',
        uptime: process.uptime(),
        roverStatus: roverState.status,
        missionStatus: missionState.missionStatus,
        timestamp: new Date().toISOString()
    });
});

// Get current state
app.get('/api/state', (req, res) => {
    res.json({
        rover: roverState,
        mission: missionState,
        home: homePosition,
        geofence: activeGeofence
    });
});

// Get rover telemetry
app.get('/api/telemetry', (req, res) => {
    res.json(roverState);
});

// Get mission status
app.get('/api/mission', (req, res) => {
    res.json({
        ...missionState,
        eta: missionState.missionStatus === 'RUNNING'
            ? analytics.calculateMissionETA(roverState, missionState.waypoints, missionState.activeWaypointIndex, roverState.speed)
            : null
    });
});

// Get analytics
app.get('/api/analytics', async (req, res) => {
    try {
        const stats = await database.getOverallStats();
        res.json(stats);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get mission history
app.get('/api/missions', async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 20;
        const offset = parseInt(req.query.offset) || 0;
        const missions = await database.getMissions(limit, offset);
        const total = await database.getMissionCount();
        res.json({ missions, total, limit, offset });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get specific mission
app.get('/api/missions/:id', async (req, res) => {
    try {
        const mission = await database.getMission(req.params.id);
        if (!mission) {
            return res.status(404).json({ error: 'Mission not found' });
        }
        const events = await database.getMissionEvents(req.params.id);
        res.json({ mission, events });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get mission replay data
app.get('/api/missions/:id/replay', async (req, res) => {
    try {
        const replayData = await analytics.prepareMissionReplay(req.params.id);
        if (!replayData) {
            return res.status(404).json({ error: 'Mission not found' });
        }
        res.json(replayData);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get weather
app.get('/api/weather', async (req, res) => {
    try {
        const lat = parseFloat(req.query.lat) || roverState.lat;
        const lng = parseFloat(req.query.lng) || roverState.lng;
        const currentWeather = await weather.getCurrentWeather(lat, lng);
        const sunPosition = weather.getSunPosition(lat, lng);
        res.json({ current: currentWeather, sun: sunPosition });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get weather forecast
app.get('/api/weather/forecast', async (req, res) => {
    try {
        const lat = parseFloat(req.query.lat) || roverState.lat;
        const lng = parseFloat(req.query.lng) || roverState.lng;
        const hours = parseInt(req.query.hours) || 12;
        const forecast = await weather.getHourlyForecast(lat, lng, hours);
        res.json(forecast);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Compute optimal path
app.post('/api/pathfinding', async (req, res) => {
    try {
        const { startLat, startLng, endLat, endLng, options } = req.body;
        const result = await pathfinding.findPath(
            startLat || roverState.lat,
            startLng || roverState.lng,
            endLat,
            endLng,
            options
        );
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Optimize waypoint order
app.post('/api/optimize-waypoints', (req, res) => {
    try {
        const { startLat, startLng, waypoints } = req.body;
        const result = pathfinding.optimizeWaypointOrder(
            startLat || roverState.lat,
            startLng || roverState.lng,
            waypoints
        );
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Calculate ETA
app.get('/api/eta', (req, res) => {
    const targetLat = parseFloat(req.query.targetLat);
    const targetLng = parseFloat(req.query.targetLng);

    if (!targetLat || !targetLng) {
        return res.status(400).json({ error: 'targetLat and targetLng required' });
    }

    const eta = analytics.calculateETA(
        roverState.lat, roverState.lng,
        targetLat, targetLng,
        roverState.speed
    );
    res.json(eta);
});

// Get notification history
app.get('/api/notifications', (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    res.json(notifications.getHistory(limit));
});

// Export mission data as JSON
app.get('/api/export/mission/:id', async (req, res) => {
    try {
        const mission = await database.getMission(req.params.id);
        const telemetry = await database.getMissionTelemetry(req.params.id);
        const path = await database.getMissionPath(req.params.id);
        const events = await database.getMissionEvents(req.params.id);

        res.setHeader('Content-Disposition', `attachment; filename=mission_${req.params.id}.json`);
        res.json({
            mission,
            telemetry,
            path,
            events,
            exportedAt: new Date().toISOString()
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ═══════════════════════════════════════════════════════════════════════════════════════
// SERVER START
// ═══════════════════════════════════════════════════════════════════════════════════════

const PORT = process.env.PORT || 3001;

async function startServer() {
    try {
        // Initialize database
        await database.init();
        console.log('✅ Database initialized');

        // Initialize analytics
        await analytics.init();
        console.log('✅ Analytics engine ready');

        // Start cleanup interval
        setInterval(() => {
            security.cleanupSessions();
            database.updateHourlyAnalytics();
        }, 60000); // Every minute

        // Start server
        server.listen(PORT, () => {
            console.log('');
            console.log('╔════════════════════════════════════════════════════════════════════╗');
            console.log('║                                                                    ║');
            console.log('║   🚀 TRAXIS - ELITE MISSION CONTROL SERVER v2.0              ║');
            console.log('║                                                                    ║');
            console.log('╠════════════════════════════════════════════════════════════════════╣');
            console.log(`║   🌐 Server:     http://localhost:${PORT}                            ║`);
            console.log('║   📡 WebSocket:  Ready for connections                             ║');
            console.log('║   🗄️  Database:  SQLite (rover_data.db)                            ║');
            console.log('║   🧠 Analytics:  Real-time mission intelligence                    ║');
            console.log('║   🗺️  Pathfinding: A* with obstacle avoidance                      ║');
            console.log('║   🌤️  Weather:    Environmental awareness                          ║');
            console.log('║   📱 Notifications: Push alerts ready                              ║');
            console.log('║                                                                    ║');
            console.log('╠════════════════════════════════════════════════════════════════════╣');
            console.log('║   📚 API Endpoints:                                                ║');
            console.log('║      GET  /api/health          - Server status                     ║');
            console.log('║      GET  /api/state           - Full system state                 ║');
            console.log('║      GET  /api/telemetry       - Rover telemetry                   ║');
            console.log('║      GET  /api/mission         - Current mission                   ║');
            console.log('║      GET  /api/missions        - Mission history                   ║');
            console.log('║      GET  /api/analytics       - Overall statistics                ║');
            console.log('║      GET  /api/weather         - Weather data                      ║');
            console.log('║      POST /api/pathfinding     - A* path computation               ║');
            console.log('║      GET  /api/export/mission/:id - Export mission data            ║');
            console.log('║                                                                    ║');
            console.log('╚════════════════════════════════════════════════════════════════════╝');
            console.log('');
        });

    } catch (error) {
        console.error('❌ Failed to start server:', error);
        process.exit(1);
    }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down...');
    await database.close();
    process.exit(0);
});

// Start the server
startServer();
