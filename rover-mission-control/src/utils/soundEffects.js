// Sound Effects Utility for Mission Control
// Uses Web Audio API for synthesized sounds (no external files needed)

class SoundEffectsManager {
    constructor() {
        this.audioContext = null;
        this.enabled = true;
        this.volume = 0.3;
        this.userInteracted = false;
    }

    // Call this on first user gesture (click/touch/keydown)
    markInteracted() {
        this.userInteracted = true;
        this.init();
    }

    init() {
        if (!this.userInteracted) return false;
        if (!this.audioContext) {
            try {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            } catch {
                return false;
            }
        }
        if (this.audioContext.state === 'suspended') {
            this.audioContext.resume().catch(() => { /* ignore audio resume failure */ });
        }
        return this.audioContext.state === 'running';
    }

    setEnabled(enabled) {
        this.enabled = enabled;
    }

    setVolume(volume) {
        this.volume = Math.max(0, Math.min(1, volume));
    }

    // Core sound generator
    playTone(frequency, duration, type = 'sine', fadeOut = true) {
        if (!this.enabled || !this.userInteracted) return;

        try {
            if (!this.audioContext) this.init();
            if (!this.audioContext) return;
            if (this.audioContext.state === 'suspended') {
                this.audioContext.resume().catch(() => { /* ignore audio resume failure */ });
            }

            const oscillator = this.audioContext.createOscillator();
            const gainNode = this.audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(this.audioContext.destination);

            oscillator.type = type;
            oscillator.frequency.setValueAtTime(frequency, this.audioContext.currentTime);

            gainNode.gain.setValueAtTime(this.volume, this.audioContext.currentTime);

            if (fadeOut) {
                gainNode.gain.exponentialRampToValueAtTime(
                    0.001,
                    this.audioContext.currentTime + duration
                );
            }

            oscillator.start(this.audioContext.currentTime);
            oscillator.stop(this.audioContext.currentTime + duration);
        } catch (e) {
            console.warn('Sound effect failed:', e);
        }
    }

    // Click sound - short, subtle
    click() {
        this.playTone(800, 0.05, 'square');
    }

    // Waypoint added - ascending tone
    waypointAdded() {
        this.playTone(400, 0.1, 'sine');
        setTimeout(() => this.playTone(600, 0.1, 'sine'), 80);
    }

    // Waypoint removed - descending tone
    waypointRemoved() {
        this.playTone(500, 0.08, 'sine');
        setTimeout(() => this.playTone(350, 0.08, 'sine'), 60);
    }

    // Mission start - epic ascending chord
    missionStart() {
        this.playTone(200, 0.3, 'sine');
        setTimeout(() => this.playTone(300, 0.3, 'sine'), 100);
        setTimeout(() => this.playTone(400, 0.3, 'sine'), 200);
        setTimeout(() => this.playTone(600, 0.4, 'triangle'), 300);
    }

    // Mission complete - triumphant fanfare
    missionComplete() {
        const notes = [523, 659, 784, 1047]; // C5, E5, G5, C6
        notes.forEach((freq, i) => {
            setTimeout(() => this.playTone(freq, 0.2, 'sine'), i * 150);
        });
    }

    // Mission abort - warning descend
    missionAbort() {
        this.playTone(600, 0.15, 'sawtooth');
        setTimeout(() => this.playTone(400, 0.15, 'sawtooth'), 100);
        setTimeout(() => this.playTone(250, 0.2, 'sawtooth'), 200);
    }

    // Waypoint reached - success chime
    waypointReached() {
        this.playTone(880, 0.1, 'sine');
        setTimeout(() => this.playTone(1100, 0.15, 'sine'), 100);
    }

    // Warning / Alert
    warning() {
        this.playTone(440, 0.1, 'square');
        setTimeout(() => this.playTone(440, 0.1, 'square'), 200);
    }

    // Error sound
    error() {
        this.playTone(200, 0.2, 'sawtooth');
    }

    // Connection restored
    connectionRestored() {
        this.playTone(300, 0.1, 'sine');
        setTimeout(() => this.playTone(450, 0.1, 'sine'), 100);
        setTimeout(() => this.playTone(600, 0.15, 'sine'), 200);
    }

    // GPS Satellite Lock Acquired (Distinct high-tech radar ping beep)
    gpsLocked() {
        this.playTone(2000, 0.05, 'square');
        setTimeout(() => this.playTone(2400, 0.05, 'triangle'), 80);
        setTimeout(() => this.playTone(3000, 0.1, 'sine'), 160);
    }

    // Hover sound - very subtle
    hover() {
        this.playTone(1200, 0.02, 'sine');
    }

    // Notification pop
    notification() {
        this.playTone(800, 0.05, 'sine');
        setTimeout(() => this.playTone(1000, 0.05, 'sine'), 50);
    }

    // ═══ ELITE V2 — HAPTIC & HEAVY AUDIO FEEDBACK ═══

    // Bass Thump — Low-frequency "heavy click" for primary actions
    // Creates that military "engage" feeling judges love
    bassThump() {
        if (!this.enabled || !this.userInteracted) return;
        try {
            if (!this.audioContext) this.init();
            if (!this.audioContext) return;
            if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => { /* ignore audio resume failure */ });

            // Sub-bass oscillator
            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();
            osc.connect(gain);
            gain.connect(this.audioContext.destination);

            osc.type = 'sine';
            osc.frequency.setValueAtTime(55, this.audioContext.currentTime); // Deep sub-bass
            osc.frequency.exponentialRampToValueAtTime(30, this.audioContext.currentTime + 0.15);

            gain.gain.setValueAtTime(this.volume * 1.5, this.audioContext.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + 0.25);

            osc.start(this.audioContext.currentTime);
            osc.stop(this.audioContext.currentTime + 0.25);

            // Layered click transient
            const click = this.audioContext.createOscillator();
            const clickGain = this.audioContext.createGain();
            click.connect(clickGain);
            clickGain.connect(this.audioContext.destination);

            click.type = 'square';
            click.frequency.setValueAtTime(150, this.audioContext.currentTime);
            clickGain.gain.setValueAtTime(this.volume * 0.4, this.audioContext.currentTime);
            clickGain.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + 0.05);

            click.start(this.audioContext.currentTime);
            click.stop(this.audioContext.currentTime + 0.05);
        } catch (e) {
            console.warn('Bass thump failed:', e);
        }

        // Haptic vibration for mobile/tablet
        this.hapticFeedback('heavy');
    }

    // Danger alarm — aggressive pulsing alarm for obstacle proximity
    dangerAlarm() {
        if (!this.enabled || !this.userInteracted) return;
        try {
            if (!this.audioContext) this.init();
            if (!this.audioContext) return;
            if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => { /* ignore audio resume failure */ });

            for (let i = 0; i < 3; i++) {
                const osc = this.audioContext.createOscillator();
                const gain = this.audioContext.createGain();
                osc.connect(gain);
                gain.connect(this.audioContext.destination);

                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(880, this.audioContext.currentTime + i * 0.15);
                osc.frequency.exponentialRampToValueAtTime(440, this.audioContext.currentTime + i * 0.15 + 0.1);

                gain.gain.setValueAtTime(this.volume * 0.6, this.audioContext.currentTime + i * 0.15);
                gain.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + i * 0.15 + 0.12);

                osc.start(this.audioContext.currentTime + i * 0.15);
                osc.stop(this.audioContext.currentTime + i * 0.15 + 0.12);
            }
        } catch (e) {
            console.warn('Danger alarm failed:', e);
        }

        this.hapticFeedback('heavy');
    }

    // Power-up sweep — ascending frequency for boot/connect
    powerUpSweep() {
        if (!this.enabled || !this.userInteracted) return;
        try {
            if (!this.audioContext) this.init();
            if (!this.audioContext) return;
            if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => { /* ignore audio resume failure */ });

            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();
            osc.connect(gain);
            gain.connect(this.audioContext.destination);

            osc.type = 'sine';
            osc.frequency.setValueAtTime(100, this.audioContext.currentTime);
            osc.frequency.exponentialRampToValueAtTime(2000, this.audioContext.currentTime + 0.8);

            gain.gain.setValueAtTime(this.volume * 0.3, this.audioContext.currentTime);
            gain.gain.setValueAtTime(this.volume * 0.5, this.audioContext.currentTime + 0.4);
            gain.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + 1.0);

            osc.start(this.audioContext.currentTime);
            osc.stop(this.audioContext.currentTime + 1.0);
        } catch (e) {
            console.warn('Power sweep failed:', e);
        }
    }

    // Ignition Drop — Huge cinematic bass drop
    ignitionDrop() {
        if (!this.enabled || !this.userInteracted) return;
        try {
            if (!this.audioContext) this.init();
            if (!this.audioContext) return;
            if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => { });

            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();
            osc.connect(gain);
            gain.connect(this.audioContext.destination);

            osc.type = 'sine';
            osc.frequency.setValueAtTime(150, this.audioContext.currentTime);
            osc.frequency.exponentialRampToValueAtTime(20, this.audioContext.currentTime + 1.5);

            gain.gain.setValueAtTime(this.volume * 2.0, this.audioContext.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + 1.5);

            osc.start(this.audioContext.currentTime);
            osc.stop(this.audioContext.currentTime + 1.5);

            this.hapticFeedback('heavy');
        } catch (e) { }
    }

    // Shatter Transition — Loud impact
    shatterImpact() {
        if (!this.enabled || !this.userInteracted) return;
        try {
            if (!this.audioContext) this.init();
            if (!this.audioContext) return;
            if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => { });

            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();
            osc.connect(gain);
            gain.connect(this.audioContext.destination);

            osc.type = 'square';
            osc.frequency.setValueAtTime(80, this.audioContext.currentTime);
            osc.frequency.exponentialRampToValueAtTime(10, this.audioContext.currentTime + 0.3);

            gain.gain.setValueAtTime(this.volume * 2.0, this.audioContext.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + 0.3);

            osc.start(this.audioContext.currentTime);
            osc.stop(this.audioContext.currentTime + 0.3);

            this.hapticFeedback('heavy');
        } catch (e) { }
    }

    // Haptic feedback wrapper (Vibration API)
    hapticFeedback(type = 'light') {
        if (!navigator.vibrate || !this.userInteracted) return;
        try {
            switch (type) {
                case 'light':
                    navigator.vibrate(10);
                    break;
                case 'medium':
                    navigator.vibrate(25);
                    break;
                case 'heavy':
                    navigator.vibrate([30, 20, 50]);
                    break;
                case 'error':
                    navigator.vibrate([100, 50, 100, 50, 100]);
                    break;
                default:
                    navigator.vibrate(15);
            }
        } catch {
            // Haptics not supported on all devices, fail silently
        }
    }
}

// Singleton instance
const soundEffects = new SoundEffectsManager();

export default soundEffects;
