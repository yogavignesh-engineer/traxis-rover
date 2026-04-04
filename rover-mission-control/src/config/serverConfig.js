// Synchronous Capacitor detection — Capacitor injects itself into globalThis
// before any user code runs. Avoids top-level await that blocks module evaluation.
let isNativePlatform = false;
try {
    const cap = globalThis?.Capacitor;
    if (cap && typeof cap.isNativePlatform === 'function') {
        isNativePlatform = cap.isNativePlatform();
    }
} catch (e) {
    // Web build — Capacitor not available
}

/**
 * 🌐 Configured for Capacitor Mobile Backend or Network
 */

const getServerUrl = () => {
    // 📱 Capacitor Mobile Build - Target the locally embedded Node.js backend
    if (isNativePlatform) {
        console.log('📱 Connecting to Embedded Node.js Backend at localhost:3001');
        return 'http://localhost:3001';
    }

    // 💻 Local dev on laptop
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        return 'http://localhost:3001';
    }

    // 🌐 Ngrok or external URL handling (routes through Vite proxy)
    if (window.location.hostname.includes('ngrok') || window.location.hostname.includes('trycloudflare')) {
        return ''; // Emptystring tells socket.io to connect to the same origin (handled by Vite proxy)
    }

    // 🌐 Network access (fallback via local IP)
    return `http://${window.location.hostname}:3001`;
};

export const SERVER_URL = getServerUrl();

/**
 * 📷  ESP32-CAM MJPEG stream URL.
 * Change this to match your camera's AP IP or local network IP.
 * Default: 192.168.4.1 (ESP32-CAM in Access Point mode)
 */
export const CAM_STREAM_URL =
    (typeof process !== 'undefined' && process.env?.VITE_CAM_STREAM_URL)
        ? process.env.VITE_CAM_STREAM_URL
        : 'http://192.168.4.1/stream';

