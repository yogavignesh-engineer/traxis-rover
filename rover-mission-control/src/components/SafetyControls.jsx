import React, { useState } from 'react';
import {
  Shield,
  AlertOctagon,
  Home,
  MapPin,
  Power,
  Battery,
  AlertTriangle,
  CheckCircle,
  XCircle
} from 'lucide-react';
import geofencing from '../utils/geofencing';

export default function SafetyControls({ roverData, onEmergencyStop, onReturnToHome, socket }) {
  const [geofenceEnabled, setGeofenceEnabled] = useState(!!geofencing.getFence());
  const [geofenceRadius, setGeofenceRadius] = useState(100);
  const [homePosition, setHomePosition] = useState(null);
  const [showGeofenceSetup, setShowGeofenceSetup] = useState(false);

  // Emergency Stop
  const handleEmergencyStop = () => {
    const confirmed = window.confirm('⚠️ EMERGENCY STOP\n\nThis will immediately halt all rover movement.\n\nContinue?');
    if (confirmed) {
      socket.emit('emergency-stop');
      onEmergencyStop?.();
    }
  };

  // Return to Home
  const handleReturnToHome = () => {
    if (!homePosition) {
      alert('Home position not set! Please set home position first.');
      return;
    }

    const confirmed = window.confirm(`🏠 RETURN TO HOME\n\nRover will navigate back to:\nLat: ${homePosition.lat.toFixed(6)}\nLng: ${homePosition.lng.toFixed(6)}\n\nContinue?`);
    if (confirmed) {
      const returnPath = geofencing.generateReturnPath(
        roverData.lat,
        roverData.lng,
        homePosition.lat,
        homePosition.lng
      );
      socket.emit('set-waypoints', returnPath);
      socket.emit('start-mission', { waypoints: returnPath, mode: 'RETURN_HOME' });
      onReturnToHome?.();
    }
  };

  // Set current position as home
  const setCurrentAsHome = () => {
    setHomePosition({ lat: roverData.lat, lng: roverData.lng });
    alert(`\u2705 Home position set:\nLat: ${(roverData.lat ?? 0).toFixed(6)}\nLng: ${(roverData.lng ?? 0).toFixed(6)}`);
  };

  // Setup circular geofence
  const setupGeofence = () => {
    geofencing.setCircularFence(roverData.lat, roverData.lng, geofenceRadius);
    setGeofenceEnabled(true);
    setShowGeofenceSetup(false);
    alert(`✅ Geofence activated!\n\nCenter: Current Position\nRadius: ${geofenceRadius}m`);
  };

  // Disable geofence
  const disableGeofence = () => {
    geofencing.clearFence();
    setGeofenceEnabled(false);
    alert('Geofence disabled');
  };

  // Check if rover is in safe zone
  const isRoverSafe = geofencing.isInside(roverData.lat, roverData.lng);
  const batteryLow = roverData.battery < 20;

  return (
    <div className="bg-gradient-to-br from-slate-900/90 to-slate-800/90 backdrop-blur-md rounded-xl border border-red-500/30 p-4 shadow-2xl">
      {/* Header */}
      <div className="flex items-center gap-3 mb-4 pb-3 border-b border-white/10">
        <Shield className="w-6 h-6 text-red-400" />
        <h2 className="text-xl font-bold text-white uppercase tracking-wider">Safety Controls</h2>
      </div>

      {/* Status Indicators */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        {/* Geofence Status */}
        <div className={`p-3 rounded-lg border ${geofenceEnabled
            ? (isRoverSafe ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/20 border-red-500/50 animate-pulse')
            : 'bg-gray-500/10 border-gray-500/30'
          }`}>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-white/70 uppercase">Geofence</span>
            {geofenceEnabled ? (
              isRoverSafe ? (
                <CheckCircle className="w-4 h-4 text-green-400" />
              ) : (
                <XCircle className="w-4 h-4 text-red-400" />
              )
            ) : (
              <AlertTriangle className="w-4 h-4 text-gray-400" />
            )}
          </div>
          <div className={`text-sm font-bold ${geofenceEnabled
              ? (isRoverSafe ? 'text-green-400' : 'text-red-400')
              : 'text-gray-400'
            }`}>
            {geofenceEnabled ? (isRoverSafe ? 'SAFE' : 'VIOLATION') : 'DISABLED'}
          </div>
        </div>

        {/* Battery Status */}
        <div className={`p-3 rounded-lg border ${batteryLow
            ? 'bg-red-500/20 border-red-500/50 animate-pulse'
            : 'bg-green-500/10 border-green-500/30'
          }`}>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-white/70 uppercase">Battery</span>
            <Battery className={`w-4 h-4 ${batteryLow ? 'text-red-400' : 'text-green-400'}`} />
          </div>
          <div className={`text-sm font-bold ${batteryLow ? 'text-red-400' : 'text-green-400'}`}>
            {batteryLow ? 'LOW' : 'OK'} ({roverData.battery}%)
          </div>
        </div>
      </div>

      {/* Emergency Controls */}
      <div className="space-y-2 mb-4">
        {/* Emergency Stop Button */}
        <button
          onClick={handleEmergencyStop}
          className="w-full bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white font-bold py-3 px-4 rounded-lg transition-all duration-200 shadow-lg hover:shadow-red-500/50 flex items-center justify-center gap-2 uppercase tracking-wider"
        >
          <AlertOctagon className="w-5 h-5" />
          Emergency Stop
        </button>

        {/* Return to Home Button */}
        <button
          onClick={handleReturnToHome}
          disabled={!homePosition}
          className={`w-full ${homePosition
              ? 'bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 shadow-lg hover:shadow-cyan-500/50'
              : 'bg-gray-600 cursor-not-allowed'
            } text-white font-bold py-3 px-4 rounded-lg transition-all duration-200 flex items-center justify-center gap-2 uppercase tracking-wider`}
        >
          <Home className="w-5 h-5" />
          Return to Home
        </button>
      </div>

      {/* Home Position Setup */}
      <div className="mb-4 p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-white/80 font-medium">Home Position</span>
          <MapPin className="w-4 h-4 text-blue-400" />
        </div>
        {homePosition ? (
          <div className="text-xs text-green-400 font-mono mb-2">
            {homePosition.lat?.toFixed(6) ?? 'N/A'}, {homePosition.lng?.toFixed(6) ?? 'N/A'}
          </div>
        ) : (
          <div className="text-xs text-gray-400 mb-2">Not set</div>
        )}
        <button
          onClick={setCurrentAsHome}
          className="w-full bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium py-2 px-3 rounded transition-all duration-200"
        >
          Set Current as Home
        </button>
      </div>

      {/* Geofence Controls */}
      <div className="p-3 bg-purple-500/10 border border-purple-500/30 rounded-lg">
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm text-white/80 font-medium">Geofencing</span>
          <Shield className="w-4 h-4 text-purple-400" />
        </div>

        {geofenceEnabled ? (
          <div className="space-y-2">
            <div className="text-xs text-white/60">
              Radius: {geofencing.getFence()?.radius || 0}m
            </div>
            <button
              onClick={disableGeofence}
              className="w-full bg-red-600 hover:bg-red-500 text-white text-sm font-medium py-2 px-3 rounded transition-all duration-200"
            >
              Disable Geofence
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {showGeofenceSetup ? (
              <>
                <div className="space-y-2">
                  <label className="text-xs text-white/70">Radius (meters)</label>
                  <input
                    type="number"
                    value={geofenceRadius}
                    onChange={(e) => setGeofenceRadius(parseInt(e.target.value))}
                    className="w-full bg-white/10 border border-white/20 rounded px-3 py-2 text-white text-sm"
                    min="10"
                    max="500"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={setupGeofence}
                    className="flex-1 bg-green-600 hover:bg-green-500 text-white text-sm font-medium py-2 px-3 rounded transition-all duration-200"
                  >
                    Activate
                  </button>
                  <button
                    onClick={() => setShowGeofenceSetup(false)}
                    className="flex-1 bg-gray-600 hover:bg-gray-500 text-white text-sm font-medium py-2 px-3 rounded transition-all duration-200"
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <button
                onClick={() => setShowGeofenceSetup(true)}
                className="w-full bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium py-2 px-3 rounded transition-all duration-200"
              >
                Setup Geofence
              </button>
            )}
          </div>
        )}
      </div>

      {/* Low Battery Warning */}
      {batteryLow && (
        <div className="mt-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg animate-pulse">
          <div className="flex items-center gap-2 text-red-400 text-sm font-bold">
            <AlertTriangle className="w-5 h-5" />
            LOW BATTERY - Return to home recommended
          </div>
        </div>
      )}

      {/* Geofence Violation Warning */}
      {geofenceEnabled && !isRoverSafe && (
        <div className="mt-2 p-3 bg-red-500/20 border border-red-500/50 rounded-lg animate-pulse">
          <div className="flex items-center gap-2 text-red-400 text-sm font-bold">
            <Shield className="w-5 h-5" />
            GEOFENCE VIOLATION DETECTED!
          </div>
        </div>
      )}
    </div>
  );
}
