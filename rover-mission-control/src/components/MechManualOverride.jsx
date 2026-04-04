import React, { useState, useEffect, useRef, useCallback } from 'react';

import { motion } from 'framer-motion';
import { Crosshair, Zap, ShieldAlert, Cpu } from 'lucide-react';

export default function MechManualOverride({ socket, isActive, onDeactivate }) {
    const [keys, setKeys] = useState({ w: false, a: false, s: false, d: false });
    const [thrusters, setThrusters] = useState({ left: 0, right: 0 });
    const joystickRef = useRef(null);

    // 🛡️ THE FIX: Prevents DDOSing the ESP32
    const lastEmitTime = useRef(0);

    // FIX-P2-03: useCallback ensures keydown/keyup always call the latest socket reference.
    // Without this, if socket reconnects after isActive is set, handlers emit on the dead socket.
    const sendDriveCommand = useCallback((key) => {
        if (!socket) return;
        let command = 'STOP';
        if (key === 'w') { command = 'FORWARD'; setThrusters({ left: 100, right: 100 }); }
        if (key === 's') { command = 'BACKWARD'; setThrusters({ left: -100, right: -100 }); }
        if (key === 'a') { command = 'LEFT'; setThrusters({ left: -100, right: 100 }); }
        if (key === 'd') { command = 'RIGHT'; setThrusters({ left: 100, right: -100 }); }
        if (command === 'STOP') setThrusters({ left: 0, right: 0 });
        socket.emit('command', { type: command, speed: 255 });
    }, [socket]);

    useEffect(() => {
        if (!isActive) return;

        const handleKeyDown = (e) => {
            const key = e.key.toLowerCase();
            if (['w', 'a', 's', 'd'].includes(key)) {
                setKeys(prev => ({ ...prev, [key]: true }));
                sendDriveCommand(key);
            }
        };

        const handleKeyUp = (e) => {
            const key = e.key.toLowerCase();
            if (['w', 'a', 's', 'd'].includes(key)) {
                setKeys(prev => ({ ...prev, [key]: false }));
                if (key === 'w' || key === 's') sendDriveCommand('STOP');
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
        };
    }, [isActive, sendDriveCommand]); // FIX-P2-03: sendDriveCommand in deps so handler refreshes when socket changes



    // sendDriveCommand moved up



    const handleJoystickDrag = (e, info) => {
        const x = info.offset.x;
        const y = info.offset.y;

        const throttle = -y;
        const steering = x;

        const leftMotor = Math.max(-100, Math.min(100, throttle + steering));
        const rightMotor = Math.max(-100, Math.min(100, throttle - steering));

        setThrusters({ left: leftMotor, right: rightMotor });

        // 🛡️ 100ms NETWORK THROTTLE: Only send commands 10 times a second
        const now = Date.now();
        if (now - lastEmitTime.current > 100) {
            lastEmitTime.current = now;

            if (Math.abs(throttle) > 20 || Math.abs(steering) > 20) {
                let cmd = 'FORWARD';
                if (throttle < -20) cmd = 'BACKWARD';
                if (steering > 30) cmd = 'RIGHT';
                if (steering < -30) cmd = 'LEFT';
                socket.emit('command', { type: cmd, speed: 255 });
            } else {
                socket.emit('command', { type: 'STOP' });
            }
        }
    };

    const handleJoystickRelease = () => {
        setThrusters({ left: 0, right: 0 });
        socket?.emit('command', { type: 'STOP' });
    };

    if (!isActive) return null;

    return (
        <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 50 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 50 }}
            className="absolute inset-0 z-[999] flex items-center justify-center bg-black/80 backdrop-blur-md"
            style={{ touchAction: 'none' }} // 🛡️ Kills browser swipe-to-back gestures!
        >
            <div className="relative w-[800px] h-[500px] bg-[#050510]/90 border border-cyan-500/30 rounded-2xl overflow-hidden shadow-[0_0_50px_rgba(0,255,255,0.1)]">

                {/* DANGER HEADER */}
                <div className="absolute top-0 left-0 right-0 h-10 bg-red-900/40 border-b border-red-500/50 flex items-center justify-between px-6">
                    <div className="flex items-center gap-3">
                        <ShieldAlert className="text-red-500 animate-pulse" size={18} />
                        <span className="text-red-500 font-black tracking-[0.3em] text-sm">MANUAL OVERRIDE ENGAGED</span>
                    </div>
                    <button onClick={onDeactivate} className="text-xs text-white/50 hover:text-white border border-white/20 px-3 py-1 rounded bg-black/50 transition-colors">
                        DISENGAGE [ESC]
                    </button>
                </div>

                {/* MAIN COCKPIT UI */}
                <div className="grid grid-cols-3 gap-8 p-8 mt-12 h-full">

                    {/* LEFT: WASD HOLO-KEYBOARD */}
                    <div className="flex flex-col items-center justify-center space-y-2">
                        <div className="text-cyan-500/50 text-[10px] uppercase tracking-widest mb-4 font-bold flex items-center gap-2">
                            <Cpu size={12} /> Digital Input Array
                        </div>
                        <Keycap letter="W" active={keys.w} />
                        <div className="flex gap-2">
                            <Keycap letter="A" active={keys.a} />
                            <Keycap letter="S" active={keys.s} />
                            <Keycap letter="D" active={keys.d} />
                        </div>
                    </div>

                    {/* CENTER: KINEMATIC JOYSTICK */}
                    <div className="flex flex-col items-center justify-center relative">
                        <div className="text-cyan-400 text-xs font-bold tracking-widest mb-8 uppercase animate-pulse">
                            Analog Kinematics
                        </div>

                        {/* Draggable Stick */}
                        <div className="w-48 h-48 rounded-full bg-cyan-950/20 border-2 border-cyan-800 flex items-center justify-center relative" ref={joystickRef}>
                            <motion.div
                                drag
                                dragConstraints={joystickRef}
                                dragElastic={0.2}
                                onDrag={handleJoystickDrag}
                                onDragEnd={handleJoystickRelease}
                                whileHover={{ scale: 1.1 }}
                                whileTap={{ scale: 0.9, cursor: "grabbing" }}
                                className="w-16 h-16 rounded-full bg-gradient-to-br from-cyan-400 to-blue-600 shadow-[0_0_30px_rgba(0,255,255,0.6)] cursor-grab border-2 border-white/50 flex items-center justify-center z-10"
                            >
                                <div className="w-4 h-4 rounded-full bg-white/80 blur-[2px]"></div>
                            </motion.div>
                        </div>
                    </div>

                    {/* RIGHT: LIVE THRUSTER TELEMETRY */}
                    <div className="flex flex-col justify-center gap-8 pl-8 border-l border-cyan-500/20">
                        <div className="text-cyan-500/50 text-[10px] uppercase tracking-widest font-bold flex items-center gap-2">
                            <Zap size={12} /> Thruster Output
                        </div>
                        <ThrusterBar label="PORT (L)" value={thrusters.left} />
                        <ThrusterBar label="STARBOARD (R)" value={thrusters.right} />
                    </div>
                </div>
            </div>
        </motion.div>
    );
}

const Keycap = ({ letter, active }) => (
    <div className={`w-14 h-14 rounded-lg border-b-4 flex items-center justify-center text-xl font-black transition-all duration-150 ${active ? 'bg-cyan-500 text-black border-cyan-700 shadow-[0_0_20px_cyan] translate-y-1' : 'bg-[#0a0a14] text-cyan-500/50 border-cyan-900 shadow-inner'
        }`}>
        {letter}
    </div>
);

const ThrusterBar = ({ label, value }) => {
    const isForward = value >= 0;
    const absValue = Math.abs(value);
    return (
        <div className="space-y-2">
            <div className="flex justify-between text-[10px] font-bold tracking-wider">
                <span className={isForward ? 'text-cyan-400' : 'text-orange-400'}>{label}</span>
                <span className="text-white font-mono">{absValue.toFixed(0)}%</span>
            </div>
            <div className="h-4 w-full bg-black/50 border border-white/10 rounded overflow-hidden flex relative">
                <div className="w-1/2 h-full border-r border-white/20 flex justify-end">
                    <motion.div className="h-full bg-gradient-to-l from-orange-500 to-red-600" animate={{ width: !isForward ? `${absValue}%` : '0%' }} transition={{ type: 'spring', stiffness: 300, damping: 20 }} />
                </div>
                <div className="w-1/2 h-full">
                    <motion.div className="h-full bg-gradient-to-r from-cyan-400 to-blue-500" animate={{ width: isForward ? `${absValue}%` : '0%' }} transition={{ type: 'spring', stiffness: 300, damping: 20 }} />
                </div>
            </div>
        </div>
    );
};
