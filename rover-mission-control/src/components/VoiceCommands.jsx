/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * 🎤 VOICE COMMANDS — Web Speech API for hands-free rover control
 * ═══════════════════════════════════════════════════════════════════════════════
 * ENHANCEMENT 11: Say commands like "go forward", "start mission", "emergency stop"
 * Zero dependencies — uses built-in browser Web Speech API
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';

import { Mic, MicOff, Volume2 } from 'lucide-react';

const VOICE_COMMANDS = {
    'go forward': { action: 'FORWARD', type: 'command' },
    'forward': { action: 'FORWARD', type: 'command' },
    'go back': { action: 'BACKWARD', type: 'command' },
    'backward': { action: 'BACKWARD', type: 'command' },
    'reverse': { action: 'BACKWARD', type: 'command' },
    'turn left': { action: 'LEFT', type: 'command' },
    'left': { action: 'LEFT', type: 'command' },
    'turn right': { action: 'RIGHT', type: 'command' },
    'right': { action: 'RIGHT', type: 'command' },
    'stop': { action: 'STOP', type: 'command' },
    'halt': { action: 'STOP', type: 'command' },
    'emergency': { action: 'EMERGENCY', type: 'emergency' },
    'emergency stop': { action: 'EMERGENCY', type: 'emergency' },
    'start mission': { action: 'START', type: 'mission' },
    'begin mission': { action: 'START', type: 'mission' },
    'abort mission': { action: 'ABORT', type: 'mission' },
    'cancel mission': { action: 'ABORT', type: 'mission' },
    'come home': { action: 'RTH', type: 'mission' },
    'return home': { action: 'RTH', type: 'mission' },
    'return to home': { action: 'RTH', type: 'mission' },
};

export default function VoiceCommands({ socket, onCommand, onLog }) {
    const [listening, setListening] = useState(false);
    const [transcript, setTranscript] = useState('');
    const [lastCommand, setLastCommand] = useState('');
    const [supported, setSupported] = useState(true);
    const recognitionRef = useRef(null);
    const listeningRef = useRef(false);
    const processCommandRef = useRef(null);
    const processCommandDepsRef = useRef({ socket, onCommand, onLog });

    // FIX: Declare processCommand BEFORE any useEffect that references it in deps array
    const processCommand = useCallback((text) => {
        for (const [phrase, cmd] of Object.entries(VOICE_COMMANDS)) {
            if (text.includes(phrase)) {
                setLastCommand(`🎤 ${phrase.toUpperCase()}`);
                if (cmd.type === 'command' && socket) {
                    socket.emit('command', { type: cmd.action, source: 'voice' });
                    if (cmd.action === 'STOP') {
                        setTimeout(() => socket.emit('command', { type: 'STOP', source: 'voice' }), 100);
                    }
                }
                if (cmd.type === 'emergency' && onCommand) onCommand('emergency');
                if (cmd.type === 'mission' && onCommand) onCommand(cmd.action.toLowerCase());
                onLog?.(`🎤 Voice: "${phrase}" → ${cmd.action}`);
                return;
            }
        }
        setLastCommand(`❓ "${text}" — not recognized`);
    }, [socket, onCommand, onLog]);

    // Keep processCommandRef in sync with the latest processCommand
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useMemo(() => {
        processCommandRef.current = processCommand;
        processCommandDepsRef.current = { socket, onCommand, onLog };
    }, [processCommand, socket, onCommand, onLog]);

    useEffect(() => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            setSupported(false);
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onresult = (event) => {
            const result = event.results[event.results.length - 1];
            const text = result[0].transcript.toLowerCase().trim();
            setTranscript(text);
            if (result.isFinal) {
                processCommandRef.current?.(text);
            }
        };

        recognition.onerror = (event) => {
            console.warn('Speech error:', event.error);
            if (event.error === 'no-speech') return;
            setListening(false);
        };

        recognition.onend = () => {
            if (listeningRef.current) {
                listeningRef.current = false;
                setListening(false);
            }
        };

        recognitionRef.current = recognition;
        return () => { try { recognition.stop(); } catch { /* noop */ } };
    }, []);

    // Push-To-Talk Mechanics (Hold 'V' to speak)
    // FIX-VOICE-03: removed [listening] dep — handlers now use listeningRef so they
    // are registered exactly once (not re-registered on every toggle state change).
    useEffect(() => {
        const down = (e) => {
            if (e.key.toLowerCase() === 'v' && !e.repeat) {
                if (!listeningRef.current && recognitionRef.current) {
                    try { recognitionRef.current.start(); listeningRef.current = true; setListening(true); } catch { /* noop */ }
                }
            }
        };

        const up = (e) => {
            if (e.key.toLowerCase() === 'v') {
                if (listeningRef.current && recognitionRef.current) {
                    try { recognitionRef.current.stop(); listeningRef.current = false; setListening(false); } catch { /* noop */ }
                }
            }
        };

        window.addEventListener('keydown', down);
        window.addEventListener('keyup', up);
        return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
    }, []); // intentionally empty — reads state via listeningRef, not from closure

    const toggleListening = () => {
        if (!recognitionRef.current) return;
        if (listening) {
            recognitionRef.current.stop();
            setListening(false);
        } else {
            recognitionRef.current.start();
            setListening(true);
        }
    };

    if (!supported) return null;

    return (
        <div className="flex items-center gap-2">
            <button
                onClick={toggleListening}
                className={`p-2 rounded-lg transition-all duration-300 ${listening
                    ? 'bg-red-500/30 text-red-400 animate-pulse shadow-lg shadow-red-500/20'
                    : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80'
                    }`}
                title={listening ? 'Stop voice control' : 'Start voice control'}
            >
                {listening ? <Mic size={18} /> : <MicOff size={18} />}
            </button>
            <div className="text-[10px] text-white/40 tracking-widest hidden sm:block">HOLD [V] TO SPEAK</div>
            {listening && (
                <div className="text-xs max-w-[150px] truncate">
                    <span className="text-green-400">{lastCommand || transcript || 'Listening...'}</span>
                </div>
            )}
        </div>
    );
}
