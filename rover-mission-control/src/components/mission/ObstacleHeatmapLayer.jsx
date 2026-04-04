/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * 🗺️ OBSTACLE HEATMAP LAYER — Show red danger zones on the map
 * ═══════════════════════════════════════════════════════════════════════════════
 * ENHANCEMENT 13: Renders obstacle clusters as colored circles on Leaflet map
 * Import this inside your MapContainer component
 */

import React, { useEffect, useState } from 'react';
import { Circle, Tooltip } from 'react-leaflet';
import { SERVER_URL } from '../../config/serverConfig';

export default function ObstacleHeatmapLayer({ roverPosition, visible = true }) {
    const [clusters, setClusters] = useState([]);

    // 🛡️ AUDIT FIX V7: AbortController prevents stale setClusters after unmount
    useEffect(() => {
        if (!visible) return;

        const abortController = new AbortController();

        const fetchHeatmap = () => {
            const lat = roverPosition?.lat || 0;
            const lng = roverPosition?.lng || 0;
            if (lat === 0 && lng === 0) return;

            fetch(`${SERVER_URL}/api/obstacles/heatmap?lat=${lat}&lng=${lng}&radius=500`, { signal: abortController.signal })
                .then(r => r.json())
                .then(data => {
                    if (data.clusters) setClusters(data.clusters);
                })
                .catch((err) => {
                    if (err.name !== 'AbortError') { /* swallow silently */ }
                });
        };

        fetchHeatmap();
        const interval = setInterval(fetchHeatmap, 15000);  // Refresh every 15s
        return () => {
            clearInterval(interval);
            abortController.abort();
        };
    }, [roverPosition?.lat, roverPosition?.lng, visible]);

    if (!visible || clusters.length === 0) return null;

    return (
        <>
            {clusters.map((cluster, i) => (
                <Circle
                    key={`obs-${i}`}
                    center={[cluster.lat, cluster.lng]}
                    radius={Math.max(3, cluster.count * 2)}
                    pathOptions={{
                        color: cluster.count >= 3 ? '#ef4444' : cluster.count >= 2 ? '#f97316' : '#eab308',
                        fillColor: cluster.count >= 3 ? '#ef4444' : cluster.count >= 2 ? '#f97316' : '#eab308',
                        fillOpacity: 0.25 + ((cluster.intensity ?? 0) * 0.35), // 🛡️ AUDIT FIX V8: guard NaN
                        weight: 1
                    }}
                >
                    <Tooltip>
                        ⚠️ Obstacle Zone — {cluster.count} detection{cluster.count > 1 ? 's' : ''}
                    </Tooltip>
                </Circle>
            ))}
        </>
    );
}
