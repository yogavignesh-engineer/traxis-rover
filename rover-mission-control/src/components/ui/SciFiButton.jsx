import React, { useRef, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import soundEffects from '../../utils/soundEffects';

const VARIANTS = {
  primary: {
    border: 'rgba(0, 255, 65, 0.3)',
    glow: 'rgba(0, 255, 65, 0.25)',
    text: '#00FF41',
    accent: '#00FF41',
  },
  danger: {
    border: 'rgba(255, 42, 42, 0.4)',
    glow: 'rgba(255, 42, 42, 0.3)',
    text: '#FF2A2A',
    accent: '#FF2A2A',
  },
  warning: {
    border: 'rgba(255, 184, 0, 0.35)',
    glow: 'rgba(255, 184, 0, 0.25)',
    text: '#FFB800',
    accent: '#FFB800',
  },
  ghost: {
    border: 'rgba(255, 255, 255, 0.1)',
    glow: 'rgba(255, 255, 255, 0.05)',
    text: 'rgba(224, 224, 224, 0.7)',
    accent: '#ffffff',
  },
};

export default function SciFiButton({
  children,
  onClick,
  variant = 'primary',
  size = 'md',
  disabled = false,
  className = '',
  icon: Icon,
  ...props
}) {
  const buttonRef = useRef(null);
  const [glare, setGlare] = useState({ x: 0, y: 0 });
  const [isHovered, setIsHovered] = useState(false);
  const [isPressed, setIsPressed] = useState(false);

  const v = VARIANTS[variant] || VARIANTS.primary;

  const sizes = {
    sm: { px: 'px-3', py: 'py-1.5', text: 'text-[9px]', gap: 'gap-1.5' },
    md: { px: 'px-5', py: 'py-2.5', text: 'text-[10px]', gap: 'gap-2' },
    lg: { px: 'px-7', py: 'py-3.5', text: 'text-xs', gap: 'gap-2.5' },
  };
  const sz = sizes[size] || sizes.md;

  const handleMouseMove = useCallback((e) => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setGlare({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  }, []);

  const handleClick = useCallback((e) => {
    if (disabled) return;
    setIsPressed(true);
    setTimeout(() => setIsPressed(false), 120);
    try {
      soundEffects.click?.();
      soundEffects.bassThump?.();
    } catch { /* audio not ready */ }
    onClick?.(e);
  }, [disabled, onClick]);

  return (
    <motion.button
      ref={buttonRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => { setIsHovered(false); setGlare({ x: 0, y: 0 }); }}
      onMouseDown={() => setIsPressed(true)}
      onMouseUp={() => setIsPressed(false)}
      onClick={handleClick}
      disabled={disabled}
      whileHover={disabled ? {} : { scale: 1.02 }}
      whileTap={disabled ? {} : { scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 400, damping: 25 }}
      className={`
        relative overflow-hidden cursor-pointer
        ${sz.px} ${sz.py} ${sz.text}
        font-bold tracking-[0.2em] uppercase
        transition-all duration-300
        disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:scale-100
        ${sz.gap} flex items-center justify-center
        ${className}
      `}
      style={{
        fontFamily: 'var(--font-mono)',
        color: disabled ? 'rgba(255,255,255,0.3)' : v.text,
        border: `1px solid ${disabled ? 'rgba(255,255,255,0.06)' : v.border}`,
        background: disabled
          ? 'rgba(10,10,15,0.4)'
          : isPressed
            ? `linear-gradient(135deg, ${v.glow}, rgba(10,10,15,0.8))`
            : isHovered
              ? `linear-gradient(135deg, rgba(10,10,15,0.7), rgba(6,6,12,0.9))`
              : 'rgba(10, 10, 15, 0.5)',
        boxShadow: isHovered && !disabled
          ? `0 0 20px ${v.glow}, inset 0 0 15px ${v.glow.replace('0.25', '0.08')}`
          : `0 4px 16px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.04)`,
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        outline: 'none',
        clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)',
      }}
      {...props}
    >
      {/* ─── Magnetic Glare ─── */}
      <div
        className="absolute inset-0 pointer-events-none transition-opacity duration-200"
        style={{
          opacity: isHovered ? 1 : 0,
          background: `radial-gradient(circle 70px at ${glare.x}px ${glare.y}px, ${v.glow.replace('0.25', '0.4')}, transparent 70%)`,
        }}
      />

      {/* ─── Sweeping laser line ─── */}
      <div
        className="absolute top-0 bottom-0 left-[-150%] w-1/3 pointer-events-none"
        style={{
          background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.15), transparent)',
          transform: isHovered ? 'translateX(600%)' : 'translateX(-150%)',
          transition: 'transform 0.7s ease-in-out',
          filter: 'blur(1px)',
        }}
      />

      {/* ─── Top-edge highlight ─── */}
      <div
        className="absolute top-0 left-0 right-0 h-px pointer-events-none"
        style={{
          background: isHovered
            ? `linear-gradient(90deg, transparent, ${v.accent}, transparent)`
            : 'transparent',
          opacity: isHovered ? 1 : 0,
          transition: 'opacity 0.3s ease',
        }}
      />

      {/* ─── Corner cuts (hardware aesthetic) ─── */}
      <div
        className="absolute top-0 left-0 w-2 h-2 pointer-events-none"
        style={{
          borderTop: `1px solid ${v.accent}`,
          borderLeft: `1px solid ${v.accent}`,
          opacity: isHovered ? 0.6 : 0.2,
          transition: 'opacity 0.3s ease',
        }}
      />
      <div
        className="absolute bottom-0 right-0 w-2 h-2 pointer-events-none"
        style={{
          borderBottom: `1px solid ${v.accent}`,
          borderRight: `1px solid ${v.accent}`,
          opacity: isHovered ? 0.6 : 0.2,
          transition: 'opacity 0.3s ease',
        }}
      />

      {/* ─── Content ─── */}
      <span className="relative z-10 flex items-center gap-2 whitespace-nowrap">
        {Icon && (
          <Icon
            size={size === 'sm' ? 10 : size === 'lg' ? 14 : 12}
            strokeWidth={2}
          />
        )}
        {children}
      </span>
    </motion.button>
  );
}
