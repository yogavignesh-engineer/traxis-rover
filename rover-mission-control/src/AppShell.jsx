// ═══════════════════════════════════════════════════════════════════════════════
// AppShell.jsx — Phase 2: Heavy imports loaded AFTER cinematic intro
// ═══════════════════════════════════════════════════════════════════════════════

import { useState, useEffect, useRef, lazy, Suspense, createContext, useContext } from 'react';
import { NotificationProvider } from './components/NotificationSystem';
import { ThemeProvider }        from './utils/ThemeContext';
import soundEffects             from './utils/soundEffects';

// ── ELITE BOOT TERMINAL IMPORT ──
import SystemTerminalElite from './components/boot/SystemTerminalElite';

// ── PWA install context ───────────────────────────────────────────────────
const PWAInstallContext = createContext({ canInstall: false, promptInstall: () => {} });
export const usePWAInstall = () => useContext(PWAInstallContext);

// ── Phase 2 lazy chunk ───────────────────────────────────────────────────
const MissionControl = lazy(() => import('./components/mission/MissionControl'));

function withTimeout(promise, ms, label) {
    return Promise.race([
        promise,
        new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
        )
    ]);
}

export default function AppShell() {
    const installPromptRef  = useRef(null);
    const [canInstall, setCanInstall] = useState(false);
    
    // ── BOOT SEQUENCE STATE ──
    const [isBooting, setIsBooting] = useState(true);

    // ── Intro transition sound & Boot Timer ──────────────────────────────
    useEffect(() => {
        try {
            soundEffects.missionStart();
        } catch (err) {
            console.warn('[TRAXIS] soundEffects.missionStart() blocked (autoplay policy):', err.message);
        }

        // The Elite Terminal takes ~4.5 seconds to finish its logs.
        // We hold the screen for 5.5 seconds, then fade out.
        const bootTimer = setTimeout(() => {
            setIsBooting(false);
        }, 5500);

        return () => clearTimeout(bootTimer);
    }, []);

    // ── PWA install prompt capture ────────────────────────────────────────
    useEffect(() => {
        const handler = (e) => {
            e.preventDefault();
            installPromptRef.current = e;
            setCanInstall(true);
        };
        window.addEventListener('beforeinstallprompt', handler);
        return () => window.removeEventListener('beforeinstallprompt', handler);
    }, []);

    const promptInstall = async () => {
        if (!installPromptRef.current) return;
        installPromptRef.current.prompt();
        const { outcome } = await installPromptRef.current.userChoice;
        if (outcome === 'accepted') {
            installPromptRef.current = null;
            setCanInstall(false);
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

        initNodeJS();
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
                    <Suspense fallback={<div className="h-[100dvh] w-screen bg-[#050510] tactical-grid" />}>
                        <div className="h-[100dvh] w-screen overflow-hidden bg-[#050510] tactical-grid relative">
                            
                            {/* ── THE CINEMATIC BOOT OVERLAY ── */}
                            <div 
                                className={`absolute inset-0 z-50 flex items-center justify-center bg-[#030712] transition-opacity duration-1000 ease-in-out ${
                                    isBooting ? 'opacity-100' : 'opacity-0 pointer-events-none'
                                }`}
                            >
                                <SystemTerminalElite />
                            </div>

                            {/* ── THE MAIN DASHBOARD ── */}
                            <MissionControl />
                            
                        </div>
                    </Suspense>
                </NotificationProvider>
            </ThemeProvider>
        </PWAInstallContext.Provider>
    );
}
