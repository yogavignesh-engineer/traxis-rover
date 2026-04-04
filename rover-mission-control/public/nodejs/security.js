/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔒 SECURITY & AUTHENTICATION MODULE
 * ═══════════════════════════════════════════════════════════════════════════
 * API key authentication, rate limiting, and security middleware
 * 
 * Features:
 * - API key authentication
 * - Rate limiting
 * - Request validation
 * - Activity logging
 * - Command encryption/signing
 * ═══════════════════════════════════════════════════════════════════════════
 */

const crypto = require('crypto');

class SecurityModule {
    constructor() {
        // API keys storage (in production, use database)
        this.apiKeys = new Map();
        
        // Rate limiting tracker
        this.rateLimits = new Map();
        
        // Session tokens
        this.sessions = new Map();
        
        // Configuration
        this.config = {
            rateLimit: {
                windowMs: 60000,      // 1 minute window
                maxRequests: 100,     // Max requests per window
                maxRoverCommands: 30  // Max rover commands per window
            },
            sessionTimeout: 24 * 60 * 60 * 1000, // 24 hours
            keyLength: 32
        };

        // Generate default admin key on first run
        this.defaultAdminKey = null;
        this.initDefaultKeys();
    }

    /**
     * Initialize default API keys
     */
    initDefaultKeys() {
        // Generate a default admin key
        this.defaultAdminKey = this.generateApiKey('admin');
        console.log('');
        console.log('🔐 ═══════════════════════════════════════════════════════');
        console.log('🔑 DEFAULT ADMIN API KEY (save this!):');
        console.log(`   ${this.defaultAdminKey}`);
        console.log('🔐 ═══════════════════════════════════════════════════════');
        console.log('');

        // Generate a rover key
        const roverKey = this.generateApiKey('rover');
        console.log(`🤖 Rover API Key: ${roverKey}`);
        console.log('');
    }

    /**
     * Generate a new API key
     */
    generateApiKey(role = 'user', metadata = {}) {
        const key = `rpk_${role}_${crypto.randomBytes(this.config.keyLength).toString('hex')}`;
        
        this.apiKeys.set(key, {
            key,
            role,
            permissions: this.getDefaultPermissions(role),
            metadata,
            createdAt: new Date().toISOString(),
            lastUsed: null,
            usageCount: 0
        });

        return key;
    }

    /**
     * Get default permissions for role
     */
    getDefaultPermissions(role) {
        const permissions = {
            admin: ['*'], // All permissions
            rover: ['telemetry', 'commands', 'mission'],
            user: ['read', 'mission:start', 'mission:stop'],
            readonly: ['read']
        };
        return permissions[role] || permissions.readonly;
    }

    /**
     * Validate API key
     */
    validateApiKey(key) {
        if (!key) return { valid: false, error: 'No API key provided' };

        const keyData = this.apiKeys.get(key);
        if (!keyData) {
            return { valid: false, error: 'Invalid API key' };
        }

        // Update usage stats
        keyData.lastUsed = new Date().toISOString();
        keyData.usageCount++;

        return {
            valid: true,
            role: keyData.role,
            permissions: keyData.permissions
        };
    }

    /**
     * Check permission
     */
    hasPermission(key, permission) {
        const validation = this.validateApiKey(key);
        if (!validation.valid) return false;

        // Admin has all permissions
        if (validation.permissions.includes('*')) return true;

        // Check specific permission
        return validation.permissions.some(p => {
            if (p === permission) return true;
            // Check wildcard (e.g., 'mission:*' matches 'mission:start')
            if (p.endsWith(':*')) {
                const prefix = p.slice(0, -2);
                return permission.startsWith(prefix);
            }
            return false;
        });
    }

    // ═══════════════════════════════════════════════════════════════════════
    // RATE LIMITING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Check rate limit
     */
    checkRateLimit(identifier, type = 'request') {
        const now = Date.now();
        const key = `${identifier}_${type}`;
        const limit = this.rateLimits.get(key);

        // Get limit config based on type
        const maxRequests = type === 'command' 
            ? this.config.rateLimit.maxRoverCommands 
            : this.config.rateLimit.maxRequests;

        if (!limit) {
            this.rateLimits.set(key, {
                count: 1,
                windowStart: now
            });
            return { allowed: true, remaining: maxRequests - 1 };
        }

        // Check if window expired
        if (now - limit.windowStart > this.config.rateLimit.windowMs) {
            limit.count = 1;
            limit.windowStart = now;
            return { allowed: true, remaining: maxRequests - 1 };
        }

        // Check if limit exceeded
        if (limit.count >= maxRequests) {
            return {
                allowed: false,
                remaining: 0,
                retryAfter: Math.ceil((limit.windowStart + this.config.rateLimit.windowMs - now) / 1000)
            };
        }

        limit.count++;
        return { allowed: true, remaining: maxRequests - limit.count };
    }

    /**
     * Express middleware for rate limiting
     */
    rateLimitMiddleware() {
        return (req, res, next) => {
            const identifier = req.ip || req.headers['x-forwarded-for'] || 'unknown';
            const result = this.checkRateLimit(identifier);

            res.setHeader('X-RateLimit-Remaining', result.remaining);

            if (!result.allowed) {
                res.setHeader('Retry-After', result.retryAfter);
                return res.status(429).json({
                    error: 'Too many requests',
                    retryAfter: result.retryAfter
                });
            }

            next();
        };
    }

    // ═══════════════════════════════════════════════════════════════════════
    // SESSION MANAGEMENT
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Create session token
     */
    createSession(apiKey) {
        const validation = this.validateApiKey(apiKey);
        if (!validation.valid) return null;

        const token = crypto.randomBytes(32).toString('hex');
        
        this.sessions.set(token, {
            token,
            apiKey,
            role: validation.role,
            permissions: validation.permissions,
            createdAt: Date.now(),
            expiresAt: Date.now() + this.config.sessionTimeout
        });

        return token;
    }

    /**
     * Validate session token
     */
    validateSession(token) {
        const session = this.sessions.get(token);
        
        if (!session) {
            return { valid: false, error: 'Invalid session' };
        }

        if (Date.now() > session.expiresAt) {
            this.sessions.delete(token);
            return { valid: false, error: 'Session expired' };
        }

        return {
            valid: true,
            role: session.role,
            permissions: session.permissions
        };
    }

    /**
     * Invalidate session
     */
    invalidateSession(token) {
        return this.sessions.delete(token);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // COMMAND SIGNING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Sign a command for secure transmission
     * (Prevents tampering with rover commands)
     */
    signCommand(command, secretKey) {
        const timestamp = Date.now();
        const payload = JSON.stringify({ command, timestamp });
        
        const hmac = crypto.createHmac('sha256', secretKey);
        hmac.update(payload);
        const signature = hmac.digest('hex');

        return {
            payload,
            timestamp,
            signature
        };
    }

    /**
     * Verify signed command
     */
    verifyCommand(signedCommand, secretKey) {
        const { payload, timestamp, signature } = signedCommand;

        // Check timestamp (prevent replay attacks - 5 minute window)
        if (Date.now() - timestamp > 5 * 60 * 1000) {
            return { valid: false, error: 'Command expired' };
        }

        // Verify signature
        const hmac = crypto.createHmac('sha256', secretKey);
        hmac.update(payload);
        const expectedSignature = hmac.digest('hex');

        if (signature !== expectedSignature) {
            return { valid: false, error: 'Invalid signature' };
        }

        return {
            valid: true,
            command: JSON.parse(payload).command
        };
    }

    // ═══════════════════════════════════════════════════════════════════════
    // EXPRESS MIDDLEWARE
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * API key authentication middleware
     */
    authMiddleware(requiredPermission = null) {
        return (req, res, next) => {
            // Get API key from header or query
            const apiKey = req.headers['x-api-key'] || req.query.apiKey;

            // Skip auth for health check
            if (req.path === '/api/health') {
                return next();
            }

            // Validate key
            const validation = this.validateApiKey(apiKey);

            if (!validation.valid) {
                return res.status(401).json({
                    error: 'Unauthorized',
                    message: validation.error
                });
            }

            // Check specific permission if required
            if (requiredPermission && !this.hasPermission(apiKey, requiredPermission)) {
                return res.status(403).json({
                    error: 'Forbidden',
                    message: `Missing permission: ${requiredPermission}`
                });
            }

            // Attach auth info to request
            req.auth = {
                role: validation.role,
                permissions: validation.permissions
            };

            next();
        };
    }

    /**
     * Socket.IO authentication middleware
     */
    socketAuthMiddleware() {
        return (socket, next) => {
            const apiKey = socket.handshake.auth?.apiKey || socket.handshake.query?.apiKey;

            // Allow connection without key for demo (but mark as guest)
            if (!apiKey) {
                socket.auth = { role: 'guest', permissions: ['read'] };
                return next();
            }

            const validation = this.validateApiKey(apiKey);

            if (!validation.valid) {
                return next(new Error('Invalid API key'));
            }

            socket.auth = {
                role: validation.role,
                permissions: validation.permissions
            };

            next();
        };
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ACTIVITY LOGGING
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Log security-relevant activity
     */
    logActivity(type, details, request = null) {
        const log = {
            timestamp: new Date().toISOString(),
            type,
            details,
            ip: request?.ip || 'unknown',
            userAgent: request?.headers?.['user-agent'] || 'unknown'
        };

        console.log(`🔒 [SECURITY] ${type}:`, JSON.stringify(details));
        
        // In production, save to database
        return log;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // UTILITIES
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Get all API keys (for admin)
     */
    listApiKeys() {
        const keys = [];
        this.apiKeys.forEach((value, key) => {
            keys.push({
                key: key.substring(0, 20) + '...',
                role: value.role,
                createdAt: value.createdAt,
                lastUsed: value.lastUsed,
                usageCount: value.usageCount
            });
        });
        return keys;
    }

    /**
     * Revoke API key
     */
    revokeApiKey(key) {
        // Invalidate any sessions using this key
        this.sessions.forEach((session, token) => {
            if (session.apiKey === key) {
                this.sessions.delete(token);
            }
        });

        return this.apiKeys.delete(key);
    }

    /**
     * Cleanup expired sessions
     */
    cleanupSessions() {
        const now = Date.now();
        let cleaned = 0;

        this.sessions.forEach((session, token) => {
            if (now > session.expiresAt) {
                this.sessions.delete(token);
                cleaned++;
            }
        });

        if (cleaned > 0) {
            console.log(`🧹 Cleaned ${cleaned} expired sessions`);
        }

        return cleaned;
    }
}

// Export singleton
module.exports = new SecurityModule();
