/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🛡️ TRAXIS SECURITY MODULE v2.0
 * ═══════════════════════════════════════════════════════════════════════════
 * Provides rate limiting, session management, and Socket.IO authentication.
 * This module was previously missing, causing MODULE_NOT_FOUND at boot.
 *
 * Features:
 *  - Per-IP sliding-window rate limiter (no Redis required)
 *  - API key authentication middleware (opt-in via API_KEY env var)
 *  - Socket.IO token middleware (opt-in)
 *  - Session store with automatic stale-entry GC
 *  - Suspicious request logging (burst detection)
 * ═══════════════════════════════════════════════════════════════════════════
 */

// ── In-memory rate limit store ────────────────────────────────────────────
// Map<ip, { count, windowStart }>
const rateLimitStore = new Map();

// ── Background GC for rate-limit store (called every 5 min externally) ─────
let lastRLClean = Date.now();

// ── In-memory session store ───────────────────────────────────────────────
// Map<sessionId, { ip, connectedAt, role, requests }>
const sessionStore = new Map();

// ── Config ────────────────────────────────────────────────────────────────
const RATE_LIMIT_WINDOW_MS  = 60_000;   // 1-minute sliding window
const RATE_LIMIT_MAX        = parseInt(process.env.RATE_LIMIT_MAX  || '200');  // requests/window
const SESSION_MAX_AGE_MS    = parseInt(process.env.SESSION_MAX_AGE || String(2 * 60 * 60_000)); // 2 hours
const API_KEY               = process.env.API_KEY || '';     // empty = disabled
const SOCKET_SECRET         = process.env.SOCKET_SECRET || '';  // empty = disabled

// ── Utility ───────────────────────────────────────────────────────────────
function getClientIP(req) {
    return (
        req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
        req.socket?.remoteAddress ||
        'unknown'
    );
}

// ─────────────────────────────────────────────────────────────────────────
// RATE LIMITER MIDDLEWARE
// Drop-in Express middleware.  Uses sliding-window per IP.
// Skips localhost and the /api/health endpoint.
// ─────────────────────────────────────────────────────────────────────────
function rateLimitMiddleware() {
    return (req, res, next) => {
        try {
            // Never throttle health checks — uptime monitors need clean 200s
            if (req.path === '/api/health') return next();

            const ip = getClientIP(req);

            // Localhost bypass — dev machines should never be blocked
            if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') {
                return next();
            }

            const now = Date.now();
            const entry = rateLimitStore.get(ip);

            if (!entry || (now - entry.windowStart) > RATE_LIMIT_WINDOW_MS) {
                // New window
                rateLimitStore.set(ip, { count: 1, windowStart: now });
                return next();
            }

            entry.count++;

            // Burst detection — log but don't hard-block below 2× limit
            if (entry.count === Math.floor(RATE_LIMIT_MAX * 1.5)) {
                console.warn(`[SECURITY] ⚠️ Burst detected from ${ip}: ${entry.count} reqs/min`);
            }

            if (entry.count > RATE_LIMIT_MAX) {
                const retryAfter = Math.ceil((RATE_LIMIT_WINDOW_MS - (now - entry.windowStart)) / 1000);
                res.setHeader('Retry-After', retryAfter);
                return res.status(429).json({
                    error: 'Too many requests',
                    retryAfterSeconds: retryAfter
                });
            }

            next();
        } catch (err) {
            // Security layer must NEVER crash the server
            console.error('[SECURITY] rateLimitMiddleware error (bypassed):', err.message);
            next();
        }
    };
}

// ─────────────────────────────────────────────────────────────────────────
// API KEY MIDDLEWARE  (opt-in — only active when API_KEY env is set)
// ─────────────────────────────────────────────────────────────────────────
function apiKeyMiddleware() {
    return (req, res, next) => {
        if (!API_KEY) return next();   // Disabled — pass through

        // Allow health check without key
        if (req.path === '/api/health') return next();

        const provided = req.headers['x-api-key'] || req.query.apiKey;

        if (!provided || provided !== API_KEY) {
            return res.status(401).json({ error: 'Invalid or missing API key' });
        }

        next();
    };
}

// ─────────────────────────────────────────────────────────────────────────
// SOCKET.IO AUTH MIDDLEWARE  (opt-in — only active when SOCKET_SECRET is set)
// Usage in server: io.use(security.socketAuthMiddleware())
// Client sends:    socket = io(url, { auth: growth{ token: 'your-secret' } })
// ─────────────────────────────────────────────────────────────────────────
function socketAuthMiddleware() {
    return (socket, next) => {
        if (!SOCKET_SECRET) return next();   // Disabled

        const token = socket.handshake.auth?.token || socket.handshake.query?.token;

        if (!token || token !== SOCKET_SECRET) {
            console.warn(`[SECURITY] Socket rejected: invalid token from ${socket.handshake.address}`);
            return next(new Error('Authentication failed'));
        }

        next();
    };
}

// ─────────────────────────────────────────────────────────────────────────
// SESSION MANAGEMENT
// Called by server.js on each socket connect; role is set via identify event
// ─────────────────────────────────────────────────────────────────────────
function createSession(socketId, ip, role = 'guest') {
    sessionStore.set(socketId, {
        socketId,
        ip,
        role,
        connectedAt: Date.now(),
        lastActivity: Date.now(),
        requests: 0
    });
}

function updateSession(socketId, role) {
    const session = sessionStore.get(socketId);
    if (session) {
        session.role = role;
        session.lastActivity = Date.now();
    }
}

function touchSession(socketId) {
    const session = sessionStore.get(socketId);
    if (session) {
        session.lastActivity = Date.now();
        session.requests++;
    }
}

function removeSession(socketId) {
    sessionStore.delete(socketId);
}

function getSession(socketId) {
    return sessionStore.get(socketId) || null;
}

function getActiveSessions() {
    return Array.from(sessionStore.values());
}

// ─────────────────────────────────────────────────────────────────────────
// CLEANUP — called from server's 1-minute interval
// Removes stale rate-limit buckets and expired sessions
// ─────────────────────────────────────────────────────────────────────────
function cleanupSessions() {
    const now = Date.now();
    let rlCleaned = 0, sessCleaned = 0;

    // Evict expired rate-limit windows
    for (const [ip, entry] of rateLimitStore.entries()) {
        if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS * 2) {
            rateLimitStore.delete(ip);
            rlCleaned++;
        }
    }

    // Evict sessions older than SESSION_MAX_AGE_MS with no recent activity
    for (const [id, session] of sessionStore.entries()) {
        if (now - session.lastActivity > SESSION_MAX_AGE_MS) {
            sessionStore.delete(id);
            sessCleaned++;
        }
    }

    if (rlCleaned > 0 || sessCleaned > 0) {
        console.log(`[SECURITY] GC: cleared ${rlCleaned} RL entries, ${sessCleaned} stale sessions`);
    }
}

// ─────────────────────────────────────────────────────────────────────────
// DIAGNOSTIC — returns sanitised stats for /api/health or admin dashboard
// ─────────────────────────────────────────────────────────────────────────
function getStats() {
    const sessions = getActiveSessions();
    return {
        activeConnections: sessions.length,
        dashboards:  sessions.filter(s => s.role === 'dashboard').length,
        rovers:      sessions.filter(s => s.role === 'rover').length,
        guests:      sessions.filter(s => s.role === 'guest').length,
        rateLimitEntries: rateLimitStore.size,
        apiKeyEnabled:    Boolean(API_KEY),
        socketAuthEnabled: Boolean(SOCKET_SECRET)
    };
}

// ─────────────────────────────────────────────────────────────────────────
// INPUT SANITISER — strip dangerous characters from string fields
// Use on any user-supplied text before storing in SQLite or logging
// ─────────────────────────────────────────────────────────────────────────
function sanitiseString(str, maxLen = 256) {
    if (typeof str !== 'string') return '';
    return str
        .replace(/[<>'"`;\\]/g, '')   // XSS / SQL injection chars
        .slice(0, maxLen)
        .trim();
}

// ─────────────────────────────────────────────────────────────────────────
// COORDINATE VALIDATOR — rejects 0,0 cold-starts and out-of-range values
// ─────────────────────────────────────────────────────────────────────────
function isValidCoord(lat, lng) {
    return (
        typeof lat === 'number' && typeof lng === 'number' &&
        isFinite(lat) && isFinite(lng) &&
        !(lat === 0 && lng === 0) &&
        lat >= -90 && lat <= 90 &&
        lng >= -180 && lng <= 180
    );
}

module.exports = {
    rateLimitMiddleware,
    apiKeyMiddleware,
    socketAuthMiddleware,
    createSession,
    updateSession,
    touchSession,
    removeSession,
    getSession,
    getActiveSessions,
    cleanupSessions,
    getStats,
    sanitiseString,
    isValidCoord
};
