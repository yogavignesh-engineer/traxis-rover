import React, { useEffect, useRef, useState } from 'react';

// Particle class for physics
class Particle {
    constructor(canvas, options = {}) {
        this.canvas = canvas;
        this.x = options.x || Math.random() * canvas.width;
        this.y = options.y || Math.random() * canvas.height;
        this.size = options.size || Math.random() * 2 + 0.5;
        this.speedX = options.speedX || (Math.random() - 0.5) * 0.5;
        this.speedY = options.speedY || (Math.random() - 0.5) * 0.5;
        this.color = options.color || 'rgba(0, 240, 255, 0.6)';
        this.life = 1;
        this.decay = options.decay || 0;
        this.connections = [];
    }

    update() {
        this.x += this.speedX;
        this.y += this.speedY;

        if (this.decay > 0) {
            this.life -= this.decay;
        }

        // Wrap around edges
        if (this.x < 0) this.x = this.canvas.width;
        if (this.x > this.canvas.width) this.x = 0;
        if (this.y < 0) this.y = this.canvas.height;
        if (this.y > this.canvas.height) this.y = 0;
    }

    draw(ctx) {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fillStyle = this.color.replace('0.6', String(0.6 * this.life));
        ctx.fill();
    }
}

export default function ParticleField({
    particleCount = 50,
    connectionDistance = 150,
    interactive = true,
    pulseOnEvents = true
}) {
    const canvasRef = useRef(null);
    const particlesRef = useRef([]);
    const mouseRef = useRef({ x: null, y: null });
    const animationRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext('2d');

        // Set canvas size
        const updateSize = () => {
            const rect = canvas.parentElement.getBoundingClientRect();
            canvas.width = rect.width;
            canvas.height = rect.height;
        };
        updateSize();
        window.addEventListener('resize', updateSize);

        // Initialize particles
        particlesRef.current = [];
        for (let i = 0; i < particleCount; i++) {
            particlesRef.current.push(new Particle(canvas));
        }

        // Mouse interaction
        const handleMouseMove = (e) => {
            const rect = canvas.getBoundingClientRect();
            mouseRef.current = {
                x: e.clientX - rect.left,
                y: e.clientY - rect.top
            };
        };

        const handleMouseLeave = () => {
            mouseRef.current = { x: null, y: null };
        };

        if (interactive) {
            canvas.addEventListener('mousemove', handleMouseMove);
            canvas.addEventListener('mouseleave', handleMouseLeave);
        }

        // Animation loop — throttled to 30FPS for decorative background
        let lastFrameTime = 0;
        const FRAME_INTERVAL = 1000 / 30; // 30 FPS
        const connDistSq = connectionDistance * connectionDistance;
        const mouseDistSq = 150 * 150;

        const animate = (timestamp) => {
            // Throttle to 30FPS
            if (timestamp - lastFrameTime < FRAME_INTERVAL) {
                animationRef.current = requestAnimationFrame(animate);
                return;
            }
            lastFrameTime = timestamp;

            ctx.clearRect(0, 0, canvas.width, canvas.height);

            // Update and draw particles
            particlesRef.current.forEach((particle, i) => {
                particle.update();

                // Mouse attraction
                if (interactive && mouseRef.current.x !== null) {
                    const dx = mouseRef.current.x - particle.x;
                    const dy = mouseRef.current.y - particle.y;
                    const distSq = dx * dx + dy * dy;

                    if (distSq < mouseDistSq) {
                        const distance = Math.sqrt(distSq);
                        const force = (150 - distance) / 150;
                        particle.speedX += (dx / distance) * force * 0.02;
                        particle.speedY += (dy / distance) * force * 0.02;
                    }
                }

                // Speed limits
                const maxSpeed = 1.5;
                particle.speedX = Math.max(-maxSpeed, Math.min(maxSpeed, particle.speedX));
                particle.speedY = Math.max(-maxSpeed, Math.min(maxSpeed, particle.speedY));

                // Draw connections — use squared distance to avoid sqrt
                for (let j = i + 1; j < particlesRef.current.length; j++) {
                    const other = particlesRef.current[j];
                    const dx = particle.x - other.x;
                    const dy = particle.y - other.y;
                    const distSq = dx * dx + dy * dy;

                    if (distSq < connDistSq) {
                        const opacity = (1 - Math.sqrt(distSq) / connectionDistance) * 0.3;
                        ctx.beginPath();
                        ctx.strokeStyle = `rgba(0, 240, 255, ${opacity})`;
                        ctx.lineWidth = 0.5;
                        ctx.moveTo(particle.x, particle.y);
                        ctx.lineTo(other.x, other.y);
                        ctx.stroke();
                    }
                }

                // Draw mouse connections
                if (interactive && mouseRef.current.x !== null) {
                    const dx = particle.x - mouseRef.current.x;
                    const dy = particle.y - mouseRef.current.y;
                    const distSq = dx * dx + dy * dy;

                    if (distSq < connDistSq) {
                        const opacity = (1 - Math.sqrt(distSq) / connectionDistance) * 0.5;
                        ctx.beginPath();
                        ctx.strokeStyle = `rgba(0, 240, 255, ${opacity})`;
                        ctx.lineWidth = 1;
                        ctx.moveTo(particle.x, particle.y);
                        ctx.lineTo(mouseRef.current.x, mouseRef.current.y);
                        ctx.stroke();
                    }
                }

                particle.draw(ctx);
            });

            // Remove dead particles
            particlesRef.current = particlesRef.current.filter(p => p.life > 0);

            animationRef.current = requestAnimationFrame(animate);
        };

        animationRef.current = requestAnimationFrame(animate);

        return () => {
            window.removeEventListener('resize', updateSize);
            if (interactive) {
                canvas.removeEventListener('mousemove', handleMouseMove);
                canvas.removeEventListener('mouseleave', handleMouseLeave);
            }
            if (animationRef.current) {
                cancelAnimationFrame(animationRef.current);
            }
        };
    }, [particleCount, connectionDistance, interactive]);

    // Burst effect function
    const createBurst = (x, y, count = 10, color = 'rgba(0, 255, 136, 0.8)') => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 / count) * i;
            const speed = 2 + Math.random() * 2;
            particlesRef.current.push(new Particle(canvas, {
                x,
                y,
                size: Math.random() * 3 + 1,
                speedX: Math.cos(angle) * speed,
                speedY: Math.sin(angle) * speed,
                color,
                decay: 0.02
            }));
        }
    };

    // Expose burst function via ref callback
    useEffect(() => {
        if (pulseOnEvents) {
            window.createParticleBurst = createBurst;
        }
        return () => {
            delete window.createParticleBurst;
        };
    }, [pulseOnEvents]);

    return (
        <canvas
            ref={canvasRef}
            className="absolute inset-0 pointer-events-none z-0"
            style={{
                opacity: 0.6,
                mixBlendMode: 'screen'
            }}
        />
    );
}

// Companion component for floating icons/badges
export function FloatingElement({ children, delay = 0, amplitude = 10, duration = 3 }) {
    return (
        <div
            className="animate-float-custom"
            style={{
                animation: `floatCustom ${duration}s ease-in-out infinite`,
                animationDelay: `${delay}s`,
                '--amplitude': `${amplitude}px`
            }}
        >
            {children}
            <style jsx>{`
                @keyframes floatCustom {
                    0%, 100% { transform: translateY(0); }
                    50% { transform: translateY(calc(-1 * var(--amplitude))); }
                }
            `}</style>
        </div>
    );
}

// Glitch text effect component — Pure CSS (zero JS re-renders)
export function GlitchText({ children, className = '' }) {
    return (
        <span
            className={`relative inline-block glitch-text ${className}`}
        >
            {children}
            <style>{`
                .glitch-text {
                    text-shadow: 0 0 10px rgba(0,240,255,0.3);
                    animation: glitchFlicker 7s ease-in-out infinite;
                }
                @keyframes glitchFlicker {
                    0%, 92%, 96%, 100% { text-shadow: 0 0 10px rgba(0,240,255,0.3); transform: none; }
                    93% { text-shadow: 2px 0 #ff0000, -2px 0 #00ffff, 0 0 10px rgba(0,240,255,0.5); transform: translateX(2px); }
                    94% { text-shadow: 2px 0 #ff0000, -2px 0 #00ffff, 0 0 10px rgba(0,240,255,0.5); transform: translateX(-1px); }
                    95% { text-shadow: 0 0 10px rgba(0,240,255,0.3); transform: none; }
                }
            `}</style>
        </span>
    );
}

// Typewriter effect component
export function TypewriterText({ text, speed = 50, delay = 0, onComplete }) {
    const [displayText, setDisplayText] = useState('');
    const [showCursor, setShowCursor] = useState(true);

    useEffect(() => {
        let timeoutId;
        let index = 0;

        const startTyping = () => {
            const type = () => {
                if (index < text.length) {
                    setDisplayText(text.slice(0, index + 1));
                    index++;
                    timeoutId = setTimeout(type, speed);
                } else {
                    onComplete?.();
                }
            };
            type();
        };

        const delayTimeout = setTimeout(startTyping, delay);

        // Cursor blink
        const cursorInterval = setInterval(() => {
            setShowCursor(prev => !prev);
        }, 500);

        return () => {
            clearTimeout(timeoutId);
            clearTimeout(delayTimeout);
            clearInterval(cursorInterval);
        };
    }, [text, speed, delay, onComplete]);

    return (
        <span className="font-mono">
            {displayText}
            <span
                className="inline-block w-[2px] h-[1em] bg-cyan-400 ml-1 align-middle"
                style={{ opacity: showCursor ? 1 : 0 }}
            />
        </span>
    );
}

// Countdown/Counter animation component
export function AnimatedCounter({ value, duration = 1000, prefix = '', suffix = '' }) {
    const [displayValue, setDisplayValue] = useState(0);
    const previousValue = useRef(0);

    useEffect(() => {
        const startTime = Date.now();
        const startValue = previousValue.current;
        const endValue = value;

        const animate = () => {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(elapsed / duration, 1);

            // Easing function
            const eased = 1 - Math.pow(1 - progress, 3);

            const current = startValue + (endValue - startValue) * eased;
            setDisplayValue(current);

            if (progress < 1) {
                requestAnimationFrame(animate);
            } else {
                previousValue.current = endValue;
            }
        };

        requestAnimationFrame(animate);
    }, [value, duration]);

    return (
        <span className="tabular-nums">
            {prefix}{displayValue.toFixed(1)}{suffix}
        </span>
    );
}

// Radar sweep animation for map
export function RadarSweep({ size = 200, color = 'rgba(0, 240, 255, 0.3)' }) {
    return (
        <div
            className="absolute pointer-events-none"
            style={{
                width: size,
                height: size,
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)'
            }}
        >
            <div
                className="absolute inset-0 rounded-full"
                style={{
                    background: `conic-gradient(from 0deg, transparent 0deg, ${color} 30deg, transparent 60deg)`,
                    animation: 'radarSweep 4s linear infinite'
                }}
            />
            <style jsx>{`
                @keyframes radarSweep {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }
            `}</style>
        </div>
    );
}
