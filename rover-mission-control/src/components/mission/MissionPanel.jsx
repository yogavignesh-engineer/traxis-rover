import React from 'react';
import {
    MapPin,
    Trash2,
    Play,
    Square,
    ChevronUp,
    ChevronDown,
    Navigation,
    RotateCcw,
    Flag,
    Circle,
    Home
} from 'lucide-react';

// Premium Cyberpunk Mission Panel
export default function MissionPanel({
    waypoints = [],
    activeWaypointIndex = 0,
    missionStatus = 'IDLE', // IDLE, RUNNING, PAUSED, COMPLETED
    onRemoveWaypoint,
    onClearAll,
    onReorderWaypoint,
    onStartMission,
    onAbortMission,
    onSkipWaypoint,
    onReturnHome
}) {
    const isRunning = missionStatus === 'RUNNING';
    const hasWaypoints = waypoints.length > 0;

    return (
        <div className="glass-panel w-full flex flex-col h-full max-h-full overflow-hidden border-l-2 border-cyan-500/30">
            {/* Glossy Header Area */}
            <div className="relative p-4 border-b border-white/10 bg-gradient-to-r from-cyan-900/20 to-transparent shrink-0">
                <div className="flex items-center justify-between relative z-10">
                    <div className="flex items-center gap-3">
                        <div className="p-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/50 shadow-[0_0_10px_rgba(0,240,255,0.3)]">
                            <Navigation size={18} className="text-cyan-400" />
                        </div>
                        <div>
                            <h2 className="text-sm font-bold text-white tracking-widest uppercase mb-0.5" style={{ textShadow: '0 0 10px rgba(0,240,255,0.5)' }}>
                                Mission Queue
                            </h2>
                            <div className="flex items-center gap-1.5 opacity-60">
                                <div className={`w-1.5 h-1.5 rounded-full ${hasWaypoints ? 'bg-green-400 animate-pulse' : 'bg-gray-500'}`} />
                                <span className="text-[10px] font-mono text-cyan-200">
                                    {hasWaypoints ? 'SYSTEM ARMED' : 'WAITING FOR INPUT'}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className={`px-2 py-1 rounded bg-black/40 border ${missionStatus === 'RUNNING' ? 'border-green-500/50 text-green-400 shadow-[0_0_10px_rgba(34,197,94,0.3)]' :
                            missionStatus === 'IDLE' ? 'border-white/20 text-white/40' :
                                'border-cyan-500/50 text-cyan-400'
                        }`}>
                        <span className="text-[10px] font-black tracking-widest">{missionStatus}</span>
                    </div>
                </div>

                {/* Decorative scanning line */}
                {isRunning && <div className="absolute bottom-0 left-0 h-[1px] bg-cyan-400 w-full animate-scan" />}
            </div>

            {/* Waypoint List - Scrollable Area */}
            <div className="flex-1 overflow-y-auto p-2 space-y-2 custom-scrollbar relative">
                {/* Grid Background */}
                <div className="absolute inset-0 grid-pattern opacity-10 pointer-events-none" />

                {waypoints.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center relative z-10 opacity-60">
                        <div className="w-20 h-20 rounded-full bg-gradient-to-b from-white/5 to-transparent flex items-center justify-center mb-4 border border-white/10 animate-pulse">
                            <MapPin size={32} className="text-cyan-400/50" />
                        </div>
                        <p className="text-cyan-200/80 text-sm font-bold tracking-wide">NO TARGETS LOCKED</p>
                        <p className="text-white/30 text-xs mt-1 max-w-[200px]">System ready. Tap the tactical map to designate waypoints.</p>
                    </div>
                ) : (
                    waypoints.map((wp, index) => (
                        <WaypointCard
                            key={wp.id || index}
                            waypoint={wp}
                            index={index}
                            isActive={index === activeWaypointIndex && isRunning}
                            isCompleted={index < activeWaypointIndex}
                            isPending={index > activeWaypointIndex || !isRunning}
                            isFirst={index === 0}
                            isLast={index === waypoints.length - 1}
                            onRemove={() => onRemoveWaypoint?.(index)}
                            onMoveUp={() => onReorderWaypoint?.(index, index - 1)}
                            onMoveDown={() => onReorderWaypoint?.(index, index + 1)}
                            disabled={isRunning}
                        />
                    ))
                )}
            </div>

            {/* Footer Control Deck */}
            <div className="p-3 bg-gradient-to-t from-black/80 via-[#0f1115]/80 to-transparent backdrop-blur-md border-t border-white/10 shrink-0 relative z-20">
                {/* Progress Bar (Only show if waypoints exist) */}
                {hasWaypoints && (
                    <div className="mb-4 relative">
                        <div className="flex justify-between text-[9px] text-cyan-300/70 mb-1 font-mono uppercase tracking-widest">
                            <span>Sequence Progress</span>
                            <span>{Math.min(activeWaypointIndex + 1, waypoints.length)} <span className="text-white/30">/</span> {waypoints.length}</span>
                        </div>
                        <div className="h-1.5 bg-white/10 rounded-full overflow-hidden border border-white/5">
                            <div
                                className="h-full bg-cyan-500 relative"
                                style={{ width: `${((activeWaypointIndex + (isRunning ? 0.5 : 0)) / waypoints.length) * 100}%`, boxShadow: '0 0 10px #06b6d4' }}
                            >
                                <div className="absolute inset-0 bg-white/30 animate-shimmer" />
                            </div>
                        </div>
                    </div>
                )}

                <div className="space-y-2">
                    {!isRunning ? (
                        <button
                            onClick={onStartMission}
                            disabled={!hasWaypoints}
                            className={`relative w-full overflow-hidden group py-3 rounded-lg flex items-center justify-center gap-2 transition-all duration-300 ${!hasWaypoints ? 'bg-white/5 opacity-50 cursor-not-allowed border border-white/10' :
                                    'bg-cyan-600 hover:bg-cyan-500 border border-cyan-400 hover:border-cyan-300 shadow-[0_0_20px_rgba(8,145,178,0.4)] hover:shadow-[0_0_30px_rgba(6,182,212,0.6)]'
                                }`}
                        >
                            {/* Inner glow effect */}
                            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700" />

                            <Play size={18} className="text-white fill-white" />
                            <span className="font-bold text-white tracking-[0.15em] text-sm">ENGAGE MISSION</span>
                        </button>
                    ) : (
                        <div className="grid grid-cols-2 gap-2">
                            <button onClick={onSkipWaypoint} className="btn-outline flex items-center justify-center gap-2 py-3 hover:bg-cyan-900/20 border-white/10 hover:border-cyan-500/50 transition-all text-cyan-300">
                                <Flag size={16} />
                                <span className="text-xs font-bold tracking-wider">SKIP POINT</span>
                            </button>
                            <button onClick={onAbortMission} className="py-3 rounded opacity-90 hover:opacity-100 flex items-center justify-center gap-2 bg-red-500/80 hover:bg-red-500 text-white shadow-[0_0_15px_rgba(239,68,68,0.4)] transition-all">
                                <Square size={16} className="fill-white" />
                                <span className="text-xs font-bold tracking-wider">ABORT</span>
                            </button>
                        </div>
                    )}

                    {!isRunning && hasWaypoints && (
                        <div className="grid grid-cols-2 gap-2 mt-2">
                            <button onClick={onClearAll} className="flex items-center justify-center gap-2 py-2 rounded bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[10px] font-bold tracking-wider border border-red-500/20 hover:border-red-500/50 transition-all">
                                <Trash2 size={12} />
                                <span className="uppercase">Clear Data</span>
                            </button>
                            <button onClick={onReturnHome} className="flex items-center justify-center gap-2 py-2 rounded bg-purple-500/10 hover:bg-purple-500/20 text-purple-400 text-[10px] font-bold tracking-wider border border-purple-500/20 hover:border-purple-500/50 transition-all">
                                <Home size={12} />
                                <span className="uppercase">Recall Rover</span>
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// Individual waypoint card
function WaypointCard({
    waypoint,
    index,
    isActive,
    isCompleted,
    isPending,
    isFirst,
    isLast,
    onRemove,
    onMoveUp,
    onMoveDown,
    disabled
}) {
    return (
        <div className="relative pl-4 group">
            {/* Connecting Line */}
            {!isLast && (
                <div className="absolute left-[19px] top-8 bottom-[-8px] w-[2px] bg-white/10 group-hover:bg-cyan-500/30 transition-colors" />
            )}

            <div className={`relative p-3 rounded-lg border flex items-center gap-3 transition-all duration-300 ${isActive ? 'bg-cyan-500/10 border-cyan-500 shadow-[inset_0_0_20px_rgba(6,182,212,0.2)]' :
                    isCompleted ? 'bg-green-500/5 border-green-500/30 opacity-70' :
                        'bg-[#0f1115] border-white/5 hover:border-cyan-500/30 hover:bg-white/5'
                }`}>
                {/* Index Circle */}
                <div className={`flex-shrink-0 w-8 h-8 rounded flex items-center justify-center font-mono text-sm font-bold border ${isActive ? 'bg-cyan-500 text-black border-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.8)]' :
                        isCompleted ? 'bg-green-900/50 text-green-400 border-green-500/50' :
                            'bg-white/5 text-white/40 border-white/10 group-hover:border-cyan-500/50 group-hover:text-cyan-200'
                    }`}>
                    {isCompleted ? '✓' : index + 1}
                </div>

                <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-center mb-0.5">
                        <span className={`text-[10px] font-black uppercase tracking-widest ${isActive ? 'text-cyan-400' : isCompleted ? 'text-green-500' : 'text-white/40 group-hover:text-cyan-200'
                            }`}>
                            {isActive ? 'Current Target' : `Waypoint ${index + 1}`}
                        </span>
                        {waypoint.distance && (
                            <span className={`text-[10px] font-mono ${isActive ? 'text-cyan-300' : 'text-white/30'}`}>
                                {waypoint.distance < 1000 ? `${waypoint.distance.toFixed(0)}m` : `${(waypoint.distance / 1000).toFixed(2)}km`}
                            </span>
                        )}
                    </div>
                    <div className="font-mono text-[9px] text-white/30 truncate group-hover:text-white/50 transition-colors">
                        LAT: {waypoint.lat != null ? waypoint.lat.toFixed(6) : 'N/A'} | LNG: {waypoint.lng != null ? waypoint.lng.toFixed(6) : 'N/A'}
                    </div>
                </div>

                {/* Hover Actions */}
                {!disabled && (
                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity absolute right-2 top-1/2 -translate-y-1/2 bg-[#0f1115] shadow-xl border border-white/10 rounded-md p-1">
                        {!isFirst && <button onClick={onMoveUp} className="p-1 hover:text-cyan-400 text-white/40"><ChevronUp size={12} /></button>}
                        {!isLast && <button onClick={onMoveDown} className="p-1 hover:text-cyan-400 text-white/40"><ChevronDown size={12} /></button>}
                        <button onClick={onRemove} className="p-1 hover:text-red-400 text-white/40"><Trash2 size={12} /></button>
                    </div>
                )}
            </div>

            {/* Connector Dot */}
            <div className={`absolute left-[15px] top-[28px] w-2.5 h-2.5 rounded-full border-2 ${isActive ? 'bg-cyan-500 border-cyan-200 animate-ping opacity-75' : 'hidden'
                }`} />
        </div>
    );
}
