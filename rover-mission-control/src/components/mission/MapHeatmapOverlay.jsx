import { useState, useEffect } from 'react';
import { Rectangle, Popup } from 'react-leaflet';
import useRoverStore from '../../stores/useRoverStore';

/**
 * ═══════════════════════════════════════════════════════════════════
 * 🛡️ PHASE 8: SPATIAL HEATMAP OVERLAYS
 * ═══════════════════════════════════════════════════════════════════
 * Visualizes the aggregated "Virtual Sensors" (RF Signal & Terrain Friction)
 */
export default function MapHeatmapOverlay({ activeType }) {
    const [data, setData] = useState([]);

    useEffect(() => {
        if (!activeType) {
            setData([]);
            return;
        }

        let isMounted = true;
        // Fetch from the analytics endpoints
        fetch(`http://localhost:3001/api/heatmaps/${activeType}`)
            .then(res => res.json())
            .then(json => {
                if (isMounted) setData(json.data || []);
            })
            .catch(err => console.error("Heatmap fetch error:", err));

        return () => { isMounted = false; };
    }, [activeType]);

    if (!activeType || data.length === 0) return null;

    // The backend groups data by 4-decimal coordinates (~11m grid)
    // 0.0001 lat/lng degree is roughly 11 meters
    const CELL_SIZE = 0.0001; 

    return (
        <>
            {data.map((cell, i) => {
                let color = '#FF003C';
                let opacity = 0.4;
                let valueText = '';

                if (activeType === 'rf') {
                    // RF Signal (dBm). 0 to -100.
                    // -50 is excellent (cyan). -90 is dead zone (red).
                    const dbm = cell.avgSignal;
                    if (dbm >= -65) { color = '#00E5FF'; opacity = 0.3; }
                    else if (dbm >= -80) { color = '#FFAC00'; opacity = 0.4; }
                    else { color = '#FF003C'; opacity = 0.5; }
                    valueText = `${dbm.toFixed(1)} dBm`;
                } 
                else if (activeType === 'friction') {
                    // Friction (Battery Drain Rate / sec). High drain = muddy/rough terrain.
                    // Avg idle is 0.5. Motoring is 1.0-3.0.
                    const drain = cell.avgDrainRate;
                    if (drain < 1.0) { color = '#00FF9D'; opacity = 0.2; }
                    else if (drain < 2.5) { color = '#FFAC00'; opacity = 0.4; }
                    else { color = '#FF003C'; opacity = 0.6; }
                    valueText = `${drain.toFixed(2)} %/min drain`;
                }

                // Create the bounds for the grid cell
                const bounds = [
                    [cell.lat - CELL_SIZE/2, cell.lng - CELL_SIZE/2],
                    [cell.lat + CELL_SIZE/2, cell.lng + CELL_SIZE/2]
                ];

                return (
                    <Rectangle
                        key={`${activeType}-${i}`}
                        bounds={bounds}
                        pathOptions={{
                            color: color,
                            fillColor: color,
                            fillOpacity: opacity,
                            weight: 1,
                            className: 'mix-blend-screen'
                        }}
                    >
                        <Popup>
                            <div className="font-mono text-xs text-white">
                                <div className="text-[#00E5FF] font-bold mb-1 uppercase">{activeType} Topology</div>
                                <div>Value: {valueText}</div>
                                <div>Samples: {cell.samples}</div>
                                <div className="text-[9px] text-white/50 mt-1">[{cell.lat.toFixed(5)}, {cell.lng.toFixed(5)}]</div>
                            </div>
                        </Popup>
                    </Rectangle>
                );
            })}
        </>
    );
}
