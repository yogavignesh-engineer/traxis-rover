/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🗄️ ELITE ROVER DATABASE LAYER
 * ═══════════════════════════════════════════════════════════════════════════
 * SQLite database for mission persistence, telemetry history, and analytics
 * 
 * Features:
 * - Mission recording & playback
 * - Telemetry time-series storage
 * - Analytics aggregation
 * - Event logging
 * - Session management
 * ═══════════════════════════════════════════════════════════════════════════
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Database file path
const DB_PATH = path.join(__dirname, 'rover_data.db');

class RoverDatabase {
    constructor() {
        this.db = null;
        this.initialized = false;
    }

    /**
     * Initialize database connection and create tables
     */
    async init() {
        return new Promise((resolve, reject) => {
            this.db = new sqlite3.Database(DB_PATH, (err) => {
                if (err) {
                    console.error('❌ Database connection failed:', err);
                    reject(err);
                    return;
                }
                console.log('🗄️ Database connected:', DB_PATH);

                // �️ FORTIFIED: Catch async SQLite errors that emit on the db object
                // Without this, WAL checkpoint failures or disk I/O errors crash the process
                this.db.on('error', (dbErr) => {
                    console.error('⚠️ SQLite background error (server survived):', dbErr.message);
                });

                // �🚀 INJECT THIS EXACT PRAGMA CONFIGURATION:
                this.db.serialize(() => {
                    this.db.run('PRAGMA journal_mode = WAL;');
                    this.db.run('PRAGMA synchronous = NORMAL;');
                    this.db.run('PRAGMA temp_store = MEMORY;');

                    this.createTables()
                        .then(() => {
                            this.initialized = true;
                            resolve();
                        })
                        .catch(reject);
                });
            });
        });
    }

    /**
     * Create all required tables
     */
    async createTables() {
        const tables = [
            // Mission sessions
            `CREATE TABLE IF NOT EXISTS missions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT UNIQUE NOT NULL,
                name TEXT DEFAULT 'Unnamed Mission',
                status TEXT DEFAULT 'CREATED',
                started_at DATETIME,
                completed_at DATETIME,
                total_distance REAL DEFAULT 0,
                total_duration INTEGER DEFAULT 0,
                waypoint_count INTEGER DEFAULT 0,
                waypoints_reached INTEGER DEFAULT 0,
                average_speed REAL DEFAULT 0,
                max_speed REAL DEFAULT 0,
                battery_start INTEGER,
                battery_end INTEGER,
                efficiency_score REAL DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,

            // Telemetry time-series data
            `CREATE TABLE IF NOT EXISTS telemetry (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                mission_id TEXT,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                speed REAL DEFAULT 0,
                heading REAL DEFAULT 0,
                battery INTEGER,
                signal INTEGER,
                gps_accuracy REAL,
                temperature REAL,
                altitude REAL,
                status TEXT
            )`,

            // Waypoints for each mission
            `CREATE TABLE IF NOT EXISTS waypoints (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                mission_id TEXT NOT NULL,
                waypoint_index INTEGER NOT NULL,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                label TEXT,
                reached_at DATETIME,
                time_to_reach INTEGER,
                distance_traveled REAL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,

            // System events log
            `CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                mission_id TEXT,
                event_type TEXT NOT NULL,
                event_data TEXT,
                severity TEXT DEFAULT 'INFO',
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,

            // Analytics aggregations (hourly/daily)
            `CREATE TABLE IF NOT EXISTS analytics (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date DATE NOT NULL,
                hour INTEGER,
                total_missions INTEGER DEFAULT 0,
                total_distance REAL DEFAULT 0,
                total_duration INTEGER DEFAULT 0,
                avg_speed REAL DEFAULT 0,
                avg_battery_usage REAL DEFAULT 0,
                waypoints_completed INTEGER DEFAULT 0,
                emergency_stops INTEGER DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(date, hour)
            )`,

            // Path recordings for replay
            `CREATE TABLE IF NOT EXISTS path_recordings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                mission_id TEXT NOT NULL,
                sequence INTEGER NOT NULL,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                heading REAL,
                speed REAL,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,

            // Geofence definitions
            `CREATE TABLE IF NOT EXISTS geofences (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                center_lat REAL NOT NULL,
                center_lng REAL NOT NULL,
                radius REAL NOT NULL,
                is_active INTEGER DEFAULT 1,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,

            // Obstacle map
            `CREATE TABLE IF NOT EXISTS obstacles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                radius REAL DEFAULT 1,
                obstacle_type TEXT DEFAULT 'unknown',
                confidence REAL DEFAULT 1.0,
                detected_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`,

            // Create indexes for performance
            `CREATE INDEX IF NOT EXISTS idx_telemetry_mission ON telemetry(mission_id)`,
            `CREATE INDEX IF NOT EXISTS idx_telemetry_timestamp ON telemetry(timestamp)`,
            `CREATE INDEX IF NOT EXISTS idx_events_mission ON events(mission_id)`,
            `CREATE INDEX IF NOT EXISTS idx_path_mission ON path_recordings(mission_id, sequence)`,
            `CREATE INDEX IF NOT EXISTS idx_obstacles_location ON obstacles(lat, lng)`,
            `CREATE INDEX IF NOT EXISTS idx_waypoints_mission ON waypoints(mission_id)`
        ];

        for (const sql of tables) {
            await this.run(sql);
        }

        console.log('📊 Database tables ready');
    }

    /**
     * Run a SQL statement
     */
    run(sql, params = []) {
        return new Promise((resolve, reject) => {
            if (!this.db) return reject(new Error('Database not initialized'));
            this.db.run(sql, params, function (err) {
                if (err) reject(err);
                else resolve({ lastID: this.lastID, changes: this.changes });
            });
        });
    }

    /**
     * Get single row
     */
    get(sql, params = []) {
        return new Promise((resolve, reject) => {
            if (!this.db) return reject(new Error('Database not initialized'));
            this.db.get(sql, params, (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
    }

    /**
     * Get all rows
     */
    all(sql, params = []) {
        return new Promise((resolve, reject) => {
            if (!this.db) return reject(new Error('Database not initialized'));
            this.db.all(sql, params, (err, rows) => {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });
    }

    // ═══════════════════════════════════════════════════════════════════════
    // MISSION MANAGEMENT
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Create a new mission session
     * @param {string} sessionId
     * @param {Array}  waypoints
     * @param {object} meta  - optional { startLat, startLng, totalDistance, missionType }
     */
    async createMission(sessionId, waypoints = [], meta = {}) {
        await this.run('BEGIN TRANSACTION');
        try {
            const name = `Mission ${new Date().toLocaleDateString()}`;
            const result = await this.run(
                `INSERT INTO missions (session_id, name, waypoint_count, status, started_at)
                 VALUES (?, ?, ?, 'CREATED', CURRENT_TIMESTAMP)`,
                [sessionId, name, waypoints.length]
            );

            for (let i = 0; i < waypoints.length; i++) {
                await this.run(
                    `INSERT INTO waypoints (mission_id, waypoint_index, lat, lng, label)
                     VALUES (?, ?, ?, ?, ?)`,
                    [sessionId, i, waypoints[i].lat, waypoints[i].lng, waypoints[i].label || null]
                );
            }
            await this.run('COMMIT');
            return result;
        } catch (error) {
            await this.run('ROLLBACK');
            throw error;
        }
    }

    /**
     * Start a mission
     */
    async startMission(sessionId, batteryLevel) {
        return this.run(
            `UPDATE missions SET status = 'RUNNING', started_at = CURRENT_TIMESTAMP, battery_start = ?
             WHERE session_id = ?`,
            [batteryLevel, sessionId]
        );
    }

    /**
     * Complete a mission
     */
    async completeMission(sessionId, stats) {
        const result = await this.run(
            `UPDATE missions SET 
                status = 'COMPLETED',
                completed_at = CURRENT_TIMESTAMP,
                total_distance = ?,
                total_duration = ?,
                waypoints_reached = ?,
                average_speed = ?,
                max_speed = ?,
                battery_end = ?,
                efficiency_score = ?
             WHERE session_id = ?`,
            [
                stats.totalDistance || 0,
                stats.totalDuration || 0,
                stats.waypointsReached || 0,
                stats.averageSpeed || 0,
                stats.maxSpeed || 0,
                stats.batteryEnd || 0,
                stats.efficiencyScore || 0,
                sessionId
            ]
        );
        if (result.changes === 0) {
            console.warn(`⚠️ completeMission: No mission found with session_id=${sessionId}`);
        }
        return result;
    }

    /**
     * Get mission by ID
     */
    async getMission(sessionId) {
        const mission = await this.get(
            `SELECT * FROM missions WHERE session_id = ?`,
            [sessionId]
        );

        if (mission) {
            mission.waypoints = await this.all(
                `SELECT * FROM waypoints WHERE mission_id = ? ORDER BY waypoint_index`,
                [sessionId]
            );
        }

        return mission;
    }

    /**
     * Get all missions (with pagination)
     */
    async getMissions(limit = 50, offset = 0) {
        return this.all(
            `SELECT * FROM missions ORDER BY created_at DESC LIMIT ? OFFSET ?`,
            [limit, offset]
        );
    }

    /**
     * Get mission count
     */
    async getMissionCount() {
        const result = await this.get(`SELECT COUNT(*) as count FROM missions`);
        return result?.count || 0;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // TELEMETRY RECORDING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Record telemetry data point
     */
    async recordTelemetry(missionId, data) {
        return this.run(
            `INSERT INTO telemetry 
             (mission_id, lat, lng, speed, heading, battery, signal, gps_accuracy, temperature, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                missionId,
                data.lat,
                data.lng,
                data.speed || 0,
                data.heading || 0,
                data.battery,
                data.signal,
                data.gpsAccuracy,
                data.temperature,
                data.status
            ]
        );
    }

    /**
     * Record path point for replay
     */
    async recordPathPoint(missionId, sequence, data) {
        return this.run(
            `INSERT INTO path_recordings (mission_id, sequence, lat, lng, heading, speed)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [missionId, sequence, data.lat, data.lng, data.heading, data.speed]
        );
    }

    /**
     * Get telemetry for a mission
     */
    async getMissionTelemetry(missionId, limit = 1000) {
        return this.all(
            `SELECT * FROM telemetry WHERE mission_id = ? ORDER BY timestamp LIMIT ?`,
            [missionId, limit]
        );
    }

    /**
     * Get path recording for replay
     */
    async getMissionPath(missionId) {
        return this.all(
            `SELECT * FROM path_recordings WHERE mission_id = ? ORDER BY sequence`,
            [missionId]
        );
    }

    /**
     * Get recent telemetry (for live charts)
     */
    async getRecentTelemetry(minutes = 30) {
        return this.all(
            `SELECT * FROM telemetry 
             WHERE timestamp >= datetime('now', '-' || ? || ' minutes')
             ORDER BY timestamp`,
            [minutes]
        );
    }

    // ═══════════════════════════════════════════════════════════════════════
    // EVENT LOGGING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Log an event
     */
    async logEvent(missionId, eventType, eventData, severity = 'INFO') {
        return this.run(
            `INSERT INTO events (mission_id, event_type, event_data, severity)
             VALUES (?, ?, ?, ?)`,
            [missionId, eventType, JSON.stringify(eventData), severity]
        );
    }

    /**
     * Get events for a mission
     */
    async getMissionEvents(missionId) {
        return this.all(
            `SELECT * FROM events WHERE mission_id = ? ORDER BY timestamp`,
            [missionId]
        );
    }

    /**
     * Get recent events (all missions)
     */
    async getRecentEvents(limit = 100) {
        return this.all(
            `SELECT * FROM events ORDER BY timestamp DESC LIMIT ?`,
            [limit]
        );
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ANALYTICS
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Get overall statistics
     */
    async getOverallStats() {
        const stats = await this.get(`
            SELECT 
                COUNT(*) as total_missions,
                SUM(total_distance) as total_distance,
                SUM(total_duration) as total_duration,
                AVG(average_speed) as avg_speed,
                MAX(max_speed) as top_speed,
                SUM(waypoints_reached) as total_waypoints,
                AVG(efficiency_score) as avg_efficiency,
                COUNT(CASE WHEN status = 'COMPLETED' THEN 1 END) as completed_missions,
                COUNT(CASE WHEN status = 'ABORTED' THEN 1 END) as aborted_missions
            FROM missions
        `);

        const recentActivity = await this.all(`
            SELECT DATE(created_at) as date, COUNT(*) as missions, SUM(total_distance) as distance
            FROM missions
            WHERE created_at >= date('now', '-7 days')
            GROUP BY DATE(created_at)
            ORDER BY date
        `);

        return {
            ...stats,
            recentActivity,
            totalDistanceKm: (stats?.total_distance || 0) / 1000,
            totalDurationHours: (stats?.total_duration || 0) / 3600
        };
    }

    /**
     * Get speed statistics
     */
    async getSpeedStats() {
        return this.all(`
            SELECT 
                strftime('%H', timestamp) as hour,
                AVG(speed) as avg_speed,
                MAX(speed) as max_speed,
                COUNT(*) as data_points
            FROM telemetry
            WHERE timestamp >= datetime('now', '-24 hours')
            GROUP BY hour
            ORDER BY hour
        `);
    }

    /**
     * Get battery usage patterns
     */
    async getBatteryStats() {
        return this.all(`
            SELECT 
                mission_id,
                MAX(battery) - MIN(battery) as battery_used,
                SUM(CASE WHEN speed > 0 THEN 1 ELSE 0 END) * 100.0 / COUNT(*) as active_percent
            FROM telemetry
            WHERE mission_id IS NOT NULL
            GROUP BY mission_id
            ORDER BY battery_used DESC
            LIMIT 20
        `);
    }

    /**
     * Get hourly aggregations
     */
    async getHourlyAnalytics(date = null) {
        const targetDate = date || new Date().toISOString().split('T')[0];
        return this.all(
            `SELECT * FROM analytics WHERE date = ? ORDER BY hour`,
            [targetDate]
        );
    }

    /**
     * Update hourly analytics
     */
    async updateHourlyAnalytics() {
        const now = new Date();
        const date = now.toISOString().split('T')[0];
        const hour = now.getHours();

        const hourStats = await this.get(`
            SELECT 
                COUNT(DISTINCT mission_id) as missions,
                SUM(speed) / NULLIF(COUNT(*), 0) as avg_speed,
                COUNT(*) as data_points
            FROM telemetry
            WHERE DATE(timestamp) = ? AND strftime('%H', timestamp) = ?
        `, [date, hour.toString().padStart(2, '0')]);

        if (hourStats?.data_points > 0) {
            await this.run(
                `INSERT OR REPLACE INTO analytics (date, hour, total_missions, avg_speed)
                 VALUES (?, ?, ?, ?)`,
                [date, hour, hourStats.missions, hourStats.avg_speed]
            );
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // GEOFENCING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Save geofence
     */
    async saveGeofence(name, lat, lng, radius) {
        return this.run(
            `INSERT INTO geofences (name, center_lat, center_lng, radius) VALUES (?, ?, ?, ?)`,
            [name, lat, lng, radius]
        );
    }

    /**
     * Get active geofences
     */
    async getActiveGeofences() {
        return this.all(`SELECT * FROM geofences WHERE is_active = 1`);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // OBSTACLES
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Record detected obstacle
     */
    async recordObstacle(lat, lng, radius, type, confidence) {
        return this.run(
            `INSERT INTO obstacles (lat, lng, radius, obstacle_type, confidence)
             VALUES (?, ?, ?, ?, ?)`,
            [lat, lng, radius, type, confidence]
        );
    }

    /**
     * Get obstacles in area
     */
    async getObstaclesInArea(centerLat, centerLng, radius) {
        // Rough bounding box filter (SQLite doesn't have geo functions)
        const latDelta = radius / 111000; // ~111km per degree
        const lngDelta = radius / (111000 * Math.cos(centerLat * Math.PI / 180));

        return this.all(
            `SELECT * FROM obstacles 
             WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?
             ORDER BY detected_at DESC
             LIMIT 500`,
            [
                centerLat - latDelta,
                centerLat + latDelta,
                centerLng - lngDelta,
                centerLng + lngDelta
            ]
        );
    }

    // ═══════════════════════════════════════════════════════════════════════
    // CLEANUP & MAINTENANCE
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Clean old telemetry data (keep last 30 days)
     */
    async cleanOldData(daysToKeep = 30) {
        const result = await this.run(
            `DELETE FROM telemetry WHERE timestamp < datetime('now', '-' || ? || ' days')`,
            [daysToKeep]
        );
        console.log(`🧹 Cleaned ${result.changes} old telemetry records`);
        return result;
    }

    /**
     * Vacuum database (reclaim space)
     */
    async vacuum() {
        await this.run('VACUUM');
        console.log('🗄️ Database vacuumed');
    }

    /**
     * Close database connection
     */
    close() {
        return new Promise((resolve, reject) => {
            if (this.db) {
                this.db.close((err) => {
                    if (err) {
                        console.error('❌ Database close error:', err.message);
                        return reject(err);
                    }
                    console.log('🗄️ Database connection closed');
                    resolve();
                });
            } else {
                resolve();
            }
        });
    }
}

// Export singleton instance
const database = new RoverDatabase();
module.exports = database;
