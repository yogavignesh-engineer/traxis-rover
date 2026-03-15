import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { CheckCircle, AlertTriangle, Info, X, MapPin, Battery, Wifi, Navigation } from 'lucide-react';

const NotificationContext = createContext(null);

export function useNotification() {
    const context = useContext(NotificationContext);
    if (!context) {
        throw new Error('useNotification must be used within NotificationProvider');
    }
    return context;
}

export function NotificationProvider({ children }) {
    const [notifications, setNotifications] = useState([]);
    // 🛡️ ELITE FIX: Track auto-remove timeout IDs so they can be cleared on unmount
    const timerMapRef = useRef(new Map());

    const addNotification = useCallback((notification) => {
        const id = Date.now();
        const newNotification = {
            id,
            type: 'info',
            duration: 4000,
            ...notification
        };

        setNotifications(prev => [...prev, newNotification]);

        // Auto remove — tracked for cleanup
        if (newNotification.duration > 0) {
            const tid = setTimeout(() => {
                removeNotification(id);
                timerMapRef.current.delete(id);
            }, newNotification.duration);
            timerMapRef.current.set(id, tid);
        }

        return id;
    }, []);

    const removeNotification = useCallback((id) => {
        setNotifications(prev => prev.filter(n => n.id !== id));
        // Clear tracked timer if notification removed manually
        const tid = timerMapRef.current.get(id);
        if (tid) { clearTimeout(tid); timerMapRef.current.delete(id); }
    }, []);

    // 🛡️ Cleanup all pending timers on unmount
    useEffect(() => {
        return () => {
            timerMapRef.current.forEach(tid => clearTimeout(tid));
            timerMapRef.current.clear();
        };
    }, []);

    // Convenience methods
    const notify = {
        success: (title, message) => addNotification({ type: 'success', title, message }),
        error: (title, message) => addNotification({ type: 'error', title, message }),
        warning: (title, message) => addNotification({ type: 'warning', title, message }),
        info: (title, message) => addNotification({ type: 'info', title, message }),
        waypoint: (index) => addNotification({
            type: 'success',
            title: `Waypoint ${index} Reached!`,
            message: 'Navigating to next target',
            icon: MapPin
        }),
        missionStart: () => addNotification({
            type: 'info',
            title: 'Mission Started',
            message: 'Autonomous navigation engaged',
            icon: Navigation
        }),
        missionComplete: () => addNotification({
            type: 'success',
            title: 'Mission Complete!',
            message: 'All waypoints reached successfully',
            icon: CheckCircle
        }),
        lowBattery: (level) => addNotification({
            type: 'warning',
            title: 'Low Battery Warning',
            message: `Battery at ${level}%`,
            icon: Battery,
            duration: 6000
        }),
        connectionLost: () => addNotification({
            type: 'error',
            title: 'Connection Lost',
            message: 'Attempting to reconnect...',
            icon: Wifi,
            duration: 0 // Persist until dismissed
        }),
        connectionRestored: () => addNotification({
            type: 'success',
            title: 'Connection Restored',
            message: 'Link to rover re-established',
            icon: Wifi
        })
    };

    return (
        <NotificationContext.Provider value={notify}>
            {children}
            <NotificationContainer
                notifications={notifications}
                onRemove={removeNotification}
            />
        </NotificationContext.Provider>
    );
}

function NotificationContainer({ notifications, onRemove }) {
    return (
        <div className="fixed top-20 right-4 z-[600] flex flex-col gap-3 max-w-sm">
            {notifications.map((notification, index) => (
                <NotificationToast
                    key={notification.id}
                    notification={notification}
                    onRemove={() => onRemove(notification.id)}
                    index={index}
                />
            ))}
        </div>
    );
}

function NotificationToast({ notification, onRemove, index }) {
    const { type, title, message, icon: CustomIcon } = notification;

    const config = {
        success: {
            icon: CheckCircle,
            bgClass: 'bg-green-500/10 border-green-500/40',
            iconClass: 'text-green-400',
            titleClass: 'text-green-400'
        },
        error: {
            icon: AlertTriangle,
            bgClass: 'bg-red-500/10 border-red-500/40',
            iconClass: 'text-red-400',
            titleClass: 'text-red-400'
        },
        warning: {
            icon: AlertTriangle,
            bgClass: 'bg-orange-500/10 border-orange-500/40',
            iconClass: 'text-orange-400',
            titleClass: 'text-orange-400'
        },
        info: {
            icon: Info,
            bgClass: 'bg-cyan-500/10 border-cyan-500/40',
            iconClass: 'text-cyan-400',
            titleClass: 'text-cyan-400'
        }
    };

    const { icon: DefaultIcon, bgClass, iconClass, titleClass } = config[type] || config.info;
    const Icon = CustomIcon || DefaultIcon;

    return (
        <div
            className={`
                ${bgClass} 
                backdrop-blur-xl border rounded-xl p-4 
                shadow-[0_10px_40px_rgba(0,0,0,0.5)]
                animate-slide-in
                flex items-start gap-3
                min-w-[280px]
            `}
            style={{
                animationDelay: `${index * 50}ms`,
                animation: 'slide-in 0.3s ease-out forwards'
            }}
        >
            {/* Icon */}
            <div className={`flex-shrink-0 ${iconClass}`}>
                <Icon size={20} />
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
                <h4 className={`font-semibold text-sm ${titleClass}`}>{title}</h4>
                {message && (
                    <p className="text-white/60 text-xs mt-0.5">{message}</p>
                )}
            </div>

            {/* Close button */}
            <button
                onClick={onRemove}
                className="flex-shrink-0 p-1 rounded-lg hover:bg-white/10 text-white/40 hover:text-white transition-colors"
            >
                <X size={14} />
            </button>
        </div>
    );
}

// Add to index.css: @keyframes slide-in { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
