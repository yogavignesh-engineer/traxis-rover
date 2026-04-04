/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🧠 ELITE ANALYTICS ENGINE
 * ═══════════════════════════════════════════════════════════════════════════
 * Advanced analytics, predictions, and mission intelligence
 * 
 * Features:
 * - Real-time mission scoring
 * - Battery life prediction
 * - ETA calculation
 * - Performance analysis
 * - Anomaly detection
 * - Mission replay data preparation
 * ═══════════════════════════════════════════════════════════════════════════
 */

const database = require('./database');

class AnalyticsEngine {
    constructor() {
        // Historical averages for predictions
        this.historicalData = {
            avgSpeedMPS: 0.5,        // Average speed in m/s
            batteryPerMeter: 0.01,   // Battery % used per meter
            batteryPerMinute: 0.1,   // Battery drain per minute idle
            avgAccuracy: 2.5         // GPS accuracy in meters
        };

        // Real-time session tracking
        this.activeSessions = new Map();
    }

    /**
     * Initialize with historical data from database
     */
    async init() {
        try {
            const stats = await database.getOverallStats();
            if (stats && stats.total_distance > 100) {
                // Update historical averages from real data
                this.historicalData.avgSpeedMPS = stats.avg_speed || 0.5;
            }
            console.log('🧠 Analytics engine initialized');
        } catch (err) {
            console.log('🧠 Analytics using default parameters');
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // MISSION SCORING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Calculate mission efficiency score (0-100)
     * Factors: Time, distance, battery usage, waypoint accuracy
     */
    calculateMissionScore(missionData) {
        const factors = [];

        // 1. Completion Rate (30 points)
        const completionRate = missionData.waypointsReached / Math.max(1, missionData.waypointCount);
        const completionScore = completionRate * 30;
        factors.push({ name: 'Completion', value: completionScore.toFixed(1), max: 30 });

        // 2. Time Efficiency (25 points)
        // Compare actual time vs optimal time (distance / avg speed)
        const optimalTime = (missionData.totalDistance || 0) / Math.max(0.3, this.historicalData.avgSpeedMPS);
        const actualTime = missionData.totalDuration || optimalTime;
        const timeRatio = Math.min(1, optimalTime / Math.max(1, actualTime));
        const timeScore = timeRatio * 25;
        factors.push({ name: 'Time', value: timeScore.toFixed(1), max: 25 });

        // 3. Battery Efficiency (20 points)
        const batteryUsed = (missionData.batteryStart || 100) - (missionData.batteryEnd || 100);
        const expectedBattery = (missionData.totalDistance || 0) * this.historicalData.batteryPerMeter;
        const batteryRatio = expectedBattery > 0 ? Math.min(1, expectedBattery / Math.max(1, batteryUsed)) : 1;
        const batteryScore = batteryRatio * 20;
        factors.push({ name: 'Battery', value: batteryScore.toFixed(1), max: 20 });

        // 4. Path Accuracy (15 points)
        // Based on GPS accuracy during mission
        const accuracyScore = Math.max(0, 15 - (missionData.avgGpsError || 2) * 2);
        factors.push({ name: 'Accuracy', value: accuracyScore.toFixed(1), max: 15 });

        // 5. No Emergency Stops Bonus (10 points)
        const safetyScore = missionData.emergencyStops === 0 ? 10 : Math.max(0, 10 - missionData.emergencyStops * 3);
        factors.push({ name: 'Safety', value: safetyScore.toFixed(1), max: 10 });

        // Calculate total
        const totalScore = completionScore + timeScore + batteryScore + accuracyScore + safetyScore;

        // Determine grade
        let grade = 'F';
        if (totalScore >= 90) grade = 'S';
        else if (totalScore >= 80) grade = 'A';
        else if (totalScore >= 70) grade = 'B';
        else if (totalScore >= 60) grade = 'C';
        else if (totalScore >= 50) grade = 'D';

        return {
            score: Math.round(totalScore),
            missionGrade: grade,
            grade,
            factors,
            summary: this.generateScoreSummary(totalScore, factors)
        };
    }

    generateScoreSummary(score, factors) {
        if (score >= 90) return "🏆 Outstanding mission execution! Elite performance achieved.";
        if (score >= 80) return "⭐ Excellent mission! Minor optimizations possible.";
        if (score >= 70) return "✅ Good mission completion. Room for improvement in efficiency.";
        if (score >= 60) return "📊 Acceptable mission. Consider route optimization.";
        return "⚠️ Mission needs improvement. Review navigation parameters.";
    }

    // ═══════════════════════════════════════════════════════════════════════
    // REAL-TIME PREDICTIONS
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Predict remaining battery after mission
     */
    predictBatteryAfterMission(currentBattery, remainingDistance, currentSpeed) {
        // Battery usage model
        const speedFactor = 1 + (currentSpeed / 2); // Faster = more battery
        const distanceDrain = remainingDistance * this.historicalData.batteryPerMeter * speedFactor;

        // Time-based drain (for slow sections)
        const estimatedTime = remainingDistance / Math.max(0.2, currentSpeed);
        const timeDrain = estimatedTime / 60 * this.historicalData.batteryPerMinute;

        const predictedBattery = currentBattery - distanceDrain - timeDrain;

        return {
            predicted: Math.max(0, Math.round(predictedBattery)),
            willComplete: predictedBattery > 10,
            criticalPoint: predictedBattery < 20,
            usageBreakdown: {
                distance: distanceDrain.toFixed(1),
                time: timeDrain.toFixed(1),
                total: (distanceDrain + timeDrain).toFixed(1)
            }
        };
    }

    /**
     * Calculate ETA to waypoint
     */
    calculateETA(currentLat, currentLng, targetLat, targetLng, currentSpeed) {
        const distance = this.calculateHaversineDistance(currentLat, currentLng, targetLat, targetLng);

        // Use current speed if moving, otherwise historical average
        const effectiveSpeed = currentSpeed > 0.1 ? currentSpeed : this.historicalData.avgSpeedMPS;

        const etaSeconds = distance / effectiveSpeed;
        const etaMinutes = etaSeconds / 60;

        return {
            distance: Math.round(distance),
            distanceUnit: distance > 1000 ? 'km' : 'm',
            distanceFormatted: distance > 1000 ? (distance / 1000).toFixed(2) + ' km' : Math.round(distance) + ' m',
            etaSeconds: Math.round(etaSeconds),
            etaFormatted: this.formatDuration(etaSeconds),
            arrivalTime: new Date(Date.now() + etaSeconds * 1000).toISOString(),
            confidence: currentSpeed > 0.1 ? 'high' : 'estimated'
        };
    }

    /**
     * Calculate ETA for entire mission
     */
    calculateMissionETA(roverPosition, waypoints, currentWaypointIndex, currentSpeed) {
        if (!waypoints || waypoints.length === 0) {
            return null;
        }

        let totalDistance = 0;
        let currentLat = roverPosition.lat;
        let currentLng = roverPosition.lng;

        // Calculate distance from current position through all remaining waypoints
        for (let i = currentWaypointIndex; i < waypoints.length; i++) {
            totalDistance += this.calculateHaversineDistance(
                currentLat, currentLng,
                waypoints[i].lat, waypoints[i].lng
            );
            currentLat = waypoints[i].lat;
            currentLng = waypoints[i].lng;
        }

        const effectiveSpeed = currentSpeed > 0.1 ? currentSpeed : this.historicalData.avgSpeedMPS;
        const etaSeconds = totalDistance / effectiveSpeed;

        const waypointETAs = [];
        let cumulativeTime = 0;
        let lat = roverPosition.lat;
        let lng = roverPosition.lng;

        for (let i = currentWaypointIndex; i < waypoints.length; i++) {
            const dist = this.calculateHaversineDistance(lat, lng, waypoints[i].lat, waypoints[i].lng);
            cumulativeTime += dist / effectiveSpeed;
            waypointETAs.push({
                index: i,
                eta: this.formatDuration(cumulativeTime),
                arrivalTime: new Date(Date.now() + cumulativeTime * 1000).toLocaleTimeString()
            });
            lat = waypoints[i].lat;
            lng = waypoints[i].lng;
        }

        return {
            totalDistance: Math.round(totalDistance),
            remainingWaypoints: waypoints.length - currentWaypointIndex,
            totalETA: this.formatDuration(etaSeconds),
            completionTime: new Date(Date.now() + etaSeconds * 1000).toLocaleTimeString(),
            waypointETAs
        };
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ANOMALY DETECTION
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Detect anomalies in telemetry data
     */
    detectAnomalies(currentData, historicalData = null) {
        const anomalies = [];

        // 1. Sudden speed changes (potential obstacle or stuck)
        if (historicalData && Math.abs(currentData.speed - historicalData.avgSpeed) > 0.5) {
            if (currentData.speed < 0.05 && historicalData.avgSpeed > 0.2) {
                anomalies.push({
                    type: 'SPEED_DROP',
                    severity: 'WARNING',
                    message: 'Rover may be stuck or blocked',
                    value: currentData.speed,
                    expected: historicalData.avgSpeed
                });
            }
        }

        // 2. Battery drain spike
        if (historicalData && currentData.battery < historicalData.lastBattery - 5) {
            anomalies.push({
                type: 'BATTERY_SPIKE',
                severity: 'CRITICAL',
                message: 'Unusual battery drain detected',
                value: currentData.battery,
                expected: historicalData.lastBattery - 1
            });
        }

        // 3. GPS accuracy degradation
        if (currentData.gpsAccuracy > 10) {
            anomalies.push({
                type: 'GPS_POOR',
                severity: 'WARNING',
                message: 'GPS signal quality degraded',
                value: currentData.gpsAccuracy,
                expected: 5
            });
        }

        // 4. Signal strength issues
        if (currentData.signal < -80) {
            anomalies.push({
                type: 'SIGNAL_WEAK',
                severity: currentData.signal < -90 ? 'CRITICAL' : 'WARNING',
                message: 'Weak connection to rover',
                value: currentData.signal,
                expected: -50
            });
        }

        // 5. Temperature extremes
        if (currentData.temperature > 60 || currentData.temperature < 0) {
            anomalies.push({
                type: 'TEMPERATURE_EXTREME',
                severity: 'CRITICAL',
                message: `Temperature ${currentData.temperature > 60 ? 'too high' : 'too low'}`,
                value: currentData.temperature,
                expected: 25
            });
        }

        // 6. Stationary for too long during active mission
        if (historicalData && historicalData.stationaryTime > 30 && historicalData.missionActive) {
            anomalies.push({
                type: 'STUCK',
                severity: 'WARNING',
                message: `Rover stationary for ${historicalData.stationaryTime}s during mission`,
                value: historicalData.stationaryTime,
                expected: 0
            });
        }

        // 7. Traction Loss / Slip Detection (Phase 8 Virtual Sensor)
        if (historicalData && historicalData.tractionLossTime > 2.0) {
            anomalies.push({
                type: 'TRACTION_LOSS',
                severity: 'WARNING',
                message: 'Kinematic stress: High motor output but negligible movement (Slip/Traction Loss detected)',
                value: parseFloat(historicalData.tractionLossTime.toFixed(1)),
                expected: 0
            });
        }

        return anomalies;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // MISSION REPLAY
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Prepare mission data for replay
     */
    async prepareMissionReplay(missionId) {
        const mission = await database.getMission(missionId);
        if (!mission) return null;

        const path = await database.getMissionPath(missionId);
        const events = await database.getMissionEvents(missionId);
        const telemetry = await database.getMissionTelemetry(missionId);

        // Calculate replay duration (real mission duration)
        const duration = mission.total_duration || 0;

        // Create timeline with interpolated positions
        const timeline = path.map((point, index) => ({
            sequence: index,
            timestamp: point.timestamp,
            position: { lat: point.lat, lng: point.lng },
            heading: point.heading,
            speed: point.speed,
            progress: index / Math.max(1, path.length - 1)
        }));

        // 🛡️ THE FIX: Only attempt to merge events if the rover actually moved
        if (timeline.length > 0) {
            events.forEach(event => {
                const eventTime = new Date(event.timestamp).getTime();
                const closestPoint = timeline.reduce((prev, curr) => {
                    const prevDiff = Math.abs(new Date(prev.timestamp).getTime() - eventTime);
                    const currDiff = Math.abs(new Date(curr.timestamp).getTime() - eventTime);
                    return currDiff < prevDiff ? curr : prev;
                });
                if (closestPoint) {
                    let eventData = {};
                    try { eventData = JSON.parse(event.event_data || '{}'); } catch (e) { /* skip malformed JSON */ }
                    closestPoint.event = {
                        type: event.event_type,
                        data: eventData,
                        severity: event.severity
                    };
                }
            });
        }

        return {
            mission,
            timeline,
            telemetry: this.downsampleTelemetry(telemetry, 200), // Max 200 points for charts
            duration,
            pointCount: path.length,
            eventCount: events.length,
            replaySpeed: 1 // Default playback speed
        };
    }

    /**
     * Downsample telemetry for charting
     */
    downsampleTelemetry(telemetry, maxPoints) {
        if (telemetry.length <= maxPoints) return telemetry;

        const step = Math.ceil(telemetry.length / maxPoints);
        return telemetry.filter((_, i) => i % step === 0);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // SESSION TRACKING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Start tracking a mission session
     * @param {string} sessionId
     * @param {object} missionData - { waypoints, startBattery }
     * @param {number} startBattery - fallback battery (deprecated, use missionData.startBattery)
     */
    startSession(sessionId, missionData, startBattery = 100) {
        const opts = missionData || {};
        const battery = opts.startBattery ?? startBattery ?? 100;
        const startPos = opts.startPosition || { lat: 0, lng: 0 };
        this.activeSessions.set(sessionId, {
            id: sessionId,
            startTime: Date.now(),
            startPosition: startPos,
            lastPosition: startPos,
            startBattery: battery,
            lastBattery: battery,
            pathPoints: [],
            speedSamples: [],
            stationaryTime: 0,
            totalDistance: 0,
            waypointsReached: 0,
            emergencyStops: 0,
            anomalyCount: 0,
            tractionLossTime: 0,
            heatmaps: { rf: {}, friction: {} }
        });

        console.log(`📊 Session tracking started: ${sessionId}`);
    }

    /**
     * Update session with new telemetry
     */
    updateSession(sessionId, telemetry) {
        const session = this.activeSessions.get(sessionId);
        if (!session) return null;

        // Calculate distance from last point
        const distance = this.calculateHaversineDistance(
            session.lastPosition.lat, session.lastPosition.lng,
            telemetry.lat, telemetry.lng
        );

        // Update session data
        session.totalDistance += distance;
        session.pathPoints.push({
            lat: telemetry.lat,
            lng: telemetry.lng,
            heading: telemetry.heading,
            speed: telemetry.speed,
            timestamp: Date.now()
        });
        // 🛡️ Cap pathPoints to prevent unbounded memory growth on long missions
        if (session.pathPoints.length > 2000) {
            session.pathPoints.shift();
        }

        session.speedSamples.push(telemetry.speed);
        if (session.speedSamples.length > 100) {
            session.speedSamples.shift(); // Keep last 100 samples
        }

        // Track stationary time
        if (telemetry.speed < 0.05) {
            session.stationaryTime += 1;
        } else {
            session.stationaryTime = 0;
        }

        // 🛡️ Phase 8 Virtual Sensors: Traction Loss (Slip Detection)
        const dt = session.pathPoints.length > 0 ? (Date.now() - session.pathPoints[session.pathPoints.length - 1].timestamp) / 1000 : 1;
        const actualSpeed = dt > 0 ? distance / dt : 0;
        
        // telemetry.speed is the internal PWM-based commanded speed from firmware
        if (telemetry.speed > 0.3 && actualSpeed < 0.1) {
            session.tractionLossTime += dt;
        } else {
            session.tractionLossTime = 0;
        }

        // 🛡️ Phase 8 Virtual Sensors: Spatial Local Grid Heatmaps
        // Use a 4-decimal coordinate bucket (~11m grid cells)
        const gridKey = `${telemetry.lat.toFixed(4)},${telemetry.lng.toFixed(4)}`;
        
        // Map RF Signal Strength
        if (telemetry.signal) {
            if (!session.heatmaps.rf[gridKey]) session.heatmaps.rf[gridKey] = [];
            session.heatmaps.rf[gridKey].push(telemetry.signal);
        }
        
        // Map Terrain Friction (Battery drain per distance chunk)
        if (distance > 0.5 && session.lastBattery > telemetry.battery) {
            const drainRate = (session.lastBattery - telemetry.battery) / distance;
            if (!session.heatmaps.friction[gridKey]) session.heatmaps.friction[gridKey] = [];
            session.heatmaps.friction[gridKey].push(drainRate);
        }

        // Detect anomalies
        const anomalies = this.detectAnomalies(telemetry, {
            avgSpeed: this.calculateAverage(session.speedSamples),
            lastBattery: session.lastBattery,
            stationaryTime: session.stationaryTime,
            missionActive: true,
            tractionLossTime: session.tractionLossTime
        });

        session.anomalyCount += anomalies.length;
        session.lastPosition = { lat: telemetry.lat, lng: telemetry.lng };
        session.lastBattery = telemetry.battery;

        return {
            session,
            anomalies,
            liveStats: this.getSessionLiveStats(session)
        };
    }

    /**
     * Get live statistics for session
     */
    getSessionLiveStats(session) {
        // 🛡️ THE TIME FLOOR: Prevent Divide-by-Zero
        const elapsed = Math.max(1.0, (Date.now() - session.startTime) / 1000);
        const avgSpeed = this.calculateAverage(session.speedSamples);

        return {
            elapsed: this.formatDuration(elapsed),
            elapsedSeconds: Math.round(elapsed),
            totalDistance: Math.round(session.totalDistance),
            avgSpeed: avgSpeed.toFixed(2),
            currentSpeed: session.speedSamples[session.speedSamples.length - 1] || 0,
            pathPoints: session.pathPoints.length,
            waypointsReached: session.waypointsReached,
            efficiency: session.totalDistance > 0
                ? Math.round((session.totalDistance / elapsed) / Math.max(0.1, avgSpeed) * 100)
                : 100
        };
    }

    /**
     * End session and calculate final score
     */
    endSession(sessionId, finalData) {
        const session = this.activeSessions.get(sessionId);
        if (!session) return null;

        const elapsed = (Date.now() - session.startTime) / 1000;
        const avgSpeed = this.calculateAverage(session.speedSamples);
        const maxSpeed = Math.max(...session.speedSamples, 0);

        const missionData = {
            totalDistance: session.totalDistance,
            totalDuration: elapsed,
            waypointsReached: session.waypointsReached,
            waypointCount: finalData.waypointCount || session.waypointsReached,
            averageSpeed: avgSpeed,
            maxSpeed,
            batteryStart: session.startBattery,
            batteryEnd: finalData.battery || session.lastBattery,
            emergencyStops: session.emergencyStops,
            avgGpsError: finalData.avgGpsError || 2
        };

        const score = this.calculateMissionScore(missionData);

        // Clean up session
        this.activeSessions.delete(sessionId);

        return {
            sessionId,
            duration: elapsed,
            ...missionData,
            score,
            missionGrade: score.grade,
            pathPoints: session.pathPoints
        };
    }

    // ═══════════════════════════════════════════════════════════════════════
    // UTILITY FUNCTIONS
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Cleanup stale sessions (older than 2 hours without being ended)
     */
    cleanupStaleSessions() {
        const now = Date.now();
        const maxAge = 2 * 60 * 60 * 1000; // 2 hours
        let cleaned = 0;
        this.activeSessions.forEach((session, id) => {
            const lastActivity = session.pathPoints.length > 0
                ? session.pathPoints[session.pathPoints.length - 1].timestamp
                : session.startTime;
            if (now - lastActivity > maxAge) {
                this.activeSessions.delete(id);
                cleaned++;
            }
        });
        if (cleaned > 0) {
            console.log(`🧹 Cleaned ${cleaned} stale analytics sessions`);
        }
    }

    calculateHaversineDistance(lat1, lng1, lat2, lng2) {
        // FIX-P2-07: Defensive check against NaN or missing coordinates
        if (typeof lat1 !== 'number' || typeof lng1 !== 'number' || typeof lat2 !== 'number' || typeof lng2 !== 'number') return 0;
        if (isNaN(lat1) || isNaN(lng1) || isNaN(lat2) || isNaN(lng2)) return 0;
        if (lat1 === 0 && lng1 === 0) return 0;

        const R = 6371000; // Earth radius in meters
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lng2 - lng1) * Math.PI / 180;

        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        const dist = R * c;
        return isNaN(dist) ? 0 : dist;
    }


    formatDuration(seconds) {
        if (seconds < 60) return `${Math.round(seconds)}s`;
        if (seconds < 3600) {
            const mins = Math.floor(seconds / 60);
            const secs = Math.round(seconds % 60);
            return `${mins}m ${secs}s`;
        }
        const hours = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        return `${hours}h ${mins}m`;
    }

    calculateAverage(arr) {
        if (!arr || arr.length === 0) return 0;
        return arr.reduce((a, b) => a + b, 0) / arr.length;
    }
}

// Export singleton instance
module.exports = new AnalyticsEngine();
