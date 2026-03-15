import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import ScrollSequence from './ScrollSequence';
import OverlayText from './OverlayText';
import useImagePreloader from '../../hooks/useImagePreloader';
import '../../styles/landing-page.css';

const SEQUENCES = [
    { folder: '(HERO)', count: 120 },
    { folder: '(ANATOMY)', count: 120 },
    { folder: '(VISION)', count: 120 },
    { folder: '(GLOBAL)', count: 120 },
];

/* ─── Reusable data ─── */
const CAPABILITIES = [
    { icon: '◎', label: 'WAYPOINT NAV', desc: 'Click-to-navigate GPS waypoint system with 2.5m accuracy' },
    { icon: '⬡', label: 'OBSTACLE AI', desc: 'Real-time ultrasonic obstacle avoidance with heuristic recovery' },
    { icon: '◈', label: 'SENSOR FUSION', desc: 'GPS + Compass + Ultrasonic multi-sensor integration' },
    { icon: '⟐', label: 'PID CONTROL', desc: 'Precision heading correction for smooth autonomous movement' },
    { icon: '◇', label: 'SAFETY FIRST', desc: 'E-Stop, Return-to-Home, Geofencing, and graceful degradation' },
    { icon: '⬢', label: 'LIVE TELEMETRY', desc: 'Real-time dashboard with analytics, replay, and data export' },
];

/**
 * Award-winning cinematic landing page — jeskojets-inspired.
 * @param {{ onEnterDashboard: () => void }} props
 */
export default function LandingPage({ onEnterDashboard }) {
    const { images, progress, isLoaded } = useImagePreloader(SEQUENCES);
    const [showContent, setShowContent] = useState(false);
    const [isExiting, setIsExiting] = useState(false);
    const [navScrolled, setNavScrolled] = useState(false);
    const globeCanvasRef = useRef(null);
    const globeAnimRef = useRef(null);

    // Track scroll for navbar background
    useEffect(() => {
        const onScroll = () => setNavScrolled(window.scrollY > 60);
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    useEffect(() => {
        if (isLoaded) {
            const timer = setTimeout(() => {
                setShowContent(true);
                document.body.style.overflow = 'auto';
                document.body.style.overflowX = 'hidden';
            }, 600);
            return () => clearTimeout(timer);
        }
    }, [isLoaded]);

    // Globe auto-loop
    useEffect(() => {
        if (!showContent || !images['(GLOBAL)'] || !globeCanvasRef.current) return;
        const canvas = globeCanvasRef.current;
        const ctx = canvas.getContext('2d');
        const frames = images['(GLOBAL)'];
        const count = frames.length;
        let i = 0;
        const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
        const draw = () => {
            const img = frames[i];
            if (!img || !img.complete) return;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            const ir = img.width / img.height, cr = canvas.width / canvas.height;
            let dw, dh, dx, dy;
            if (cr > ir) { dw = canvas.width; dh = dw / ir; dx = 0; dy = (canvas.height - dh) / 2; }
            else { dh = canvas.height; dw = dh * ir; dx = (canvas.width - dw) / 2; dy = 0; }
            ctx.drawImage(img, dx, dy, dw, dh);
        };
        resize();
        window.addEventListener('resize', resize);
        const loop = () => { draw(); i = (i + 1) % count; globeAnimRef.current = setTimeout(() => requestAnimationFrame(loop), 80); };
        loop();
        return () => { clearTimeout(globeAnimRef.current); window.removeEventListener('resize', resize); };
    }, [showContent, images]);

    const handleLaunch = useCallback(() => {
        setIsExiting(true);
        document.body.style.overflow = 'hidden';
        setTimeout(() => onEnterDashboard(), 900);
    }, [onEnterDashboard]);

    useEffect(() => () => { document.body.style.overflow = 'hidden'; }, []);

    return (
        <div className={isExiting ? 'landing-exit' : ''}>

            {/* ═══════════════════════════════════════════════
          LOADING SCREEN — "SYSTEM BOOTING"
         ═══════════════════════════════════════════════ */}
            <AnimatePresence>
                {!showContent && (
                    <motion.div className="landing-loader" exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
                        <div className="landing-loader__grid" />

                        {/* Geometric logo */}
                        <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }} className="relative z-10 mb-8">
                            <div className="w-20 h-20 border border-[#00f0ff]/20 rotate-45 flex items-center justify-center">
                                <div className="w-10 h-10 border border-[#00f0ff]/40 flex items-center justify-center">
                                    <div className="w-3 h-3 bg-[#00f0ff] rounded-full shadow-[0_0_20px_#00f0ff,0_0_40px_rgba(0,240,255,0.3)]" />
                                </div>
                            </div>
                        </motion.div>

                        {/* Title */}
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="relative z-10 text-center">
                            <h1 className="text-2xl sm:text-3xl font-black tracking-[0.15em] uppercase mb-2 text-white/90" style={{ fontFamily: "'Inter', sans-serif" }}>
                                TRAXIS
                            </h1>
                            <p className="text-[10px] tracking-[0.5em] uppercase text-[#00f0ff]/40 mb-1" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                                TERRAIN RESPONSIVE AUTONOMOUS EXPLORATION
                            </p>
                        </motion.div>

                        {/* Progress bar */}
                        <div className="landing-loader__bar-track relative z-10 mt-8">
                            <div className="landing-loader__bar-fill" style={{ width: `${progress * 100}%` }} />
                        </div>

                        {/* Boot log */}
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.35 }} transition={{ delay: 0.6 }} className="relative z-10 mt-6 text-center" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                            <p className="text-[10px] text-white/30">
                                {progress < 0.2 ? '> Initializing ESP32 Dual-Core...'
                                    : progress < 0.4 ? '> Loading Navigation State Machine...'
                                        : progress < 0.6 ? '> Calibrating Sensor Array [GPS / Compass / Ultrasonic]...'
                                            : progress < 0.8 ? '> Establishing WebSocket Telemetry Link...'
                                                : '> Rendering Mission Control Interface...'}
                            </p>
                            <p className="text-[10px] text-white/15 mt-1">{Math.round(progress * 100)}% — {Math.round(progress * 480)}/480 frames</p>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ═══════════════════════════════════════════════
          SCROLL CONTENT
         ═══════════════════════════════════════════════ */}
            {showContent && (
                <>
                    {/* ═══════════════════════════════════════════════
                        NAVBAR — Fixed glassmorphism
                       ═══════════════════════════════════════════════ */}
                    <motion.nav
                        initial={{ y: -80, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        transition={{ delay: 0.3, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                        className="landing-navbar"
                        style={{
                            background: navScrolled
                                ? 'rgba(5, 5, 5, 0.85)'
                                : 'transparent',
                            backdropFilter: navScrolled ? 'blur(20px) saturate(1.5)' : 'none',
                            borderBottom: navScrolled
                                ? '1px solid rgba(0, 240, 255, 0.06)'
                                : '1px solid transparent',
                        }}
                    >
                        <div className="landing-navbar__inner">
                            {/* Brand */}
                            <a href="#hero-sequence" className="landing-navbar__brand">
                                <div className="landing-navbar__logo">
                                    <div className="landing-navbar__logo-diamond" />
                                </div>
                                <span className="landing-navbar__brand-text">TRAXIS</span>
                            </a>

                            {/* Nav links */}
                            <div className="landing-navbar__links">
                                <a href="#hero-sequence" className="landing-navbar__link">HERO</a>
                                <a href="#anatomy-sequence" className="landing-navbar__link">HARDWARE</a>
                                <a href="#vision-sequence" className="landing-navbar__link">VISION</a>
                            </div>

                            {/* Dashboard CTA */}
                            <button className="landing-navbar__cta" onClick={handleLaunch}>
                                DASHBOARD
                                <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                                    <path d="M3 7h8m0 0L8 4m3 3L8 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                        </div>
                    </motion.nav>

                    {/* ─────── SECTION 1: HERO ─────────────────── */}
                    <ScrollSequence images={images['(HERO)']} id="hero-sequence">
                        <div className="corner-brackets" />

                        <OverlayText
                            sectionNumber="01"
                            tagline="WE ARE AUTONOMY"
                            title={<>BEYOND<br />NAVIGATION</>}
                            subtitle="An autonomous GPS rover that doesn't just navigate — it explains itself. Built on a $5 ESP32 with dual-core FreeRTOS, sensor fusion, and a professional-grade mission control dashboard."
                            features={['ESP32 CORE', 'FREERTOS', 'HAVERSINE NAV', 'PID HEADING']}
                            stats={[
                                { value: '2.5m', label: 'GPS ACCURACY' },
                                { value: '8', label: 'NAV STATES' },
                                { value: '250ms', label: 'TELEMETRY RATE' },
                            ]}
                            align="center"
                        />

                        {/* Scroll hint */}
                        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center scroll-hint">
                            <span className="text-white/20 text-[10px] tracking-[0.3em] uppercase mb-2" style={{ fontFamily: "'JetBrains Mono', monospace" }}>SCROLL TO EXPLORE</span>
                            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-[#00f0ff]/40">
                                <path d="M10 4L10 16M10 16L5 11M10 16L15 11" stroke="currentColor" strokeWidth="1.5" />
                            </svg>
                        </div>
                    </ScrollSequence>

                    {/* ─────── INTERSTITIAL: TAGLINE ────────────── */}
                    <section className="relative min-h-[50vh] flex items-center justify-center bg-[#050505] overflow-hidden">
                        <div className="absolute inset-0 grid-pattern opacity-30" />
                        <motion.div
                            initial={{ opacity: 0, y: 40 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                            viewport={{ once: true, margin: '-100px' }}
                            className="relative z-10 text-center px-8 max-w-4xl"
                        >
                            <p className="text-[10px] tracking-[0.5em] uppercase text-[#00f0ff]/30 mb-4" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                                THE PHILOSOPHY
                            </p>
                            <blockquote className="text-xl sm:text-2xl md:text-3xl text-white/60 font-light italic leading-relaxed" style={{ fontFamily: "'Inter', sans-serif" }}>
                                "What separates a toy from a robot?
                                <span className="text-[#00f0ff] not-italic font-semibold"> The robot explains itself.</span>"
                            </blockquote>
                            <div className="flex items-center justify-center gap-3 mt-6">
                                <div className="w-8 h-[1px] bg-[#ff4d00]/40" />
                                <span className="text-[9px] tracking-[0.3em] uppercase text-white/15" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                                    DECISION EXPLAINABILITY ENGINE
                                </span>
                                <div className="w-8 h-[1px] bg-[#ff4d00]/40" />
                            </div>
                        </motion.div>
                    </section>

                    {/* ─────── SECTION 2: ANATOMY ──────────────── */}
                    <ScrollSequence images={images['(ANATOMY)']} id="anatomy-sequence">
                        <div className="corner-brackets" />

                        <OverlayText
                            sectionNumber="02"
                            tagline="WE ARE AUTONOMY"
                            title={<>HARDWARE<br />ARCHITECTURE</>}
                            subtitle="Custom acrylic chassis housing an ESP32 brain, TB6612FNG motor driver, and a Li-Ion power grid. Every component chosen for reliability, efficiency, and competition-grade performance."
                            features={['N20 MOTORS', 'TB6612FNG', '18650 Li-ION', 'NEO-6M GPS']}
                            stats={[
                                { value: '6.8h', label: 'BATTERY LIFE' },
                                { value: '648mA', label: 'ACTIVE DRAW' },
                                { value: '50μA', label: 'DEEP SLEEP' },
                            ]}
                            align="left"
                        />
                    </ScrollSequence>

                    {/* ─────── INTERSTITIAL: CAPABILITIES GRID ──── */}
                    <section className="relative py-20 sm:py-32 bg-[#050505] overflow-hidden">
                        <div className="absolute inset-0 grid-pattern opacity-20" />

                        <div className="relative z-10 max-w-6xl mx-auto px-6 sm:px-12">
                            {/* Header */}
                            <motion.div
                                initial={{ opacity: 0, y: 30 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.7 }}
                                viewport={{ once: true, margin: '-80px' }}
                                className="text-center mb-16"
                            >
                                <p className="text-[10px] tracking-[0.5em] uppercase text-[#00f0ff]/30 mb-3" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                                    CORE SYSTEMS
                                </p>
                                <h3 className="text-3xl sm:text-4xl md:text-5xl font-black uppercase tracking-tight text-white/90" style={{ fontFamily: "'Inter', sans-serif" }}>
                                    ENGINEERED FOR<br />
                                    <span className="text-[#00f0ff]">TRUST</span>
                                </h3>
                            </motion.div>

                            {/* Capability cards */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                                {CAPABILITIES.map((cap, i) => (
                                    <motion.div
                                        key={i}
                                        initial={{ opacity: 0, y: 30 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        transition={{ delay: i * 0.08, duration: 0.5 }}
                                        viewport={{ once: true, margin: '-50px' }}
                                        className="group relative p-6 sm:p-8 border border-white/[0.04] rounded-sm bg-white/[0.01] hover:bg-white/[0.03] hover:border-[#00f0ff]/10 transition-all duration-500"
                                    >
                                        {/* Icon */}
                                        <span className="text-[#00f0ff]/50 text-2xl mb-4 block group-hover:text-[#00f0ff] transition-colors duration-500">
                                            {cap.icon}
                                        </span>

                                        {/* Label */}
                                        <h4
                                            className="text-[11px] tracking-[0.25em] uppercase text-white/60 mb-3 group-hover:text-white/80 transition-colors"
                                            style={{ fontFamily: "'JetBrains Mono', monospace" }}
                                        >
                                            {cap.label}
                                        </h4>

                                        {/* Description */}
                                        <p className="text-sm text-white/30 leading-relaxed group-hover:text-white/45 transition-colors" style={{ fontFamily: "'Inter', sans-serif" }}>
                                            {cap.desc}
                                        </p>

                                        {/* Corner accent */}
                                        <div className="absolute top-0 right-0 w-6 h-6 border-t border-r border-[#00f0ff]/0 group-hover:border-[#00f0ff]/20 transition-colors duration-500" />
                                    </motion.div>
                                ))}
                            </div>
                        </div>
                    </section>

                    {/* ─────── SECTION 3: VISION ───────────────── */}
                    <ScrollSequence images={images['(VISION)']} id="vision-sequence">
                        <div className="corner-brackets" />

                        <OverlayText
                            sectionNumber="03"
                            tagline="WE ARE AUTONOMY"
                            title={<>INTELLIGENT<br />PATHFINDING</>}
                            subtitle="Real-time obstacle avoidance powered by ultrasonic sensors with median filtering. An 8-state navigation machine that handles failures gracefully — prioritizing safety over mission completion."
                            features={['HC-SR04 SONAR', 'A* PATHFINDING', 'STATE MACHINE', 'QMC5883L']}
                            stats={[
                                { value: '40cm', label: 'DANGER ZONE' },
                                { value: '<100ms', label: 'REACTION TIME' },
                                { value: '3x', label: 'RETRY BEFORE FAILSAFE' },
                            ]}
                            align="right"
                        />
                    </ScrollSequence>

                    {/* ─────── INTERSTITIAL: DASHBOARD PREVIEW ──── */}
                    <section className="relative py-20 sm:py-32 bg-[#050505] overflow-hidden">
                        <div className="absolute inset-0 grid-pattern opacity-20" />

                        <div className="relative z-10 max-w-5xl mx-auto px-6 sm:px-12 text-center">
                            <motion.div
                                initial={{ opacity: 0, y: 30 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.7 }}
                                viewport={{ once: true, margin: '-80px' }}
                            >
                                <p className="text-[10px] tracking-[0.5em] uppercase text-[#00f0ff]/30 mb-3" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                                    MISSION CONTROL
                                </p>
                                <h3 className="text-3xl sm:text-4xl md:text-5xl font-black uppercase tracking-tight text-white/90 mb-6" style={{ fontFamily: "'Inter', sans-serif" }}>
                                    COMMAND YOUR<br />
                                    <span className="text-[#ff4d00]">MISSION</span>
                                </h3>
                                <p className="text-sm sm:text-base text-white/35 max-w-2xl mx-auto leading-relaxed mb-10" style={{ fontFamily: "'Inter', sans-serif", fontWeight: 300 }}>
                                    Click waypoints on the interactive map. Watch the rover navigate in real-time. Monitor every sensor, every decision, every state change — all from a cyberpunk-grade mission control dashboard.
                                </p>
                            </motion.div>

                            {/* Feature row */}
                            <motion.div
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.2, duration: 0.6 }}
                                viewport={{ once: true }}
                                className="flex flex-wrap justify-center gap-x-10 gap-y-4"
                            >
                                {[
                                    { val: '4', lbl: 'UI THEMES' },
                                    { val: 'LIVE', lbl: 'CAMERA FEED' },
                                    { val: 'AI', lbl: 'MISSION TEMPLATES' },
                                    { val: 'CSV', lbl: 'DATA EXPORT' },
                                    { val: 'PWA', lbl: 'INSTALLABLE' },
                                ].map((item, i) => (
                                    <div key={i} className="flex flex-col items-center">
                                        <span className="text-lg sm:text-xl font-black text-[#00f0ff]" style={{ fontFamily: "'Inter', sans-serif" }}>
                                            {item.val}
                                        </span>
                                        <span className="text-[8px] sm:text-[9px] text-white/20 tracking-[0.2em] uppercase mt-1" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                                            {item.lbl}
                                        </span>
                                    </div>
                                ))}
                            </motion.div>
                        </div>
                    </section>

                    {/* ─────── SECTION 4: FOOTER — GLOBE + CTA ──── */}
                    <div className="globe-footer">
                        <canvas ref={globeCanvasRef} />

                        {/* Gradient overlay */}
                        <div className="absolute inset-0 pointer-events-none z-[2]" style={{ background: 'radial-gradient(ellipse at center, transparent 20%, #050505 80%)' }} />

                        <div className="relative z-10 text-center px-8 max-w-3xl">
                            {/* Badge */}
                            <div className="flex items-center justify-center gap-3 mb-4">
                                <div className="w-12 h-[1px] bg-[#00f0ff]/20" />
                                <span className="text-[#00f0ff]/30 text-[10px] tracking-[0.4em] uppercase" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                                    SEC_04 // GLOBAL COMMS
                                </span>
                                <div className="w-12 h-[1px] bg-[#00f0ff]/20" />
                            </div>

                            {/* Title */}
                            <motion.h2
                                initial={{ opacity: 0, y: 30 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                                viewport={{ once: true }}
                                className="text-4xl sm:text-5xl md:text-7xl font-black uppercase tracking-tight mb-4"
                                style={{ fontFamily: "'Inter', sans-serif", textShadow: '0 0 60px rgba(0,240,255,0.2)' }}
                            >
                                MISSION<br />READY
                            </motion.h2>

                            <motion.p
                                initial={{ opacity: 0 }}
                                whileInView={{ opacity: 0.4 }}
                                transition={{ delay: 0.2, duration: 0.6 }}
                                viewport={{ once: true }}
                                className="text-white/30 text-sm sm:text-base mb-10 leading-relaxed"
                                style={{ fontFamily: "'Inter', sans-serif", fontWeight: 300 }}
                            >
                                All systems nominal. Sensors calibrated. State machine ready.
                                <br />
                                Enter the dashboard to command your autonomous rover.
                            </motion.p>

                            {/* CTA */}
                            <motion.div
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.4, duration: 0.6 }}
                                viewport={{ once: true }}
                            >
                                <button className="cta-launch" onClick={handleLaunch}>
                                    INITIALIZE MISSION
                                </button>
                            </motion.div>

                            {/* Bottom credit line */}
                            <motion.div
                                initial={{ opacity: 0 }}
                                whileInView={{ opacity: 1 }}
                                transition={{ delay: 0.7 }}
                                viewport={{ once: true }}
                                className="mt-16 flex items-center justify-center gap-3"
                            >
                                <div className="w-6 h-[1px] bg-white/10" />
                                <p className="text-[9px] text-white/10 tracking-[0.3em] uppercase" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                                    TRAXIS v2.0 — AUTONOMOUS ROVER PLATFORM — ESP32 POWERED
                                </p>
                                <div className="w-6 h-[1px] bg-white/10" />
                            </motion.div>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
