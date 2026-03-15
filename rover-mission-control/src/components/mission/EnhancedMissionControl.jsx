import React, { useState, useCallback } from 'react';
import {
  LayoutDashboard,
  Map,
  BarChart3,
  Shield,
  Sparkles,
  Video,
  Zap,
  Download,
  Palette,
  Menu,
  X
} from 'lucide-react';
import MissionMap from './MissionMap';
import SafetyControls from '../SafetyControls';
import AnalyticsDashboard from '../AnalyticsDashboard';
import MissionTemplates from './MissionTemplates';
import SimulationMode from '../SimulationMode';
import { ThemeSwitcher, useTheme } from '../../utils/ThemeContext';
import analyticsSystem from '../../utils/analyticsSystem';
import io from 'socket.io-client';

import { SERVER_URL } from '../../config/serverConfig';
const socket = io(SERVER_URL, { transports: ['websocket'], query: { type: 'pilot' } });

export default function EnhancedMissionControl({ soundEnabled, onInstallPWA }) {
  const [activeView, setActiveView] = useState('map'); // map, analytics, templates
  const [showSidebar, setShowSidebar] = useState(true);
  const [roverData, setRoverData] = useState({
    lat: 10.047871,
    lng: 78.147971,
    battery: 85,
    status: "CONNECTING...",
    signal: -60,
    speed: 0,
    heading: 0,
    gpsAccuracy: 2.5
  });
  const [waypoints, setWaypoints] = useState([]);
  const [missionStatus, setMissionStatus] = useState('IDLE');
  const [isSimulating, setIsSimulating] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState(null);
  const [aiFollowEnabled, setAiFollowEnabled] = useState(false); // 🛡️ INJECT THE MISSING STATE

  const { theme } = useTheme();

  // Socket event listeners
  React.useEffect(() => {
    const handleRoverData = (data) => {
      setRoverData(prev => ({ ...prev, ...data }));

      // Record telemetry if mission is running
      if (missionStatus === 'RUNNING' && currentSessionId) {
        analyticsSystem.recordTelemetry(data);
      }
    };

    const handleMissionUpdate = (data) => {
      if (data.waypoints) setWaypoints(data.waypoints);
      if (data.missionStatus) setMissionStatus(data.missionStatus);
    };

    // Ensure socket is connected (defensive — handles remount after prior cleanup)
    if (!socket.connected) socket.connect();

    socket.on('rover-data', handleRoverData);
    socket.on('mission-update', handleMissionUpdate);

    return () => {
      // 🛡️ ELITE FIX: Kill ALL listeners AND sever the connection on unmount
      socket.off('rover-data', handleRoverData);
      socket.off('mission-update', handleMissionUpdate);
      socket.disconnect();
    };
  }, [missionStatus, currentSessionId]);

  // Start mission with analytics
  const handleMissionStart = useCallback((data) => {
    const sessionId = analyticsSystem.startSession(
      `Mission ${new Date().toLocaleString()}`,
      waypoints
    );
    setCurrentSessionId(sessionId);
    setMissionStatus('RUNNING');
  }, [waypoints]);

  // End mission
  const handleMissionEnd = useCallback((status = 'COMPLETED') => {
    if (currentSessionId) {
      analyticsSystem.endSession(status);
      setCurrentSessionId(null);
    }
    setMissionStatus('IDLE');
  }, [currentSessionId]);

  // Emergency Stop
  const handleEmergencyStop = useCallback(() => {
    socket.emit('emergency-stop');
    handleMissionEnd('ABORTED');
  }, [handleMissionEnd]);

  // Return to Home
  const handleReturnToHome = useCallback(() => {
    // Handled by SafetyControls component
  }, []);

  // Template Selection
  const handleTemplateSelect = useCallback((templateWaypoints, templateName) => {
    setWaypoints(templateWaypoints);
    socket.emit('set-waypoints', templateWaypoints);
    setActiveView('map');
  }, []);

  // Replay Mission
  const handleReplayMission = useCallback((session) => {
    if (!session || !session.waypoints) return;

    setWaypoints(session.waypoints);
    socket.emit('set-waypoints', session.waypoints);
    setActiveView('map');

    // Optionally start simulation
    setIsSimulating(true);
  }, []);

  // Simulation Data Handler
  const handleSimulationData = useCallback((simData) => {
    setRoverData(prev => ({ ...prev, ...simData }));
  }, []);

  const navItems = [
    { id: 'map', icon: Map, label: 'Mission Map', color: 'cyan' },
    { id: 'analytics', icon: BarChart3, label: 'Analytics', color: 'purple' },
    { id: 'templates', icon: Sparkles, label: 'Templates', color: 'pink' }
  ];

  return (
    <div className="w-full h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 relative overflow-hidden">
      {/* Animated Background */}
      <div className="absolute inset-0 opacity-30">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(0,240,255,0.1),transparent_50%)]"></div>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(168,85,247,0.1),transparent_50%)]"></div>
      </div>

      {/* Top Bar */}
      <div className="absolute top-0 left-0 right-0 z-50 bg-gradient-to-r from-slate-900/95 via-slate-800/95 to-slate-900/95 backdrop-blur-xl border-b border-cyan-500/30 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-3">
          {/* Logo & Title */}
          <div className="flex items-center gap-4">
            <button
              onClick={() => setShowSidebar(!showSidebar)}
              className="lg:hidden p-2 hover:bg-white/10 rounded-lg transition-colors"
            >
              {showSidebar ? <X className="w-5 h-5 text-white" /> : <Menu className="w-5 h-5 text-white" />}
            </button>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-cyan-500 to-purple-600 rounded-lg flex items-center justify-center shadow-lg shadow-cyan-500/50">
                <Zap className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white uppercase tracking-wider">Elite Rover Control</h1>
                <p className="text-xs text-cyan-400 font-medium">AI-Powered Navigation System</p>
              </div>
            </div>
          </div>

          {/* Connection Status */}
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${roverData.status === 'ONLINE' || roverData.status === 'NAVIGATING'
              ? 'bg-green-500/10 border-green-500/30 text-green-400'
              : isSimulating
                ? 'bg-blue-500/10 border-blue-500/30 text-blue-400'
                : 'bg-yellow-500/10 border-yellow-500/30 text-yellow-400'
              }`}>
              <div className="w-2 h-2 rounded-full bg-current animate-pulse"></div>
              <span className="text-sm font-bold uppercase">
                {isSimulating ? 'Simulated' : roverData.status}
              </span>
            </div>

            {/* Theme Switcher */}
            <ThemeSwitcher />

            {/* PWA Install */}
            {onInstallPWA && (
              <button
                onClick={onInstallPWA}
                className="bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white px-4 py-2 rounded-lg transition-all duration-200 flex items-center gap-2 shadow-lg"
              >
                <Download className="w-4 h-4" />
                <span className="text-sm font-medium">Install App</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 px-6 pb-3">
          {navItems.map(item => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all duration-200 ${isActive
                  ? `bg-gradient-to-r from-${item.color}-600 to-${item.color}-500 text-white shadow-lg shadow-${item.color}-500/50`
                  : 'bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-sm">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="absolute top-[140px] left-0 right-0 bottom-0 flex gap-4 p-4">
        {/* Sidebar */}
        {showSidebar && (
          <div className="w-96 flex flex-col gap-4 overflow-y-auto custom-scrollbar">
            {/* Safety Controls */}
            <SafetyControls
              roverData={roverData}
              onEmergencyStop={handleEmergencyStop}
              onReturnToHome={handleReturnToHome}
              socket={socket}
            />

            {/* Video Stream - 🦇 BUG FIX: Mutual Exclusion (ESP32-CAM Brownout Prevention) */}
            {aiFollowEnabled ? (
              <div className="bg-black/80 border border-red-500/30 rounded-lg p-6 flex flex-col items-center justify-center text-center h-48">
                <Zap className="w-8 h-8 text-red-500 mb-2 animate-pulse" />
                <span className="text-red-400 font-bold tracking-widest text-sm">CAMERA HIJACKED</span>
                <span className="text-white/50 text-xs mt-1">STREAM ROUTED TO AI ENGINE</span>
              </div>
            ) : (
              <div className="bg-black/80 border border-white/10 rounded-lg p-6 flex flex-col items-center justify-center text-center h-48">
                <Video className="w-8 h-8 text-cyan-400 mb-2" />
                <span className="text-white/50 text-xs mt-1">Camera feed available in MissionMap view</span>
              </div>
            )}

            {/* Simulation Mode */}
            {isSimulating && (
              <SimulationMode
                waypoints={waypoints}
                onSimulationData={handleSimulationData}
              />
            )}

            {/* Simulation Toggle */}
            <button
              onClick={() => setIsSimulating(!isSimulating)}
              className={`${isSimulating
                ? 'bg-gradient-to-r from-orange-600 to-red-600'
                : 'bg-gradient-to-r from-blue-600 to-cyan-600'
                } hover:opacity-90 text-white font-bold py-3 px-4 rounded-lg transition-all duration-200 flex items-center justify-center gap-2`}
            >
              <Zap className="w-5 h-5" />
              {isSimulating ? 'Disable Simulation' : 'Enable Simulation'}
            </button>
          </div>
        )}

        {/* Main View */}
        <div className="flex-1 relative">
          {activeView === 'map' && (
            <MissionMap
              soundEnabled={soundEnabled}
              onMissionStart={handleMissionStart}
              onMissionEnd={handleMissionEnd}
            />
          )}

          {activeView === 'analytics' && (
            <AnalyticsDashboard onReplayMission={handleReplayMission} />
          )}

          {activeView === 'templates' && (
            <MissionTemplates
              roverData={roverData}
              onSelectTemplate={handleTemplateSelect}
            />
          )}
        </div>
      </div>

      <style jsx>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 8px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.05);
          border-radius: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(0, 240, 255, 0.3);
          border-radius: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(0, 240, 255, 0.5);
        }
      `}</style>
    </div>
  );
}
