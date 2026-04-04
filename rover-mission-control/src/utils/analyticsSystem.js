/**
 * 📊 ELITE ANALYTICS & DATA LOGGING SYSTEM
 * Real-time telemetry recording, mission replay, performance analysis
 */

class AnalyticsSystem {
    constructor() {
        this.sessions = this.loadSessions();
        this.currentSession = null;
        this.recordingInterval = null;
    }

    // Load all saved sessions from localStorage
    loadSessions() {
        try {
            const stored = localStorage.getItem('rover_sessions');
            return stored ? JSON.parse(stored) : [];
        } catch (e) {
            console.error('Failed to load sessions:', e);
            return [];
        }
    }

    // Save sessions to localStorage
    saveSessions() {
        try {
            localStorage.setItem('rover_sessions', JSON.stringify(this.sessions));
        } catch (e) {
            console.error('Failed to save sessions:', e);
        }
    }

    // Start recording a new mission session
    startSession(missionName, waypoints) {
        this.currentSession = {
            id: `mission_${Date.now()}`,
            name: missionName || `Mission ${this.sessions.length + 1}`,
            startTime: Date.now(),
            endTime: null,
            waypoints: waypoints,
            telemetryData: [],
            events: [],
            stats: {
                totalDistance: 0,
                avgSpeed: 0,
                maxSpeed: 0,
                minBattery: 100,
                obstacleEvents: 0,
                waypointsReached: 0,
                pathDeviation: []
            }
        };

        // Record telemetry every 500ms
        this.recordingInterval = setInterval(() => {
            if (this.currentSession) {
                this.recordTelemetry();
            }
        }, 500);

        this.logEvent('MISSION_START', 'Mission started');
        return this.currentSession.id;
    }

    // Record current telemetry snapshot
    recordTelemetry(roverData) {
        if (!this.currentSession || !roverData) return;

        const dataPoint = {
            timestamp: Date.now(),
            lat: roverData.lat,
            lng: roverData.lng,
            heading: roverData.heading,
            speed: roverData.speed,
            battery: roverData.battery,
            signal: roverData.signal,
            status: roverData.status,
            obstacleDistance: roverData.obstacleDistance,
            navState: roverData.navState,
            behavior: roverData.behavior
        };

        this.currentSession.telemetryData.push(dataPoint);

        // Update stats
        this.currentSession.stats.maxSpeed = Math.max(
            this.currentSession.stats.maxSpeed,
            roverData.speed || 0
        );
        this.currentSession.stats.minBattery = Math.min(
            this.currentSession.stats.minBattery,
            roverData.battery || 100
        );
    }

    // Log significant events
    logEvent(type, description, data = {}) {
        if (!this.currentSession) return;

        this.currentSession.events.push({
            timestamp: Date.now(),
            type,
            description,
            data
        });

        // Update stats based on event
        if (type === 'WAYPOINT_REACHED') {
            this.currentSession.stats.waypointsReached++;
        } else if (type === 'OBSTACLE_DETECTED') {
            this.currentSession.stats.obstacleEvents++;
        }
    }

    // End current session
    endSession(status = 'COMPLETED') {
        if (!this.currentSession) return;

        clearInterval(this.recordingInterval);
        this.currentSession.endTime = Date.now();
        this.currentSession.status = status;

        // Calculate final statistics
        this.calculateFinalStats();

        // Save to sessions list
        this.sessions.push(this.currentSession);
        this.saveSessions();

        const completedSession = this.currentSession;
        this.currentSession = null;

        return completedSession;
    }

    // Calculate final mission statistics
    calculateFinalStats() {
        if (!this.currentSession) return;

        const telemetry = this.currentSession.telemetryData;
        if (telemetry.length === 0) return;

        // Calculate average speed
        const totalSpeed = telemetry.reduce((sum, d) => sum + (d.speed || 0), 0);
        this.currentSession.stats.avgSpeed = totalSpeed / telemetry.length;

        // Calculate total distance traveled
        let totalDistance = 0;
        for (let i = 1; i < telemetry.length; i++) {
            const dist = this.haversineDistance(
                telemetry[i - 1].lat,
                telemetry[i - 1].lng,
                telemetry[i].lat,
                telemetry[i].lng
            );
            totalDistance += dist;
        }
        this.currentSession.stats.totalDistance = totalDistance;

        // Calculate path deviation from planned route
        this.calculatePathDeviation();

        // Calculate duration
        this.currentSession.stats.duration =
            this.currentSession.endTime - this.currentSession.startTime;
    }

    // Calculate how much rover deviated from planned path
    calculatePathDeviation() {
        if (!this.currentSession) return;

        const waypoints = this.currentSession.waypoints;
        const telemetry = this.currentSession.telemetryData;

        if (waypoints.length < 2 || telemetry.length === 0) return;

        const deviations = [];

        telemetry.forEach(point => {
            // Find closest segment of planned path
            let minDeviation = Infinity;

            for (let i = 0; i < waypoints.length - 1; i++) {
                const deviation = this.pointToSegmentDistance(
                    point.lat,
                    point.lng,
                    waypoints[i].lat,
                    waypoints[i].lng,
                    waypoints[i + 1].lat,
                    waypoints[i + 1].lng
                );
                minDeviation = Math.min(minDeviation, deviation);
            }

            deviations.push(minDeviation);
        });

        this.currentSession.stats.pathDeviation = deviations;
        this.currentSession.stats.avgDeviation =
            deviations.reduce((a, b) => a + b, 0) / deviations.length;
        this.currentSession.stats.maxDeviation = Math.max(...deviations);
    }

    // Get all sessions
    getAllSessions() {
        return this.sessions;
    }

    // Get session by ID
    getSession(id) {
        return this.sessions.find(s => s.id === id);
    }

    // Delete session
    deleteSession(id) {
        this.sessions = this.sessions.filter(s => s.id !== id);
        this.saveSessions();
    }

    // Export session as JSON
    exportJSON(sessionId) {
        const session = this.getSession(sessionId);
        if (!session) return null;

        const dataStr = JSON.stringify(session, null, 2);
        const blob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = `${session.name}_${new Date(session.startTime).toISOString()}.json`;
        a.click();

        URL.revokeObjectURL(url);
    }

    // Export session as CSV
    exportCSV(sessionId) {
        const session = this.getSession(sessionId);
        if (!session) return null;

        // Create CSV header
        let csv = 'Timestamp,Latitude,Longitude,Heading,Speed,Battery,Signal,Status,NavState\n';

        // Add telemetry data rows
        session.telemetryData.forEach(d => {
            csv += `${new Date(d.timestamp).toISOString()},${d.lat},${d.lng},${d.heading},${d.speed},${d.battery},${d.signal},${d.status},${d.navState}\n`;
        });

        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = `${session.name}_telemetry.csv`;
        a.click();

        URL.revokeObjectURL(url);
    }

    // Generate performance report
    generateReport(sessionId) {
        const session = this.getSession(sessionId);
        if (!session) return null;

        const duration = session.endTime - session.startTime;
        const durationMin = Math.floor(duration / 60000);
        const durationSec = Math.floor((duration % 60000) / 1000);

        return {
            missionName: session.name,
            date: new Date(session.startTime).toLocaleString(),
            duration: `${durationMin}m ${durationSec}s`,
            status: session.status,
            waypoints: {
                planned: session.waypoints.length,
                reached: session.stats.waypointsReached,
                percentage: ((session.stats.waypointsReached / session.waypoints.length) * 100).toFixed(1)
            },
            distance: {
                total: session.stats.totalDistance.toFixed(2) + ' m',
                avgDeviation: (session.stats.avgDeviation || 0).toFixed(2) + ' m',
                maxDeviation: (session.stats.maxDeviation || 0).toFixed(2) + ' m'
            },
            speed: {
                average: session.stats.avgSpeed.toFixed(2) + ' m/s',
                maximum: session.stats.maxSpeed.toFixed(2) + ' m/s'
            },
            battery: {
                start: '100%',
                end: session.stats.minBattery.toFixed(0) + '%',
                consumed: (100 - session.stats.minBattery).toFixed(0) + '%'
            },
            events: {
                total: session.events.length,
                obstacles: session.stats.obstacleEvents
            }
        };
    }

    // Utility: Haversine distance
    haversineDistance(lat1, lng1, lat2, lng2) {
        const R = 6371000; // Earth radius in meters
        const φ1 = (lat1 * Math.PI) / 180;
        const φ2 = (lat2 * Math.PI) / 180;
        const Δφ = ((lat2 - lat1) * Math.PI) / 180;
        const Δλ = ((lng2 - lng1) * Math.PI) / 180;

        const a =
            Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        return R * c;
    }

    // Utility: Point to line segment distance
    pointToSegmentDistance(px, py, x1, y1, x2, y2) {
        const A = px - x1;
        const B = py - y1;
        const C = x2 - x1;
        const D = y2 - y1;

        const dot = A * C + B * D;
        const lenSq = C * C + D * D;
        let param = -1;

        if (lenSq !== 0) param = dot / lenSq;

        let xx, yy;

        if (param < 0) {
            xx = x1;
            yy = y1;
        } else if (param > 1) {
            xx = x2;
            yy = y2;
        } else {
            xx = x1 + param * C;
            yy = y1 + param * D;
        }

        return this.haversineDistance(px, py, xx, yy);
    }
}

export default new AnalyticsSystem();
