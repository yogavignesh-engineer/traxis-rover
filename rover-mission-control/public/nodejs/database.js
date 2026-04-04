const path = require('path');
const { JSONFilePreset } = require('lowdb/node');

// Database file path
const DB_PATH = path.join(__dirname, 'rover_data.json');

const defaultData = {
    missions: [],
    telemetry: [],
    waypoints: [],
    events: [],
    analytics: [],
    path_recordings: [],
    geofences: [],
    obstacles: []
};

class RoverDatabase {
    constructor() {
        this.db = null;
        this.initialized = false;
    }

    /**
     * Initialize database connection
     */
    async init() {
        try {
            this.db = await JSONFilePreset(DB_PATH, defaultData);
            console.log('🗄️ Database connected (lowdb):', DB_PATH);
            this.initialized = true;
        } catch (err) {
            console.error('❌ Database connection failed:', err);
            throw err;
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // MISSION MANAGEMENT
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Create a new mission session
     */
    async createMission(sessionId, name = null, waypoints = []) {
        this.db.data.missions.push({
            session_id: sessionId,
            name: name || `Mission ${new Date().toLocaleDateString()}`,
            waypoint_count: waypoints.length,
            status: 'CREATED',
            total_distance: 0,
            total_duration: 0,
            waypoints_reached: 0,
            average_speed: 0,
            max_speed: 0,
            battery_start: null,
            battery_end: null,
            efficiency_score: 0,
            created_at: new Date().toISOString()
        });

        // Store waypoints
        for (let i = 0; i < waypoints.length; i++) {
            this.db.data.waypoints.push({
                mission_id: sessionId,
                waypoint_index: i,
                lat: waypoints[i].lat,
                lng: waypoints[i].lng,
                label: waypoints[i].label || null,
                created_at: new Date().toISOString()
            });
        }
        await this.db.write();
        return true;
    }

    /**
     * Start a mission
     */
    async startMission(sessionId, batteryLevel) {
        const mission = this.db.data.missions.find(m => m.session_id === sessionId);
        if (mission) {
            mission.status = 'RUNNING';
            mission.started_at = new Date().toISOString();
            mission.battery_start = batteryLevel;
            await this.db.write();
        }
    }

    /**
     * Complete a mission
     */
    async completeMission(sessionId, stats) {
        const mission = this.db.data.missions.find(m => m.session_id === sessionId);
        if (mission) {
            mission.status = 'COMPLETED';
            mission.completed_at = new Date().toISOString();
            mission.total_distance = stats.totalDistance || 0;
            mission.total_duration = stats.totalDuration || 0;
            mission.waypoints_reached = stats.waypointsReached || 0;
            mission.average_speed = stats.averageSpeed || 0;
            mission.max_speed = stats.maxSpeed || 0;
            mission.battery_end = stats.batteryEnd || 0;
            mission.efficiency_score = stats.efficiencyScore || 0;
            await this.db.write();
        }
    }

    /**
     * Get mission by ID
     */
    async getMission(sessionId) {
        const mission = this.db.data.missions.find(m => m.session_id === sessionId);
        if (mission) {
            // return a copy so we don't accidentally mutate state directly
            const mCopy = JSON.parse(JSON.stringify(mission));
            mCopy.waypoints = this.db.data.waypoints
                .filter(w => w.mission_id === sessionId)
                .sort((a, b) => a.waypoint_index - b.waypoint_index);
            return mCopy;
        }
        return null;
    }

    /**
     * Get all missions (with pagination)
     */
    async getMissions(limit = 50, offset = 0) {
        return this.db.data.missions
            .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
            .slice(offset, offset + limit);
    }

    /**
     * Get mission count
     */
    async getMissionCount() {
        return this.db.data.missions.length;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // TELEMETRY RECORDING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Record telemetry data point
     */
    async recordTelemetry(missionId, data) {
        this.db.data.telemetry.push({
            mission_id: missionId,
            timestamp: new Date().toISOString(),
            lat: data.lat,
            lng: data.lng,
            speed: data.speed || 0,
            heading: data.heading || 0,
            battery: data.battery,
            signal: data.signal,
            gps_accuracy: data.gpsAccuracy,
            temperature: data.temperature,
            status: data.status
        });

        // Write every 50 records to save memory/IO on mobile
        if (this.db.data.telemetry.length % 50 === 0) {
            await this.db.write();
        }
    }

    /**
     * Record path point for replay
     */
    async recordPathPoint(missionId, sequence, data) {
        this.db.data.path_recordings.push({
            mission_id: missionId,
            sequence: sequence,
            lat: data.lat,
            lng: data.lng,
            heading: data.heading,
            speed: data.speed,
            timestamp: new Date().toISOString()
        });
        await this.db.write();
    }

    /**
     * Get telemetry for a mission
     */
    async getMissionTelemetry(missionId, limit = 1000) {
        return this.db.data.telemetry
            .filter(t => t.mission_id === missionId)
            .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
            .slice(0, limit);
    }

    /**
     * Get path recording for replay
     */
    async getMissionPath(missionId) {
        return this.db.data.path_recordings
            .filter(p => p.mission_id === missionId)
            .sort((a, b) => a.sequence - b.sequence);
    }

    /**
     * Get recent telemetry (for live charts)
     */
    async getRecentTelemetry(minutes = 30) {
        const threshold = new Date(Date.now() - minutes * 60000).getTime();
        return this.db.data.telemetry
            .filter(t => new Date(t.timestamp).getTime() >= threshold)
            .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    }

    // ═══════════════════════════════════════════════════════════════════════
    // EVENT LOGGING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Log an event
     */
    async logEvent(missionId, eventType, eventData, severity = 'INFO') {
        this.db.data.events.push({
            mission_id: missionId,
            event_type: eventType,
            event_data: JSON.stringify(eventData),
            severity: severity,
            timestamp: new Date().toISOString()
        });
        await this.db.write();
    }

    /**
     * Get events for a mission
     */
    async getMissionEvents(missionId) {
        return this.db.data.events
            .filter(e => e.mission_id === missionId)
            .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    }

    /**
     * Get recent events (all missions)
     */
    async getRecentEvents(limit = 100) {
        return this.db.data.events
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
            .slice(0, limit);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ANALYTICS
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Get overall statistics
     */
    async getOverallStats() {
        const missions = this.db.data.missions;
        if (missions.length === 0) return { total_missions: 0, totalDistanceKm: 0, totalDurationHours: 0 };

        const stats = missions.reduce((acc, m) => {
            acc.total_distance += (m.total_distance || 0);
            acc.total_duration += (m.total_duration || 0);
            acc.avg_speed += (m.average_speed || 0);
            if ((m.max_speed || 0) > acc.top_speed) acc.top_speed = m.max_speed;
            acc.total_waypoints += (m.waypoints_reached || 0);
            acc.avg_efficiency += (m.efficiency_score || 0);
            if (m.status === 'COMPLETED') acc.completed_missions++;
            if (m.status === 'ABORTED') acc.aborted_missions++;
            return acc;
        }, {
            total_missions: missions.length,
            total_distance: 0,
            total_duration: 0,
            avg_speed: 0,
            top_speed: 0,
            total_waypoints: 0,
            avg_efficiency: 0,
            completed_missions: 0,
            aborted_missions: 0
        });

        stats.avg_speed /= missions.length;
        stats.avg_efficiency /= missions.length;

        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const recentActivityRaw = missions.filter(m => new Date(m.created_at) >= sevenDaysAgo);

        // Group by date
        const activityMap = {};
        recentActivityRaw.forEach(m => {
            const dateStr = m.created_at.split('T')[0];
            if (!activityMap[dateStr]) activityMap[dateStr] = { date: dateStr, missions: 0, distance: 0 };
            activityMap[dateStr].missions++;
            activityMap[dateStr].distance += (m.total_distance || 0);
        });

        const recentActivity = Object.values(activityMap).sort((a, b) => a.date.localeCompare(b.date));

        return {
            ...stats,
            recentActivity,
            totalDistanceKm: (stats.total_distance || 0) / 1000,
            totalDurationHours: (stats.total_duration || 0) / 3600
        };
    }

    /**
     * Get speed statistics
     */
    async getSpeedStats() {
        return []; // Simplified for lowdb/mobile memory
    }

    /**
     * Get battery usage patterns
     */
    async getBatteryStats() {
        return []; // Simplified for lowdb/mobile memory
    }

    /**
     * Get hourly aggregations
     */
    async getHourlyAnalytics(date = null) {
        const targetDate = date || new Date().toISOString().split('T')[0];
        return this.db.data.analytics.filter(a => a.date === targetDate).sort((a, b) => a.hour - b.hour);
    }

    /**
     * Update hourly analytics
     */
    async updateHourlyAnalytics() {
        // Simplified for mobile performance
        await this.db.write();
    }

    // ═══════════════════════════════════════════════════════════════════════
    // GEOFENCING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Save geofence
     */
    async saveGeofence(name, lat, lng, radius) {
        this.db.data.geofences.push({
            name, center_lat: lat, center_lng: lng, radius, is_active: 1, created_at: new Date().toISOString()
        });
        await this.db.write();
    }

    /**
     * Get active geofences
     */
    async getActiveGeofences() {
        return this.db.data.geofences.filter(g => g.is_active === 1);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // OBSTACLES
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Record detected obstacle
     */
    async recordObstacle(lat, lng, radius, type, confidence) {
        this.db.data.obstacles.push({
            lat, lng, radius, obstacle_type: type, confidence, detected_at: new Date().toISOString()
        });
        await this.db.write();
    }

    /**
     * Get obstacles in area
     */
    async getObstaclesInArea(centerLat, centerLng, radius) {
        const latDelta = radius / 111000;
        const lngDelta = radius / (111000 * Math.cos(centerLat * Math.PI / 180));

        return this.db.data.obstacles.filter(o =>
            o.lat >= centerLat - latDelta && o.lat <= centerLat + latDelta &&
            o.lng >= centerLng - lngDelta && o.lng <= centerLng + lngDelta
        ).sort((a, b) => new Date(b.detected_at) - new Date(a.detected_at));
    }

    // ═══════════════════════════════════════════════════════════════════════
    // CLEANUP & MAINTENANCE
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Clean old telemetry data (keep last 30 days)
     */
    async cleanOldData(daysToKeep = 30) {
        const threshold = new Date(Date.now() - daysToKeep * 24 * 60 * 60 * 1000).getTime();
        const initialLen = this.db.data.telemetry.length;
        this.db.data.telemetry = this.db.data.telemetry.filter(t => new Date(t.timestamp).getTime() >= threshold);
        await this.db.write();
        console.log(`🧹 Cleaned ${initialLen - this.db.data.telemetry.length} old telemetry records`);
    }

    /**
     * Vacuum database (reclaim space)
     */
    async vacuum() {
        // lowdb just overwrites the file, so a write acts as a vacuum.
        await this.db.write();
        console.log('🗄️ Database vacuumed (lowdb JSON rewrite)');
    }

    /**
     * Close database connection
     */
    close() {
        return Promise.resolve();
    }
}

// Export singleton instance
const database = new RoverDatabase();
module.exports = database;
