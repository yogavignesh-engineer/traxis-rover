import React, { useState, useEffect } from 'react';
import {
  BarChart,
  Download,
  TrendingUp,
  Clock,
  Activity,
  MapPin,
  Award,
  FileText,
  Trash2,
  Play,
  Calendar
} from 'lucide-react';
import analyticsSystem from '../utils/analyticsSystem';

export default function AnalyticsDashboard({ onReplayMission }) {
  const [sessions, setSessions] = useState([]);
  const [selectedSession, setSelectedSession] = useState(null);
  const [report, setReport] = useState(null);

  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = () => {
    const allSessions = analyticsSystem.getAllSessions();
    setSessions(allSessions);
    if (allSessions.length > 0 && !selectedSession) {
      selectSession(allSessions[0].id);
    }
  };

  const selectSession = (id) => {
    const session = analyticsSystem.getSession(id);
    setSelectedSession(session);
    setReport(analyticsSystem.generateReport(id));
  };

  const handleExportJSON = () => {
    if (selectedSession) {
      analyticsSystem.exportJSON(selectedSession.id);
    }
  };

  const handleExportCSV = () => {
    if (selectedSession) {
      analyticsSystem.exportCSV(selectedSession.id);
    }
  };

  const handleDelete = (id) => {
    if (window.confirm('Delete this mission record?')) {
      analyticsSystem.deleteSession(id);
      loadSessions();
      setSelectedSession(null);
      setReport(null);
    }
  };

  const handleReplay = () => {
    if (selectedSession && onReplayMission) {
      onReplayMission(selectedSession);
    }
  };

  return (
    <div className="bg-gradient-to-br from-slate-900/90 to-slate-800/90 backdrop-blur-md rounded-xl border border-cyan-500/30 p-6 shadow-2xl max-h-[80vh] overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <BarChart className="w-6 h-6 text-cyan-400" />
          <h2 className="text-2xl font-bold text-white uppercase tracking-wider">Mission Analytics</h2>
        </div>
        <div className="text-sm text-white/60">
          {sessions.length} Recorded Missions
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {/* Session List */}
        <div className="col-span-1 space-y-2">
          <h3 className="text-sm font-bold text-white/80 uppercase tracking-wider mb-3">Mission History</h3>
          {sessions.length === 0 ? (
            <div className="text-center text-white/40 py-8">
              <Activity className="w-12 h-12 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No missions recorded yet</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  onClick={() => selectSession(session.id)}
                  className={`p-3 rounded-lg border cursor-pointer transition-all duration-200 ${selectedSession?.id === session.id
                      ? 'bg-cyan-500/20 border-cyan-500/50 shadow-lg'
                      : 'bg-white/5 border-white/10 hover:bg-white/10'
                    }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-bold text-white">{session.name}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(session.id);
                      }}
                      className="text-red-400 hover:text-red-300 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-white/60">
                    <Calendar className="w-3 h-3" />
                    {new Date(session.startTime).toLocaleDateString()}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-white/60 mt-1">
                    <Clock className="w-3 h-3" />
                    {Math.floor((session.endTime - session.startTime) / 60000)}m
                  </div>
                  <div className={`mt-2 text-xs font-bold ${session.status === 'COMPLETED' ? 'text-green-400' :
                      session.status === 'ABORTED' ? 'text-red-400' : 'text-yellow-400'
                    }`}>
                    {session.status}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Report Details */}
        {report && selectedSession && (
          <div className="col-span-2 space-y-4">
            {/* Mission Info */}
            <div className="bg-gradient-to-r from-cyan-500/10 to-purple-500/10 border border-cyan-500/30 rounded-lg p-4">
              <h3 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
                <FileText className="w-5 h-5 text-cyan-400" />
                {report.missionName}
              </h3>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-white/60">Date:</span>
                  <span className="text-white ml-2">{report.date}</span>
                </div>
                <div>
                  <span className="text-white/60">Duration:</span>
                  <span className="text-white ml-2">{report.duration}</span>
                </div>
                <div>
                  <span className="text-white/60">Status:</span>
                  <span className={`ml-2 font-bold ${report.status === 'COMPLETED' ? 'text-green-400' : 'text-red-400'
                    }`}>
                    {report.status}
                  </span>
                </div>
              </div>
            </div>

            {/* Statistics Grid */}
            <div className="grid grid-cols-2 gap-3">
              {/* Waypoints */}
              <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <MapPin className="w-4 h-4 text-blue-400" />
                  <span className="text-xs text-white/70 uppercase">Waypoints</span>
                </div>
                <div className="text-2xl font-bold text-white">{report.waypoints.reached}/{report.waypoints.planned}</div>
                <div className="text-sm text-blue-400">{report.waypoints.percentage}% Complete</div>
              </div>

              {/* Distance */}
              <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp className="w-4 h-4 text-green-400" />
                  <span className="text-xs text-white/70 uppercase">Distance</span>
                </div>
                <div className="text-2xl font-bold text-white">{report.distance.total}</div>
                <div className="text-sm text-green-400">Avg Deviation: {report.distance.avgDeviation}</div>
              </div>

              {/* Speed */}
              <div className="bg-purple-500/10 border border-purple-500/30 rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Activity className="w-4 h-4 text-purple-400" />
                  <span className="text-xs text-white/70 uppercase">Speed</span>
                </div>
                <div className="text-2xl font-bold text-white">{report.speed.average}</div>
                <div className="text-sm text-purple-400">Max: {report.speed.maximum}</div>
              </div>

              {/* Battery */}
              <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Award className="w-4 h-4 text-red-400" />
                  <span className="text-xs text-white/70 uppercase">Battery</span>
                </div>
                <div className="text-2xl font-bold text-white">{report.battery.consumed}</div>
                <div className="text-sm text-red-400">Used</div>
              </div>
            </div>

            {/* Event Summary */}
            <div className="bg-orange-500/10 border border-orange-500/30 rounded-lg p-4">
              <h4 className="text-sm font-bold text-white mb-3 uppercase">Event Summary</h4>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-white/60">Total Events:</span>
                  <span className="text-white ml-2 font-bold">{report.events.total}</span>
                </div>
                <div>
                  <span className="text-white/60">Obstacle Avoidance:</span>
                  <span className="text-orange-400 ml-2 font-bold">{report.events.obstacles}</span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={handleReplay}
                className="flex-1 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold py-3 px-4 rounded-lg transition-all duration-200 flex items-center justify-center gap-2 shadow-lg hover:shadow-cyan-500/50"
              >
                <Play className="w-5 h-5" />
                Replay Mission
              </button>
              <button
                onClick={handleExportJSON}
                className="flex-1 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white font-bold py-3 px-4 rounded-lg transition-all duration-200 flex items-center justify-center gap-2 shadow-lg hover:shadow-purple-500/50"
              >
                <Download className="w-5 h-5" />
                Export JSON
              </button>
              <button
                onClick={handleExportCSV}
                className="flex-1 bg-gradient-to-r from-green-600 to-teal-600 hover:from-green-500 hover:to-teal-500 text-white font-bold py-3 px-4 rounded-lg transition-all duration-200 flex items-center justify-center gap-2 shadow-lg hover:shadow-green-500/50"
              >
                <Download className="w-5 h-5" />
                Export CSV
              </button>
            </div>

            {/* Telemetry Graph Placeholder */}
            <div className="bg-white/5 border border-white/10 rounded-lg p-4 h-64 flex items-center justify-center">
              <div className="text-center text-white/40">
                <Activity className="w-12 h-12 mx-auto mb-2" />
                <p className="text-sm">Telemetry Visualization</p>
                <p className="text-xs mt-1">(Chart library integration pending)</p>
              </div>
            </div>
          </div>
        )}
      </div>

      <style jsx>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.05);
          border-radius: 3px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(0, 240, 255, 0.3);
          border-radius: 3px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(0, 240, 255, 0.5);
        }
      `}</style>
    </div>
  );
}
