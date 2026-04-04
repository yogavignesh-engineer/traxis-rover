/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔔 TRAXIS NOTIFICATIONS MODULE v2.0
 * ═══════════════════════════════════════════════════════════════════════════
 * Push alert system for Telegram + Discord + in-app Socket.IO toasts.
 * This module was previously missing, causing MODULE_NOT_FOUND at boot.
 *
 * Features:
 *  - Telegram Bot API integration (opt-in via env vars)
 *  - Discord Webhook integration (opt-in via env vars)
 *  - In-app real-time toasts via Socket.IO subscription
 *  - Circular notification history (last 100 events, survives memory)
 *  - Deduplication guard — prevents API spam on rapid repeat events
 *  - All network calls time-out after 6 seconds (no event loop hang)
 * ═══════════════════════════════════════════════════════════════════════════
 */

const axios = require('axios');

// ── Config — all keys loaded from env (never hardcoded) ──────────────────
const config = {
    telegram: {
        botToken: process.env.TELEGRAM_BOT_TOKEN || '',
        chatId:   process.env.TELEGRAM_CHAT_ID   || '',
        enabled:  false    // set true only after configureTelegram()
    },
    discord: {
        webhookUrl: process.env.DISCORD_WEBHOOK_URL || '',
        enabled:    false  // set true only after configureDiscord()
    }
};

// Auto-enable from env on startup
if (config.telegram.botToken && config.telegram.chatId) {
    config.telegram.enabled = true;
    console.log('🔔 Telegram notifications: ENABLED');
}
if (config.discord.webhookUrl) {
    config.discord.enabled = true;
    console.log('🔔 Discord notifications: ENABLED');
}

// ── Notification history ring buffer ─────────────────────────────────────
const MAX_HISTORY = 100;
const history = [];

function addToHistory(type, message, level = 'info', extra = {}) {
    const entry = {
        id:        `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type,
        message,
        level,     // 'info' | 'warning' | 'critical' | 'success'
        timestamp: new Date().toISOString(),
        ...extra
    };
    history.unshift(entry);
    if (history.length > MAX_HISTORY) history.pop();
    return entry;
}

// ── Subscribed Socket.IO sockets for in-app toasts ────────────────────────
const subscribedSockets = new Set();

function subscribe(socket) {
    subscribedSockets.add(socket);
    socket.on('disconnect', () => subscribedSockets.delete(socket));
}

function broadcastToast(entry) {
    for (const socket of subscribedSockets) {
        try {
            socket.emit('notification', entry);
        } catch (_) {
            // Stale socket — will be removed on disconnect event
        }
    }
}

// ── Deduplication guard ───────────────────────────────────────────────────
// Map<eventKey, lastSentTimestamp>
const dedupeMap = new Map();

function isDuplicate(key, cooldownMs = 30_000) {
    const last = dedupeMap.get(key);
    if (last && Date.now() - last < cooldownMs) return true;
    dedupeMap.set(key, Date.now());
    return false;
}

// ── Axios helper with timeout ─────────────────────────────────────────────
async function post(url, data) {
    return axios.post(url, data, { timeout: 6000 });
}

// ── Telegram sender ───────────────────────────────────────────────────────
async function sendTelegram(message) {
    if (!config.telegram.enabled) return null;
    const url = `https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`;
    const res = await post(url, {
        chat_id:    config.telegram.chatId,
        text:       message,
        parse_mode: 'Markdown'
    });
    return res.data;
}

// ── Discord sender ────────────────────────────────────────────────────────
async function sendDiscord(title, description, color = 0x378ADD) {
    if (!config.discord.enabled) return null;
    const res = await post(config.discord.webhookUrl, {
        embeds: [{
            title,
            description,
            color,
            timestamp: new Date().toISOString(),
            footer: { text: 'TRAXIS Mission Control' }
        }]
    });
    return res.data;
}

// ─────────────────────────────────────────────────────────────────────────
// PUBLIC API — all methods return Promises and never throw
// (callers use .catch() for non-critical alerts)
// ─────────────────────────────────────────────────────────────────────────

/** Battery warning — low (≤20%) or critical (≤10%) */
async function batteryWarning(percent, isCritical = false) {
    const key    = isCritical ? 'batt_critical' : 'batt_low';
    const cooldown = isCritical ? 60_000 : 300_000;

    const level   = isCritical ? 'critical' : 'warning';
    const emoji   = isCritical ? '🔴' : '🟡';
    const title   = isCritical ? '⚡ CRITICAL BATTERY' : '🔋 Low Battery';
    const message = `${emoji} TRAXIS battery at *${percent.toFixed(1)}%*${isCritical ? ' — Auto-RTH initiated!' : '.'}`;

    const entry = addToHistory('battery', message, level, { percent, isCritical });
    broadcastToast(entry);

    if (isDuplicate(key, cooldown)) return;

    const results = await Promise.allSettled([
        sendTelegram(message),
        sendDiscord(title, `Battery level: **${percent.toFixed(1)}%**`, isCritical ? 0xE24B4A : 0xBA7517)
    ]);

    return results;
}

/** Geofence breach alert */
async function geofenceViolation(position, geofenceName = 'Geofence') {
    const key = `geofence_${geofenceName}`;

    const message = `⚠️ *GEOFENCE BREACH* — TRAXIS exited "${geofenceName}" at ${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`;
    const entry = addToHistory('geofence', message, 'critical', { position, geofenceName });
    broadcastToast(entry);

    if (isDuplicate(key, 30_000)) return;

    return Promise.allSettled([
        sendTelegram(message),
        sendDiscord('🔲 Geofence Breach', `**Zone:** ${geofenceName}\n**Position:** ${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`, 0xE24B4A)
    ]);
}

/** Emergency stop alert */
async function emergencyStop(reason = 'Manual', position = {}) {
    const message = `🚨 *EMERGENCY STOP* — Reason: ${reason}` +
        (position.lat ? `\nPosition: ${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}` : '');

    const entry = addToHistory('emergency_stop', message, 'critical', { reason, position });
    broadcastToast(entry);

    // E-stop is always sent (no dedup — every one matters)
    return Promise.allSettled([
        sendTelegram(message),
        sendDiscord('🚨 Emergency Stop Activated', `**Reason:** ${reason}`, 0xE24B4A)
    ]);
}

/** Waypoint reached notification */
async function waypointReached(index, total, position = {}) {
    const key = `wp_${index}_${total}`;
    const message = `✅ *Waypoint ${index + 1}/${total} reached*` +
        (position.lat ? ` at ${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}` : '');

    const entry = addToHistory('waypoint', message, 'success', { index, total, position });
    broadcastToast(entry);

    if (isDuplicate(key, 5_000)) return;   // 5s dedup prevents spam from rapid fire

    // Only push external notification on final waypoint to avoid spam
    if (index + 1 >= total) {
        return Promise.allSettled([
            sendTelegram(`🎯 *Mission Complete!* All ${total} waypoints reached.`),
            sendDiscord('🎯 Mission Complete', `All **${total}** waypoints reached successfully.`, 0x1D9E75)
        ]);
    }
}

/** Mission started */
async function missionStarted(waypointCount, missionId = '') {
    const message = `🚀 *Mission started* — ${waypointCount} waypoints${missionId ? ` (ID: ${missionId.slice(-8)})` : ''}`;
    const entry = addToHistory('mission_start', message, 'info', { waypointCount, missionId });
    broadcastToast(entry);

    if (isDuplicate(`mission_start_${missionId}`, 5_000)) return;

    return Promise.allSettled([
        sendTelegram(message),
        sendDiscord('🚀 Mission Started', `**Waypoints:** ${waypointCount}`, 0x378ADD)
    ]);
}

/** Auto-RTH triggered */
async function autoRTH(reason = 'Unknown') {
    const message = `🏠 *Auto-RTH triggered* — ${reason}`;
    const entry = addToHistory('auto_rth', message, 'warning', { reason });
    broadcastToast(entry);

    if (isDuplicate(`rth_${reason}`, 60_000)) return;

    return Promise.allSettled([
        sendTelegram(message),
        sendDiscord('🏠 Auto-RTH Triggered', `**Reason:** ${reason}`, 0xBA7517)
    ]);
}

/** Weather alert — unsafe conditions */
async function weatherAlert(weatherData, recommendation = '') {
    const message = `🌩️ *Weather Alert* — Mission not recommended.\n` +
        `Conditions: ${weatherData?.description || 'Unknown'}\n` +
        (recommendation ? `Recommendation: ${recommendation}` : '');

    const entry = addToHistory('weather', message, 'warning', { weatherData });
    broadcastToast(entry);

    if (isDuplicate('weather_alert', 600_000)) return;  // Max once per 10 min

    return Promise.allSettled([
        sendTelegram(message),
        sendDiscord('🌩️ Weather Alert', recommendation || 'Conditions unsafe for mission.', 0xBA7517)
    ]);
}

/** GPS lock lost */
async function gpsLost() {
    const entry = addToHistory('gps', '🛰️ GPS lock lost — rover using dead reckoning.', 'warning', {});
    broadcastToast(entry);
}

/** GPS lock acquired */
async function gpsAcquired(satellites, hdop) {
    const entry = addToHistory('gps', `🛰️ GPS lock acquired — ${satellites} sats, HDOP ${hdop?.toFixed(1)}`, 'success', { satellites, hdop });
    broadcastToast(entry);
}

// ─────────────────────────────────────────────────────────────────────────
// CONFIGURATION (called at runtime from configure-notifications socket event)
// ─────────────────────────────────────────────────────────────────────────
function configureTelegram(botToken, chatId) {
    if (!botToken || !chatId) return;
    config.telegram.botToken = botToken;
    config.telegram.chatId   = chatId;
    config.telegram.enabled  = true;
    console.log('🔔 Telegram configured via socket event');
}

function configureDiscord(webhookUrl) {
    if (!webhookUrl) return;
    config.discord.webhookUrl = webhookUrl;
    config.discord.enabled    = true;
    console.log('🔔 Discord configured via socket event');
}

// ─────────────────────────────────────────────────────────────────────────
// TEST — fires a test message to all configured channels
// ─────────────────────────────────────────────────────────────────────────
async function testNotifications() {
    const results = { telegram: null, discord: null, inApp: true };

    const testEntry = addToHistory('test', '🔔 Test notification sent', 'info', {});
    broadcastToast(testEntry);

    if (config.telegram.enabled) {
        try {
            await sendTelegram('🔔 *TRAXIS Notification Test* — System operational.');
            results.telegram = 'sent';
        } catch (err) {
            results.telegram = `error: ${err.message}`;
        }
    } else {
        results.telegram = 'disabled — set TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID';
    }

    if (config.discord.enabled) {
        try {
            await sendDiscord('🔔 Notification Test', 'TRAXIS Mission Control is operational.', 0x1D9E75);
            results.discord = 'sent';
        } catch (err) {
            results.discord = `error: ${err.message}`;
        }
    } else {
        results.discord = 'disabled — set DISCORD_WEBHOOK_URL';
    }

    return results;
}

// ─────────────────────────────────────────────────────────────────────────
// HISTORY ACCESSOR
// ─────────────────────────────────────────────────────────────────────────
function getHistory(limit = 50) {
    return history.slice(0, Math.min(limit, MAX_HISTORY));
}

module.exports = {
    // Socket subscription
    subscribe,

    // Alert senders
    batteryWarning,
    geofenceViolation,
    emergencyStop,
    waypointReached,
    missionStarted,
    autoRTH,
    weatherAlert,
    gpsLost,
    gpsAcquired,

    // Config
    configureTelegram,
    configureDiscord,
    testNotifications,

    // History
    getHistory,

    // Config state (read by server for status reporting)
    get telegram() { return config.telegram; },
    get discord()  { return config.discord;  }
};
