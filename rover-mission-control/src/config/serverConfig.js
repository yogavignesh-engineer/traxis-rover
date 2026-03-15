// Safe Capacitor import — won't crash on web builds
let isNativePlatform = false;
try {
    const { Capacitor } = await import('@capacitor/core');
    isNativePlatform = Capacitor.isNativePlatform();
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
