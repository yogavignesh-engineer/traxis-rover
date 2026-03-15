/**
 * 🛡️ GEOFENCING & SAFETY SYSTEM
 * Ensures rover stays within safe operating boundaries
 */

class GeofencingSystem {
    constructor() {
        this.fence = this.loadFence();
        this.safetyCallbacks = [];
    }

    // Load saved fence from localStorage
    loadFence() {
        try {
            const stored = localStorage.getItem('rover_geofence');
            return stored ? JSON.parse(stored) : null;
        } catch (e) {
            console.error('Failed to load geofence:', e);
            return null;
        }
    }

    // Save fence to localStorage
    saveFence() {
        try {
            localStorage.setItem('rover_geofence', JSON.stringify(this.fence));
        } catch (e) {
            console.error('Failed to save geofence:', e);
        }
    }

    // Set circular geofence
    setCircularFence(centerLat, centerLng, radiusMeters) {
        this.fence = {
            type: 'circular',
            center: { lat: centerLat, lng: centerLng },
            radius: radiusMeters
        };
        this.saveFence();
    }

    // Set polygonal geofence
    setPolygonFence(vertices) {
        this.fence = {
            type: 'polygon',
            vertices: vertices // Array of {lat, lng}
        };
        this.saveFence();
    }

    // Set rectangular geofence
    setRectangularFence(bounds) {
        this.fence = {
            type: 'rectangular',
            bounds: bounds // {north, south, east, west}
        };
        this.saveFence();
    }

    // Clear geofence
    clearFence() {
        this.fence = null;
        localStorage.removeItem('rover_geofence');
    }

    // Check if point is inside fence
    isInside(lat, lng) {
        if (!this.fence) return true; // No fence = always inside

        switch (this.fence.type) {
            case 'circular':
                return this.isInsideCircle(lat, lng);
            case 'polygon':
                return this.isInsidePolygon(lat, lng);
            case 'rectangular':
                return this.isInsideRectangle(lat, lng);
            default:
                return true;
        }
    }

    // Check if point is inside circular fence
    isInsideCircle(lat, lng) {
        const distance = this.haversineDistance(
            lat,
            lng,
            this.fence.center.lat,
            this.fence.center.lng
        );
        return distance <= this.fence.radius;
    }

    // Check if point is inside polygonal fence (ray casting algorithm)
    isInsidePolygon(lat, lng) {
        const vertices = this.fence.vertices;
        let inside = false;

        for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
            const xi = vertices[i].lat;
            const yi = vertices[i].lng;
            const xj = vertices[j].lat;
            const yj = vertices[j].lng;

            const intersect =
                yi > lng !== yj > lng &&
                lat < ((xj - xi) * (lng - yi)) / (yj - yi) + xi;

            if (intersect) inside = !inside;
        }

        return inside;
    }

    // Check if point is inside rectangular fence
    isInsideRectangle(lat, lng) {
        return (
            lat <= this.fence.bounds.north &&
            lat >= this.fence.bounds.south &&
            lng <= this.fence.bounds.east &&
            lng >= this.fence.bounds.west
        );
    }

    // Get distance to fence boundary
    distanceToFence(lat, lng) {
        if (!this.fence) return Infinity;

        switch (this.fence.type) {
            case 'circular':
                const distToCenter = this.haversineDistance(
                    lat,
                    lng,
                    this.fence.center.lat,
                    this.fence.center.lng
                );
                return this.fence.radius - distToCenter;

            case 'polygon':
            case 'rectangular':
                // Approximate for now
                return this.isInside(lat, lng) ? 50 : -50;

            default:
                return Infinity;
        }
    }

    // Check if waypoint is safe
    isWaypointSafe(waypoint) {
        return this.isInside(waypoint.lat, waypoint.lng);
    }

    // Validate entire mission route
    validateMission(waypoints) {
        const violations = [];

        waypoints.forEach((wp, index) => {
            if (!this.isInside(wp.lat, wp.lng)) {
                violations.push({
                    index,
                    waypoint: wp,
                    reason: 'Waypoint outside geofence'
                });
            }
        });

        return {
            safe: violations.length === 0,
            violations
        };
    }

    // Register callback for fence violations
    onViolation(callback) {
        this.safetyCallbacks.push(callback);
    }

    // Trigger violation callbacks
    triggerViolation(lat, lng) {
        this.safetyCallbacks.forEach(callback => {
            callback({ lat, lng, fence: this.fence });
        });
    }

    // Get fence for display
    getFence() {
        return this.fence;
    }

    // Haversine distance calculation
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

    // Generate safe return-to-home waypoints
    generateReturnPath(currentLat, currentLng, homeLat, homeLng) {
        // Simple direct path for now
        // In production, use A* to avoid obstacles
        return [
            { lat: currentLat, lng: currentLng },
            { lat: homeLat, lng: homeLng }
        ];
    }
}

export default new GeofencingSystem();
