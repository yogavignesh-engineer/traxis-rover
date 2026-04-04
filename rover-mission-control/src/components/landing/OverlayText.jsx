import { useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';

/**
 * Award-winning cinematic text overlay — jeskojets-inspired.
 * Large centered typography with supporting data and feature points.
 */
export default function OverlayText({
    sectionNumber,
    tagline,
    title,
    subtitle,
    features = [],
    stats = [],
    align = 'center',
}) {
    const ref = useRef(null);
    const { scrollYProgress } = useScroll({
        target: ref,
        offset: ['start end', 'end start'],
    });

    const opacity = useTransform(scrollYProgress, [0, 0.12, 0.35, 0.65], [0, 1, 1, 0]);
    const y = useTransform(scrollYProgress, [0, 0.12, 0.65, 0.85], [80, 0, 0, -60]);
    const titleScale = useTransform(scrollYProgress, [0, 0.12, 0.35], [0.92, 1, 1]);

    const alignClass =
        align === 'left'
            ? 'items-start text-left'
            : align === 'right'
                ? 'items-end text-right'
                : 'items-center text-center';

    return (
        <div
            ref={ref}
            className={`absolute inset-0 flex justify-center ${alignClass} pointer-events-none`}
            style={{ padding: '0 clamp(24px, 6vw, 120px)' }}
        >
            <motion.div style={{ opacity, y }} className="max-w-4xl w-full flex flex-col gap-0">

                {/* ── Tagline (recurring like jeskojets "We are movement") ── */}
                <motion.p
                    className="text-[10px] sm:text-xs tracking-[0.5em] uppercase mb-4 sm:mb-6"
                    style={{
                        scale: titleScale,
                        fontFamily: "'JetBrains Mono', monospace",
                        color: 'rgba(0, 240, 255, 0.4)',
                    }}
                >
                    {tagline}
                </motion.p>

                {/* ── Section Number Line ── */}
                <div className={`flex items-center gap-3 mb-3 ${align === 'right' ? 'justify-end' : align === 'left' ? 'justify-start' : 'justify-center'
                    }`}>
                    <div className="w-10 h-[1px] bg-gradient-to-r from-transparent to-[#00f0ff]/40" />
                    <span
                        className="text-[#00f0ff]/30 text-[10px] tracking-[0.4em] uppercase"
                        style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    >
                        {sectionNumber}
                    </span>
                    <div className="w-10 h-[1px] bg-gradient-to-l from-transparent to-[#00f0ff]/40" />
                </div>

                {/* ── HERO TITLE — massive, cinematic ── */}
                <motion.h2
                    className="text-4xl sm:text-6xl md:text-7xl lg:text-8xl font-black uppercase mb-4 sm:mb-6"
                    style={{
                        scale: titleScale,
                        fontFamily: "'Inter', sans-serif",
                        color: '#ffffff',
                        textShadow: '0 0 80px rgba(0,240,255,0.15)',
                        lineHeight: 0.9,
                        letterSpacing: '-0.02em',
                    }}
                >
                    {title}
                </motion.h2>

                {/* ── Decorative divider ── */}
                <div className={`flex items-center gap-2 mb-4 sm:mb-6 ${align === 'right' ? 'justify-end' : align === 'left' ? 'justify-start' : 'justify-center'
                    }`}>
                    <div className="w-6 h-[1px] bg-[#ff4d00]" />
                    <div className="w-1.5 h-1.5 rotate-45 bg-[#ff4d00]" />
                    <div className="w-16 h-[1px] bg-[#ff4d00]/30" />
                </div>

                {/* ── Subtitle — descriptive paragraph ── */}
                <p
                    className="text-sm sm:text-base md:text-lg text-white/50 leading-relaxed max-w-2xl mb-6 sm:mb-8"
                    style={{
                        fontFamily: "'Inter', sans-serif",
                        fontWeight: 300,
                        ...(align === 'center' ? { margin: '0 auto' } : {}),
                    }}
                >
                    {subtitle}
                </p>

                {/* ── Feature Points (like jeskojets feature cards) ── */}
                {features.length > 0 && (
                    <div className={`flex flex-wrap gap-4 sm:gap-6 mb-6 ${align === 'center' ? 'justify-center' : align === 'right' ? 'justify-end' : 'justify-start'
                        }`}>
                        {features.map((feat, i) => (
                            <motion.div
                                key={i}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.1 * i, duration: 0.5 }}
                                viewport={{ once: true }}
                                className="flex items-center gap-2 px-4 py-2 border border-white/[0.06] rounded-sm bg-white/[0.02] backdrop-blur-sm"
                            >
                                <div className="w-1 h-1 rounded-full bg-[#00f0ff] shadow-[0_0_6px_#00f0ff]" />
                                <span
                                    className="text-[10px] sm:text-xs text-white/40 tracking-widest uppercase"
                                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                                >
                                    {feat}
                                </span>
                            </motion.div>
                        ))}
                    </div>
                )}

                {/* ── Stats Row (big numbers like jeskojets "5000+ missions") ── */}
                {stats.length > 0 && (
                    <div className={`flex flex-wrap gap-6 sm:gap-10 mt-2 ${align === 'center' ? 'justify-center' : align === 'right' ? 'justify-end' : 'justify-start'
                        }`}>
                        {stats.map((stat, i) => (
                            <motion.div
                                key={i}
                                initial={{ opacity: 0, y: 15 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.15 * i + 0.3, duration: 0.5 }}
                                viewport={{ once: true }}
                                className="flex flex-col"
                            >
                                <span
                                    className="text-2xl sm:text-3xl md:text-4xl font-black text-[#00f0ff]"
                                    style={{
                                        fontFamily: "'Inter', sans-serif",
                                        textShadow: '0 0 20px rgba(0,240,255,0.3)',
                                    }}
                                >
                                    {stat.value}
                                </span>
                                <span
                                    className="text-[9px] sm:text-[10px] text-white/25 tracking-[0.2em] uppercase mt-1"
                                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                                >
                                    {stat.label}
                                </span>
                            </motion.div>
                        ))}
                    </div>
                )}
            </motion.div>
        </div>
    );
}
