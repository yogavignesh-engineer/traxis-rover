import React, { useState, useEffect, useRef } from 'react';

// Pre-generate stable dust particles
const DUST = Array.from({ length: 20 }, (_, i) => {
    const seed = (i * 9301 + 49297) % 233280;
    const rnd = (offset = 0) => ((seed + offset * 127) % 233280) / 233280;
    return {
        id: i,
        x: rnd(0) * 100,
        y: rnd(1) * 100,
        size: 1 + rnd(2) * 4,
        delay: rnd(3) * 3,
        duration: 4 + rnd(4) * 6,
        drift: (rnd(5) - 0.5) * 40
    };
});

export default function CinematicLoader({ onComplete }) {
    const [act, setAct] = useState(0);
    const [lightBeam, setLightBeam] = useState(0);
    const [textMask, setTextMask] = useState(0);
    const [subtitleOpacity, setSubtitleOpacity] = useState(0);
    const [wipe, setWipe] = useState(0);
    const [flash, setFlash] = useState(0);
    const [shake, setShake] = useState({ x: 0, y: 0, scale: 1 });
    const [letterboxHeight, setLetterboxHeight] = useState(12);
    const [terminalLines, setTerminalLines] = useState(0);

    // 🛡️ Track all rAF handles + stray timeouts for cleanup
    const rAFHandles = useRef([]);
    const strayTimeouts = useRef([]);

    // Epic cinematic timeline - Breaking Bad style
    useEffect(() => {
        // Reset tracking arrays on mount
        rAFHandles.current = [];
        strayTimeouts.current = [];

        // ⚡ PERFORMANCE: Hyper-compressed timeline 700ms — subtitle (LCP) at 100ms
        const timeline = [
            // === ACT 1: THE VOID ===
            { t: 20, fn: () => setAct(1) },

            // === ACT 2: LIGHT EMERGES ===
            { t: 50, fn: () => animateValue(setLightBeam, 0, 0.4, 200) },
            { t: 80, fn: () => triggerShake() },

            // === ACT 3: THE REVEAL ===
            { t: 100, fn: () => setAct(2) },
            { t: 110, fn: () => animateValue(setTextMask, 0, 1, 250, easeOutExpo) },
            { t: 150, fn: () => animateValue(setLightBeam, 0.4, 1, 150) },

            // === ACT 4: SUBTITLE (LCP ELEMENT — show ASAP) ===
            { t: 200, fn: () => animateValue(setSubtitleOpacity, 0, 1, 150, easeOutCubic) },
            { t: 220, fn: () => setAct(3) },

            // === ACT 5: THE TRANSITION ===
            {
                t: 400, fn: () => {
                    setFlash(1);
                    triggerShake(5);
                    const tid = setTimeout(() => setFlash(0), 60);
                    strayTimeouts.current.push(tid);
                }
            },
            { t: 430, fn: () => setAct(4) },
            { t: 440, fn: () => animateValue(setLetterboxHeight, 12, 0, 150) },
            { t: 450, fn: () => animateValue(setWipe, 0, 1, 200, easeInOutQuart) },

            // === FINALE ===
            { t: 600, fn: () => setAct(5) },
            { t: 700, fn: () => onComplete?.() },

            // === TERMINAL SEQUENCE ===
            { t: 30, fn: () => setTerminalLines(1) },
            { t: 60, fn: () => setTerminalLines(2) },
            { t: 90, fn: () => setTerminalLines(3) },
            { t: 120, fn: () => setTerminalLines(4) },
            { t: 150, fn: () => setTerminalLines(5) },
        ];

        const timeouts = timeline.map(({ t, fn }) => setTimeout(fn, t));
        return () => {
            timeouts.forEach(clearTimeout);
            // 🛡️ ELITE FIX: Cancel all stray rAF chains + nested timeouts
            rAFHandles.current.forEach(id => cancelAnimationFrame(id));
            strayTimeouts.current.forEach(clearTimeout);
        };
    }, [onComplete]);

    // Animation helper — now tracks rAF handles for cleanup
    const animateValue = (setter, from, to, duration, easing = (t) => t) => {
        const start = performance.now();
        const animate = (now) => {
            const elapsed = now - start;
            const progress = Math.min(elapsed / duration, 1);
            setter(from + (to - from) * easing(progress));
            if (progress < 1) {
                const id = requestAnimationFrame(animate);
                rAFHandles.current.push(id);
            }
        };
        const id = requestAnimationFrame(animate);
        rAFHandles.current.push(id);
    };

    // Shake effect — now tracks stray timeouts for cleanup
    const triggerShake = (intensity = 3) => {
        const shakeSequence = [
            { x: intensity, y: intensity * 0.7, scale: 1.02 },
            { x: -intensity * 0.8, y: -intensity * 0.5, scale: 1 },
            { x: intensity * 0.5, y: intensity * 0.3, scale: 1.01 },
            { x: -intensity * 0.3, y: intensity * 0.2, scale: 1 },
            { x: 0, y: 0, scale: 1 }
        ];
        shakeSequence.forEach((s, i) => {
            const tid = setTimeout(() => setShake(s), i * 50);
            strayTimeouts.current.push(tid);
        });
    };

    // Easing functions
    const easeOutExpo = (t) => t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const easeInOutQuart = (t) => t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;

    return (
        <div
            className={`fixed inset-0 z-9999 overflow-hidden ${act >= 5 ? 'pointer-events-none' : ''}`}
            style={{
                opacity: act >= 5 ? 0 : 1,
                transform: `translate(${shake.x}px, ${shake.y}px) scale(${shake.scale})`,
                transition: act >= 5 ? 'opacity 0.5s ease-out' : 'none',
                background: '#000'
            }}
        >
            {/* === BACKGROUND LAYERS === */}

            {/* Deep space gradient */}
            <div
                className="absolute inset-0"
                style={{
                    background: `
                        radial-gradient(ellipse 120% 80% at 50% 20%, 
                            rgba(20, 40, 80, ${lightBeam * 0.3}) 0%, 
                            rgba(10, 20, 40, ${lightBeam * 0.2}) 30%, 
                            #000 70%
                        ),
                        radial-gradient(ellipse 80% 50% at 50% 80%, 
                            rgba(40, 20, 10, ${lightBeam * 0.2}) 0%, 
                            transparent 50%
                        )
                    `
                }}
            />

            {/* Volumetric god rays */}
            {act >= 1 && (
                <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                        opacity: lightBeam * 0.6,
                        background: `
                            conic-gradient(
                                from 180deg at 50% 10%,
                                transparent 0deg,
                                rgba(255, 220, 150, 0.08) 8deg,
                                transparent 16deg,
                                rgba(255, 220, 150, 0.12) 24deg,
                                transparent 32deg,
                                rgba(255, 220, 150, 0.06) 40deg,
                                transparent 48deg,
                                rgba(255, 220, 150, 0.1) 56deg,
                                transparent 64deg,
                                rgba(255, 220, 150, 0.08) 72deg,
                                transparent 80deg,
                                rgba(255, 220, 150, 0.14) 88deg,
                                transparent 96deg,
                                rgba(255, 220, 150, 0.06) 104deg,
                                transparent 180deg
                            )
                        `,
                        filter: 'blur(20px)',
                        transform: `scaleY(4) translateY(-30%) rotate(${lightBeam * 2}deg)`,
                        transition: 'transform 2s ease-out'
                    }}
                />
            )}

            {/* Atmospheric dust particles */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
                {DUST.map(p => (
                    <div
                        key={p.id}
                        className="absolute rounded-full"
                        style={{
                            left: `${p.x}%`,
                            top: `${p.y}%`,
                            width: p.size,
                            height: p.size,
                            background: `radial-gradient(circle, rgba(255, 240, 200, ${0.4 * lightBeam}) 0%, transparent 70%)`,
                            animation: `dustFloat ${p.duration}s ease-in-out infinite`,
                            animationDelay: `${p.delay}s`,
                            '--drift': `${p.drift}px`
                        }}
                    />
                ))}
            </div>

            {/* Film grain overlay */}
            <div
                className="absolute inset-0 pointer-events-none mix-blend-overlay"
                style={{
                    opacity: 0.15,
                    backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 512 512' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E")`,
                    animation: 'filmGrain 0.3s steps(6) infinite'
                }}
            />

            {/* === TERMINAL BOOT SEQUENCE === */}
            {act < 3 && (
                <div className="absolute top-1/3 left-12 font-mono text-[11px] md:text-sm text-[#00FFA3] tracking-wider leading-relaxed z-50 text-shadow-glow">
                    {terminalLines >= 1 && <div>&gt; INIT KERNEL... OK</div>}
                    {terminalLines >= 2 && <div>&gt; MOUNTING L298N MOTOR DRIVERS... OK</div>}
                    {terminalLines >= 3 && <div>&gt; CALIBRATING HC-SR04 ULTRASONIC PAYLOAD... OK</div>}
                    {terminalLines >= 4 && <div>&gt; ESTABLISHING SOCKET.IO UPLINK ON PORT 3001... SECURE</div>}
                    {terminalLines >= 5 && <div className="text-[#00E5FF] mt-2 animate-pulse">&gt; LAUNCHING TRAXIS COMMAND CENTER...</div>}
                </div>
            )}

            {/* === MAIN TITLE === */}
            {act >= 2 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                    {/* Title with dramatic mask reveal */}
                    <div className="relative">
                        {/* Glow behind text */}
                        <div
                            className="absolute inset-0 blur-3xl"
                            style={{
                                background: `radial-gradient(ellipse, rgba(255, 200, 100, ${textMask * 0.4}) 0%, transparent 70%)`,
                                transform: 'scale(2)'
                            }}
                        />

                        {/* Main title - horizontal reveal */}
                        <div
                            className="relative overflow-hidden"
                            style={{
                                clipPath: `inset(0 ${(1 - textMask) * 50}% 0 ${(1 - textMask) * 50}%)`
                            }}
                        >
                            <h1
                                className="text-[15vw] font-black tracking-[0.15em] leading-none"
                                style={{
                                    background: 'linear-gradient(180deg, #ffffff 0%, #d4d4d4 50%, #a0a0a0 100%)',
                                    WebkitBackgroundClip: 'text',
                                    WebkitTextFillColor: 'transparent',
                                    textShadow: 'none',
                                    filter: `
                                        drop-shadow(0 0 60px rgba(255, 200, 100, ${textMask * 0.8}))
                                        drop-shadow(0 0 120px rgba(255, 150, 50, ${textMask * 0.4}))
                                        drop-shadow(0 4px 8px rgba(0, 0, 0, 0.8))
                                    `
                                }}
                            >
                                TRAXIS
                            </h1>
                        </div>

                        {/* Accent line under title */}
                        <div
                            className="absolute -bottom-2 left-1/2 h-[3px] -translate-x-1/2"
                            style={{
                                width: `${textMask * 80}%`,
                                background: 'linear-gradient(90deg, transparent 0%, #ffa500 20%, #ffffff 50%, #ffa500 80%, transparent 100%)',
                                boxShadow: '0 0 20px rgba(255, 180, 50, 0.8), 0 0 40px rgba(255, 150, 0, 0.4)'
                            }}
                        />
                    </div>

                    {/* Subtitle with fade up */}
                    <div
                        className="mt-8 w-full flex flex-col items-center"
                        style={{
                            opacity: subtitleOpacity,
                            transform: `translateY(${(1 - subtitleOpacity) * 40}px)`
                        }}
                    >
                        <p
                            className="text-[2.4vw] tracking-[0.35em] font-extralight uppercase text-center"
                            style={{
                                color: 'rgba(255, 200, 150, 0.7)',
                                textShadow: '0 0 30px rgba(255, 180, 100, 0.3)'
                            }}
                        >
                            WHERE TERRAIN ENDS, AUTONOMY BEGINS
                        </p>
                        <p
                            className="text-[1vw] tracking-[0.25em] font-light mt-4 text-center"
                            style={{
                                opacity: subtitleOpacity * 0.55,
                                color: 'rgba(200, 220, 255, 0.45)'
                            }}
                        >
                            T · Terrain &nbsp;&nbsp; R · Responsive &nbsp;&nbsp; A · Autonomous &nbsp;&nbsp; X · Exploration &nbsp;&nbsp; I · Intelligent &nbsp;&nbsp; S · System
                        </p>
                    </div>

                    {/* Version & tagline */}
                    <div
                        className="mt-16 flex flex-col items-center gap-4"
                        style={{
                            opacity: subtitleOpacity * 0.8,
                            transform: `scale(${0.9 + subtitleOpacity * 0.1})`
                        }}
                    >
                        <div className="flex items-center gap-6">
                            <div className="w-20 h-px bg-gradient-to-r from-transparent via-amber-500/60 to-transparent" />
                            <span className="text-amber-400/80 text-sm tracking-[0.4em] font-mono font-light">
                                ELITE EDITION
                            </span>
                            <div className="w-20 h-px bg-gradient-to-r from-transparent via-amber-500/60 to-transparent" />
                        </div>
                        <p className="text-white/30 text-xs tracking-[0.3em] uppercase">
                            Autonomous Navigation System
                        </p>
                    </div>
                </div>
            )}

            {/* === DRAMATIC WIPE TRANSITION === */}
            {act >= 4 && (
                <>
                    {/* Light sweep effect */}
                    <div
                        className="absolute inset-0 pointer-events-none"
                        style={{
                            background: `linear-gradient(
                                105deg, 
                                transparent ${wipe * 130 - 30}%, 
                                rgba(255, 255, 255, 0.03) ${wipe * 130 - 25}%,
                                rgba(255, 255, 255, 0.15) ${wipe * 130 - 20}%,
                                rgba(255, 255, 255, 0.4) ${wipe * 130 - 15}%,
                                rgba(255, 255, 255, 0.15) ${wipe * 130 - 10}%,
                                rgba(255, 255, 255, 0.03) ${wipe * 130 - 5}%,
                                transparent ${wipe * 130}%
                            )`
                        }}
                    />

                    {/* Black layer that wipes away */}
                    <div
                        className="absolute inset-0 bg-black"
                        style={{
                            clipPath: `polygon(
                                ${wipe * 130 - 5}% 0%, 
                                100% 0%, 
                                100% 100%, 
                                ${wipe * 130 - 15}% 100%
                            )`
                        }}
                    />
                </>
            )}

            {/* === FLASH EFFECT === */}
            <div
                className="absolute inset-0 bg-white pointer-events-none"
                style={{
                    opacity: flash,
                    transition: 'opacity 0.1s ease-out'
                }}
            />

            {/* === CINEMATIC LETTERBOX === */}
            <div
                className="absolute top-0 left-0 right-0 bg-black"
                style={{ height: `${letterboxHeight}%` }}
            />
            <div
                className="absolute bottom-0 left-0 right-0 bg-black"
                style={{ height: `${letterboxHeight}%` }}
            />

            {/* === CORNER UI ELEMENTS === */}
            {act >= 2 && (
                <>
                    <div
                        className="absolute left-8 flex items-center gap-3"
                        style={{
                            top: `${letterboxHeight + 2}%`,
                            opacity: textMask * 0.6
                        }}
                    >
                        <div className="w-4 h-4 border-l-2 border-t-2 border-amber-500/40" />
                        <span className="text-amber-500/60 text-[10px] tracking-[0.4em] font-mono">INIT.SYS</span>
                    </div>

                    <div
                        className="absolute right-8"
                        style={{
                            top: `${letterboxHeight + 2}%`,
                            opacity: textMask * 0.6
                        }}
                    >
                        <span className="text-amber-500/60 text-[10px] tracking-widest font-mono">
                            {new Date().toLocaleDateString('en-US', { year: 'numeric', month: '2-digit', day: '2-digit' })}
                        </span>
                    </div>

                    <div
                        className="absolute left-8"
                        style={{
                            bottom: `${letterboxHeight + 2}%`,
                            opacity: textMask * 0.5
                        }}
                    >
                        <span className="text-white/30 text-[10px] tracking-[0.3em]">ROVER NAVIGATION v2.0</span>
                    </div>

                    <div
                        className="absolute right-8 flex items-center gap-2"
                        style={{
                            bottom: `${letterboxHeight + 2}%`,
                            opacity: textMask * 0.6
                        }}
                    >
                        <span className="text-green-400/70 text-[10px] font-mono tracking-wider">SYSTEMS READY</span>
                        <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                    </div>
                </>
            )}

            {/* === VIGNETTE === */}
            <div
                className="absolute inset-0 pointer-events-none"
                style={{
                    background: 'radial-gradient(ellipse 80% 60% at center, transparent 20%, rgba(0,0,0,0.9) 100%)'
                }}
            />

            {/* === CSS ANIMATIONS === */}
            <style>{`
                @keyframes dustFloat {
                    0%, 100% { 
                        transform: translate(0, 0) scale(1);
                        opacity: 0.3;
                    }
                    25% { 
                        transform: translate(calc(var(--drift) * 0.25), -20px) scale(1.2);
                        opacity: 0.6;
                    }
                    50% { 
                        transform: translate(calc(var(--drift) * 0.5), -40px) scale(0.8);
                        opacity: 0.4;
                    }
                    75% { 
                        transform: translate(calc(var(--drift) * 0.75), -20px) scale(1.1);
                        opacity: 0.5;
                    }
                }
                @keyframes filmGrain {
                    0% { transform: translate(0, 0); }
                    10% { transform: translate(-2%, -2%); }
                    20% { transform: translate(2%, 2%); }
                    30% { transform: translate(-1%, 2%); }
                    40% { transform: translate(2%, -1%); }
                    50% { transform: translate(-2%, 1%); }
                    60% { transform: translate(1%, -2%); }
                    70% { transform: translate(2%, 1%); }
                    80% { transform: translate(-1%, -1%); }
                    90% { transform: translate(1%, 2%); }
                    100% { transform: translate(0, 0); }
                }
            `}</style>
        </div>
    );
}
