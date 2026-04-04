import React, { createContext, useContext, useState, useEffect } from 'react';
import { motion, useSpring, useMotionValue } from 'framer-motion';

const SpatialHUDContext = createContext({
  mouseX: 0,
  mouseY: 0,
  springX: null,
  springY: null
});

export const useSpatialHUD = () => useContext(SpatialHUDContext);

export default function SpatialHUD({ children }) {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const springConfig = { damping: 30, stiffness: 100 };
  const springX = useSpring(mouseX, springConfig);
  const springY = useSpring(mouseY, springConfig);

  useEffect(() => {
    const handleMouseMove = (e) => {
      const { clientX, clientY } = e;
      const { innerWidth, innerHeight } = window;
      
      // Normalize to -1 to 1
      const x = (clientX / innerWidth) * 2 - 1;
      const y = (clientY / innerHeight) * 2 - 1;
      
      mouseX.set(x);
      mouseY.set(y);
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [mouseX, mouseY]);

  return (
    <SpatialHUDContext.Provider value={{ mouseX, mouseY, springX, springY }}>
      <div className="relative w-full h-full overflow-hidden">
        {children}
      </div>
    </SpatialHUDContext.Provider>
  );
}

/**
 * Hook to apply spatial tilt to a component
 * @param {number} intensity - How much to tilt (default 10)
 */
export function useSpatialTilt(intensity = 10) {
  const { springX, springY } = useSpatialHUD();
  
  const rotateX = springY ? -springY.get() * intensity : 0;
  const rotateY = springX ? springX.get() * intensity : 0;
  
  return { rotateX, rotateY };
}
