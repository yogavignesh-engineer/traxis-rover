/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 📱 NOTIFICATION SERVICE
 * ═══════════════════════════════════════════════════════════════════════════
 * Multi-channel notification system for mission alerts
 * 
 * Channels:
 * - Telegram Bot
 * - Discord Webhook
 * - Email (optional)
 * - Push Notifications
 * ═══════════════════════════════════════════════════════════════════════════
 */

// Load configuration
let config;
try {
    config = require('./config');
} catch (e) {
    config = { telegram: {}, discord: {} };
}

class NotificationService {
    constructor() {
        // Telegram configuration - Load from config.js first, then env vars
        this.telegram = {
            enabled: false,
            botToken: config.telegram?.botToken || process.env.TELEGRAM_BOT_TOKEN || null,
            chatId: config.telegram?.chatId || process.env.TELEGRAM_CHAT_ID || null
        };

        // Discord configuration
        this.discord = {
            enabled: config.discord?.enabled || false,
            webhookUrl: config.discord?.webhookUrl || process.env.DISCORD_WEBHOOK_URL || null
        };

        // Notification queue (for batching)
        this.queue = [];
        this.batchInterval = 5000; // 5 seconds
        this.batchTimer = null;

        // Notification history
        this.history = [];
        this.maxHistory = 100;

        // Event subscribers (for websocket push)
        this.subscribers = new Set();

        // Initialize if tokens provided
        this.init();
    }

    /**
     * Initialize notification channels
     */
    init() {
        if (this.telegram.botToken && this.telegram.chatId) {
            this.telegram.enabled = true;
            console.log('📱 Telegram notifications enabled');
        }

        if (this.discord.webhookUrl) {
            this.discord.enabled = true;
            console.log('🎮 Discord notifications enabled');
        }

        if (!this.telegram.enabled && !this.discord.enabled) {
            console.log('📢 Notifications: Configure TELEGRAM_BOT_TOKEN/CHAT_ID or DISCORD_WEBHOOK_URL to enable');
        }
    }

    /**
     * Subscribe a socket to receive push notifications
     */
    subscribe(socket) {
        this.subscribers.add(socket);
        socket.on('disconnect', () => this.subscribers.delete(socket));
    }

    // ═══════════════════════════════════════════════════════════════════════
    // NOTIFICATION METHODS
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Send notification to all configured channels
     */
    async notify(message, options = {}) {
        const notification = {
            id: Date.now().toString(36) + Math.random().toString(36).substr(2),
            message,
            type: options.type || 'INFO',
            priority: options.priority || 'normal',
            data: options.data || {},
            timestamp: new Date().toISOString(),
            channels: []
        };

        // Add emoji based on type
        const emoji = this.getEmoji(notification.type);
        const formattedMessage = `${emoji} ${message}`;

        // Send to all enabled channels
        const promises = [];

        // Telegram
        if (this.telegram.enabled) {
            promises.push(
                this.sendTelegram(formattedMessage, options)
                    .then(() => notification.channels.push('telegram'))
                    .catch(err => console.error('Telegram error:', err.message))
            );
        }

        // Discord
        if (this.discord.enabled) {
            promises.push(
                this.sendDiscord(formattedMessage, options)
                    .then(() => notification.channels.push('discord'))
                    .catch(err => console.error('Discord error:', err.message))
            );
        }

        // WebSocket push to subscribers
        this.pushToSubscribers(notification);

        await Promise.allSettled(promises);

        // Save to history
        this.addToHistory(notification);

        return notification;
    }

    /**
     * Push notification to WebSocket subscribers
     */
    pushToSubscribers(notification) {
        this.subscribers.forEach(socket => {
            socket.emit('notification', notification);
        });
    }

    /**
     * Get emoji for notification type
     */
    getEmoji(type) {
        const emojis = {
            'INFO': 'ℹ️',
            'SUCCESS': '✅',
            'WARNING': '⚠️',
            'CRITICAL': '🚨',
            'MISSION_START': '🚀',
            'MISSION_COMPLETE': '🏁',
            'WAYPOINT': '📍',
            'BATTERY': '🔋',
            'EMERGENCY': '🆘',
            'CONNECTION': '📡',
            'WEATHER': '🌤️',
            'GEOFENCE': '🔲'
        };
        return emojis[type] || '📢';
    }

    // ═══════════════════════════════════════════════════════════════════════
    // TELEGRAM
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Send Telegram message
     */
    async sendTelegram(message, options = {}) {
        if (!this.telegram.enabled) return;

        const url = `https://api.telegram.org/bot${this.telegram.botToken}/sendMessage`;
        
        const body = {
            chat_id: this.telegram.chatId,
            text: message,
            parse_mode: 'HTML',
            disable_notification: options.silent || false
        };

        // Add inline keyboard if actions provided
        if (options.actions && options.actions.length > 0) {
            body.reply_markup = {
                inline_keyboard: [
                    options.actions.map(action => ({
                        text: action.label,
                        callback_data: action.action
                    }))
                ]
            };
        }

        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            throw new Error(`Telegram API error: ${response.status}`);
        }

        return response.json();
    }

    /**
     * Send Telegram photo
     */
    async sendTelegramPhoto(photoUrl, caption = '') {
        if (!this.telegram.enabled) return;

        const url = `https://api.telegram.org/bot${this.telegram.botToken}/sendPhoto`;
        
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: this.telegram.chatId,
                photo: photoUrl,
                caption
            })
        });

        return response.json();
    }

    /**
     * Send Telegram location
     */
    async sendTelegramLocation(lat, lng, title = 'Rover Location') {
        if (!this.telegram.enabled) return;

        const url = `https://api.telegram.org/bot${this.telegram.botToken}/sendVenue`;
        
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: this.telegram.chatId,
                latitude: lat,
                longitude: lng,
                title: title,
                address: `${lat.toFixed(6)}, ${lng.toFixed(6)}`
            })
        });

        return response.json();
    }

    // ═══════════════════════════════════════════════════════════════════════
    // DISCORD
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Send Discord message via webhook
     */
    async sendDiscord(message, options = {}) {
        if (!this.discord.enabled) return;

        const embed = {
            title: options.title || 'Rover Alert',
            description: message,
            color: this.getDiscordColor(options.type),
            timestamp: new Date().toISOString(),
            footer: {
                text: 'TRAXIS'
            }
        };

        // Add fields if data provided
        if (options.data && Object.keys(options.data).length > 0) {
            embed.fields = Object.entries(options.data).map(([key, value]) => ({
                name: key,
                value: String(value),
                inline: true
            }));
        }

        const response = await fetch(this.discord.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: 'Rover Bot',
                embeds: [embed]
            })
        });

        if (!response.ok) {
            throw new Error(`Discord webhook error: ${response.status}`);
        }

        return true;
    }

    /**
     * Get Discord embed color
     */
    getDiscordColor(type) {
        const colors = {
            'INFO': 0x3498db,      // Blue
            'SUCCESS': 0x2ecc71,   // Green
            'WARNING': 0xf39c12,   // Orange
            'CRITICAL': 0xe74c3c,  // Red
            'MISSION_START': 0x9b59b6,  // Purple
            'MISSION_COMPLETE': 0x1abc9c // Teal
        };
        return colors[type] || 0x95a5a6;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // PREDEFINED NOTIFICATIONS
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Mission started notification
     */
    async missionStarted(missionId, waypointCount) {
        return this.notify(
            `<b>Mission Started</b>\n` +
            `ID: ${missionId}\n` +
            `Waypoints: ${waypointCount}`,
            {
                type: 'MISSION_START',
                priority: 'high',
                data: { missionId, waypointCount }
            }
        );
    }

    /**
     * Mission completed notification
     */
    async missionCompleted(missionId, score, duration) {
        return this.notify(
            `<b>Mission Completed!</b>\n` +
            `ID: ${missionId}\n` +
            `Score: ${score}/100\n` +
            `Duration: ${duration}`,
            {
                type: 'MISSION_COMPLETE',
                priority: 'high',
                data: { missionId, score, duration }
            }
        );
    }

    /**
     * Waypoint reached notification
     */
    async waypointReached(waypointIndex, totalWaypoints, location) {
        return this.notify(
            `Waypoint ${waypointIndex + 1}/${totalWaypoints} reached`,
            {
                type: 'WAYPOINT',
                data: { waypointIndex, totalWaypoints, ...location }
            }
        );
    }

    /**
     * Battery warning notification
     */
    async batteryWarning(level, critical = false) {
        return this.notify(
            critical 
                ? `<b>CRITICAL: Battery at ${level}%!</b>\nReturn to home immediately!`
                : `Battery low: ${level}%`,
            {
                type: critical ? 'CRITICAL' : 'BATTERY',
                priority: critical ? 'critical' : 'normal',
                data: { batteryLevel: level }
            }
        );
    }

    /**
     * Emergency stop notification
     */
    async emergencyStop(reason, location) {
        return this.notify(
            `<b>🆘 EMERGENCY STOP ACTIVATED</b>\n` +
            `Reason: ${reason}\n` +
            `Location: ${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`,
            {
                type: 'EMERGENCY',
                priority: 'critical',
                data: { reason, ...location }
            }
        );
    }

    /**
     * Connection status notification
     */
    async connectionStatus(connected, details = '') {
        return this.notify(
            connected 
                ? `Rover connected${details ? ': ' + details : ''}`
                : `Rover disconnected${details ? ': ' + details : ''}`,
            {
                type: 'CONNECTION',
                priority: connected ? 'normal' : 'high',
                data: { connected, details }
            }
        );
    }

    /**
     * Geofence violation notification
     */
    async geofenceViolation(location, fenceName) {
        return this.notify(
            `<b>⚠️ Geofence Violation!</b>\n` +
            `Rover exited safe zone: ${fenceName}\n` +
            `Location: ${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`,
            {
                type: 'GEOFENCE',
                priority: 'critical',
                data: { ...location, fenceName }
            }
        );
    }

    /**
     * Weather alert notification
     */
    async weatherAlert(weather, recommendation) {
        return this.notify(
            `<b>Weather Alert</b>\n` +
            `Condition: ${weather.condition}\n` +
            `Wind: ${weather.windSpeed} m/s\n` +
            `Recommendation: ${recommendation}`,
            {
                type: 'WEATHER',
                priority: recommendation === 'NO-GO' ? 'high' : 'normal',
                data: { weather, recommendation }
            }
        );
    }

    // ═══════════════════════════════════════════════════════════════════════
    // HISTORY & MANAGEMENT
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Add notification to history
     */
    addToHistory(notification) {
        this.history.unshift(notification);
        if (this.history.length > this.maxHistory) {
            this.history.pop();
        }
    }

    /**
     * Get notification history
     */
    getHistory(limit = 50) {
        return this.history.slice(0, limit);
    }

    /**
     * Configure Telegram (runtime)
     */
    configureTelegram(botToken, chatId) {
        this.telegram.botToken = botToken;
        this.telegram.chatId = chatId;
        this.telegram.enabled = !!(botToken && chatId);
        console.log(`📱 Telegram ${this.telegram.enabled ? 'enabled' : 'disabled'}`);
        return this.telegram.enabled;
    }

    /**
     * Configure Discord (runtime)
     */
    configureDiscord(webhookUrl) {
        this.discord.webhookUrl = webhookUrl;
        this.discord.enabled = !!webhookUrl;
        console.log(`🎮 Discord ${this.discord.enabled ? 'enabled' : 'disabled'}`);
        return this.discord.enabled;
    }

    /**
     * Test notification channels
     */
    async testNotifications() {
        const results = {
            telegram: false,
            discord: false,
            subscribers: this.subscribers.size
        };

        try {
            if (this.telegram.enabled) {
                await this.sendTelegram('🧪 Test notification from TRAXIS');
                results.telegram = true;
            }
        } catch (e) {
            results.telegramError = e.message;
        }

        try {
            if (this.discord.enabled) {
                await this.sendDiscord('Test notification', { type: 'INFO', title: 'Test' });
                results.discord = true;
            }
        } catch (e) {
            results.discordError = e.message;
        }

        // Push test to subscribers
        this.pushToSubscribers({
            id: 'test',
            message: 'Test notification',
            type: 'INFO',
            timestamp: new Date().toISOString()
        });

        return results;
    }
}

// Export singleton
module.exports = new NotificationService();
