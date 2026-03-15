import React from 'react';
import { Target, Clock, Navigation, Gauge, Flag } from 'lucide-react';

export default function MissionStats({
    waypoints = [],
    activeWaypointIndex = 0,
    missionStatus = 'IDLE',
    totalDistance = 0,
    elapsedTime = 0,
    averageSpeed = 0,
    roverData = {}
}) {
    const completedWaypoints = missionStatus === 'RUNNING' ? activeWaypointIndex : 0;
    const completionPercent = waypoints.length > 0
        ? Math.round((completedWaypoints / waypoints.length) * 100)
        : 0;

    const formatTime = (seconds) => {
        if (seconds < 60) return `${Math.round(seconds)}s`;
        const mins = Math.floor(seconds / 60);
        const secs = Math.round(seconds % 60);
        return `${mins}m ${secs}s`;
    };

    const formatDistance = (meters) => {
        if (meters < 1000) return `${meters.toFixed(0)}m`;
        return `${(meters / 1000).toFixed(2)}km`;
    };

    return (
        <div className="glass-panel p-4">
            {/* Header */}
            <div className="flex items-center gap-2 mb-4 pb-2 border-b border-white/10">
                <Gauge size={14} className="text-cyan-400" />
                <span className="text-[10px] font-semibold uppercase tracking-widest text-white/60">
                    Mission Statistics
                </span>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-2 gap-3">
                {/* Waypoints Progress */}
                <StatCard
                    icon={Target}
                    label="Waypoints"
                    value={`${completedWaypoints}/${waypoints.length}`}
                    subValue={`${completionPercent}% complete`}
                    color="cyan"
                />

                {/* Total Distance */}
                <StatCard
                    icon={Navigation}
                    label="Total Distance"
                    value={formatDistance(totalDistance)}
                    subValue="planned route"
                    color="purple"
                />

                {/* Elapsed Time */}
                <StatCard
                    icon={Clock}
                    label="Elapsed Time"
                    value={formatTime(elapsedTime)}
                    subValue={missionStatus === 'RUNNING' ? 'active' : 'idle'}
                    color="green"
                />

                {/* Average Speed */}
                <StatCard
                    icon={Gauge}
                    label="Avg Speed"
                    value={`${averageSpeed.toFixed(1)} m/s`}
                    subValue={`${(averageSpeed * 3.6).toFixed(1)} km/h`}
                    color="orange"
                />
            </div>

            {/* Mission Progress Bar */}
            {waypoints.length > 0 && (
                <div className="mt-4 pt-3 border-t border-white/10">
                    <div className="flex justify-between text-[10px] text-white/50 mb-2">
                        <span>Mission Progress</span>
                        <span>{completionPercent}%</span>
                    </div>
                    <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                        <div
                            className="h-full bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500 rounded-full transition-all duration-500 relative"
                            style={{ width: `${completionPercent}%` }}
                        >
                            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent animate-shimmer" />
                        </div>
                    </div>

                    {/* Waypoint markers */}
                    <div className="relative h-4 mt-1">
                        {waypoints.map((_, i) => {
                            const position = ((i + 1) / waypoints.length) * 100;
                            const isCompleted = i < completedWaypoints;
                            const isActive = i === activeWaypointIndex && missionStatus === 'RUNNING';

                            return (
                                <div
                                    key={i}
                                    className={`absolute top-0 w-3 h-3 -translate-x-1/2 rounded-full border-2 transition-all duration-300 ${isActive
                                            ? 'bg-cyan-400 border-white scale-125 shadow-[0_0_10px_rgba(0,240,255,0.8)]'
                                            : isCompleted
                                                ? 'bg-green-400 border-green-300'
                                                : 'bg-white/20 border-white/30'
                                        }`}
                                    style={{ left: `${position}%` }}
                                />
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}

function StatCard({ icon: Icon, label, value, subValue, color }) {
    const colorClasses = {
        cyan: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
        purple: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
        green: 'text-green-400 bg-green-500/10 border-green-500/20',
        orange: 'text-orange-400 bg-orange-500/10 border-orange-500/20'
    };

    const classes = colorClasses[color] || colorClasses.cyan;

    return (
        <div className={`p-3 rounded-xl border ${classes.split(' ').slice(1).join(' ')}`}>
            <div className="flex items-center gap-1.5 mb-1">
                <Icon size={12} className={classes.split(' ')[0]} />
                <span className="text-[9px] uppercase tracking-wider text-white/50">{label}</span>
            </div>
            <div className="font-mono text-lg font-bold text-white">{value}</div>
            {subValue && (
                <div className="text-[10px] text-white/40 mt-0.5">{subValue}</div>
            )}
        </div>
    );
}
