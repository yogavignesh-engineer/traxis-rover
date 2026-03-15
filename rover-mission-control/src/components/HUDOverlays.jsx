import { memo } from 'react';

/**
 * HUDOverlays — Renders the atmospheric fullscreen HUD layers:
 *   1. Orbital animated grid
 *   2. Horizontal scanline sweep
 *   3. CRT scanline noise
 * All pointer-events:none, pure visual atmosphere.
 */
const HUDOverlays = memo(function HUDOverlays() {
  return (
    <>
      {/* Orbital Grid — subtle animated perspective grid across viewport */}
      <div className="orbital-grid" aria-hidden="true" />

      {/* Scanline Pass — slow horizontal beam sweeping top to bottom */}
      <div className="scanline-pass" aria-hidden="true" />

      {/* CRT Overlay — ultra-fine horizontal line noise */}
      <div className="crt-overlay" aria-hidden="true" />
    </>
  );
});

export default HUDOverlays;
