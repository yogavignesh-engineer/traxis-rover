import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Pinned canvas section that scrubs through an image sequence on scroll.
 * @param {{ images: Image[], id: string, children: React.ReactNode }} props
 */
export default function ScrollSequence({ images, id, children }) {
    const canvasRef = useRef(null);
    const sectionRef = useRef(null);
    const frameIndexRef = useRef(0);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!images || images.length === 0) return;

        const frameCount = images.length;

        // Size canvas to viewport
        const resize = () => {
            canvas.width = window.innerWidth;
            canvas.height = window.innerHeight;
            drawFrame(frameIndexRef.current);
        };

        const drawFrame = (index) => {
            const img = images[index];
            if (!img || !img.complete) return;

            ctx.clearRect(0, 0, canvas.width, canvas.height);

            // Cover-fit the image to canvas
            const imgRatio = img.width / img.height;
            const canvasRatio = canvas.width / canvas.height;
            let drawW, drawH, drawX, drawY;

            if (canvasRatio > imgRatio) {
                drawW = canvas.width;
                drawH = canvas.width / imgRatio;
                drawX = 0;
                drawY = (canvas.height - drawH) / 2;
            } else {
                drawH = canvas.height;
                drawW = canvas.height * imgRatio;
                drawX = (canvas.width - drawW) / 2;
                drawY = 0;
            }

            ctx.drawImage(img, drawX, drawY, drawW, drawH);
        };

        // Draw first frame immediately
        resize();

        // GSAP ScrollTrigger: pin this section and scrub frames
        const trigger = ScrollTrigger.create({
            trigger: sectionRef.current,
            start: 'top top',
            end: '+=300%', // 3x viewport height of scrolling per section
            pin: true,
            scrub: 0.5,
            onUpdate: (self) => {
                const index = Math.min(
                    frameCount - 1,
                    Math.floor(self.progress * frameCount)
                );
                if (index !== frameIndexRef.current) {
                    frameIndexRef.current = index;
                    drawFrame(index);
                }
            },
        });

        window.addEventListener('resize', resize);

        return () => {
            trigger.kill();
            window.removeEventListener('resize', resize);
        };
    }, [images, id]);

    return (
        <section
            ref={sectionRef}
            id={id}
            className="relative w-full h-screen overflow-hidden"
        >
            {/* Canvas layer */}
            <canvas
                ref={canvasRef}
                className="absolute inset-0 w-full h-full"
                style={{ zIndex: 1 }}
            />

            {/* Scanline overlay */}
            <div
                className="absolute inset-0 pointer-events-none"
                style={{
                    zIndex: 2,
                    background:
                        'repeating-linear-gradient(0deg, transparent 0px, transparent 2px, rgba(0,0,0,0.08) 2px, rgba(0,0,0,0.08) 4px)',
                }}
            />

            {/* Vignette overlay */}
            <div
                className="absolute inset-0 pointer-events-none"
                style={{
                    zIndex: 3,
                    background:
                        'radial-gradient(ellipse at center, transparent 50%, rgba(5,5,5,0.7) 100%)',
                }}
            />

            {/* Content overlay (text, etc.) */}
            <div className="absolute inset-0" style={{ zIndex: 4 }}>
                {children}
            </div>
        </section>
    );
}
