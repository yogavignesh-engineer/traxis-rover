import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import gsap from 'gsap';
import soundEffects from '../../utils/soundEffects';

// ═══ CUSTOM ROVER MODEL FOR BOOT ANIMATION ═══
function WheelWithTread({ position, rotation, isSpinning = false }) {
    const wheelRef = useRef();
    useFrame((state, delta) => {
        if (isSpinning && wheelRef.current) {
            wheelRef.current.rotation.x += delta * 120; // Violently fast forward spin on the X-axis
        }
    });

    return (
        <group position={position} rotation={rotation}>
            <mesh position={[0, -0.2, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.08, 0.08, 0.15, 16]} />
                <meshStandardMaterial color="#c0c0c0" metalness={0.8} roughness={0.4} />
            </mesh>
            <mesh position={[0, -0.1, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <boxGeometry args={[0.18, 0.1, 0.22]} />
                <meshStandardMaterial color="#0055ff" roughness={0.7} />
            </mesh>
            <group ref={wheelRef}>
                <mesh castShadow receiveShadow>
                    <cylinderGeometry args={[0.35, 0.35, 0.18, 24]} />
                    <meshStandardMaterial color="#111" roughness={0.9} />
                </mesh>
                <mesh>
                    <cylinderGeometry args={[0.26, 0.26, 0.19, 16]} />
                    <meshStandardMaterial color="#f0f0f0" metalness={0.1} roughness={1} />
                </mesh>
                <mesh position={[0, 0.08, 0]}>
                    <cylinderGeometry args={[0.06, 0.06, 0.05, 16]} />
                    <meshStandardMaterial color="#f0f0f0" roughness={1} />
                </mesh>
                {[...Array(6)].map((_, i) => (
                    <mesh key={i} position={[0, 0.09, 0]} rotation={[0, (Math.PI * 2 / 6) * i, 0]}>
                        <boxGeometry args={[0.5, 0.02, 0.04]} />
                        <meshStandardMaterial color="#f0f0f0" roughness={1} />
                    </mesh>
                ))}
                {[...Array(5)].map((_, i) => (
                    <mesh key={i} position={[0, -0.07 + i * 0.035, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                        <torusGeometry args={[0.35, 0.02, 8, 24]} />
                        <meshStandardMaterial color="#1a1a1a" roughness={1} />
                    </mesh>
                ))}
            </group>
        </group>
    );
}

const BootRoverModel = React.forwardRef((props, ref) => {
    return (
        <group ref={ref} {...props}>
            {/* 1. BASE CHASSIS */}
            <mesh position={[0, 1.04, 0.2]} castShadow receiveShadow>
                <boxGeometry args={[0.9, 0.02, 1.6]} />
                <meshStandardMaterial color="#d4d7db" metalness={0.9} roughness={0.2} />
            </mesh>
            <mesh position={[-0.43, 1.02, 0.2]} castShadow receiveShadow>
                <boxGeometry args={[0.04, 0.06, 1.6]} />
                <meshStandardMaterial color="#d4d7db" metalness={0.9} roughness={0.3} />
            </mesh>
            <mesh position={[0.43, 1.02, 0.2]} castShadow receiveShadow>
                <boxGeometry args={[0.04, 0.06, 1.6]} />
                <meshStandardMaterial color="#d4d7db" metalness={0.9} roughness={0.3} />
            </mesh>
            <mesh position={[0, 1.02, 0.98]} castShadow receiveShadow>
                <boxGeometry args={[0.9, 0.06, 0.04]} />
                <meshStandardMaterial color="#d4d7db" metalness={0.9} roughness={0.3} />
            </mesh>

            {/* 2. SUSPENSION MOUNTS */}
            <mesh position={[-0.45, 0.95, -0.2]} castShadow>
                <boxGeometry args={[0.06, 0.15, 0.2]} />
                <meshStandardMaterial color="#d0d0d0" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[0.45, 0.95, -0.2]} castShadow>
                <boxGeometry args={[0.06, 0.15, 0.2]} />
                <meshStandardMaterial color="#d0d0d0" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[-0.45, 0.9, -0.2]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.03, 0.03, 0.1, 16]} />
                <meshStandardMaterial color="#fff" metalness={0.9} />
            </mesh>
            <mesh position={[0.45, 0.9, -0.2]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.03, 0.03, 0.1, 16]} />
                <meshStandardMaterial color="#fff" metalness={0.9} />
            </mesh>

            {/* 3. ROCKER-BOGIE ARMS */}
            <group position={[0, 0.65, -0.475]} rotation={[0.74, 0, 0]}>
                <mesh position={[-0.55, 0, 0]} castShadow receiveShadow>
                    <boxGeometry args={[0.08, 0.82, 0.08]} />
                    <meshStandardMaterial color="#2a1610" metalness={0.6} roughness={0.7} />
                </mesh>
                <mesh position={[0.55, 0, 0]} castShadow receiveShadow>
                    <boxGeometry args={[0.08, 0.82, 0.08]} />
                    <meshStandardMaterial color="#2a1610" metalness={0.6} roughness={0.7} />
                </mesh>
            </group>
            <group position={[0, 0.55, 0.235]} rotation={[-1.25, 0, 0]}>
                <mesh position={[-0.55, 0, 0]} castShadow receiveShadow>
                    <boxGeometry args={[0.08, 1.29, 0.08]} />
                    <meshStandardMaterial color="#2a1610" metalness={0.6} roughness={0.7} />
                </mesh>
                <mesh position={[0.55, 0, 0]} castShadow receiveShadow>
                    <boxGeometry args={[0.08, 1.29, 0.08]} />
                    <meshStandardMaterial color="#2a1610" metalness={0.6} roughness={0.7} />
                </mesh>
            </group>

            {/* 4. TURNBUCKLE */}
            <mesh position={[-0.5, 0.98, 0.9]} castShadow>
                <boxGeometry args={[0.02, 0.1, 0.1]} />
                <meshStandardMaterial color="#d0d0d0" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[0.5, 0.98, 0.9]} castShadow>
                <boxGeometry args={[0.02, 0.1, 0.1]} />
                <meshStandardMaterial color="#d0d0d0" metalness={0.8} roughness={0.3} />
            </mesh>
            <group position={[0, 0.65, 0.875]} rotation={[-0.08, 0, 0]}>
                <mesh position={[-0.5, 0, 0]} castShadow>
                    <cylinderGeometry args={[0.012, 0.012, 0.6, 8]} />
                    <meshStandardMaterial color="silver" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh position={[0.5, 0, 0]} castShadow>
                    <cylinderGeometry args={[0.012, 0.012, 0.6, 8]} />
                    <meshStandardMaterial color="silver" metalness={0.9} roughness={0.2} />
                </mesh>
            </group>

            {/* 5. WHEELS */}
            <WheelWithTread position={[-0.7, 0.35, 0.85]} rotation={[0, 0, Math.PI / 2]} isSpinning={props.isSpinning} />
            <WheelWithTread position={[0.7, 0.35, 0.85]} rotation={[0, Math.PI, Math.PI / 2]} isSpinning={props.isSpinning} />
            <WheelWithTread position={[-0.7, 0.35, -0.75]} rotation={[0, 0, Math.PI / 2]} isSpinning={props.isSpinning} />
            <WheelWithTread position={[0.7, 0.35, -0.75]} rotation={[0, Math.PI, Math.PI / 2]} isSpinning={props.isSpinning} />

            {/* 6. PAYLOAD DECK */}
            <mesh position={[0, 1.15, -0.1]} castShadow receiveShadow>
                <boxGeometry args={[0.45, 0.2, 0.8]} />
                <meshStandardMaterial color="#0066ee" roughness={0.7} />
            </mesh>
            <mesh position={[0, 1.08, 0.1]} castShadow>
                <boxGeometry args={[0.3, 0.05, 0.5]} />
                <meshStandardMaterial color="#15552b" metalness={0.2} roughness={0.9} />
            </mesh>

            {/* 7. FRONT SONAR SENSOR SYSTEM */}
            <group position={[-0.15, 1.2, 0.85]}>
                <mesh position={[0, 0, 0]} castShadow>
                    <boxGeometry args={[0.25, 0.12, 0.02]} />
                    <meshStandardMaterial color="#0033cc" roughness={0.8} />
                </mesh>
                <mesh position={[-0.08, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                    <cylinderGeometry args={[0.05, 0.05, 0.08, 16]} />
                    <meshStandardMaterial color="silver" metalness={0.9} roughness={0.3} />
                    <pointLight ref={props.eyeLightLeft} color="#00E5FF" intensity={0} distance={5} decay={2} />
                    <mesh ref={props.eyeMeshLeft} position={[0, 0.04, 0]}>
                        <cylinderGeometry args={[0.04, 0.04, 0.005, 16]} />
                        <meshBasicMaterial color="#00E5FF" transparent opacity={0} />
                    </mesh>
                </mesh>
                <mesh position={[0.08, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                    <cylinderGeometry args={[0.05, 0.05, 0.08, 16]} />
                    <meshStandardMaterial color="silver" metalness={0.9} roughness={0.3} />
                    <pointLight ref={props.eyeLightRight} color="#00E5FF" intensity={0} distance={5} decay={2} />
                    <mesh ref={props.eyeMeshRight} position={[0, 0.04, 0]}>
                        <cylinderGeometry args={[0.04, 0.04, 0.005, 16]} />
                        <meshBasicMaterial color="#00E5FF" transparent opacity={0} />
                    </mesh>
                </mesh>
            </group>
        </group>
    );
});

function CinematicDirector({ onComplete, setPhase }) {
    const { camera, scene } = useThree();

    // Refs
    const roverGroup = useRef();
    const eyeLightLeft = useRef();
    const eyeLightRight = useRef();
    const eyeMeshLeft = useRef();
    const eyeMeshRight = useRef();
    const spotlight = useRef();
    const ambientLight = useRef();

    // FIX: Block re-initializing timeline due to React re-renders on state setPhase
    const initRef = useRef(false);

    const [isSpinning, setIsSpinning] = useState(false);

    useEffect(() => {
        if (initRef.current) return;
        initRef.current = true;

        // Init Camera - Extreme low macro angle
        camera.position.set(-1.0, 0.2, 1.8);
        camera.fov = 35; // Cinematic tight FOV
        camera.lookAt(-0.5, 0.6, 0.8);
        camera.updateProjectionMatrix();
        scene.background = new THREE.Color('#000000');
        scene.fog = new THREE.FogExp2('#000000', 0.15); // Add thick atmospheric fog

        const tl = gsap.timeline();

        // --- PHASE 1: The Dark Room Prowl (0 - 2s) ---
        setPhase(1);
        // Single harsh cold-white spotlight kicks on rapidly
        tl.to(spotlight.current, {
            intensity: 8,
            duration: 0.05,
            ease: "power4.out"
        }, 0.2);

        // Camera smoothly glides around the front chassis
        tl.to(camera.position, {
            x: 0,
            y: 0.6,
            z: 3.5,
            duration: 1.8,
            ease: "power2.inOut",
            onUpdate: () => camera.lookAt(0, 0.5, 0)
        }, 0.2);

        // --- PHASE 2: The Awakening (2.0 - 3.2s) ---
        tl.call(() => {
            setPhase(2);
            soundEffects.ignitionDrop();
        }, [], 2.0);

        // Ambient glow kicks in, fog changes color slightly
        tl.to(ambientLight.current, {
            intensity: 1.2,
            duration: 0.8,
            ease: "power2.out"
        }, 2.0);

        // Eyes flash on violently
        tl.to(eyeLightLeft.current, { intensity: 20, duration: 0.05 }, 2.0);
        tl.to(eyeLightRight.current, { intensity: 20, duration: 0.05 }, 2.0);
        tl.to(eyeMeshLeft.current.material, { opacity: 1, duration: 0.05 }, 2.0);
        tl.to(eyeMeshRight.current.material, { opacity: 1, duration: 0.05 }, 2.0);

        // Camera drops super low for hero shot
        tl.to(camera.position, {
            x: 0,
            y: 0.1,
            z: 2.5,
            duration: 1.2,
            ease: "circ.inOut",
            onUpdate: () => camera.lookAt(0, 0.8, 0)
        }, 2.0);

        // FOV wide for hero shot
        tl.to(camera, {
            fov: 65,
            duration: 1.2,
            ease: "circ.inOut",
            onUpdate: () => camera.updateProjectionMatrix()
        }, 2.0);

        // --- PHASE 3: The Dolly Zoom & Launch (3.2 - 4.5s) ---
        tl.call(() => {
            setPhase(3);
            setIsSpinning(true);
            soundEffects.powerUpSweep();
        }, [], 3.2);

        // Hitchcock Dolly Zoom: Pull back while zooming in FOV
        tl.to(camera.position, {
            z: 14,
            y: 2.0,
            duration: 1.3,
            ease: "power4.in",
            onUpdate: () => camera.lookAt(0, 0.5, 0)
        }, 3.2);

        tl.to(camera, {
            fov: 10, // Extreme tunnel vision
            duration: 1.3,
            ease: "power4.in",
            onUpdate: () => camera.updateProjectionMatrix()
        }, 3.2);

        // Rover launches forward violently
        tl.to(roverGroup.current.position, {
            z: 8.5,
            duration: 1.3,
            ease: "power4.in"
        }, 3.2);

        // --- PHASE 4: The Impact & Shatter (4.5 - 5.0s) ---
        tl.call(() => {
            setPhase(4);
            setIsSpinning(false);
            soundEffects.shatterImpact();
        }, [], 4.5);

        // Chassis violently dips forward on heavy brakes
        tl.to(roverGroup.current.rotation, {
            x: THREE.MathUtils.degToRad(35),
            duration: 0.03,
            ease: "power2.out"
        }, 4.5);

        // Rebound
        tl.to(roverGroup.current.rotation, {
            x: 0,
            duration: 0.6,
            ease: "elastic.out(1.5, 0.2)"
        }, 4.53);

        // Brutal Camera Shake & Flash
        tl.to(ambientLight.current, { intensity: 8, duration: 0.05, yoyo: true, repeat: 1 }, 4.5);
        tl.to(camera.position, {
            x: "+=0.8",
            y: "+=0.8",
            yoyo: true,
            repeat: 11,
            duration: 0.03
        }, 4.5);

        tl.call(() => {
            if (onComplete) onComplete();
        }, [], 4.9);

    }, [camera, scene, onComplete, setPhase]);

    return (
        <group>
            {/* The dramatic lighting rig */}
            <ambientLight ref={ambientLight} intensity={0} color="#00E5FF" />
            <spotLight
                ref={spotlight}
                color="#ffffff"
                intensity={0}
                position={[-2, 1.5, 2]}
                angle={0.6}
                penumbra={0.2}
                castShadow
            />
            {/* Backlight for silhouette */}
            <spotLight
                color="#00E5FF"
                intensity={2}
                position={[0, 2, -4]}
                angle={0.8}
                penumbra={0.5}
            />

            <BootRoverModel
                ref={roverGroup}
                isSpinning={isSpinning}
                eyeLightLeft={eyeLightLeft}
                eyeLightRight={eyeLightRight}
                eyeMeshLeft={eyeMeshLeft}
                eyeMeshRight={eyeMeshRight}
            />

            {/* Glossy cinematic floor */}
            <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                <planeGeometry args={[100, 100]} />
                <meshStandardMaterial color="#020202" roughness={0.1} metalness={0.9} />
            </mesh>

            {/* Background grid representing the digital world */}
            <gridHelper args={[50, 50, '#00E5FF', '#002233']} position={[0, -0.01, 0]} />
        </group>
    );
}

// ═══ PURE AWWWARDS-STYLE TYPOGRAPHY OVERLAY ═══
function CinematicHUD({ phase }) {
    return (
        <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-8 overflow-hidden font-mono uppercase text-[#00E5FF]">
            {/* Top Bar */}
            <motion.div
                initial={{ y: -50, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 1, delay: 0.5 }}
                className="flex justify-between items-start mix-blend-screen"
            >
                <div className="flex flex-col gap-1">
                    <span className="text-4xl font-display font-black tracking-[0.2em] leading-none drop-shadow-[0_0_15px_rgba(0,229,255,0.8)]">
                        TRAXIS<span className="text-white">OS</span>
                    </span>
                    <span className="text-xs tracking-widest opacity-60">Mk-1 Neural Core Initialization</span>
                </div>

                <div className="text-right flex flex-col gap-1 items-end">
                    <span className="text-[10px] tracking-[0.3em] opacity-50">SYSTEM BUILD 8.4.22</span>
                    <div className="flex gap-2 items-center">
                        <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse shadow-[0_0_10px_red]"></div>
                        <span className="text-xs tracking-widest text-red-500">REC</span>
                    </div>
                </div>
            </motion.div>

            {/* Center Reticle (Appears in Phase 2) */}
            <AnimatePresence>
                {phase >= 2 && (
                    <motion.div
                        initial={{ scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 0.3 }}
                        exit={{ scale: 2, opacity: 0 }}
                        transition={{ duration: 0.6, ease: "backOut" }}
                        className="absolute inset-0 flex items-center justify-center pointer-events-none mix-blend-screen"
                    >
                        <div className="w-96 h-96 border-[0.5px] border-[#00E5FF] rounded-full relative animate-[spin_8s_linear_infinite]">
                            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1px] h-6 bg-[#00E5FF]"></div>
                            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[1px] h-6 bg-[#00E5FF]"></div>
                            <div className="absolute left-0 top-1/2 -translate-y-1/2 w-6 h-[1px] bg-[#00E5FF]"></div>
                            <div className="absolute right-0 top-1/2 -translate-y-1/2 w-6 h-[1px] bg-[#00E5FF]"></div>
                            {/* Inner ring */}
                            <div className="absolute top-4 left-4 right-4 bottom-4 border-[0.5px] border-[#00E5FF]/30 rounded-full border-dashed"></div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Bottom Data Stream */}
            <motion.div
                initial={{ y: 50, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 1, delay: 1 }}
                className="flex justify-between items-end mix-blend-screen"
            >
                <div className="flex flex-col gap-1 w-64">
                    <div className="h-[1px] w-full bg-[#00E5FF]/30 relative overflow-hidden mb-2">
                        <motion.div
                            className="absolute top-0 left-0 h-full bg-[#00E5FF] shadow-[0_0_10px_#00E5FF]"
                            initial={{ width: "0%" }}
                            animate={{ width: phase >= 3 ? "100%" : (phase === 2 ? "60%" : "20%") }}
                            transition={{ duration: 0.5 }}
                        />
                    </div>
                    <span className="text-[10px] tracking-widest text-white/80">
                        {phase === 1 && "> PROWLING SENSORS..."}
                        {phase === 2 && "> IGNITION SEQUENCED."}
                        {phase >= 3 && "> KINEMATIC DRIVE ACTIVE."}
                    </span>
                    {phase >= 3 && (
                        <span className="text-[8px] tracking-[0.4em] text-[#00E5FF] mt-1 animate-pulse">
                            VELOCITY: MAX
                        </span>
                    )}
                </div>

                <div className="text-right">
                    <span className="text-6xl font-display font-black tracking-tighter opacity-20">
                        {phase === 1 ? "01" : phase === 2 ? "02" : "03"}
                    </span>
                </div>
            </motion.div>

            {/* Cinematic Glitch & Chromatic Aberration on Impact */}
            <AnimatePresence>
                {phase === 4 && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: [0, 1, 0.8, 1, 0] }}
                        transition={{ duration: 0.3, times: [0, 0.1, 0.2, 0.3, 1] }}
                        className="absolute inset-0 pointer-events-none"
                    >
                        <div className="absolute inset-0 bg-white mix-blend-difference" />
                        {/* Fake Chromatic Aberration layers */}
                        <div className="absolute inset-0 translate-x-2 bg-red-500/30 mix-blend-screen" />
                        <div className="absolute inset-0 -translate-x-2 bg-cyan-500/30 mix-blend-screen" />
                    </motion.div>
                )}
            </AnimatePresence>

            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_30%,rgba(0,0,0,0.9)_100%)] pointer-events-none mix-blend-multiply overlay-vignette" />
            <div className="absolute inset-0 scanlines opacity-30 pointer-events-none" />
        </div>
    );
}

export default function BootSequence({ onComplete }) {
    const [isShattered, setIsShattered] = useState(false);
    const [phase, setPhase] = useState(0);

    const handleShatter = useCallback(() => {
        setIsShattered(true);
        setTimeout(() => onComplete(), 400); // Wait for the transition
    }, [onComplete]);

    return (
        <AnimatePresence>
            {!isShattered && (
                <motion.div
                    exit={{ opacity: 0, scale: 1.2, filter: 'blur(40px) brightness(4) saturate(0)' }}
                    transition={{ duration: 0.5, ease: "power3.in" }}
                    className="fixed inset-0 z-[9999] bg-black overflow-hidden select-none"
                    style={{ cursor: 'none' }}
                >
                    <CinematicHUD phase={phase} />
                    <Canvas shadows dpr={[1, 2]} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.8 }}>
                        <CinematicDirector onComplete={handleShatter} setPhase={setPhase} />
                    </Canvas>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
