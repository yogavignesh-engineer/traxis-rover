/**
 * 🔧 TRAXIS CONFIGURATION
 * 
 * Edit these values to customize your rover backend
 */

module.exports = {
    // Server Configuration
    server: {
        port: process.env.PORT || 3001
    },

    // Telegram Notifications (uses env vars, falls back to defaults for dev)
    telegram: {
        enabled: true,
        botToken: process.env.TELEGRAM_BOT_TOKEN || null,
        chatId: process.env.TELEGRAM_CHAT_ID || null
    },

    // Discord Notifications (optional)
    discord: {
        enabled: false,
        webhookUrl: null
    },

    // Weather API (optional - get free key from openweathermap.org)
    weather: {
        apiKey: process.env.WEATHER_API_KEY || 'demo'
    },

    // Security Settings
    security: {
        enableAuth: false,  // Set true for production
        rateLimit: {
            windowMs: 60000,
            maxRequests: 100
        }
    }
};
