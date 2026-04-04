/**
 * ═══════════════════════════════════════════════════════════════════
 * 🤖 ROVER 3D ELITE — High-Fidelity Digital Twin with LiDAR Cloud
 * ═══════════════════════════════════════════════════════════════════
 * Features:
 * - Live 3D model with ESP32 heading mapped to Y-rotation
 * - Pitch/Roll from IMU data for terrain tilt 
 * - Simulated LiDAR point cloud showing obstacle environment
 * - Grid floor with depth fog
 * - Scanline HUD overlays
 */

import React, { useRef, useMemo, useEffect, memo } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows, Sparkles, Grid } from '@react-three/drei';
import { EffectComposer, Bloom, Noise } from '@react-three/postprocessing';
import * as THREE from 'three';
import useRoverStore from '../../stores/useRoverStore';

// ═══════════════════════════════════════════════════════════════════
// 🛡️ ZUSTAND useFrame BYPASS — All 3D sub-components read telemetry
// from the Zustand store imperatively via useRoverStore.getState()
// inside useFrame(). This means React NEVER re-renders the Canvas
// children — the GPU loop drives all animation at 60fps, while
// telemetry data arrives at 10Hz into the store (zero React overhead).
// ═══════════════════════════════════════════════════════════════════

// Stable wire positions for the breadboard wire nest (seeded RNG)
const WIRE_POSITIONS = Array.from({ length: 15 }, (_, i) => {
    const rng = (s) => { const x = Math.sin(s) * 43758.5453; return x - Math.floor(x); };
    return [-0.15 + rng(i) * 0.3, 1.12 + rng(i + 50) * 0.08, 0.5 + rng(i + 100) * 0.2];
});
const WIRE_ROTATIONS = Array.from({ length: 15 }, (_, i) => {
    const rng = (s) => { const x = Math.sin(s) * 43758.5453; return x - Math.floor(x); };
    return [rng(i + 200) * Math.PI, rng(i + 300) * Math.PI, 0];
});



// ═══ WHEEL WITH TREAD (Custom White Rims, Big Treads) ═══
// ⚡ ZERO REACT RE-RENDERS — reads isMoving from store in useFrame
function WheelWithTread({ position, isLeft = true }) {
  const spinRef = useRef();
  useFrame((state, delta) => {
    if (!spinRef.current) return;
    const { speed = 0, status = 'IDLE' } = useRoverStore.getState().telemetry;
    if (status === 'MOVING' || speed > 0.1) {
      // Rotate on the wheel's local axle (Y axis of the spinRef group)
      spinRef.current.rotation.y += delta * (isLeft ? 10 : -10);
    }
  });

  return (
    <group position={position} rotation={[0, 0, isLeft ? -Math.PI / 2 : Math.PI / 2]}>
      {/* ══ DC MOTOR & GEARBOX (Pointed Inwards towards chassis) ══ */}
      <group position={[0, 0.22, 0]}>
        {/* Silver Motor Canister */}
        <mesh position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.08, 0.15, 16]} />
          <meshStandardMaterial color="#c0c0c0" metalness={0.8} roughness={0.4} />
        </mesh>
        {/* Blue Plastic Gearbox Cap */}
        <mesh position={[0, 0.12, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <boxGeometry args={[0.18, 0.1, 0.22]} />
          <meshStandardMaterial color="#0055ff" roughness={0.7} />
        </mesh>
      </group>

      {/* ══ SPINNING WHEEL SYSTEM (Outwards from chassis) ══ */}
      <group ref={spinRef}>
        {/* BLACK TIRE BASE */}
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[0.35, 0.35, 0.22, 24]} />
          <meshStandardMaterial color="#111" roughness={0.9} />
        </mesh>
        {/* WHITE PLASTIC RIM */}
        <mesh>
          <cylinderGeometry args={[0.26, 0.26, 0.23, 16]} />
          <meshStandardMaterial color="#f0f0f0" metalness={0.1} roughness={1} />
        </mesh>
        {/* HUB & SPOKES (Always on the outer side relative to local axle dir) */}
        <mesh position={[0, -0.1, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 0.05, 16]} />
          <meshStandardMaterial color="#f0f0f0" roughness={1} />
        </mesh>
        {[...Array(6)].map((_, i) => (
          <mesh key={i} position={[0, -0.11, 0]} rotation={[0, (Math.PI * 2 / 6) * i, 0]}>
            <boxGeometry args={[0.5, 0.02, 0.04]} />
            <meshStandardMaterial color="#f0f0f0" roughness={1} />
          </mesh>
        ))}
        {/* TRACTOR TREADS */}
        {[...Array(6)].map((_, i) => (
          <mesh key={i} position={[0, -0.09 + i * 0.035, 0]} castShadow>
            <torusGeometry args={[0.35, 0.015, 8, 24]} />
            <meshStandardMaterial color="#1a1a1a" roughness={1} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

// ═══ EXACT PHYSICAL 3D ROVER MODEL ═══
// ⚡ ZUSTAND useFrame BYPASS — heading, pitch, roll, isMoving all read
// from store.getState() inside the GPU loop. React NEVER touches this component
// after initial mount. Smooth 60fps lerping with zero reconciliation cost.
function RoverModel() {
  const groupRef = useRef();

  // 🏎️ SOFTWARE PHYSICS ENGINE STATE
  const physicsRef = useRef({ lastSpeed: 0, lastHeading: 0, pitchVel: 0, rollVel: 0 });

  useFrame((state, delta) => {
    if (!groupRef.current) return;

    // ⚡ IMPERATIVE STORE READ
    const { heading = 0, pitch = 0, roll = 0, speed = 0, status = 'IDLE' } = useRoverStore.getState().telemetry;
    const isMoving = status === 'MOVING' || speed > 0.1;

    // --- 🏎️ SOFTWARE PHYSICS COMPUTATION ---
    const safeDelta = Math.min(delta, 0.1);
    const accel = (speed - physicsRef.current.lastSpeed) / safeDelta;

    let headingDiff = heading - physicsRef.current.lastHeading;
    if (headingDiff > 180) headingDiff -= 360;
    if (headingDiff < -180) headingDiff += 360;
    const angularVel = headingDiff / safeDelta;

    physicsRef.current.lastSpeed = speed;
    physicsRef.current.lastHeading = heading;

    const simPitchTarget = isMoving ? Math.max(Math.min(accel * -6, 12), -12) : 0;
    physicsRef.current.pitchVel = THREE.MathUtils.lerp(physicsRef.current.pitchVel, simPitchTarget, 4 * safeDelta);

    const simRollTarget = isMoving ? Math.max(Math.min(angularVel * 0.3, 15), -15) : 0;
    physicsRef.current.rollVel = THREE.MathUtils.lerp(physicsRef.current.rollVel, simRollTarget, 4 * safeDelta);

    const targetYaw = THREE.MathUtils.degToRad(-heading);
    groupRef.current.rotation.y = THREE.MathUtils.lerp(groupRef.current.rotation.y, targetYaw, 0.1);

    const finalPitch = THREE.MathUtils.degToRad((pitch * 0.5) + physicsRef.current.pitchVel);
    groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, finalPitch, 0.1);

    const finalRoll = THREE.MathUtils.degToRad((roll * 0.5) + physicsRef.current.rollVel);
    groupRef.current.rotation.z = THREE.MathUtils.lerp(groupRef.current.rotation.z, finalRoll, 0.1);

    // Vibration when moving
    if (isMoving) {
      groupRef.current.position.y = Math.sin(state.clock.elapsedTime * 25) * 0.015;
    } else {
      // ═══ PHASE 3: SUSPENSION IDLE BREATHING ═══
      // Slower, more visible 2mm float simulates suspension idle
      groupRef.current.position.y = Math.sin(state.clock.elapsedTime * 1.5) * 0.008;
    }
  });

  return (
    <group ref={groupRef}>

      {/* ═══ 1. BASE CHASSIS (Overhanging Aluminum Plate) ═══ */}
      {/* The main platform is pushed forward, leaving the rear wheel sticking out */}
      <mesh position={[0, 1.04, 0.2]} castShadow receiveShadow>
        {/* Dimensions: 0.9m wide, 0.02m thick, 1.6m long */}
        <boxGeometry args={[0.9, 0.02, 1.6]} />
        <meshStandardMaterial color="#d4d7db" metalness={0.9} roughness={0.2} />
      </mesh>
      {/* Side structural ribs (C-channels along the edge) */}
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

      {/* ═══ 2. SUSPENSION MOUNTS (Main Pivots) ═══ */}
      {/* Silver Pivot Brackets joining the main arm to the underside of the deck */}
      <mesh position={[-0.45, 0.95, -0.2]} castShadow>
        <boxGeometry args={[0.06, 0.15, 0.2]} />
        <meshStandardMaterial color="#d0d0d0" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0.45, 0.95, -0.2]} castShadow>
        <boxGeometry args={[0.06, 0.15, 0.2]} />
        <meshStandardMaterial color="#d0d0d0" metalness={0.8} roughness={0.3} />
      </mesh>
      {/* Giant Hinge Bolts inside the pivot */}
      <mesh position={[-0.45, 0.9, -0.2]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.03, 0.03, 0.1, 16]} />
        <meshStandardMaterial color="#fff" metalness={0.9} />
      </mesh>
      <mesh position={[0.45, 0.9, -0.2]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.03, 0.03, 0.1, 16]} />
        <meshStandardMaterial color="#fff" metalness={0.9} />
      </mesh>

      {/* ═══ 3. ROCKER-BOGIE ARMS (The inverted "V" shape) ═══ */}
      {/* Dark brown steel square tubing */}

      {/* MAIN ARM (Rear Leg): Connects from top pivot down to Rear Wheel */}
      {/* Length 0.82m, Angle 42° (0.74 rad) from vertical */}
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

      {/* Pivot Joint connecting Front Arm to Main Arm (Lower down and slightly back) */}
      <mesh position={[-0.58, 0.75, -0.38]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.025, 0.025, 0.1, 16]} />
        <meshStandardMaterial color="silver" metalness={1} />
      </mesh>
      <mesh position={[0.58, 0.75, -0.38]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.025, 0.025, 0.1, 16]} />
        <meshStandardMaterial color="silver" metalness={1} />
      </mesh>

      {/* FRONT ARM: Connects heavily from the Main Arm mid-pivot down to the Front Wheel */}
      {/* Length 1.29m, Very shallow angle 72° (-1.25 rad) from vertical */}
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

      {/* ═══ 4. FRONT TURNBUCKLE TIE RODS ═══ */}
      {/* Structural anchors from front tip of plate down to the front wheel mounts */}
      {/* Front Tip Silver Brackets */}
      <mesh position={[-0.5, 0.98, 0.9]} castShadow>
        <boxGeometry args={[0.02, 0.1, 0.1]} />
        <meshStandardMaterial color="#d0d0d0" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0.5, 0.98, 0.9]} castShadow>
        <boxGeometry args={[0.02, 0.1, 0.1]} />
        <meshStandardMaterial color="#d0d0d0" metalness={0.8} roughness={0.3} />
      </mesh>
      {/* Thin silver threaded rods dropping mostly straight down */}
      {/* Angle 4° (0.08 rad), Length ~0.6m */}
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

      {/* Center Turnbuckle adjustment nuts */}
      <mesh position={[-0.5, 0.65, 0.875]}>
        <cylinderGeometry args={[0.025, 0.025, 0.08, 6]} />
        <meshStandardMaterial color="#fff" metalness={0.6} />
      </mesh>
      <mesh position={[0.5, 0.65, 0.875]}>
        <cylinderGeometry args={[0.025, 0.025, 0.08, 6]} />
        <meshStandardMaterial color="#fff" metalness={0.6} />
      </mesh>

      {/* ═══ 5. WHEELS & MOTORS ═══ */}
      {/* Front Wheels mount to the front suspension arms (z-offset 0.85 approx) */}
      <WheelWithTread position={[-0.65, 0.35, 0.88]} isLeft={true} />
      <WheelWithTread position={[0.65, 0.35, 0.88]} isLeft={false} />
      {/* Rear Wheels mount to the primary rocker arms (z-offset -0.75 approx) */}
      <WheelWithTread position={[-0.65, 0.35, -0.85]} isLeft={true} />
      <WheelWithTread position={[0.65, 0.35, -0.85]} isLeft={false} />

      {/* ═══ 6. PAYLOAD DECK (Accurate Electronics) ═══ */}

      {/* Giant Blue LiPo Battery Pack (Center/Rear) */}
      <mesh position={[0, 1.15, -0.1]} castShadow receiveShadow>
        <boxGeometry args={[0.45, 0.2, 0.8]} />
        <meshStandardMaterial color="#0066ee" roughness={0.7} />
      </mesh>

      {/* Battery Cables (Thick Red & Black curving wires) */}
      <mesh position={[-0.1, 1.15, -0.6]} rotation={[-0.5, -0.5, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 0.5]} />
        <meshStandardMaterial color="#ff0000" />
      </mesh>
      <mesh position={[0.1, 1.15, -0.6]} rotation={[-0.5, 0.5, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 0.5]} />
        <meshStandardMaterial color="#111" />
      </mesh>

      {/* Breadboard & Wire Nest (Rainbow clump) */}
      <mesh position={[0, 1.08, 0.5]} castShadow>
        <boxGeometry args={[0.4, 0.04, 0.3]} />
        <meshStandardMaterial color="#ffffff" roughness={0.8} />
      </mesh>
      {WIRE_POSITIONS.map((wp, i) => (
        <mesh key={i} position={wp} rotation={WIRE_ROTATIONS[i]}>
          <cylinderGeometry args={[0.005, 0.005, 0.2]} />
          <meshStandardMaterial color={["#ff0000", "#ffcc00", "#00ffcc", "#0055ff", "#00cc22"][i % 5]} />
        </mesh>
      ))}

      {/* Arduino Microcontroller & Motor Shield (Stacked PCBs) */}
      <mesh position={[0, 1.08, 0.1]} castShadow>
        <boxGeometry args={[0.3, 0.05, 0.5]} />
        <meshStandardMaterial color="#15552b" metalness={0.2} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.15, 0.1]} castShadow>
        <boxGeometry args={[0.25, 0.05, 0.4]} />
        <meshStandardMaterial color="#111" roughness={0.8} />
      </mesh>
      {/* Giant Heatsink strictly on Motor Driver */}
      <mesh position={[-0.05, 1.2, 0.15]} castShadow>
        <boxGeometry args={[0.1, 0.08, 0.1]} />
        <meshStandardMaterial color="silver" metalness={0.9} />
      </mesh>

      {/* ═══ 7. FRONT SONAR SENSOR SYSTEM ═══ */}
      {/* Two upright SG90 Blue Micro Servos side by side */}
      <mesh position={[-0.15, 1.1, 0.8]} castShadow>
        <boxGeometry args={[0.08, 0.15, 0.15]} />
        <meshStandardMaterial color="#0055ff" roughness={0.6} />
      </mesh>
      <mesh position={[0.15, 1.1, 0.8]} castShadow>
        <boxGeometry args={[0.08, 0.15, 0.15]} />
        <meshStandardMaterial color="#0055ff" roughness={0.6} />
      </mesh>

      {/* Ultrasonic Sensor HC-SR04 mounted on Left Servo */}
      <group position={[-0.15, 1.2, 0.85]}>
        {/* Blue PCB */}
        <mesh position={[0, 0, 0]} castShadow>
          <boxGeometry args={[0.25, 0.12, 0.02]} />
          <meshStandardMaterial color="#0033cc" roughness={0.8} />
        </mesh>
        {/* Left Silver Cylinder Eye */}
        <mesh position={[-0.08, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 0.08, 16]} />
          <meshStandardMaterial color="silver" metalness={0.9} roughness={0.3} />
        </mesh>
        {/* Right Silver Cylinder Eye */}
        <mesh position={[0.08, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 0.08, 16]} />
          <meshStandardMaterial color="silver" metalness={0.9} roughness={0.3} />
        </mesh>
      </group>

    </group>
  );
}

// ═══ GROUND GRID — INFINITELY SCROLLING ═══
function TacticalGrid() {
  const gridRef = useRef();
  const speedScale = 0.5; // Visual scaling factor for perceived speed
  
  useFrame((state, delta) => {
    if (!gridRef.current) return;
    const { speed = 0, status = 'IDLE' } = useRoverStore.getState().telemetry;
    
    // Animate grid infinitely by moving its position.z modulo the cell size (1)
    if (status === 'MOVING' || speed > 0.1) {
      gridRef.current.position.z += speed * speedScale * delta;
      // Wrap back cleanly
      if (gridRef.current.position.z > 1) {
        gridRef.current.position.z -= 1;
      }
    }
  });

  return (
    <group ref={gridRef}>
      <Grid
        position={[0, 0, 0]}
        args={[40, 40]}
        cellSize={1}
        cellThickness={0.8}
        cellColor="#005577"
        sectionSize={5}
        sectionThickness={1.5}
        sectionColor="var(--tx-cyan)"
        fadeDistance={25}
        fadeStrength={2.0}
        infiniteGrid
      />
    </group>
  );
}

// ═══ DRAMATIC CINEMATIC LIGHTING SYSTEM ═══
function RealtimeLighting() {
  const { scene } = useThree();
  const lightRef = useRef();
  const hemRef = useRef();
  const obsRef = useRef();

  useFrame((state, delta) => {
    // Determine Time of Day colors from user's local system time
    const hour = new Date().getHours();
    let skyColor, groundColor, dirColor, dIntensity, fogDensity;

    if (hour >= 5 && hour < 8) {
      skyColor = '#ff5e3a'; groundColor = '#1a0d00'; dirColor = '#ffcc88'; dIntensity = 2.5; fogDensity = 0.03;
    } else if (hour >= 8 && hour < 17) {
      skyColor = '#0088ff'; groundColor = '#0a1a0f'; dirColor = '#ffffff'; dIntensity = 3.0; fogDensity = 0.015;
    } else if (hour >= 17 && hour < 19) {
      skyColor = '#600040'; groundColor = '#1a000d'; dirColor = '#ff4400'; dIntensity = 3.0; fogDensity = 0.04;
    } else {
      skyColor = '#020510'; groundColor = '#000000'; dirColor = '#2040ff'; dIntensity = 0.8; fogDensity = 0.05;
    }

    // Apply to scene background and fog safely
    scene.background = scene.background || new THREE.Color();
    scene.background.lerp(new THREE.Color(skyColor), 0.05);

    scene.fog = scene.fog || new THREE.FogExp2(skyColor, fogDensity);
    scene.fog.color.lerp(new THREE.Color(skyColor), 0.05);
    scene.fog.density = THREE.MathUtils.lerp(scene.fog.density, fogDensity, 0.05);

    // Update Light Sources
    if (hemRef.current) {
      hemRef.current.color.lerp(new THREE.Color(skyColor), 0.05);
      hemRef.current.groundColor.lerp(new THREE.Color(groundColor), 0.05);
    }
    if (lightRef.current) {
      lightRef.current.color.lerp(new THREE.Color(dirColor), 0.05);
      lightRef.current.intensity = THREE.MathUtils.lerp(lightRef.current.intensity, dIntensity, 0.05);
    }

    // --- OBSTACLE VISUALIZATION ---
    const { speed = 0, status = 'IDLE', obstacleDist = 200 } = useRoverStore.getState().telemetry;
    const isDanger = obstacleDist < 100 && obstacleDist > 2;
    const safeDelta = Math.min(delta, 0.1);
    const targetZ = isDanger ? -1 - (obstacleDist / 20) : -10;
    const targetScale = isDanger ? 1 : 0;

    if (obsRef.current) {
      obsRef.current.position.z = THREE.MathUtils.lerp(obsRef.current.position.z, targetZ, safeDelta * 5);
      obsRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), safeDelta * 10);
      obsRef.current.position.x = (isDanger && obstacleDist < 30) 
        ? Math.sin(state.clock.elapsedTime * 40) * 0.05 
        : 0;
    }
  });

  return (
    <group>
      <ambientLight intensity={0.4} />
      <hemisphereLight ref={hemRef} />
      <directionalLight 
        ref={lightRef} 
        castShadow 
        position={[20, 30, 10]} 
        shadow-mapSize={[2048, 2048]} 
      />
      
      {/* Obstacle Visualizer */}
      <mesh ref={obsRef} position={[0, 0.5, -5]} scale={0}>
        <boxGeometry args={[1.5, 1, 1]} />
        <meshStandardMaterial color="#ff0022" metalness={0.2} roughness={0.4} emissive="#ff0022" emissiveIntensity={0.2} />
        <mesh>
          <boxGeometry args={[1.55, 1.05, 1.05]} />
          <meshBasicMaterial color="#ffcc00" transparent opacity={0.3} wireframe />
        </mesh>
      </mesh>
    </group>
  );
}

// ═══ MEMOIZED 3D SCENE ═══
// The entire Canvas scene is wrapped in React.memo with NO props.
// All telemetry data is read imperatively from Zustand inside useFrame.
// This means React NEVER reconciles the Three.js scene graph after initial mount.
// ═══ PHASE 3: IMMERSIVE CAMERA FLY-IN ═══
// Camera starts at a wide isometric view and smoothly flies forward
// to lock onto the rover chassis. Creates a cinematic "entering the cockpit" feel.
function CameraFlyIn() {
  const { camera } = useThree();
  const startPos = useRef(new THREE.Vector3(12, 8, 12));
  const endPos = useRef(new THREE.Vector3(5, 4, 6));
  const progress = useRef(0);
  const done = useRef(false);

  useEffect(() => {
    // Set camera to wide start position on mount
    camera.position.copy(startPos.current);
    camera.lookAt(0, 1, 0);
  }, [camera]);

  useFrame((state, delta) => {
    if (done.current) return;
    
    // Smooth exponential lerp over ~2 seconds
    progress.current += delta * 0.8;
    const t = Math.min(progress.current / 2.0, 1);
    
    // Ease-out cubic for the zoom
    const eased = 1 - Math.pow(1 - t, 3);
    
    camera.position.lerpVectors(startPos.current, endPos.current, eased);
    camera.lookAt(0, 1, 0);
    
    if (t >= 1) done.current = true;
  });

  return null;
}

// ═══════════════════════════════════════════════════════════════════
// 🛡️ PHASE 8: SIMULATED LiDAR POINT CLOUD (The Sonar Ghost Map)
// ═══════════════════════════════════════════════════════════════════
function GhostMapLiDAR() {
  const pointsRef = useRef();
  const MAX_POINTS = 1000;
  
  const positions = useMemo(() => new Float32Array(MAX_POINTS * 3).fill(0), []);
  const opacities = useMemo(() => new Float32Array(MAX_POINTS).fill(0), []);
  
  const lastUpdate = useRef({ time: 0, angle: -1 });
  const indexRef = useRef(0);

  useFrame((state, delta) => {
    if (!pointsRef.current) return;
    
    const { obstacleDist, servoAngle, speed = 0, status, heading } = useRoverStore.getState().telemetry;
    const isMoving = status === 'MOVING' || speed > 0.1;
    
    // Reverse-shift the world to simulate rover movement (since rover stays at 0,0,0)
    // Assume +Z is South, -Z is North. +X is East, -X is West.
    if (isMoving && speed > 0) {
      const distToMove = speed * delta;
      // If heading is 0 (North), rover moves along -Z.
      // So world must move +Z.
      const moveX = Math.sin(THREE.MathUtils.degToRad(heading)) * distToMove;
      const moveZ = Math.cos(THREE.MathUtils.degToRad(heading)) * distToMove;
      
      for(let i=0; i<MAX_POINTS; i++) {
        if(opacities[i] > 0) {
          positions[i*3]     += moveX;
          positions[i*3 + 2] += moveZ;
          opacities[i] -= delta / 60.0; // Fade out over 60 seconds
        }
      }
    } else {
      for(let i=0; i<MAX_POINTS; i++) {
        if(opacities[i] > 0) opacities[i] -= delta / 60.0;
      }
    }
    
    pointsRef.current.geometry.attributes.position.needsUpdate = true;
    pointsRef.current.geometry.attributes.opacity.needsUpdate = true;

    // Drop new point
    if (obstacleDist > 0 && obstacleDist < 400 && servoAngle !== lastUpdate.current.angle) {
       lastUpdate.current.angle = servoAngle;
       const distMeters = obstacleDist / 100.0;
       
       // servoAngle: 90 is forward. <90 is left/right? Assume 90 is forward.
       const absAngle = heading + (90 - servoAngle); 
       
       // If rover heading is 0, and servo is 90, it points North (-Z).
       // px = sin(0) = 0. pz = -cos(0) = -1. Correct.
       const px = Math.sin(THREE.MathUtils.degToRad(absAngle)) * distMeters;
       const pz = -Math.cos(THREE.MathUtils.degToRad(absAngle)) * distMeters;
       
       // Overwrite oldest point
       const idx = indexRef.current;
       positions[idx*3] = px;
       positions[idx*3+1] = 0.3; // slightly above ground
       positions[idx*3+2] = pz;
       opacities[idx] = 1.0;
       
       indexRef.current = (idx + 1) % MAX_POINTS;
    }
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={MAX_POINTS} array={positions} itemSize={3} />
        <bufferAttribute attach="attributes-opacity" count={MAX_POINTS} array={opacities} itemSize={1} />
      </bufferGeometry>
      <shaderMaterial 
        transparent 
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={`
          attribute float opacity;
          varying float vOpacity;
          void main() {
            vOpacity = opacity;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = 12.0 * (5.0 / -mvPosition.z); // Scale by distance
            gl_Position = projectionMatrix * mvPosition;
          }
        `}
        fragmentShader={`
          varying float vOpacity;
          void main() {
             float dist = length(gl_PointCoord - vec2(0.5));
             if (dist > 0.5) discard;
             float alpha = (0.5 - dist) * 2.0 * vOpacity;
             gl_FragColor = vec4(0.0, 0.95, 1.0, alpha);
          }
        `}
      />
    </points>
  );
}

const Scene3D = memo(function Scene3D() {
  return (
    <>
      <RealtimeLighting />
      <TacticalGrid />

      {/* Hover Particles */}
      <Sparkles count={80} scale={15} size={3} speed={0.2} opacity={0.3} color="var(--tx-cyan)" />

      {/* LiDAR Ghost Map */}
      <GhostMapLiDAR />

      <RoverModel />

      {/* Phase 3: Camera flies in from wide → tight lock-on */}
      <CameraFlyIn />

      <OrbitControls
        enableZoom={false}
        enablePan={false}
        autoRotate={true}
        autoRotateSpeed={0.5}
        maxPolarAngle={Math.PI / 2.2}
        minPolarAngle={Math.PI / 6}
      />

      <ContactShadows position={[0, -0.03, 0]} opacity={0.7} scale={15} blur={1.5} far={5} color="#000" />

      {/* BLOOM POST-PROCESSING — Adds holographic glow */}
      <EffectComposer disableNormalPass>
        <Bloom luminanceThreshold={0.5} mipmapBlur intensity={1.5} />
        <Noise opacity={0.03} />
      </EffectComposer>
    </>
  );
});

// ═══════════════════════════════════════════════════════════════════ 
// ═══ MAIN EXPORT: ROVER 3D ELITE ═════════════════════════════════
// ═══════════════════════════════════════════════════════════════════
// ⚡ Zustand Atomic Selectors — HUD overlays subscribe to individual
// primitive fields. When heading changes, only the heading <span> re-renders.
// When speed changes, only the speed <span> re-renders.
// The Canvas + Scene3D NEVER re-renders (all animation via useFrame).

export default function Rover3DElite() {
  // Individual selectors — each returns a primitive, so Object.is prevents wasted re-renders
  const heading = useRoverStore(s => s.telemetry.heading) ?? 0;
  const speed = useRoverStore(s => s.telemetry.speed) ?? 0;
  const pitch = useRoverStore(s => s.telemetry.pitch) ?? 0;
  const roll = useRoverStore(s => s.telemetry.roll) ?? 0;
  const obstacleDist = useRoverStore(s => s.telemetry.obstacleDist) ?? 200;
  const status = useRoverStore(s => s.telemetry.status) ?? 'IDLE';

  const isMoving = status === 'MOVING' || speed > 0.1;
  const isDanger = obstacleDist < 50;

  // Speed-based indicator color
  const accentColor = isDanger ? '#ff003c' : speed > 1.5 ? '#00E5FF' : '#ccff00';

  return (
    <div className={`w-full h-full bg-transparent relative group overflow-hidden ${isDanger ? 'danger-flicker' : ''}`}
      style={{
        borderLeft: `2px solid ${accentColor}`,
        boxShadow: isDanger
          ? '0 0 30px rgba(255,0,60,0.3), inset 0 0 20px rgba(255,0,60,0.1)'
          : '0 0 20px rgba(204,255,0,0.1)'
      }}
    >
      {/* HUD Overlay — Top */}
      <div className="absolute top-2 left-3 z-10 flex items-center gap-2">
        <div className={`w-1.5 h-1.5 rounded-full ${isDanger ? 'bg-[#ff003c] animate-pulse' : isMoving ? 'bg-[#00E5FF] animate-pulse' : 'bg-[#ccff00]'}`} />
        <span className={`text-[9px] font-display tracking-[0.3em] font-bold ${isDanger ? 'text-[#ff003c]' : 'text-[#ccff00]'}`}>
          {isDanger ? 'THREAT DETECTED' : isMoving ? 'KINEMATIC ACTIVE' : 'KINEMATIC DIGITAL TWIN'}
        </span>
      </div>

      {/* HUD Overlay — Heading readout */}
      <div className="absolute bottom-2 right-3 z-10 flex flex-col items-end">
        <span className="text-[8px] text-white/40 font-mono tracking-widest">HDG</span>
        <span className="text-2xl font-numbers text-white font-bold" style={{
          textShadow: `0 0 10px ${accentColor}`
        }}>
          {Math.round(heading)}&deg;
        </span>
      </div>

      {/* HUD — Speed readout */}
      <div className="absolute bottom-2 left-3 z-10 flex flex-col">
        <span className="text-[8px] text-white/40 font-mono tracking-widest">SPD</span>
        <span className="text-lg font-numbers text-[#ccff00] font-bold">
          {speed?.toFixed(1)} <span className="text-[8px] text-white/40">m/s</span>
        </span>
      </div>

      {/* HUD — Pitch/Roll indicators */}
      <div className="absolute top-2 right-3 z-10 text-right">
        <div className="text-[7px] font-mono text-white/30 tracking-wider">
          P: {pitch?.toFixed(1)}&deg; R: {roll?.toFixed(1)}&deg;
        </div>
      </div>

      {/* HUD — Obstacle Distance indicator */}
      <div className="absolute top-10 left-3 z-10">
        <div className="text-[7px] font-mono text-white/30 tracking-wider">OBS</div>
        <div className={`text-[10px] font-mono font-bold ${isDanger ? 'text-[#ff003c] animate-pulse' : 'text-[#ccff00]/70'}`}>
          {Math.round(obstacleDist)}cm
        </div>
      </div>

      {/* 3D Canvas — Scene3D is memoized, ZERO re-renders after mount */}
      <Canvas
        shadows
        camera={{ position: [5, 4, 6], fov: 45 }}
        dpr={[1, 1.5]}
        gl={{ powerPreference: 'low-power', antialias: true, failIfMajorPerformanceCaveat: false }}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          const handleContextLost = (e) => {
            e.preventDefault();
            console.warn('[3D] WebGL context lost — awaiting GPU restore');
          };
          const handleContextRestored = () => {
            console.info('[3D] WebGL context restored — forcing GPU re-alloc');
            gl.setSize(canvas.clientWidth, canvas.clientHeight);
            gl.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
          };
          canvas.addEventListener('webglcontextlost', handleContextLost);
          canvas.addEventListener('webglcontextrestored', handleContextRestored);
          // Store cleanup function on canvas for later removal
          canvas._webglCleanup = () => {
            canvas.removeEventListener('webglcontextlost', handleContextLost);
            canvas.removeEventListener('webglcontextrestored', handleContextRestored);
          };
        }}
      >
        <Scene3D />
      </Canvas>
    </div>
  );
}
