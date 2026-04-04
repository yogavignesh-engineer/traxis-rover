// ═══════════════════════════════════════════════════════════════════════════════
// AppShell.jsx — 4-Phase Cinematic Overhaul: Boot Implosion + HUD Layers
// ═══════════════════════════════════════════════════════════════════════════════

import { useState, useEffect, useRef, useCallback, lazy, Suspense, createContext, useContext } from 'react';
import { NotificationProvider } from './components/NotificationSystem';
import { ThemeProvider }        from './utils/ThemeContext';
import soundEffects             from './utils/soundEffects';
import { motion, AnimatePresence } from 'framer-motion';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

// ── ELITE BOOT & UI IMPORTS ──
import BootSequence from './components/boot/BootSequence';
import SpatialHUD   from './components/ui/SpatialHUD';

// ── PWA install context ───────────────────────────────────────────────────
const PWAInstallContext = createContext({ canInstall: false, promptInstall: () => {} });
export const usePWAInstall = () => useContext(PWAInstallContext);

// ── Phase 2 lazy chunk ───────────────────────────────────────────────────
const MissionControl = lazy(() => import('./components/mission/MissionControl'));
const MagneticCursor = lazy(() => import('./components/ui/MagneticCursor'));

function withTimeout(promise, ms, label) {
    return Promise.race([
        promise,
        new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
        )
    ]);
}

// ── GSAP power4.inOut cubic-bezier equivalent ──
const POWER4_IN_OUT = [0.76, 0, 0.24, 1];

export default function AppShell() {
    const installPromptRef  = useRef(null);
    const [canInstall, setCanInstall] = useState(false);
    const dashboardRef = useRef(null);
    
    // ── BOOT SEQUENCE STATE ──
    const [isBooting, setIsBooting] = useState(true);

    // ── Intro transition sound & Boot Timer fallback ──────────────────────
    const bootCompleted = useRef(false);

    const handleBootComplete = useCallback(() => {
        if (bootCompleted.current) return; // FIX-BOOT-01: guard against double-fire
        bootCompleted.current = true;
        console.log('[TRAXIS] System boot complete. Entering Mission Control...');
        try { 
            soundEffects.ignitionDrop(); 
        } catch (e) {}
        setIsBooting(false);
    }, []);

    // ── GSAP Cascade Entrance ──
    useGSAP(() => {
        if (!isBooting && dashboardRef.current) {
            const panels = dashboardRef.current.querySelectorAll('.elite-hud-panel');
            if (panels.length > 0) {
                gsap.fromTo(panels,
                    {
                        y: 60,
                        opacity: 0,
                        scale: 0.95,
                        filter: 'blur(8px)',
                    },
                    {
                        y: 0,
                        opacity: 1,
                        scale: 1,
                        filter: 'blur(0px)',
                        duration: 1.0,
                        stagger: 0.08,
                        ease: 'expo.out',
                        clearProps: 'filter',
                    }
                );
                // Border flash on lock-in
                gsap.to(panels, {
                    boxShadow: '0 0 25px rgba(0,255,65,0.3)',
                    duration: 0.3,
                    yoyo: true,
                    repeat: 1,
                    delay: 1.2,
                    stagger: 0.08,
                });
            }
        }
    }, [isBooting]);

    useEffect(() => {
        try {
            soundEffects.missionStart();
        } catch (err) {
            console.warn('[TRAXIS] soundEffects.missionStart() blocked:', err.message);
        }

        // Safety fallback timer — if animation fails, transition anyway after 6s
        const fallback = setTimeout(handleBootComplete, 6000);
        return () => clearTimeout(fallback);
    }, [handleBootComplete]);


    // ── PWA install prompt capture — Capacitor-aware ─────────────────────
    useEffect(() => {
        const isCapacitor = typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.();

        if (isCapacitor) {
            // Capacitor handles PWA install natively — check if install is available
            const checkInstall = async () => {
                try {
                    const { App } = await import('@capacitor/core');
                    if (App?.show?.isAvailable) {
                        const result = await App.show.isAvailable();
                        if (result.available) setCanInstall(true);
                    }
                } catch { /* Capacitor install not available */ }
            };
            checkInstall();
            return;
        }

        // Web PWA flow
        const handler = (e) => {
            e.preventDefault();
            installPromptRef.current = e;
            setCanInstall(true);
        };
        window.addEventListener('beforeinstallprompt', handler);
        return () => window.removeEventListener('beforeinstallprompt', handler);
    }, []);

    const promptInstall = async () => {
        if (installPromptRef.current) {
            installPromptRef.current.prompt();
            const { outcome } = await installPromptRef.current.userChoice;
            if (outcome === 'accepted') {
                installPromptRef.current = null;
                setCanInstall(false);
            }
        }
    };

    // ── Capacitor NodeJS embedded backend (Android APK only) ─────────────
    useEffect(() => {
        const initNodeJS = async () => {
            try {
                const { Capacitor } = await import('@capacitor/core');
                if (!Capacitor.isNativePlatform()) return;

                const { NodeJS } = await import('capacitor-nodejs');
                if (!NodeJS) { console.warn('[TRAXIS] capacitor-nodejs not installed'); return; }

                console.log('🚀 Booting embedded Node.js backend...');

                await withTimeout(
                    NodeJS.start({ script: 'server_elite.js', args: [] }),
                    5000,
                    'NodeJS.start'
                );

                NodeJS.addListener('ready', () => console.log('✅ Embedded Node.js is READY'));
                NodeJS.addListener('error', (err) => console.error('❌ Embedded Node.js error:', err));

            } catch (err) {
                if (!err.message?.includes('Cannot find module')) {
                    console.warn('[TRAXIS] Capacitor NodeJS init failed:', err.message);
                }
            }
        };

        const timer = setTimeout(initNodeJS, 1000);
        return () => clearTimeout(timer);
    }, []);

    // ── Sound system — init on first user interaction ────────────────────
    useEffect(() => {
        const initSound = () => {
            try {
                soundEffects.markInteracted();
            } catch (err) {
                console.warn('[TRAXIS] soundEffects.markInteracted() failed:', err.message);
            }
            document.removeEventListener('click',      initSound);
            document.removeEventListener('touchstart', initSound);
            document.removeEventListener('keydown',    initSound);
        };

        document.addEventListener('click',      initSound, { passive: true });
        document.addEventListener('touchstart', initSound, { passive: true });
        document.addEventListener('keydown',    initSound);

        return () => {
            document.removeEventListener('click',      initSound);
            document.removeEventListener('touchstart', initSound);
            document.removeEventListener('keydown',    initSound);
        };
    }, []);

    return (
        <PWAInstallContext.Provider value={{ canInstall, promptInstall }}>
            <ThemeProvider>
                <NotificationProvider>
                    <div className="h-[100dvh] w-screen overflow-hidden relative">
                        <AnimatePresence mode="wait">
                            {isBooting ? (
                                /* ═══ PHASE 1: THE BLACK IMPLOSION ═══
                                 * The entire boot container implodes to scale(0) with
                                 * a 45° rotation, creating a "singularity collapse" effect.
                                 * Uses GSAP power4.inOut equivalent cubic-bezier.
                                 */
                                <motion.div
                                    key="bootSequence"
                                    initial={{ opacity: 1, scale: 1 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{
                                        scale: 0,
                                        rotate: 45,
                                        opacity: 0,
                                        borderRadius: '50%',
                                        filter: 'brightness(3) blur(20px)'
                                    }}
                                    transition={{
                                        duration: 0.9,
                                        ease: POWER4_IN_OUT
                                    }}
                                    className="absolute inset-0 z-[100] flex flex-col items-center justify-center pointer-events-auto"
                                    style={{ backgroundColor: '#030305' }}
                                >
                                    <BootSequence onComplete={handleBootComplete} />
                                </motion.div>
                            ) : (
                                /* ═══ DASHBOARD REVEAL ═══
                                 * After implosion, dashboard scales from slightly larger
                                 * (as if the camera zoomed through the singularity) with
                                 * a premium exponential ease.
                                 */
                                <motion.div
                                    key="mainDashboard"
                                    ref={dashboardRef}
                                    initial={{ opacity: 0, scale: 1.1 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
                                    className="w-full h-full relative"
                                >
                                    <SpatialHUD>
                                        {/* ── GLOBAL HUD OVERLAYS ── */}
                                        <div className="hud-scanlines" />
                                        <div className="hud-vignette" />
                                        
                                        <Suspense fallback={
                                            <div className="h-screen w-screen bg-[#050510] tactical-grid flex items-center justify-center text-cyan-900 text-[10px] tracking-widest">
                                                INITIALIZING MISSION CONTROL...
                                            </div>
                                        }>
                                            <MissionControl />
                                            <MagneticCursor />
                                        </Suspense>
                                    </SpatialHUD>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </NotificationProvider>
            </ThemeProvider>
        </PWAInstallContext.Provider>
    );
}
