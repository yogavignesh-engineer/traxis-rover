/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🗺️ A* PATHFINDING ENGINE
 * ═══════════════════════════════════════════════════════════════════════════
 * Real A* pathfinding with geographic coordinate support and obstacle avoidance
 * 
 * Features:
 * - A* algorithm for optimal path finding
 * - Obstacle avoidance with configurable margins
 * - Geofence compliance
 * - Path smoothing
 * - Multi-point route optimization (TSP approximation)
 * ═══════════════════════════════════════════════════════════════════════════
 */

const database = require('./database');
const axios = require('axios');
const analytics = require('./analytics');

class PathfindingEngine {
    constructor() {
        // Grid resolution for pathfinding (meters)
        this.gridResolution = 0.5; // 0.5 meter grid cells

        // Obstacle safety margin (meters)
        this.safetyMargin = 1.0;

        // Maximum search iterations
        this.maxIterations = 10000;

        // Cache for obstacle data
        this.obstacleCache = new Map();
        this.cacheTimeout = 60000; // 1 minute cache
    }

    /**
     * Purge expired cache entries (called from server cleanup interval)
     */
    cleanExpiredCache() {
        const now = Date.now();
        let cleaned = 0;
        this.obstacleCache.forEach((value, key) => {
            if (now - value.time > this.cacheTimeout * 3) {
                this.obstacleCache.delete(key);
                cleaned++;
            }
        });
        if (cleaned > 0) console.log(`🧹 Cleaned ${cleaned} expired pathfinding cache entries`);
    }

    /**
     * Main A* pathfinding between two GPS coordinates
     */
    async findPath(startLat, startLng, endLat, endLng, options = {}) {
        const startTime = Date.now();

        const config = {
            avoidObstacles: options.avoidObstacles !== false,
            respectGeofence: options.respectGeofence !== false,
            smoothPath: options.smoothPath !== false,
            maxDeviation: options.maxDeviation || 50, // Max meters to deviate
            gridSize: options.gridSize || this.gridResolution
        };

        // Check if direct path is possible
        const directDistance = this.haversineDistance(startLat, startLng, endLat, endLng);

        if (directDistance < 5) {
            // Very short distance, just go direct
            return {
                success: true,
                path: [
                    { lat: startLat, lng: startLng },
                    { lat: endLat, lng: endLng }
                ],
                distance: directDistance,
                computeTime: Date.now() - startTime,
                method: 'direct'
            };
        }

        // Get obstacles in the area
        const obstacles = config.avoidObstacles
            ? await this.getObstaclesInArea(startLat, startLng, endLat, endLng)
            : [];

        // Get active geofences
        const geofences = config.respectGeofence
            ? await database.getActiveGeofences()
            : [];

        // If no obstacles, check for direct path viability
        if (obstacles.length === 0 && this.isGeofenceCompliant(startLat, startLng, endLat, endLng, geofences)) {
            const simplePath = this.createDirectPath(startLat, startLng, endLat, endLng);
            return {
                success: true,
                path: simplePath,
                distance: directDistance,
                computeTime: Date.now() - startTime,
                exploredHexes: [],
                method: 'direct'
            };
        }

        // Run A* algorithm
        const result = await this.aStarSearch(
            { lat: startLat, lng: startLng },
            { lat: endLat, lng: endLng },
            obstacles,
            geofences,
            config
        );

        // Smooth path if requested
        if (result.success && config.smoothPath) {
            result.path = this.smoothPath(result.path);
        }

        result.computeTime = Date.now() - startTime;
        return result;
    }

    /**
     * A* search algorithm implementation
     */
    async aStarSearch(start, goal, obstacles, geofences, config) {
        // Convert GPS to local grid coordinates
        const origin = { lat: Math.min(start.lat, goal.lat), lng: Math.min(start.lng, goal.lng) };
        const gridScale = this.metersToLatLng(config.gridSize, (start.lat + goal.lat) / 2);

        const startGrid = this.gpsToGrid(start.lat, start.lng, origin, gridScale);
        const goalGrid = this.gpsToGrid(goal.lat, goal.lng, origin, gridScale);

        // A* data structures
        const openSet = new PriorityQueue();
        const closedSet = new Set();
        const gScore = new Map();
        const fScore = new Map();
        const cameFrom = new Map();

        const startKey = this.gridKey(startGrid);
        gScore.set(startKey, 0);
        fScore.set(startKey, this.heuristic(startGrid, goalGrid));
        openSet.push({ node: startGrid, f: fScore.get(startKey), key: startKey });

        // 🛡️ ELITE OVERHAUL: O(1) Spatial Hash Grid for Obstacles
        // Converts 2,000,000 math operations into instant Set.has() lookups
        const blockedCells = new Set();
        for (const obs of obstacles) {
            const obsGrid = this.gpsToGrid(obs.lat, obs.lng, origin, gridScale);
            const radiusInCells = Math.ceil(((obs.radius || 1) + this.safetyMargin) / config.gridSize);
            
            for(let dx = -radiusInCells; dx <= radiusInCells; dx++) {
                for(let dy = -radiusInCells; dy <= radiusInCells; dy++) {
                    if (dx*dx + dy*dy <= radiusInCells*radiusInCells) {
                        blockedCells.add(`${obsGrid.x + dx},${obsGrid.y + dy}`);
                    }
                }
            }
        }

        let iterations = 0;
        const exploredHexes = [];

        while (!openSet.isEmpty() && iterations < this.maxIterations) {
            iterations++;

            // 🛡️ THE EVENT LOOP SAVIOR: Yield to the CPU every 500 calculations
            if (iterations % 500 === 0) {
                await new Promise(resolve => setImmediate(resolve));
            }

            const current = openSet.pop().node;
            const currentKey = this.gridKey(current);

            // Skip stale duplicates (lazy deletion from priority queue)
            if (closedSet.has(currentKey)) continue;

            // Check if we reached the goal
            if (current.x === goalGrid.x && current.y === goalGrid.y) {
                const path = this.reconstructPath(cameFrom, current, origin, gridScale);
                // 🛡️ Phase 8: Dead Zone RF Violation Check
                let rfWarning = null;
                const pathBuckets = new Set(path.map(p => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`));
                for (const bucket of pathBuckets) {
                    let totalSignal = 0;
                    let count = 0;
                    for (const session of analytics.activeSessions.values()) {
                        if (session.heatmaps && session.heatmaps.rf && session.heatmaps.rf[bucket]) {
                            totalSignal += session.heatmaps.rf[bucket].reduce((a,b)=>a+b,0);
                            count += session.heatmaps.rf[bucket].length;
                        }
                    }
                    if (count > 0 && (totalSignal / count) < -85) {
                        rfWarning = 'WARNING: Optimal path traverses known RF Dead Zone (< -85dBm)';
                        break;
                    }
                }
                
                return {
                    success: true,
                    path,
                    distance: this.calculatePathDistance(path),
                    iterations,
                    exploredHexes,
                    rfWarning,
                    method: 'astar'
                };
            }

            closedSet.add(currentKey);
            // 🛡️ Phase 8 Virtual Sensor: Export explored nodes to frontend for visual algorithm playback
            exploredHexes.push(this.gridToGps(current.x, current.y, origin, gridScale));

            // Explore neighbors (8-directional)
            const neighbors = this.getNeighbors(current);

            for (const neighbor of neighbors) {
                const neighborKey = this.gridKey(neighbor);

                if (closedSet.has(neighborKey)) continue;

                // Convert back to GPS for obstacle/geofence checks
                const neighborGPS = this.gridToGps(neighbor.x, neighbor.y, origin, gridScale);

                // Check if passable (not blocked by obstacles or geofence)
                if (blockedCells.has(neighborKey)) continue; // Instantly skips obstacles
                if (!this.isGeofenceCompliant(neighborGPS.lat, neighborGPS.lng, neighborGPS.lat, neighborGPS.lng, geofences)) {
                    continue;
                }

                // Calculate scores
                const moveCost = neighbor.diagonal ? 1.414 : 1; // √2 for diagonal
                const tentativeG = gScore.get(currentKey) + moveCost;

                if (!gScore.has(neighborKey) || tentativeG < gScore.get(neighborKey)) {
                    cameFrom.set(neighborKey, current);
                    gScore.set(neighborKey, tentativeG);
                    const newF = tentativeG + this.heuristic(neighbor, goalGrid);
                    fScore.set(neighborKey, newF);

                    // Always push (allows lazy deletion of stale entries when popped)
                    openSet.push({ node: neighbor, f: newF, key: neighborKey });
                }
            }
        }

        // No path found - return direct path with warning
        console.log(`⚠️ A* could not find path after ${iterations} iterations`);
        return {
            success: false,
            path: this.createDirectPath(start.lat, start.lng, goal.lat, goal.lng),
            distance: this.haversineDistance(start.lat, start.lng, goal.lat, goal.lng),
            iterations,
            exploredHexes,
            method: 'direct-fallback',
            warning: 'Optimal path not found, using direct route'
        };
    }

    /**
     * Optimize waypoint order using nearest neighbor TSP approximation
     */
    optimizeWaypointOrder(startLat, startLng, waypoints) {
        if (waypoints.length <= 2) {
            return {
                optimized: false,
                waypoints,
                originalDistance: this.calculateTotalDistance(startLat, startLng, waypoints),
                optimizedDistance: this.calculateTotalDistance(startLat, startLng, waypoints)
            };
        }

        // Nearest neighbor algorithm
        const remaining = [...waypoints];
        const optimized = [];
        let currentLat = startLat;
        let currentLng = startLng;

        while (remaining.length > 0) {
            let nearestIndex = 0;
            let nearestDistance = Infinity;

            for (let i = 0; i < remaining.length; i++) {
                const dist = this.haversineDistance(currentLat, currentLng, remaining[i].lat, remaining[i].lng);
                if (dist < nearestDistance) {
                    nearestDistance = dist;
                    nearestIndex = i;
                }
            }

            const nearest = remaining.splice(nearestIndex, 1)[0];
            optimized.push(nearest);
            currentLat = nearest.lat;
            currentLng = nearest.lng;
        }

        const originalDistance = this.calculateTotalDistance(startLat, startLng, waypoints);
        const optimizedDistance = this.calculateTotalDistance(startLat, startLng, optimized);

        return {
            optimized: optimizedDistance < originalDistance,
            waypoints: optimized,
            originalDistance: Math.round(originalDistance),
            optimizedDistance: Math.round(optimizedDistance),
            saved: Math.round(originalDistance - optimizedDistance),
            improvement: ((originalDistance - optimizedDistance) / originalDistance * 100).toFixed(1) + '%'
        };
    }

    /**
     * Calculate optimal return-to-home path
     */
    async calculateRTHPath(roverLat, roverLng, homeLat, homeLng, currentObstacles = []) {
        // Try A* path first
        const pathResult = await this.findPath(roverLat, roverLng, homeLat, homeLng, {
            avoidObstacles: true,
            respectGeofence: true,
            smoothPath: true
        });

        // Add intermediate waypoints if path is long
        const distance = pathResult.distance;

        if (distance > 100) {
            // Break into segments every 25 meters
            const segments = Math.ceil(distance / 25);
            const intermediatePoints = [];

            for (let i = 1; i < segments; i++) {
                const ratio = i / segments;
                // Find point on path at this ratio
                const pathIndex = Math.floor(ratio * (pathResult.path.length - 1));
                if (pathResult.path[pathIndex]) {
                    intermediatePoints.push(pathResult.path[pathIndex]);
                }
            }

            return {
                ...pathResult,
                rthType: 'guided',
                intermediateWaypoints: intermediatePoints,
                estimatedTime: distance / 0.5 // Assuming 0.5 m/s speed
            };
        }

        return {
            ...pathResult,
            rthType: 'direct',
            estimatedTime: distance / 0.5
        };
    }

    // ═══════════════════════════════════════════════════════════════════════
    // OSRM GLOBAL ROAD PATHFINDING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * 🌍 GLOBAL ROAD PATHFINDING (OSRM INTEGRATION)
     * Automatically maps routes onto real physical roads anywhere on Earth.
     */
    async getGlobalRoadRoute(startLat, startLng, endLat, endLng) {
        console.log(`[NAV] Requesting satellite road data from OSRM...`);

        try {
            const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?geometries=geojson&overview=full`;
            const response = await axios.get(url, { timeout: 2000 });

            if (response.data.code !== 'Ok') {
                throw new Error("No road found between these coordinates.");
            }

            // 🛡️ FIX R2-12: Guard against OSRM returning 'Ok' with empty/malformed routes
            const route = response.data.routes?.[0];
            if (!route || !route.geometry?.coordinates) {
                throw new Error("OSRM returned no usable route geometry.");
            }

            const coordinates = route.geometry.coordinates;
            let rawPath = coordinates.map(coord => ({ lat: coord[1], lng: coord[0] }));
            let optimizedBreadcrumbs = this.downsamplePath(rawPath, 4.0);

            // 🚀 THE LAST MILE OVERRIDE: 
            // Check how far OSRM's "snapped" road endpoint is from your ACTUAL clicked waypoint
            const lastOSRMPoint = optimizedBreadcrumbs[optimizedBreadcrumbs.length - 1];
            const distToExactTarget = this.haversineDistance(lastOSRMPoint.lat, lastOSRMPoint.lng, endLat, endLng);

            // If the exact target is more than 2 meters off the paved road...
            if (distToExactTarget > 2.0) {
                console.log(`[NAV] Target is off-road (${distToExactTarget.toFixed(1)}m). Initiating Last-Mile Hybrid Routing.`);

                // Force the rover to drive off the road to the exact GPS coordinate at the very end
                optimizedBreadcrumbs.push({ lat: endLat, lng: endLng });
                rawPath.push({ lat: endLat, lng: endLng }); // Update the glowing line on the dashboard too
            }

            if (optimizedBreadcrumbs.length > 50) {
                console.warn(`[NAV] Path too long! Truncating to 50 breadcrumbs.`);
                optimizedBreadcrumbs = optimizedBreadcrumbs.slice(0, 50);
            }

            return {
                status: 'success',
                distanceText: `${(response.data.routes[0].distance / 1000).toFixed(2)} km`,
                durationText: `${Math.round(response.data.routes[0].duration / 60)} mins`,
                breadcrumbs: optimizedBreadcrumbs,
                fullRoute: rawPath
            };

        } catch (error) {
            console.error(`[NAV] OSRM API Error/Timeout:`, error.message);
            console.log(`[NAV] Generating Haversine fallback straight-line route...`);

            const distance = this.haversineDistance(startLat, startLng, endLat, endLng);
            const numPoints = Math.max(2, Math.floor(distance / 5.0)); // A point every 5 meters
            let fallbackPath = [];

            for (let i = 0; i <= numPoints; i++) {
                const fraction = i / numPoints;
                const lat = startLat + (endLat - startLat) * fraction;
                const lng = startLng + (endLng - startLng) * fraction;
                fallbackPath.push({ lat, lng });
            }

            // 🛡️ THE HEAP SAVIOR: Compress the fallback path to max 50 points
            if (fallbackPath.length > 50) {
                console.warn(`[NAV] Fallback path too large for ESP32! Compressing...`);
                const step = Math.ceil(fallbackPath.length / 50);
                fallbackPath = fallbackPath.filter((_, i) => i % step === 0);

                // Guarantee the final coordinate is exact
                if (fallbackPath[fallbackPath.length - 1].lat !== endLat) {
                    fallbackPath.push({ lat: endLat, lng: endLng });
                }
            }

            return {
                status: 'fallback', // Distinct from 'success' — straight-line, not road-routed
                distanceText: `${(distance / 1000).toFixed(2)} km`,
                durationText: `${Math.round((distance / 0.5) / 60)} mins`, // 0.5m/s approx
                breadcrumbs: fallbackPath,
                fullRoute: fallbackPath,
                warning: 'OSRM Offline - Used straight-line fallback'
            };
        }
    }

    /**
     * Reduces the number of waypoints by ensuring a minimum physical distance between them
     */
    downsamplePath(path, minDistanceMeters) {
        if (path.length <= 2) return path;

        let filtered = [path[0]];
        let lastKept = path[0];

        for (let i = 1; i < path.length - 1; i++) {
            let dist = this.haversineDistance(lastKept.lat, lastKept.lng, path[i].lat, path[i].lng);
            if (dist >= minDistanceMeters) {
                filtered.push(path[i]);
                lastKept = path[i];
            }
        }

        // Always include the final destination
        filtered.push(path[path.length - 1]);
        return filtered;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // HELPER FUNCTIONS
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Get obstacles in area (with caching)
     */
    async getObstaclesInArea(lat1, lng1, lat2, lng2) {
        const cacheKey = `${lat1.toFixed(5)},${lng1.toFixed(5)}-${lat2.toFixed(5)},${lng2.toFixed(5)}`;
        const cached = this.obstacleCache.get(cacheKey);

        if (cached && Date.now() - cached.time < this.cacheTimeout) {
            return cached.data;
        }

        // Get obstacles from database
        const centerLat = (lat1 + lat2) / 2;
        const centerLng = (lng1 + lng2) / 2;
        const radius = this.haversineDistance(lat1, lng1, lat2, lng2) / 2 + 20;

        const obstacles = await database.getObstaclesInArea(centerLat, centerLng, radius);

        // 🦇 HACK 4: A-Star Obstacle Injection
        // Inject dynamically detected obstacles from the rover's radar
        if (global.dynamicObstacles && global.dynamicObstacles.length > 0) {
            // Clean up old ones (older than 2 mins)
            global.dynamicObstacles = global.dynamicObstacles.filter(o => Date.now() - o.time < 120000);
            obstacles.push(...global.dynamicObstacles);
            console.log(`[A-STAR] Injected ${global.dynamicObstacles.length} dynamic obstacles into pathfinding mesh.`);
        }

        this.obstacleCache.set(cacheKey, { data: obstacles, time: Date.now() });
        return obstacles;
    }

    /**
     * Check if position is passable (not blocked)
     */
    isPassable(pos, obstacles, geofences, config) {
        // Check obstacles
        for (const obstacle of obstacles) {
            const distance = this.haversineDistance(pos.lat, pos.lng, obstacle.lat, obstacle.lng);
            if (distance < (obstacle.radius || 1) + this.safetyMargin) {
                return false;
            }
        }

        // Check geofences (must be inside all geofences)
        for (const fence of geofences) {
            if (fence.is_active) {
                const distance = this.haversineDistance(pos.lat, pos.lng, fence.center_lat, fence.center_lng);
                if (distance > fence.radius - this.safetyMargin) {
                    return false; // Outside geofence
                }
            }
        }

        return true;
    }

    /**
     * Check if direct line is geofence compliant
     */
    isGeofenceCompliant(lat1, lng1, lat2, lng2, geofences) {
        if (geofences.length === 0) return true;

        // Check start, end, and midpoint
        const midLat = (lat1 + lat2) / 2;
        const midLng = (lng1 + lng2) / 2;

        for (const fence of geofences) {
            if (!fence.is_active) continue;

            const d1 = this.haversineDistance(lat1, lng1, fence.center_lat, fence.center_lng);
            const d2 = this.haversineDistance(lat2, lng2, fence.center_lat, fence.center_lng);
            const dMid = this.haversineDistance(midLat, midLng, fence.center_lat, fence.center_lng);

            if (d1 > fence.radius || d2 > fence.radius || dMid > fence.radius) {
                return false;
            }
        }

        return true;
    }

    /**
     * Create intermediate points on direct path
     */
    createDirectPath(lat1, lng1, lat2, lng2, numPoints = 10) {
        const path = [];
        for (let i = 0; i <= numPoints; i++) {
            const ratio = i / numPoints;
            path.push({
                lat: lat1 + (lat2 - lat1) * ratio,
                lng: lng1 + (lng2 - lng1) * ratio
            });
        }
        return path;
    }

    /**
     * Smooth path using Douglas-Peucker algorithm
     */
    smoothPath(path, tolerance = 0.5) {
        if (path.length <= 2) return path;

        // Find point farthest from line between first and last
        let maxDist = 0;
        let maxIndex = 0;

        const start = path[0];
        const end = path[path.length - 1];

        for (let i = 1; i < path.length - 1; i++) {
            const dist = this.pointToLineDistance(path[i], start, end);
            if (dist > maxDist) {
                maxDist = dist;
                maxIndex = i;
            }
        }

        // If max distance exceeds tolerance, recursively simplify
        if (maxDist > tolerance) {
            const left = this.smoothPath(path.slice(0, maxIndex + 1), tolerance);
            const right = this.smoothPath(path.slice(maxIndex), tolerance);
            return left.slice(0, -1).concat(right);
        }

        // Return simplified (just endpoints)
        return [start, end];
    }

    /**
     * Calculate perpendicular distance from point to line
     */
    pointToLineDistance(point, lineStart, lineEnd) {
        const A = point.lat - lineStart.lat;
        const B = point.lng - lineStart.lng;
        const C = lineEnd.lat - lineStart.lat;
        const D = lineEnd.lng - lineStart.lng;

        const dot = A * C + B * D;
        const lenSq = C * C + D * D;

        let param = lenSq !== 0 ? dot / lenSq : -1;

        let nearestLat, nearestLng;

        if (param < 0) {
            nearestLat = lineStart.lat;
            nearestLng = lineStart.lng;
        } else if (param > 1) {
            nearestLat = lineEnd.lat;
            nearestLng = lineEnd.lng;
        } else {
            nearestLat = lineStart.lat + param * C;
            nearestLng = lineStart.lng + param * D;
        }

        return this.haversineDistance(point.lat, point.lng, nearestLat, nearestLng);
    }

    /**
     * Reconstruct path from A* result
     */
    reconstructPath(cameFrom, current, origin, gridScale) {
        const path = [];
        let node = current;

        while (node) {
            const gps = this.gridToGps(node.x, node.y, origin, gridScale);
            path.unshift(gps);
            node = cameFrom.get(this.gridKey(node));
        }

        return path;
    }

    /**
     * Get 8-directional neighbors
     */
    getNeighbors(node) {
        return [
            { x: node.x + 1, y: node.y, diagonal: false },
            { x: node.x - 1, y: node.y, diagonal: false },
            { x: node.x, y: node.y + 1, diagonal: false },
            { x: node.x, y: node.y - 1, diagonal: false },
            { x: node.x + 1, y: node.y + 1, diagonal: true },
            { x: node.x + 1, y: node.y - 1, diagonal: true },
            { x: node.x - 1, y: node.y + 1, diagonal: true },
            { x: node.x - 1, y: node.y - 1, diagonal: true }
        ];
    }

    /**
     * Heuristic function (Euclidean distance)
     */
    heuristic(a, b) {
        return Math.sqrt(Math.pow(b.x - a.x, 2) + Math.pow(b.y - a.y, 2));
    }

    /**
     * Create unique key for grid position
     */
    gridKey(grid) {
        return `${grid.x},${grid.y}`;
    }

    /**
     * Convert GPS to grid coordinates
     */
    gpsToGrid(lat, lng, origin, scale) {
        return {
            x: Math.round((lat - origin.lat) / scale.lat),
            y: Math.round((lng - origin.lng) / scale.lng)
        };
    }

    /**
     * Convert grid to GPS coordinates
     */
    gridToGps(x, y, origin, scale) {
        return {
            lat: origin.lat + x * scale.lat,
            lng: origin.lng + y * scale.lng
        };
    }

    /**
     * Get meters to lat/lng conversion factor
     */
    metersToLatLng(meters, referenceLatitude = 10) {
        return {
            lat: meters / 111000,
            lng: meters / (111000 * Math.cos(referenceLatitude * Math.PI / 180))
        };
    }

    /**
     * Haversine distance formula
     */
    haversineDistance(lat1, lng1, lat2, lng2) {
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

    /**
     * Calculate total distance for waypoint list
     */
    calculateTotalDistance(startLat, startLng, waypoints) {
        if (waypoints.length === 0) return 0;

        let total = this.haversineDistance(startLat, startLng, waypoints[0].lat, waypoints[0].lng);
        for (let i = 0; i < waypoints.length - 1; i++) {
            total += this.haversineDistance(
                waypoints[i].lat, waypoints[i].lng,
                waypoints[i + 1].lat, waypoints[i + 1].lng
            );
        }
        return total;
    }

    /**
     * Calculate total path distance
     */
    calculatePathDistance(path) {
        let total = 0;
        for (let i = 0; i < path.length - 1; i++) {
            total += this.haversineDistance(
                path[i].lat, path[i].lng,
                path[i + 1].lat, path[i + 1].lng
            );
        }
        return Math.round(total);
    }
}

/**
 * Binary Heap Priority Queue for A* (O(log n) push/pop)
 */
class PriorityQueue {
    constructor() {
        this.heap = [];
    }

    push(item) {
        this.heap.push(item);
        this._bubbleUp(this.heap.length - 1);
    }

    pop() {
        if (this.heap.length === 0) return undefined;
        const top = this.heap[0];
        const bottom = this.heap.pop();
        if (this.heap.length > 0) {
            this.heap[0] = bottom;
            this._sinkDown(0);
        }
        return top;
    }

    isEmpty() {
        return this.heap.length === 0;
    }

    _bubbleUp(idx) {
        while (idx > 0) {
            const parent = (idx - 1) >> 1;
            if (this.heap[idx].f >= this.heap[parent].f) break;
            [this.heap[idx], this.heap[parent]] = [this.heap[parent], this.heap[idx]];
            idx = parent;
        }
    }

    _sinkDown(idx) {
        const length = this.heap.length;
        while (true) {
            let smallest = idx;
            const left = 2 * idx + 1;
            const right = 2 * idx + 2;
            if (left < length && this.heap[left].f < this.heap[smallest].f) smallest = left;
            if (right < length && this.heap[right].f < this.heap[smallest].f) smallest = right;
            if (smallest === idx) break;
            [this.heap[idx], this.heap[smallest]] = [this.heap[smallest], this.heap[idx]];
            idx = smallest;
        }
    }
}

// Export singleton instance
module.exports = new PathfindingEngine();
