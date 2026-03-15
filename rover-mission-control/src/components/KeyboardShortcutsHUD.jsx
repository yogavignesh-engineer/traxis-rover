/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * ⌨️ KEYBOARD SHORTCUTS HUD — Press ? to show all keyboard shortcuts
 * ═══════════════════════════════════════════════════════════════════════════════
 * ENHANCEMENT 16: Overlay showing all available keyboard shortcuts
 */

import React, { useState, useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

const SHORTCUTS = [
    { key: 'W / ↑', action: 'Move Forward' },
    { key: 'S / ↓', action: 'Move Backward' },
    { key: 'A / ←', action: 'Turn Left' },
    { key: 'D / →', action: 'Turn Right' },
    { key: 'Space', action: 'Emergency Stop' },
    { key: 'M', action: 'Toggle Map Layer' },
    { key: 'F', action: 'Toggle Fullscreen' },
    { key: 'V', action: 'Toggle Voice Control' },
    { key: 'R', action: 'Toggle Mission Replay' },
    { key: '?', action: 'Show/Hide Shortcuts' },
];

export default function KeyboardShortcutsHUD() {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const handler = (e) => {
            if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
                e.preventDefault();
                setVisible(v => !v);
            }
            if (e.key === 'Escape' && visible) {
                setVisible(false);
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [visible]);

    if (!visible) {
        return (
            <button
                onClick={() => setVisible(true)}
                className="fixed bottom-4 right-4 z-50 p-2 rounded-lg bg-white/5 backdrop-blur-md text-white/40 hover:text-white/80 hover:bg-white/10 transition-all border border-white/10"
                title="Keyboard Shortcuts (?)"
            >
                <Keyboard size={16} />
            </button>
        );
    }

    return (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setVisible(false)}>
            <div className="bg-gray-900/95 backdrop-blur-xl border border-white/10 rounded-2xl p-6 max-w-sm w-full mx-4 shadow-2xl" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-white font-semibold flex items-center gap-2">
                        <Keyboard size={18} className="text-cyan-400" />
                        Keyboard Shortcuts
                    </h3>
                    <button onClick={() => setVisible(false)} className="text-white/40 hover:text-white">
                        <X size={18} />
                    </button>
                </div>
                <div className="space-y-2">
                    {SHORTCUTS.map((s, i) => (
                        <div key={i} className="flex items-center justify-between py-1.5 border-b border-white/5 last:border-0">
                            <span className="text-white/60 text-sm">{s.action}</span>
                            <kbd className="px-2 py-0.5 bg-white/10 rounded text-xs text-cyan-300 font-mono border border-white/10">
                                {s.key}
                            </kbd>
                        </div>
                    ))}
                </div>
                <p className="text-white/30 text-xs mt-4 text-center">Press <kbd className="px-1 bg-white/10 rounded text-xs">?</kbd> or <kbd className="px-1 bg-white/10 rounded text-xs">Esc</kbd> to close</p>
            </div>
        </div>
    );
}
