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
import { OrbitControls, ContactShadows, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import useRoverStore from '../../stores/useRoverStore';

// ═══════════════════════════════════════════════════════════════════
// 🛡️ ZUSTAND useFrame BYPASS — All 3D sub-components read telemetry
// from the Zustand store imperatively via useRoverStore.getState()
// inside useFrame(). This means React NEVER re-renders the Canvas
// children — the GPU loop drives all animation at 60fps, while
// telemetry data arrives at 10Hz into the store (zero React overhead).
// ═══════════════════════════════════════════════════════════════════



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
      groupRef.current.position.y = Math.sin(state.clock.elapsedTime * 2) * 0.005;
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
      {[...Array(15)].map((_, i) => (
        <mesh key={i} position={[-0.15 + Math.random() * 0.3, 1.12 + Math.random() * 0.08, 0.5 + Math.random() * 0.2]} rotation={[Math.random() * Math.PI, Math.random() * Math.PI, 0]}>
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

// ═══ GROUND GRID ═══
function TacticalGrid() {
  return (
    <Grid
      position={[0, 0, 0]}
      args={[20, 20]}
      cellSize={1}
      cellThickness={0.5}
      cellColor="#ccff00"
      sectionSize={5}
      sectionThickness={1}
      sectionColor="#ccff00"
      fadeDistance={15}
      fadeStrength={1.5}
      infiniteGrid
      followCamera={false}
    />
  );
}

// Function for infinite wrap
function wrap(val, min, max) {
  const range = max - min;
  return ((((val - min) % range) + range) % range) + min;
}





// ═══ ENVIRONMENT GENERATOR (Sakura Forest + Real Heading) ═══
function SakuraEnvironment() {
  const worldGroupRef = useRef();
  const treesGroupRef = useRef();
  const roadLinesRef = useRef();

  // Create 60 scattered trees within a 60x60 grid
  const [trees] = React.useState(() => {
    return Array.from({ length: 60 }).map(() => ({
      origX: (Math.random() > 0.5 ? 1 : -1) * (3.5 + Math.random() * 25), // Leave center clear for road
      origZ: -30 + Math.random() * 60,
      scale: 0.6 + Math.random() * 0.8,
      rotation: Math.random() * Math.PI * 2
    }));
  });

  useFrame((state, delta) => {
    const { speed = 0, heading = 0, status = 'IDLE' } = useRoverStore.getState().telemetry;
    const isMoving = status === 'MOVING' || speed > 0.1;

    if (worldGroupRef.current) {
      // Rotate the entire world based on compass heading
      // Opposite direction since 3D compass rotates the world under the camera
      const targetRotation = THREE.MathUtils.degToRad(-heading);
      worldGroupRef.current.rotation.y = THREE.MathUtils.lerp(worldGroupRef.current.rotation.y, targetRotation, 0.1);
    }

    if (isMoving && treesGroupRef.current && roadLinesRef.current) {
      const moveDist = delta * Math.min(Math.max(speed, 0.5), 5);

      // Move Trees infinitely backward
      treesGroupRef.current.children.forEach((treeGrp) => {
        treeGrp.position.z += moveDist;
        if (treeGrp.position.z > 20) {
          treeGrp.position.z -= 50;
        }
      });

      // Move Road Lines infinitely backward
      roadLinesRef.current.children.forEach((line) => {
        line.position.z += moveDist;
        if (line.position.z > 20) {
          line.position.z -= 50;
        }
      });
    }
  });

  return (
    <group ref={worldGroupRef}>
      {/* Infinite Grass Plane */}
      <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[100, 100]} />
        <meshStandardMaterial color="#2d4c1e" roughness={0.9} />
      </mesh>

      {/* Paved Asphalt Road */}
      <mesh position={[0, -0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[4, 100]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.7} />
      </mesh>

      {/* Moving Yellow Road Lines */}
      <group ref={roadLinesRef}>
        {[...Array(20)].map((_, i) => (
          <mesh key={i} position={[0, -0.03, -30 + i * 2.5]}>
            <boxGeometry args={[0.08, 0.01, 1.2]} />
            <meshStandardMaterial color="#ffcc00" roughness={0.5} emissive="#ffcc00" emissiveIntensity={0.2} />
          </mesh>
        ))}
      </group>

      {/* Floating Sakura Petals everywhere! */}
      <Sparkles count={400} scale={40} size={5} speed={0.4} opacity={0.6} color="#ffb7c5" />

      {/* Trees */}
      <group ref={treesGroupRef}>
        {trees.map((props, i) => (
          <group key={i} position={[props.origX, 0, props.origZ]} scale={props.scale} rotation={[0, props.rotation, 0]}>
            <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.1, 0.15, 1, 8]} />
              <meshStandardMaterial color="#2b1c10" roughness={0.9} />
            </mesh>
            <mesh position={[0, 1.8, 0]} castShadow receiveShadow>
              <icosahedronGeometry args={[1.2, 1]} />
              <meshStandardMaterial color="#ffb7c5" roughness={0.6} />
            </mesh>
            <mesh position={[-0.5, 1.5, -0.2]} castShadow>
              <icosahedronGeometry args={[0.9, 1]} />
              <meshStandardMaterial color="#ffc0cb" roughness={0.6} />
            </mesh>
            <mesh position={[0.5, 1.4, 0.3]} castShadow>
              <icosahedronGeometry args={[1.0, 1]} />
              <meshStandardMaterial color="#ff9eb5" roughness={0.6} />
            </mesh>
          </group>
        ))}
      </group>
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
const Scene3D = memo(function Scene3D() {
  return (
    <>
      <RealtimeLighting />
      <SakuraEnvironment />

      <RoverModel />

      <OrbitControls
        enableZoom={false}
        enablePan={false}
        autoRotate={false}
        maxPolarAngle={Math.PI / 2.2}
        minPolarAngle={Math.PI / 6}
      />

      <ContactShadows position={[0, -0.03, 0]} opacity={0.7} scale={15} blur={1.5} far={5} color="#000" />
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
          // 🛡️ ELITE FIX: WebGL context loss recovery — force GPU re-alloc on restore
          canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault(); // REQUIRED — tells browser to attempt context restore
            console.warn('[3D] WebGL context lost — awaiting GPU restore');
          });
          canvas.addEventListener('webglcontextrestored', () => {
            console.info('[3D] WebGL context restored — forcing GPU re-alloc');
            gl.setSize(canvas.clientWidth, canvas.clientHeight); // Force framebuffer reallocation
            gl.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
          });
        }}
      >
        <Scene3D />
      </Canvas>
    </div>
  );
}
