# Complete Feature Inventory — Every Technology We Implemented

---

## 1. ESP32 Firmware — `rover.ino` (1426 lines of C++)

### 1.1 PID Steering Controller
Proportional-Derivative (PD) compass-based heading control. Computes the angle error between current heading and target bearing, applies Kp (2.5) and Kd (0.8) gains to produce a smooth motor differential. Prevents oscillation (zigzag) during autonomous navigation.

### 1.2 GPS Kalman-Lite Filter (Moving Average + Jump Rejection)
5-sample moving average filter on raw GPS coordinates. Rejects GPS jumps larger than 50 meters (caused by satellite multipath reflection). Produces a smooth, stable position from noisy NEO-6M GPS data.

### 1.3 GPS Dead Reckoning
Between GPS updates (>1.5s gap), estimates the rover's position using `speed × heading × time`. Uses motor PWM to calculate ground speed and compass heading for direction. Resets when fresh GPS data arrives.

### 1.4 Multi-Waypoint Mission Queue
Stores up to 20 GPS waypoints. The rover navigates to each one sequentially. Reports `waypoint-reached` events to the server. Supports intermediate (3.5m radius) and final (2.0m radius) arrival detection.

### 1.5 Breadcrumb Road-Following
Stores up to 50 GPS breadcrumbs fetched from Google Maps road data. The rover follows the road point-by-point instead of flying straight-line between waypoints. Enables road-following navigation.

### 1.6 Smart Speed Profiling (Adaptive Speed)
4-tier speed system based on distance to target:
- **Cruise** (180 PWM) → far from target
- **Decel** (mapped) → within 10m
- **Crawl** (120 PWM) → within 4m
- **Precision** (100 PWM) → within 3m of waypoint

Also slows near obstacles (80cm caution zone) and near remembered obstacle locations.

### 1.7 Wide-Angle Obstacle Avoidance
When obstacle detected <50cm:
1. Stops and reverses 350ms
2. Scans LEFT at 170° servo angle
3. Scans RIGHT at 10° servo angle
4. Picks the clearer direction
5. If both blocked → 180° spin (dead-end handling)

Uses HC-SR04 ultrasonic on SG90 servo for 160° scanning arc.

### 1.8 Stuck Detection (Self-Recovery)
If GPS speed = 0 for 5 seconds while motors are running → rover is stuck. Auto-recovery: reverses 600ms, then turns (alternating left/right). If stuck 3 times → halts with E-STOP. Judges love "the robot that unsticks itself."

### 1.9 Obstacle Memory (Terrain Learning)
Saves GPS coordinates of up to 20 obstacles encountered. The `computeSmartSpeed()` function checks distance to ALL remembered obstacles and automatically slows down within 3m. The rover literally learns the terrain.

### 1.10 Battery Time Prediction
Tracks 10 voltage samples over time in a circular buffer. Computes voltage drain rate (V/min). Calculates estimated minutes remaining: `(currentV - emptyV) / drainRate`. Sent to dashboard as `batteryMinutes` every 200ms.

### 1.11 Battery ADC Monitoring
Reads battery voltage through a 100kΩ/22kΩ voltage divider on GPIO 36. Converts ADC reading to actual voltage, then maps to 0-100% based on 12.6V (full) to 9.6V (empty). Triggers auto-RTH at 10%.

### 1.12 Auto Return-to-Home (Auto-RTH)
Automatically navigates back to the GPS position where the rover first got GPS lock. Triggered by:
- Battery below 10% (critical)
- Geofence breach (left safe zone)
- Server heartbeat lost (dead man's switch)

### 1.13 Geofence Safety Boundary
200-meter virtual fence around home base. If the rover crosses this boundary during navigation, Auto-RTH is triggered immediately. Sends alert event to dashboard.

### 1.14 Smart Compass Auto-Calibration
Compares compass heading vs GPS course bearing while driving straight (speed > 2 km/h). If consistent drift detected over 5 consecutive readings, applies ±5° correction. Self-corrects compass without stopping.

### 1.15 Exponential Moving Average (EMA) Compass Smoothing
Applies EMA with α=0.3 to raw compass readings. Handles the 360°→0° wraparound problem correctly. Prevents compass noise from causing jerky steering.

### 1.16 Non-Blocking Architecture (Zero delay())
Every subsystem runs on `millis()` timers:
- Telemetry: 5 Hz (200ms)
- Sonar: 10 Hz (100ms)
- Compass: 20 Hz (50ms)
- Speed ramp: continuous

No `delay()` means the WebSocket connection never drops during sensor reads.

### 1.17 Motor Speed Ramping
Smooth acceleration/deceleration using RAMP_STEP (8 PWM per cycle). Prevents sudden jerks, reduces wheel slip, protects motor driver from current spikes.

### 1.18 8-State Machine
`IDLE → MANUAL → NAVIGATING → AVOIDING → GPS_WAIT → EMERGENCY → RTH → CALIBRATING`

Clean state transitions prevent conflicting commands.

### 1.19 Non-Blocking Buzzer Melodies
8 distinct melodies (boot, GPS lock, mission start, waypoint reached, mission complete, obstacle, E-STOP, connected). Each plays note-by-note using `millis()` timers — never blocks the main loop.

### 1.20 Socket.IO v4 Protocol Layer
Full Socket.IO v4 handshake (HTTP upgrade → WebSocket → `0{"sid":"..."}` → `40`). Sends `42["event",{data}]` format. Heartbeat at 25s intervals. Auto-reconnect every 3s. Parses incoming commands with ArduinoJson.

### 1.21 Dead Man's Switch
If no server heartbeat received for 5 seconds → halt all motors, reset mission, go IDLE. Prevents runaway rover if WiFi disconnects.

### 1.22 Live Compass Calibration Mode
Serial command `CAL` enters calibration mode. Rover spins for 30 seconds, captures min/max of X, Y, Z compass axes. Outputs calibration values to paste back into code.

### 1.23 Odometer
Tracks total distance traveled using GPS position changes. Filters out noise (only counts steps 0.3m–10m). Sent in telemetry.

---

## 2. ESP32-CAM Firmware — `esp32_cam_firmware_elite.ino` (674 lines)

### 2.1 MJPEG Live Streaming
HTTP multipart JPEG streaming at up to 30 FPS. Uses `esp_camera` API for frame capture. Streams with CORS headers (`Access-Control-Allow-Origin: *`) for cross-origin dashboard access.

### 2.2 5 Quality Presets
| Preset | Resolution | Quality | FPS |
|--------|-----------|---------|-----|
| ULTRA | 1600×1200 | 8 | 5 |
| HIGH | 1280×1024 | 10 | 10 |
| MEDIUM | 800×600 | 12 | 18 |
| FAST | 640×480 | 15 | 25 |
| STREAMING | 320×240 | 20 | 30 |

Switchable via `/preset?id=X` HTTP endpoint.

### 2.3 Night Mode
Increases exposure time, gain ceiling, and brightness for low-light conditions. Toggled via `/night` endpoint.

### 2.4 HDR Mode
Disables auto-exposure and sets fixed high-exposure values for high dynamic range in harsh lighting. Toggled via `/hdr` endpoint.

### 2.5 Vivid Color Mode
Boosts saturation (+2) and contrast (+2) for punchy, vibrant colors. Toggled via `/vivid` endpoint.

### 2.6 LED Flash Control
Toggles the onboard white LED flash (GPIO 4) for dark environments. Toggled via `/flash` endpoint.

### 2.7 Individual Camera Settings API
Adjust brightness, contrast, saturation, sharpness, denoise individually via `/settings?brightness=X&contrast=X`. Full control over the OV2640 sensor parameters.

### 2.8 Status/Health Endpoint
`/status` returns JSON with current preset, FPS, settings, WiFi signal strength, free heap memory. Used by dashboard for camera health monitoring.

### 2.9 Single Photo Capture
`/capture` endpoint returns a single JPEG image. Used for high-resolution photos during missions.

### 2.10 WiFi Auto-Reconnect
Checks WiFi status every 30 seconds. If disconnected, automatically reconnects without rebooting. Prints reconnection status to Serial.

### 2.11 FPS Counter
Tracks frames per second using rolling average. Reported in `/status` and printed to Serial every 10 seconds.

---

## 3. Backend — `server_elite.js` + 6 Modules (1537+ lines)

### 3.1 Core Server (`server_elite.js`)
Express + Socket.IO server on port 3001. Handles all rover telemetry, mission management, and dashboard communication. CORS enabled for all origins.

### 3.2 Database Module (`database.js`)
SQLite persistent storage for:
- Mission sessions (name, waypoints, status, score, distance)
- Telemetry recordings (lat, lng, heading, speed, battery per frame)
- Path points (breadcrumb trail)
- Mission events (obstacles, waypoints, errors)
- Battery stats

### 3.3 Analytics Module (`analytics.js`)
Tracks session analytics: mission duration, distance traveled, waypoints completed, obstacles avoided. Generates performance scores for completed missions.

### 3.4 Pathfinding Module (`pathfinding.js`)
A* grid-based pathfinding algorithm. Computes optimal routes between waypoints considering obstacles. Returns path as GPS coordinate sequence. Also includes waypoint order optimization (travelling salesman approximation).

### 3.5 Weather Module (`weather.js`)
Fetches weather data for mission planning. Provides wind speed, temperature, and visibility data that could affect rover operations.

### 3.6 Notifications Module (`notifications.js`)
Sends Telegram bot notifications for mission events (start, complete, obstacle, low battery). Stores notification history for dashboard review.

### 3.7 Security Module (`security.js`)
API key management, rate limiting, and session management. Includes `enableAuth` flag for toggling authentication. Socket middleware for connection validation.

### 3.8 Real-Time Socket.IO Communication
Bi-directional events:
- **ESP32 → Server**: `esp32-update` (telemetry), `waypoint-reached`, `mission-update`
- **Server → Dashboard**: `rover-data`, `telemetry`, `mission-update`
- **Dashboard → Server → ESP32**: `command`, `start-mission`, `abort-mission`

Fixed broadcast isolation (`socket.broadcast.emit` not `io.emit`) to prevent echo loops.

### 3.9 Mission Replay API (`/api/missions/:id/replay`)
Returns complete timeline of a recorded mission: position, heading, speed, battery per frame. Includes path points, events, and metadata. Used by the Mission Replay Player for animation.

### 3.10 Obstacle Heatmap API (`/api/obstacles/heatmap`)
Aggregates obstacle detections from live session + database. Clusters nearby obstacles (5m radius) into zones with intensity scores. Returns colored zones for map overlay.

### 3.11 Battery Analytics API (`/api/battery/analytics`)
Returns live drain rate, voltage history, estimated minutes remaining, and optimal mission length recommendation (EXCELLENT/GOOD/LOW/CRITICAL). Reserves 20% battery for RTH.

### 3.12 Mission Report Generator (`/api/missions/:id/report`)
Generates comprehensive JSON report: mission summary, performance stats (max/avg speed, battery used, obstacles), events timeline, waypoints completed. Downloadable as file.

### 3.13 Breadcrumb Route Handler
Receives Google Maps road data from dashboard, stores as breadcrumb queue, relays to ESP32 for road-following navigation.

### 3.14 Simulator Mode (`sim_rover.js`, `sim_rover_demo.js`)
Virtual rover simulator for testing without hardware. Simulates GPS movement, obstacle encounters, and battery drain.

### 3.15 17+ REST API Endpoints
`/api/health`, `/api/state`, `/api/missions`, `/api/notifications`, `/api/weather`, `/api/pathfinding`, `/api/battery/analytics`, `/api/obstacles/heatmap`, `/api/missions/:id/replay`, `/api/missions/:id/report`, `/api/export/mission/:id`, etc.

---

## 4. Frontend Dashboard — 37 React Components

### 4.1 Mission Control (`MissionControl.jsx`)
Main orchestrator component. Manages Socket.IO connection, rover state, mission state, WASD keyboard controls, and coordinates all sub-components.

### 4.2 Interactive Mission Map (`MissionMap.jsx`)
Leaflet-based map with:
- Real-time rover icon with heading rotation
- Click-to-add waypoints
- Mission path polyline
- Breadcrumb trail
- GPS override (use browser location)
- Tile layer switching

### 4.3 Voice Commands (`VoiceCommands.jsx`)
Web Speech API (zero dependencies, built into browser). Supports 15+ voice commands:
- "Go forward", "Go back", "Turn left", "Turn right"
- "Stop", "Emergency stop"
- "Start mission", "Abort mission"
- "Return home", "Come home"

### 4.4 Video Upscaler (`VideoUpscaler.jsx`)
Canvas API-based real-time video enhancement for ESP32-CAM feed:
- Lanczos / Bilinear / Bicubic upscaling algorithms
- 2x / 3x / 4x output scale
- Sharpening (0-100%)
- Color boost (100-200%)
- Contrast enhancement (100-200%)
- HDR preset default

### 4.5 Mission Replay Player (`MissionReplayPlayer.jsx`)
Animates past missions on the map:
- Play / Pause / Skip controls
- Timeline scrubber
- Speed selector: 1x, 2x, 5x, 10x, 20x
- Live stats: speed, battery, frame number

### 4.6 Obstacle Heatmap Layer (`ObstacleHeatmapLayer.jsx`)
Leaflet circle overlay showing danger zones:
- Yellow = 1 detection
- Orange = 2 detections
- Red = 3+ detections
- Auto-refreshes every 15 seconds

### 4.7 Battery Prediction Widget (`BatteryPredictionWidget.jsx`)
Displays:
- Battery % with color-coded bar (green→yellow→orange→red)
- Raw voltage reading
- "14 min remaining" estimation
- Obstacles mapped counter

### 4.8 Mission Report Export (`MissionReportExport.jsx`)
One-click JSON report download. Fetches from `/api/missions/:id/report` and creates a downloadable file with mission stats.

### 4.9 Keyboard Shortcuts HUD (`KeyboardShortcutsHUD.jsx`)
Press `?` to show glassmorphic overlay listing all keyboard shortcuts (WASD, Space, M, F, V, R). Press `Esc` to close.

### 4.10 Glassmorphic Elite Dashboard (`EliteDashboard.jsx`, `CyberpunkDashboard.jsx`)
"Quantum Edge" premium dark theme with:
- `backdrop-blur` glassmorphism
- Gradient borders
- Animated particles
- Neon accent colors (cyan/purple)

### 4.11 Telemetry Panel (`TelemetryPanel.jsx`)
Real-time display of:
- Speed, heading, battery
- GPS lock status, satellite count
- WiFi signal strength
- Distance traveled
- Mission progress

### 4.12 Manual Controls + D-Pad (`ManualControls.jsx`)
Touch-friendly directional buttons for manual driving. WASD keyboard support with key-up/key-down for smooth control. Emergency stop button.

### 4.13 Compass Indicator (`CompassIndicator.jsx`)
Animated compass dial showing rover's current heading. Rotates in real-time with telemetry data.

### 4.14 Mission Panel (`MissionPanel.jsx`)
Mission management UI:
- Add/remove waypoints
- Start/abort mission
- View mission progress
- Waypoint list with coordinates

### 4.15 Mission Templates (`MissionTemplates.jsx`)
Pre-defined mission patterns (square patrol, perimeter sweep). Quick-load templates for demos.

### 4.16 Safety Controls (`SafetyControls.jsx`)
Emergency stop, Return-to-Home, and geofence toggle buttons. Critical safety actions with visual indicators.

### 4.17 Notification System (`NotificationSystem.jsx`)
Toast notifications for events: waypoint reached, obstacle detected, low battery, mission complete. Stacked notification queue.

### 4.18 Analytics Dashboard (`AnalyticsDashboard.jsx`)
Historical mission analytics: distance charts, battery trends, performance scores.

### 4.19 Radar Overlay (`RadarOverlay.jsx`)
Visual radar animation showing obstacle scan results. Rotating sweep line effect.

### 4.20 Live Camera Feed (`LiveCameraFeed.jsx`, `LiveCameraFeedElite.jsx`)
Displays ESP32-CAM MJPEG stream. Supports preset switching, flash toggle, night/HDR mode controls.

### 4.21 Simulation Mode (`SimulationMode.jsx`)
Virtual rover testing without hardware. Simulates GPS movement and obstacles on the map.

### 4.22 Cinematic Loader (`CinematicLoader.jsx`, `BootSequence.jsx`)
"System boot" animation on app load. Text typing effect with system initialization messages.

### 4.23 Particle Field (`ParticleField.jsx`)
Animated floating particles in the background for visual depth. Canvas-based particle system.

### 4.24 3D Rover Model (`Rover3D.jsx`)
Three.js rendered rover visualization.

### 4.25 Landing Page (`LandingPage.jsx`, `ScrollSequence.jsx`, `OverlayText.jsx`)
Cinematic scroll-based landing page with parallax effects and mission overview.

### 4.26 Sound Effects (Web Audio API)
Synthesized sound effects for button clicks, mission events, and alerts using the Web Audio API. Zero audio files needed.

### 4.27 Dynamic Server URL (`serverConfig.js`)
Auto-detects server URL: localhost for development, network IP for mobile, configurable for deployment.

---

## 5. Hardware Components (Physical Build)

| Component | Role |
|-----------|------|
| ESP32 Dev Board | Main brain — WiFi, GPIO, ADC |
| L298N Motor Driver | 4WD motor control (2 channels) |
| LM2596 Buck Converter | 12V → 5V power regulation |
| NEO-6M GPS Module | GPS positioning (Serial2) |
| QMC5883L Compass (GY-271) | Heading/bearing (I2C) |
| HC-SR04 Ultrasonic | Obstacle distance (5cm–400cm) |
| SG90 Servo | Radar sweep mount (10°–170°) |
| ESP32-CAM (AI-Thinker) | Live video streaming |
| 12V Li-ion Battery Pack | Main power |
| Solar Panel | Trickle charge / visual impact |
| Buzzer | Audio feedback melodies |
| 4WD Chassis + Motors | Physical platform |
