# 🤖 TRAXIS Rover — SAE Level 4 Autonomous UGV

> **SAE Level 4 autonomous rover** with fire-and-forget navigation, real-time mission control dashboard, and fault-tolerant firmware. Built from scratch by a 3rd-year Mechanical Engineering student.

<p align="center">
  <img src="https://img.shields.io/badge/Firmware-v60.0-00E5FF?style=for-the-badge&logo=arduino" />
  <img src="https://img.shields.io/badge/Frontend-React%20%2B%20Vite-61DAFB?style=for-the-badge&logo=react" />
  <img src="https://img.shields.io/badge/Backend-Node.js%20%2B%20Socket.IO-339933?style=for-the-badge&logo=node.js" />
  <img src="https://img.shields.io/badge/Database-SQLite-003B57?style=for-the-badge&logo=sqlite" />
</p>

---

## 📋 Overview

TRAXIS is a fully autonomous ground vehicle ecosystem consisting of three layers:

| Layer | Tech | Description |
|-------|------|-------------|
| **Firmware** | ESP32 C++ (FreeRTOS) | 4,300+ lines — Kalman filter, VFH* trajectory steering, Stanley+Pure Pursuit hybrid navigation, terrain classification, GPS multipath detection, black-box flight recorder, occupancy grid mapping, TSP waypoint optimization, adaptive sonar sweep, fire-and-forget fault tolerance |
| **Backend** | Node.js + Socket.IO + SQLite | Real-time telemetry relay, A* pathfinding with dynamic obstacle injection, mission persistence, analytics engine, security module, PDF report generation |
| **Frontend** | React + Vite + Zustand | Cinematic mission control dashboard with 3D digital twin, Leaflet mapping, real-time telemetry charts, voice commands, mission replay, health diagnostics |

---

## 🧠 Autonomous Navigation Stack

### Algorithms Implemented (All from Scratch)

| Algorithm | Purpose | Details |
|-----------|---------|---------|
| **Kalman Filter** | GPS smoothing | Full cross-covariance, dead-reckoning injection, adaptive Q/R matrices |
| **VFH\* (Star)** | Obstacle avoidance | 3-step trajectory lookahead, dead-end detection, wider obstacle check |
| **Stanley Controller** | Fine waypoint approach | DARPA Grand Challenge winner — used for <1.5m final approach |
| **Pure Pursuit** | Long-range steering | Adaptive lookahead distance blended with Stanley |
| **TASP** | Speed profiling | Heading-variance-based terrain-adaptive speed reduction |
| **Adaptive PID** | Motor control | Gain scheduling based on distance and speed |
| **A\* Pathfinding** | Dynamic rerouting | Backend-side with spatial hashing, obstacle injection |
| **TSP Optimizer** | Waypoint ordering | Nearest-neighbor + 2-opt improvement (15-30% distance savings) |
| **Occupancy Grid** | Local obstacle map | 16×16 grid (0.5m/cell), slides with rover, decays over time |
| **Terrain Classifier** | Motor-load inference | PAVED/GRAVEL/GRASS/MUD from PWM vs actual speed ratio |

---

## 🛡️ Safety & Fault Tolerance

| Feature | Description |
|---------|-------------|
| **E-Stop** | Hardware + software emergency stop with 100ms response |
| **Deadman's Switch** | Sonar ISR with 3-layer re-entrancy protection |
| **Blind Mode** | Speed cap when sonar produces no readings for >500ms |
| **Geofence** | Radius + corridor-based boundary with auto-RTH |
| **Predictive RTH** | Battery drain rate EMA triggers return before critical |
| **Stuck Recovery** | Multi-maneuver recovery (reverse, turn, retry) with abort |
| **GPS Spoof Detection** | Multi-factor: speed jump + HDOP + position variance |
| **GPS Multipath Detection** | HDOP variance + GPS vs motor speed mismatch |
| **Black Box Flight Recorder** | 64-entry NVS crash log, survives power loss |
| **Command Rate Limiter** | Prevents command flooding from rogue clients |
| **Mission Pre-Flight Simulator** | Validates battery, geofence, obstacles before start |

---

## 🏗️ Architecture

```
┌─────────────────┐     Socket.IO      ┌─────────────────┐     WebSocket      ┌─────────────────┐
│   ESP32 Rover   │ ◄────────────────► │  Node.js Server │ ◄────────────────► │  React Dashboard │
│   (Firmware)    │                    │   (Backend)     │                    │   (Frontend)     │
│                 │                    │                 │                    │                  │
│ • Kalman Filter │     Telemetry      │ • A* Pathfind   │     Commands       │ • 3D Digital Twin│
│ • VFH* Steering │ ◄────────────────► │ • SQLite DB     │ ◄────────────────► │ • Leaflet Map    │
│ • Stanley+PP    │     Commands       │ • Analytics     │     Telemetry      │ • Telemetry Charts│
│ • Sonar ISR     │                    │ • Security      │                    │ • Mission Replay  │
│ • Flight Rec    │                    │ • PDF Export    │                    │ • Voice Commands  │
└─────────────────┘                    └─────────────────┘                    └─────────────────┘
        │                                      │                                      │
        │ MJPEG                                │                                      │ GPS (browser)
        ▼                                      ▼                                      ▼
┌─────────────────┐                    ┌─────────────────┐                    ┌─────────────────┐
│   ESP32-CAM     │                    │   OSRM/Google   │                    │  Navigator API  │
│   Video Stream  │                    │   Directions    │                    │  (Geolocation)  │
└─────────────────┘                    └─────────────────┘                    └─────────────────┘
```

---

## 🔧 Hardware

| Component | Role | Notes |
|-----------|------|-------|
| **ESP32 Dev Module** | Main controller | Dual-core, WiFi, Bluetooth |
| **NEO-6M GPS** | Positioning | 2.5m accuracy, Kalman filtered |
| **QMC5883L Compass** | Heading | EMA-smoothed, spike rejection |
| **HC-SR04 + SG90** | Obstacle detection | 160° radar sweep, ISR-based |
| **L298N** | Motor driver | Dual H-bridge, PWM control |
| **ESP32-CAM** | Visual feed | MJPEG stream for dashboard |
| **Li-ion Battery** | Power | 12V, voltage monitoring |
| **Custom 3D-Printed Chassis** | Frame | Designed and printed in-house |

---

## 🚀 Quick Start

### 1. Backend

```bash
cd rover-backend
npm install
node server_elite.js
```

### 2. Frontend

```bash
cd rover-mission-control
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### 3. Firmware

1. Open `firmware code/rover/TRAXIS_v60.ino` in Arduino IDE
2. Install dependencies: `TinyGPSPlus`, `ArduinoJson`, `WebSockets`, `WiFiManager`, `Preferences`
3. Configure WiFi credentials (or use WiFiManager captive portal)
4. Flash to ESP32 Dev Module

---

## 📡 Serial Commands

| Command | Description |
|---------|-------------|
| `STATUS` | Full system diagnostics |
| `TUNE` | All runtime constants |
| `CAL` | Start compass calibration |
| `CLEARCAL` | Clear compass calibration |
| `OBSTACLES` | Dump obstacle map |
| `WIFI` | WiFi status |
| `RESET` | Emergency state reset |
| `STATETIME` | State timing breakdown |
| `PURGE` | Clear all NVS data |
| `HIST` | Mission history (last 10) |
| `FLOG` | Flight recorder dump |
| `GRID` | Occupancy grid visualization |
| `TERRAIN` | Current terrain classification |
| `MULTIPATH` | GPS multipath detection status |

---

## 📊 Version History

| Version | Description |
|---------|-------------|
| v58.0 | Blocking pulseIn sonar, basic VFH+, Pure Pursuit only |
| v59.0 | Fire-and-forget overhaul: ISR sonar, deadman's switch, blind mode |
| v59.1 | Elite: Flight recorder, mission history, GPS quality, temp-compensated battery |
| **v60.0** | **Major: VFH*, Stanley hybrid, occupancy grid, terrain classifier, TSP, pre-flight sim** |

---

## 📁 Project Structure

```
traxis-rover/
├── firmware code/rover/
│   └── TRAXIS_v60.ino          # Main firmware (4,300+ lines)
├── rover-backend/
│   ├── server_elite.js         # Socket.IO server + A* pathfinding
│   ├── database.js             # SQLite persistence
│   ├── analytics.js            # Mission analytics engine
│   ├── pathfinding.js          # A* algorithm with spatial hashing
│   ├── security.js             # Rate limiting, session management
│   ├── notifications.js        # Battery/geofence alerts
│   ├── weather.js              # Weather overlay data
│   └── pdfGenerator.js         # Mission report PDF export
├── rover-mission-control/
│   ├── src/
│   │   ├── App.jsx             # Error boundary + lazy loading
│   │   ├── AppShell.jsx        # Main dashboard shell
│   │   ├── components/
│   │   │   ├── mission/        # MissionControl, MissionMap, Replay
│   │   │   ├── visuals/        # Rover3DElite, GlitchHUD, Particles
│   │   │   ├── telemetry/      # Charts, Dials, Health diagnostics
│   │   │   ├── boot/           # BootSequence, CinematicLoader
│   │   │   └── ui/             # Gauges, Buttons, Cursors
│   │   ├── stores/             # Zustand state management
│   │   ├── hooks/              # Custom React hooks
│   │   └── utils/              # Console filter, pathfinding
│   ├── vite.config.js
│   └── package.json
└── README.md
```

---

## 🎯 Key Achievements

- **60 firmware iterations** — relentless refinement from basic to production-grade
- **0/0 brace balance** — every version verified for syntax correctness
- **23 critical bugs fixed** in v60 audit — comprehensive static analysis
- **Real hardware tested** — not just simulation, runs on physical ESP32
- **Cross-disciplinary** — mechanical design + embedded firmware + full-stack web

---

## 📄 License

MIT License — see [LICENSE](LICENSE) for details.

---

## 👤 Author

**Yoga Vignesh** — 3rd Year B.E. Mechanical Engineering

> *"Built to prove that mechanical engineers can ship production-grade autonomous systems."*

---

<p align="center">
  <strong>TRAXIS v60.0 — Fire-and-Forget Autonomous Navigation</strong><br/>
  <em>Engineered with obsession. Built to win.</em>
</p>
