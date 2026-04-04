/**
 * 🧠 A* PATHFINDING ALGORITHM
 * Intelligent route planning with obstacle avoidance
 */

class PathFinder {
    constructor(gridSize = 50) {
        this.gridSize = gridSize; // meters per grid cell
        this.obstacles = [];
    }

    // A* Algorithm Implementation
    findPath(start, goal, obstacles = []) {
        this.obstacles = obstacles;

        const startNode = this.createNode(start.lat, start.lng);
        const goalNode = this.createNode(goal.lat, goal.lng);

        const openSet = [startNode];
        const closedSet = [];
        const cameFrom = new Map();

        startNode.g = 0;
        startNode.f = this.heuristic(startNode, goalNode);

        while (openSet.length > 0) {
            // Get node with lowest f score
            let current = openSet.reduce((min, node) =>
                node.f < min.f ? node : min
            );

            // Check if we reached the goal
            if (this.nodesEqual(current, goalNode)) {
                return this.reconstructPath(cameFrom, current);
            }

            // Move current from open to closed
            openSet.splice(openSet.indexOf(current), 1);
            closedSet.push(current);

            // Check all neighbors
            const neighbors = this.getNeighbors(current);

            for (const neighbor of neighbors) {
                // Skip if already evaluated
                if (closedSet.some(n => this.nodesEqual(n, neighbor))) {
                    continue;
                }

                // Skip if obstacle
                if (this.isObstacle(neighbor)) {
                    continue;
                }

                // Calculate tentative g score
                const tentativeG = current.g + this.distance(current, neighbor);

                // Check if this path to neighbor is better
                const neighborInOpen = openSet.find(n => this.nodesEqual(n, neighbor));

                if (!neighborInOpen) {
                    // New node, add to open set
                    neighbor.g = tentativeG;
                    neighbor.h = this.heuristic(neighbor, goalNode);
                    neighbor.f = neighbor.g + neighbor.h;
                    openSet.push(neighbor);
                    cameFrom.set(this.nodeKey(neighbor), current);
                } else if (tentativeG < neighborInOpen.g) {
                    // Better path found
                    neighborInOpen.g = tentativeG;
                    neighborInOpen.f = neighborInOpen.g + neighborInOpen.h;
                    cameFrom.set(this.nodeKey(neighborInOpen), current);
                }
            }
        }

        // No path found, return direct path
        console.warn('No path found, returning direct route');
        return [start, goal];
    }

    // Create a node from coordinates
    createNode(lat, lng, g = Infinity, h = 0, f = Infinity) {
        return { lat, lng, g, h, f };
    }

    // Heuristic function (Euclidean distance)
    heuristic(node1, node2) {
        return this.distance(node1, node2);
    }

    // Calculate distance between two nodes
    distance(node1, node2) {
        const R = 6371000; // Earth radius in meters
        const φ1 = (node1.lat * Math.PI) / 180;
        const φ2 = (node2.lat * Math.PI) / 180;
        const Δφ = ((node2.lat - node1.lat) * Math.PI) / 180;
        const Δλ = ((node2.lng - node1.lng) * Math.PI) / 180;

        const a =
            Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        return R * c;
    }

    // Get neighboring nodes (8 directions)
    getNeighbors(node) {
        const neighbors = [];
        const gridSize = this.gridSize;

        // Convert grid size to approximate lat/lng offset
        const latOffset = (gridSize / 111000); // 1 degree ≈ 111km
        const lngOffset = (gridSize / (111000 * Math.cos(node.lat * Math.PI / 180)));

        const directions = [
            { lat: latOffset, lng: 0 },           // North
            { lat: latOffset, lng: lngOffset },   // NE
            { lat: 0, lng: lngOffset },           // East
            { lat: -latOffset, lng: lngOffset },  // SE
            { lat: -latOffset, lng: 0 },          // South
            { lat: -latOffset, lng: -lngOffset }, // SW
            { lat: 0, lng: -lngOffset },          // West
            { lat: latOffset, lng: -lngOffset }   // NW
        ];

        for (const dir of directions) {
            neighbors.push(this.createNode(
                node.lat + dir.lat,
                node.lng + dir.lng
            ));
        }

        return neighbors;
    }

    // Check if node is in obstacle
    isObstacle(node) {
        for (const obstacle of this.obstacles) {
            const dist = this.distance(node, obstacle);
            if (dist < (obstacle.radius || 10)) {
                return true;
            }
        }
        return false;
    }

    // Check if two nodes are equal
    nodesEqual(node1, node2) {
        const threshold = this.gridSize / 111000; // Convert to lat/lng
        return (
            Math.abs(node1.lat - node2.lat) < threshold &&
            Math.abs(node1.lng - node2.lng) < threshold
        );
    }

    // Generate unique key for node
    nodeKey(node) {
        return `${node.lat.toFixed(6)},${node.lng.toFixed(6)}`;
    }

    // Reconstruct path from cameFrom map
    reconstructPath(cameFrom, current) {
        const path = [{ lat: current.lat, lng: current.lng }];

        while (cameFrom.has(this.nodeKey(current))) {
            current = cameFrom.get(this.nodeKey(current));
            path.unshift({ lat: current.lat, lng: current.lng });
        }

        return path;
    }

    // Simplify path by removing unnecessary waypoints
    simplifyPath(path, tolerance = 5) {
        if (path.length <= 2) return path;

        const simplified = [path[0]];

        for (let i = 1; i < path.length - 1; i++) {
            const dist = this.pointToLineDistance(
                path[i],
                path[i - 1],
                path[i + 1]
            );

            if (dist > tolerance) {
                simplified.push(path[i]);
            }
        }

        simplified.push(path[path.length - 1]);
        return simplified;
    }

    // Calculate distance from point to line
    pointToLineDistance(point, lineStart, lineEnd) {
        const A = point.lat - lineStart.lat;
        const B = point.lng - lineStart.lng;
        const C = lineEnd.lat - lineStart.lat;
        const D = lineEnd.lng - lineStart.lng;

        const dot = A * C + B * D;
        const lenSq = C * C + D * D;
        let param = -1;

        if (lenSq !== 0) param = dot / lenSq;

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

        return this.distance(point, { lat: nearestLat, lng: nearestLng });
    }
}

export default new PathFinder();
