import { useState, useEffect, useRef } from 'react';

/**
 * Preloads image sequences for scroll-bound canvas rendering.
 * @param {Array<{folder: string, count: number, prefix?: string}>} sequences
 * @returns {{ images: Object, progress: number, isLoaded: boolean }}
 */
export default function useImagePreloader(sequences) {
    const [progress, setProgress] = useState(0);
    const [isLoaded, setIsLoaded] = useState(false);
    const imagesRef = useRef({});

    useEffect(() => {
        const totalFrames = sequences.reduce((sum, s) => sum + s.count, 0);
        let loadedCount = 0;
        const imageStore = {};

        sequences.forEach((seq) => {
            const prefix = seq.prefix || 'ezgif-frame-';
            imageStore[seq.folder] = new Array(seq.count);

            for (let i = 1; i <= seq.count; i++) {
                const img = new Image();
                const padded = String(i).padStart(3, '0');
                img.src = `/${seq.folder}/${prefix}${padded}.jpg`;

                img.onload = () => {
                    imageStore[seq.folder][i - 1] = img;
                    loadedCount++;
                    setProgress(loadedCount / totalFrames);

                    if (loadedCount === totalFrames) {
                        imagesRef.current = imageStore;
                        setIsLoaded(true);
                    }
                };

                img.onerror = () => {
                    // Still count errored frames to avoid stuck loading
                    loadedCount++;
                    setProgress(loadedCount / totalFrames);
                    if (loadedCount === totalFrames) {
                        imagesRef.current = imageStore;
                        setIsLoaded(true);
                    }
                };
            }
        });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return { images: imagesRef.current, progress, isLoaded };
}
