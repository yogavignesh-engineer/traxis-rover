/**
 * 🎯 MISSION TEMPLATES LIBRARY
 * Pre-configured mission patterns for common tasks
 */

class MissionTemplates {
    constructor() {
        this.templates = this.getDefaultTemplates();
    }

    // Get all available templates
    getDefaultTemplates() {
        return [
            {
                id: 'perimeter_patrol',
                name: 'Perimeter Patrol',
                description: 'Patrol around a defined perimeter',
                icon: '🛡️',
                category: 'security',
                generator: this.generatePerimeterPatrol.bind(this)
            },
            {
                id: 'grid_scan',
                name: 'Grid Scan',
                description: 'Systematic grid search pattern',
                icon: '📐',
                category: 'survey',
                generator: this.generateGridScan.bind(this)
            },
            {
                id: 'waypoint_sequence',
                name: 'Sequential Points',
                description: 'Visit predefined points in order',
                icon: '🎯',
                category: 'navigation',
                generator: this.generateWaypointSequence.bind(this)
            },
            {
                id: 'spiral_search',
                name: 'Spiral Search',
                description: 'Expanding spiral search pattern',
                icon: '🌀',
                category: 'search',
                generator: this.generateSpiralSearch.bind(this)
            },
            {
                id: 'lawnmower',
                name: 'Lawnmower Pattern',
                description: 'Back-and-forth coverage pattern',
                icon: '🌾',
                category: 'coverage',
                generator: this.generateLawnmower.bind(this)
            },
            {
                id: 'return_to_home',
                name: 'Return to Home',
                description: 'Navigate back to starting point',
                icon: '🏠',
                category: 'safety',
                generator: this.generateReturnToHome.bind(this)
            },
            {
                id: 'figure_eight',
                name: 'Figure-8 Pattern',
                description: 'Figure-eight maneuver pattern',
                icon: '∞',
                category: 'training',
                generator: this.generateFigureEight.bind(this)
            }
        ];
    }

    // Generate perimeter patrol waypoints
    generatePerimeterPatrol(centerLat, centerLng, radiusMeters = 50, points = 8) {
        const waypoints = [];

        for (let i = 0; i < points; i++) {
            const angle = (i * 360) / points;
            const point = this.calculateOffset(centerLat, centerLng, radiusMeters, angle);
            waypoints.push({
                lat: point.lat,
                lng: point.lng,
                id: Date.now() + i
            });
        }

        // Close the loop
        waypoints.push({ ...waypoints[0], id: Date.now() + points });

        return waypoints;
    }

    // Generate grid scan pattern
    generateGridScan(centerLat, centerLng, sizeMeters = 100, spacing = 20) {
        const waypoints = [];
        const rows = Math.floor(sizeMeters / spacing);
        let id = Date.now();

        for (let row = 0; row < rows; row++) {
            const northOffset = (-sizeMeters / 2) + (row * spacing);

            const cols = row % 2 === 0 ? rows : -1;
            const step = row % 2 === 0 ? 1 : -1;
            const start = row % 2 === 0 ? 0 : rows - 1;

            for (let col = start; row % 2 === 0 ? col < rows : col >= 0; col += step) {
                const eastOffset = (-sizeMeters / 2) + (col * spacing);

                const point = this.calculateOffsetXY(
                    centerLat,
                    centerLng,
                    eastOffset,
                    northOffset
                );

                waypoints.push({
                    lat: point.lat,
                    lng: point.lng,
                    id: id++
                });
            }
        }

        return waypoints;
    }

    // Generate waypoint sequence
    generateWaypointSequence(points) {
        return points.map((p, i) => ({
            lat: p.lat,
            lng: p.lng,
            id: Date.now() + i
        }));
    }

    // Generate spiral search pattern
    generateSpiralSearch(centerLat, centerLng, maxRadius = 100, spacing = 10) {
        const waypoints = [];
        let radius = spacing;
        let angle = 0;
        let id = Date.now();

        while (radius <= maxRadius) {
            const point = this.calculateOffset(centerLat, centerLng, radius, angle);
            waypoints.push({
                lat: point.lat,
                lng: point.lng,
                id: id++
            });

            angle += 30; // 30 degrees per step
            radius += spacing / 12; // Gradually expand
        }

        return waypoints;
    }

    // Generate lawnmower pattern
    generateLawnmower(centerLat, centerLng, width = 100, height = 100, spacing = 15) {
        const waypoints = [];
        const rows = Math.floor(height / spacing);
        let id = Date.now();

        for (let row = 0; row < rows; row++) {
            const northOffset = (-height / 2) + (row * spacing);

            // Alternate direction for efficiency
            if (row % 2 === 0) {
                // West to East
                waypoints.push(
                    this.addWaypoint(centerLat, centerLng, -width / 2, northOffset, id++),
                    this.addWaypoint(centerLat, centerLng, width / 2, northOffset, id++)
                );
            } else {
                // East to West
                waypoints.push(
                    this.addWaypoint(centerLat, centerLng, width / 2, northOffset, id++),
                    this.addWaypoint(centerLat, centerLng, -width / 2, northOffset, id++)
                );
            }
        }

        return waypoints;
    }

    // Generate return to home
    generateReturnToHome(currentLat, currentLng, homeLat, homeLng) {
        return [
            {
                lat: currentLat,
                lng: currentLng,
                id: Date.now()
            },
            {
                lat: homeLat,
                lng: homeLng,
                id: Date.now() + 1
            }
        ];
    }

    // Generate figure-8 pattern
    generateFigureEight(centerLat, centerLng, radiusMeters = 30, points = 16) {
        const waypoints = [];
        let id = Date.now();

        for (let i = 0; i < points; i++) {
            const t = (i / points) * 2 * Math.PI;
            const x = radiusMeters * Math.sin(t);
            const y = radiusMeters * Math.sin(t) * Math.cos(t);

            const point = this.calculateOffsetXY(centerLat, centerLng, x, y);
            waypoints.push({
                lat: point.lat,
                lng: point.lng,
                id: id++
            });
        }

        return waypoints;
    }

    // Helper: Calculate lat/lng offset by distance and bearing
    calculateOffset(lat, lng, distanceMeters, bearingDegrees) {
        const R = 6371000; // Earth radius in meters
        const bearing = (bearingDegrees * Math.PI) / 180;
        const lat1 = (lat * Math.PI) / 180;
        const lng1 = (lng * Math.PI) / 180;

        const lat2 = Math.asin(
            Math.sin(lat1) * Math.cos(distanceMeters / R) +
            Math.cos(lat1) * Math.sin(distanceMeters / R) * Math.cos(bearing)
        );

        const lng2 =
            lng1 +
            Math.atan2(
                Math.sin(bearing) * Math.sin(distanceMeters / R) * Math.cos(lat1),
                Math.cos(distanceMeters / R) - Math.sin(lat1) * Math.sin(lat2)
            );

        return {
            lat: (lat2 * 180) / Math.PI,
            lng: (lng2 * 180) / Math.PI
        };
    }

    // Helper: Calculate offset by X,Y meters
    calculateOffsetXY(lat, lng, xMeters, yMeters) {
        const latOffset = yMeters / 111000;
        const lngOffset = xMeters / (111000 * Math.cos((lat * Math.PI) / 180));

        return {
            lat: lat + latOffset,
            lng: lng + lngOffset
        };
    }

    // Helper: Add waypoint with offset
    addWaypoint(centerLat, centerLng, eastOffset, northOffset, id) {
        const point = this.calculateOffsetXY(centerLat, centerLng, eastOffset, northOffset);
        return {
            lat: point.lat,
            lng: point.lng,
            id: id
        };
    }

    // Get template by ID
    getTemplate(id) {
        return this.templates.find(t => t.id === id);
    }

    // Get templates by category
    getByCategory(category) {
        return this.templates.filter(t => t.category === category);
    }

    // Get all templates
    getAll() {
        return this.templates;
    }
}

export default new MissionTemplates();
