import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, FastForward, Settings, Zap } from 'lucide-react';

export default function SimulationMode({ waypoints, onSimulationData }) {
  const [isRunning, setIsRunning] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [simSpeed, setSimSpeed] = useState(1);
  const [simRover, setSimRover] = useState({
    lat: waypoints[0]?.lat || 0,
    lng: waypoints[0]?.lng || 0,
    heading: 0,
    speed: 0,
    battery: 100,
    status: 'SIMULATED'
  });

  const intervalRef = useRef(null);

  // Simulation loop
  useEffect(() => {
    if (isRunning && waypoints.length > 0) {
      intervalRef.current = setInterval(() => {
        setCurrentIndex(prev => {
          const next = prev + 1;
          if (next >= waypoints.length) {
            setIsRunning(false);
            return prev;
          }

          // Interpolate position between current and next waypoint
          const current = waypoints[prev];
          const nextWp = waypoints[next];

          // Simple linear interpolation for demo
          const progress = 0.1; // 10% per step
          const newLat = current.lat + (nextWp.lat - current.lat) * progress;
          const newLng = current.lng + (nextWp.lng - current.lng) * progress;

          // Calculate heading
          const heading = calculateBearing(current.lat, current.lng, nextWp.lat, nextWp.lng);

          // Update simulated rover
          const updatedRover = {
            lat: newLat,
            lng: newLng,
            heading: heading,
            speed: 1.5 * simSpeed,
            battery: Math.max(0, 100 - (next / waypoints.length) * 30), // Simulate battery drain
            status: 'NAVIGATING',
            navState: 'NAVIGATING',
            signal: -45,
            gpsAccuracy: 2.5,
            obstacleDistance: 999,
            behavior: 'CONFIDENT'
          };

          setSimRover(updatedRover);
          
          // Send to parent
          if (onSimulationData) {
            onSimulationData(updatedRover);
          }

          return next;
        });
      }, 500 / simSpeed);

      return () => clearInterval(intervalRef.current);
    }
  }, [isRunning, waypoints, simSpeed, onSimulationData]);

  // Calculate bearing between two points
  const calculateBearing = (lat1, lng1, lat2, lng2) => {
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δλ = (lng2 - lng1) * Math.PI / 180;

    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    const θ = Math.atan2(y, x);

    return ((θ * 180 / Math.PI) + 360) % 360;
  };

  const handleStart = () => {
    setIsRunning(true);
  };

  const handlePause = () => {
    setIsRunning(false);
  };

  const handleReset = () => {
    setIsRunning(false);
    setCurrentIndex(0);
    if (waypoints.length > 0) {
      const resetRover = {
        lat: waypoints[0].lat,
        lng: waypoints[0].lng,
        heading: 0,
        speed: 0,
        battery: 100,
        status: 'SIMULATED'
      };
      setSimRover(resetRover);
      if (onSimulationData) {
        onSimulationData(resetRover);
      }
    }
  };

  if (waypoints.length === 0) {
    return (
      <div className="bg-gradient-to-br from-slate-900/90 to-slate-800/90 backdrop-blur-md rounded-xl border border-blue-500/30 p-4 shadow-2xl">
        <div className="text-center text-white/40 py-8">
          <Zap className="w-12 h-12 mx-auto mb-2 opacity-30" />
          <p className="text-sm">Add waypoints to start simulation</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gradient-to-br from-slate-900/90 to-slate-800/90 backdrop-blur-md rounded-xl border border-blue-500/30 p-4 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/10">
        <div className="flex items-center gap-3">
          <Zap className="w-5 h-5 text-blue-400" />
          <h2 className="text-lg font-bold text-white uppercase tracking-wider">Simulation Mode</h2>
        </div>
        <div className="bg-blue-500/20 border border-blue-500/50 rounded px-3 py-1">
          <span className="text-xs text-blue-400 font-bold uppercase">Virtual Rover</span>
        </div>
      </div>

      {/* Progress */}
      <div className="mb-4">
        <div className="flex justify-between text-sm text-white/70 mb-2">
          <span>Progress</span>
          <span>{currentIndex + 1} / {waypoints.length} waypoints</span>
        </div>
        <div className="h-2 bg-white/10 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-500 to-cyan-500 transition-all duration-300"
            style={{ width: `${((currentIndex + 1) / waypoints.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Sim Stats */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-3">
          <div className="text-xs text-white/60 mb-1">Speed</div>
          <div className="text-lg font-bold text-white">{(simRover.speed ?? 0).toFixed(1)} m/s</div>
        </div>
        <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-3">
          <div className="text-xs text-white/60 mb-1">Battery</div>
          <div className="text-lg font-bold text-white">{(simRover.battery ?? 0).toFixed(0)}%</div>
        </div>
        <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-3">
          <div className="text-xs text-white/60 mb-1">Heading</div>
          <div className="text-lg font-bold text-white">{(simRover.heading ?? 0).toFixed(0)}°</div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2 mb-4">
        {!isRunning ? (
          <button
            onClick={handleStart}
            className="flex-1 bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white font-bold py-2 px-4 rounded-lg transition-all duration-200 flex items-center justify-center gap-2"
          >
            <Play className="w-4 h-4" />
            Start Simulation
          </button>
        ) : (
          <button
            onClick={handlePause}
            className="flex-1 bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-500 hover:to-red-500 text-white font-bold py-2 px-4 rounded-lg transition-all duration-200 flex items-center justify-center gap-2"
          >
            <Pause className="w-4 h-4" />
            Pause
          </button>
        )}
        <button
          onClick={handleReset}
          className="bg-gray-600 hover:bg-gray-500 text-white font-bold py-2 px-4 rounded-lg transition-all duration-200"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Speed Control */}
      <div className="bg-white/5 border border-white/10 rounded-lg p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-white/70">Simulation Speed</span>
          <span className="text-sm text-white font-bold">{simSpeed}x</span>
        </div>
        <input
          type="range"
          min="0.5"
          max="5"
          step="0.5"
          value={simSpeed}
          onChange={(e) => setSimSpeed(parseFloat(e.target.value))}
          className="w-full"
        />
        <div className="flex justify-between text-xs text-white/40 mt-1">
          <span>0.5x</span>
          <span>5x</span>
        </div>
      </div>

      {/* Info */}
      <div className="mt-4 p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg">
        <div className="text-xs text-white/70">
          <div className="flex items-center gap-2 mb-1">
            <Settings className="w-3 h-3 text-blue-400" />
            <span className="font-bold text-blue-400">Simulation Features:</span>
          </div>
          <ul className="list-disc list-inside space-y-1 text-white/50">
            <li>Virtual rover pathing</li>
            <li>Battery drain simulation</li>
            <li>Speed control (0.5x - 5x)</li>
            <li>No hardware required</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
