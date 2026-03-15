import React, { useState, useEffect } from 'react';
import { Mic, MicOff, Activity, Radio, Navigation, RotateCw, ArrowUp } from 'lucide-react';

export default function VoiceCommander({ socket, onCommand }) {
    const [isListening, setIsListening] = useState(false);
    const [transcript, setTranscript] = useState('');
    const [feedback, setFeedback] = useState('VOICE SYSTEM ONLINE');
    const [lastAction, setLastAction] = useState(null);

    // Speech API Check
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const hasSupport = !!SpeechRecognition;

    useEffect(() => {
        if (!hasSupport) {
            setFeedback('VOICE MODULE NOT DETECTED');
            return;
        }
    }, [hasSupport]);

    const toggleListening = () => {
        if (!hasSupport) return;

        if (isListening) {
            setIsListening(false);
            setFeedback('VOICE LINK PAUSED');
        } else {
            const recognition = new SpeechRecognition();
            recognition.continuous = false;
            recognition.lang = 'en-US';
            recognition.interimResults = false;

            recognition.onstart = () => {
                setIsListening(true);
                setFeedback('LISTENING...');
            };

            recognition.onresult = (event) => {
                const cmd = event.results[0][0].transcript;
                setTranscript(cmd.toUpperCase());
                processCommand(cmd.toLowerCase());
            };

            recognition.onend = () => {
                setIsListening(false);
            };

            recognition.onerror = (event) => {
                setIsListening(false);
                setFeedback('ERROR: ' + event.error.toUpperCase());
            };

            recognition.start();
        }
    };

    // 🧠 JARVIS-STYLE COMMAND PROCESSOR
    const processCommand = (cmd) => {
        console.log("🗣️ Voice Command:", cmd);
        
        // ═══════════════════════════════════════════════════════════════════════════
        // 📏 PRECISE MOVEMENT COMMANDS (Distance-based)
        // ═══════════════════════════════════════════════════════════════════════════
        
        // "Go forward 50 cm" / "Move 100 centimeters" / "Go straight 30"
        if (cmd.includes('go') || cmd.includes('move') || cmd.includes('forward') || cmd.includes('straight')) {
            const numbers = cmd.match(/\d+/);
            if (numbers) {
                const distance = parseInt(numbers[0]);
                // Check for meters vs centimeters
                const isMeters = cmd.includes('meter') && !cmd.includes('centimeter');
                const distCm = isMeters ? distance * 100 : distance;
                
                console.log(`🚀 COMMAND: Move Forward ${distCm} cm`);
                setFeedback(`FORWARD ${distCm}cm`);
                setLastAction({ type: 'forward', value: distCm });
                socket.emit('rover-voice-move', { direction: 'fwd', dist: distCm });
                return;
            }
        }
        
        // "Go back 50 cm" / "Reverse 30"
        if (cmd.includes('back') || cmd.includes('reverse') || cmd.includes('backward')) {
            const numbers = cmd.match(/\d+/);
            if (numbers) {
                const distance = parseInt(numbers[0]);
                const isMeters = cmd.includes('meter') && !cmd.includes('centimeter');
                const distCm = isMeters ? distance * 100 : distance;
                
                console.log(`🚀 COMMAND: Move Backward ${distCm} cm`);
                setFeedback(`REVERSE ${distCm}cm`);
                setLastAction({ type: 'backward', value: distCm });
                socket.emit('rover-voice-move', { direction: 'back', dist: distCm });
                return;
            }
        }
        
        // ═══════════════════════════════════════════════════════════════════════════
        // 🔄 TURNING COMMANDS (Angle-based)
        // ═══════════════════════════════════════════════════════════════════════════
        
        // "Turn right 90 degrees" / "Right 45" / "Turn right"
        if (cmd.includes('right') && (cmd.includes('turn') || cmd.includes('rotate') || !cmd.includes('alright'))) {
            const numbers = cmd.match(/\d+/);
            const angle = numbers ? parseInt(numbers[0]) : 90; // Default 90°
            
            console.log(`🚀 COMMAND: Turn Right ${angle}°`);
            setFeedback(`RIGHT ${angle}°`);
            setLastAction({ type: 'right', value: angle });
            socket.emit('rover-voice-move', { direction: 'right', angle: angle });
            return;
        }
        
        // "Turn left 90 degrees" / "Left 45" / "Turn left"
        if (cmd.includes('left') && (cmd.includes('turn') || cmd.includes('rotate'))) {
            const numbers = cmd.match(/\d+/);
            const angle = numbers ? parseInt(numbers[0]) : 90; // Default 90°
            
            console.log(`🚀 COMMAND: Turn Left ${angle}°`);
            setFeedback(`LEFT ${angle}°`);
            setLastAction({ type: 'left', value: angle });
            socket.emit('rover-voice-move', { direction: 'left', angle: angle });
            return;
        }
        
        // "Turn around" / "U-turn" / "180"
        if (cmd.includes('turn around') || cmd.includes('u-turn') || cmd.includes('u turn') || cmd.includes('180')) {
            console.log(`🚀 COMMAND: Turn Around 180°`);
            setFeedback(`U-TURN 180°`);
            setLastAction({ type: 'uturn', value: 180 });
            socket.emit('rover-voice-move', { direction: 'right', angle: 180 });
            return;
        }

        // ═══════════════════════════════════════════════════════════════════════════
        // 🎯 MISSION COMMANDS
        // ═══════════════════════════════════════════════════════════════════════════
        
        if (cmd.includes('start') || cmd.includes('begin') || cmd.includes('engage')) {
            setFeedback('MISSION START');
            setLastAction({ type: 'start' });
            onCommand('START');
            return;
        }
        
        if (cmd.includes('stop') || cmd.includes('halt') || cmd.includes('abort') || cmd.includes('freeze')) {
            setFeedback('EMERGENCY STOP');
            setLastAction({ type: 'stop' });
            socket.emit('rover-voice-move', { direction: 'stop' }); // Immediate stop
            onCommand('ABORT');
            return;
        }
        
        if (cmd.includes('pause') || cmd.includes('wait') || cmd.includes('hold')) {
            setFeedback('HOLDING POSITION');
            setLastAction({ type: 'pause' });
            socket.emit('rover-voice-move', { direction: 'stop' });
            return;
        }
        
        if (cmd.includes('recall') || cmd.includes('home') || cmd.includes('return') || cmd.includes('come back')) {
            setFeedback('RETURNING HOME');
            setLastAction({ type: 'home' });
            onCommand('RETURN_HOME');
            return;
        }
        
        // ═══════════════════════════════════════════════════════════════════════════
        // 🎭 FUN COMMANDS
        // ═══════════════════════════════════════════════════════════════════════════
        
        if (cmd.includes('dance') || cmd.includes('showtime') || cmd.includes('party')) {
            setFeedback('SHOWTIME MODE');
            setLastAction({ type: 'dance' });
            socket.emit('rover-voice-cmd', { cmd: 'DANCE' });
            return;
        }
        
        if (cmd.includes('sleep') || cmd.includes('hibernate') || cmd.includes('power down')) {
            setFeedback('DEEP SLEEP');
            setLastAction({ type: 'sleep' });
            socket.emit('rover-voice-cmd', { cmd: 'SLEEP' });
            return;
        }
        
        if (cmd.includes('spin') || cmd.includes('circle')) {
            setFeedback('SPINNING 360°');
            setLastAction({ type: 'spin', value: 360 });
            socket.emit('rover-voice-move', { direction: 'right', angle: 360 });
            return;
        }
        
        // ═══════════════════════════════════════════════════════════════════════════
        // 🔧 SPEED COMMANDS
        // ═══════════════════════════════════════════════════════════════════════════
        
        if (cmd.includes('slow') || cmd.includes('careful')) {
            setFeedback('PRECISION MODE');
            socket.emit('rover-voice-cmd', { cmd: 'SLOW' });
            return;
        }
        
        if (cmd.includes('fast') || cmd.includes('speed') || cmd.includes('turbo')) {
            setFeedback('TURBO MODE');
            socket.emit('rover-voice-cmd', { cmd: 'FAST' });
            return;
        }
        
        // Unknown command
        setFeedback('UNKNOWN COMMAND');
        setLastAction(null);
    };

    return (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-500 pointer-events-auto">
            <button
                onClick={toggleListening}
                className={`flex items-center gap-3 px-6 py-2 rounded-full border backdrop-blur-md transition-all duration-300 ${isListening
                        ? 'bg-red-500/20 border-red-500 text-red-400 shadow-[0_0_30px_rgba(239,68,68,0.5)] animate-pulse'
                        : 'bg-black/40 border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 hover:border-cyan-400'
                    }`}
            >
                {isListening ? (
                    <div className="relative">
                        <Activity size={20} className="animate-bounce" />
                        <div className="absolute inset-0 animate-ping rounded-full bg-red-500 opacity-20"></div>
                    </div>
                ) : (
                    <Mic size={20} />
                )}

                <div className="flex flex-col items-start">
                    <span className="text-[10px] font-black tracking-widest leading-none mb-0.5">
                        NEURAL LINK
                    </span>
                    <span className="text-[9px] font-mono opacity-70 leading-none truncate max-w-[120px]">
                        {isListening ? 'LISTENING...' : feedback}
                    </span>
                </div>
                
                {/* Last action indicator */}
                {lastAction && !isListening && (
                    <div className="flex items-center gap-1 px-2 py-0.5 bg-green-500/20 rounded-full border border-green-500/30">
                        {lastAction.type === 'forward' && <ArrowUp size={10} className="text-green-400" />}
                        {lastAction.type === 'right' && <RotateCw size={10} className="text-green-400" />}
                        {lastAction.type === 'left' && <RotateCw size={10} className="text-green-400 -scale-x-100" />}
                        <span className="text-[8px] text-green-400 font-mono">
                            {lastAction.value ? `${lastAction.value}${lastAction.type.includes('ward') ? 'cm' : '°'}` : '✓'}
                        </span>
                    </div>
                )}
            </button>
            
            {/* Voice command hints */}
            {isListening && (
                <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 bg-black/90 backdrop-blur-xl border border-cyan-500/30 rounded-lg px-4 py-2 whitespace-nowrap">
                    <div className="text-[9px] text-white/50 mb-1">TRY SAYING:</div>
                    <div className="flex flex-wrap gap-2 text-[10px]">
                        <span className="px-2 py-0.5 bg-cyan-500/20 rounded text-cyan-400">"Go forward 50 cm"</span>
                        <span className="px-2 py-0.5 bg-purple-500/20 rounded text-purple-400">"Turn right 90"</span>
                        <span className="px-2 py-0.5 bg-green-500/20 rounded text-green-400">"Stop"</span>
                    </div>
                </div>
            )}
        </div>
    );
}
