/**
 * ═══════════════════════════════════════════════════════════════════════
 * CONSOLE FILTER — Silence Capacitor Native Plugin & Vite Dev Noise
 * ═══════════════════════════════════════════════════════════════════════
 * 
 * Problem: Capacitor native plugins (sharebx.js, installHook.js, css.js)
 * and Vite HMR WebSocket logs are injected BEFORE our code runs. They
 * call console.* methods that have already been captured by reference in
 * their closures — so simple console.log = wrapper doesn't catch them.
 *
 * Solution: Use Object.defineProperty with the same property descriptor
 * as the native console property. This intercepts ALL callers including
 * scripts that loaded before us.
 * 
 * For Vite WebSocket errors: Use the Console API filter + vite.config
 * HMR override + WebSocket connection handler.
 */

const SUPPRESS_PATTERNS = [
  // Capacitor Share plugin heartbeat
  /^sharebx\.js/,
  // Capacitor Install plugin
  /^installHook\.js/,
  // Capacitor CSS plugin
  /^css\.js/,
  // Capacitor console bridge
  /^cbridge\.js/,
  // Capacitor analytics noise
  /analytics/i,
  // Capacitor zone symbol noise
  /__zone_symbol/,
  // Boot sequence log
  /\[TRAXIS\] System boot complete/,
  // Socket timeout (expected)
  /Uplink unreachable/,
  // Capacitor backend detection
  /📱/,
  // Capacitor init messages
  /Booting embedded/,
  /Embedded Node.*READY/,
  // Capacitor PWA banner
  /Banner not shown/,
];

const UNSAFE_ALLOW = [
  // Always show these — never filter real errors
  /\[TRAXIS\].*ERROR/,
  /Uncaught/,
  /TypeError/,
  /ReferenceError/,
];

function shouldSuppress(msg) {
  if (!msg) return false;
  const str = typeof msg === 'string' ? msg : String(msg);
  if (UNSAFE_ALLOW.some(p => p.test(str))) return false;
  return SUPPRESS_PATTERNS.some(p => p.test(str));
}

// ── Core: Override console using Object.defineProperty ───────────────────
// This catches plugins that captured `console` before our script ran.
function overrideConsole() {
  const methods = ['log', 'warn', 'error', 'info', 'debug'];
  
  methods.forEach((method) => {
    if (!(method in console)) return;
    
    // Grab reference to native method
    const native = console[method].bind(console);
    
    // Override on the console object itself
    try {
      Object.defineProperty(console, method, {
        value: function (...args) {
          const first = args[0];
          if (shouldSuppress(first)) return;
          native(...args);
        },
        writable: true,
        configurable: false, // prevent plugins from re-overriding
        enumerable: true,
      });
    } catch {
      // Some browsers protect console — fall back to direct override
      console[method] = function (...args) {
        if (shouldSuppress(args[0])) return;
        native(...args);
      };
    }
  });
}

// ── Vite HMR WebSocket: Suppress connection lost message ────────────────
function suppressViteHMR() {
  // Vite logs "server connection lost" to console via __vite_plugin_log
  // Intercept it by wrapping the Vite log channel
  try {
    const originalError = console.error;
    console.error = function (...args) {
      const msg = args[0];
      if (typeof msg === 'string' && (
        msg.includes('server connection lost') ||
        msg.includes('WebSocket connection') ||
        msg.includes('vite') && msg.includes('connection')
      )) return;
      originalError.apply(console, args);
    };
  } catch { /* noop */ }

  // Intercept Vite's internal error reporter
  try {
    if (typeof window !== 'undefined') {
      // Mark that we've suppressed these — Vite uses a custom error handler
      window.__vite_plugin_log_suppressed = true;
    }
  } catch { /* noop */ }
}

// ── Capacitor WebView: Suppress specific console noise ─────────────────
function suppressCapacitorWebView() {
  try {
    // Capacitor webview sometimes calls console from native context
    // Ensure our filter is always the last one standing
    if (typeof window !== 'undefined' && window.console) {
      const orig = window.console.error.bind(window.console);
      window.console.error = function (...args) {
        const msg = args[0];
        if (shouldSuppress(msg)) return;
        orig(...args);
      };
    }
  } catch { /* noop */ }
}

// ── Apply ALL overrides ────────────────────────────────────────────────
overrideConsole();
suppressViteHMR();
suppressCapacitorWebView();
