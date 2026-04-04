/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🤖 TRAXIS v54.0 — DIGITAL TWIN SIMULATOR
 *    100% firmware-accurate hardware simulation in Node.js
 *    Every pin, every algorithm, every state — mirrored exactly
 *
 * WHAT THIS SIMULATES (matching firmware pins exactly):
 *   🚗 L298N Motor Driver  — GPIO 26/27/25 (left) + 14/12/33 (right)
 *      Voltage compensation, speed ramping RAMP_ACCEL=6/RAMP_DECEL=12,
 *      L298N active brake, differential steering, PWM→torque physics
 *   📡 Servo (GPIO 13)     — 0°–150° sweep, 10° steps, 16 RADAR_SLOTS
 *   🦇 HC-SR04 (GPIO 5/18) — ISR echo timing, 58µs/cm, 2m safe range
 *      Simulates 3D ray-cast against a live 2D obstacle world
 *   🛰️ Neo-6M GPS (GPIO 16/17) — 1Hz NMEA, HDOP noise, satellite jitter
 *   🧭 QMC5883L Compass (GPIO 21/22) — heading + calibration offset drift
 *   🔋 3S Li-ion (GPIO 36) — voltage sag under load, divider ratio 5.545
 *   🔔 Buzzer (GPIO 4)     — non-blocking melody engine (console output)
 *
 * ALGORITHMS PORTED 1:1 FROM C++ FIRMWARE:
 *   2D Kalman Filter (KALMAN_Q_POS/VEL/R_BASE constants identical)
 *   Vector Field Histogram (VFH_THRESHOLD=0.35, valley scoring)
 *   Pure Pursuit (PP_LOOKAHEAD_MIN=4m, PP_K=3.5)
 *   Blended PP+PID navigation
 *   Adaptive PID (PID_KP=2.0, KI=0.04, KD=1.2, PID_DEADBAND=2°)
 *   Speed learning EMA (SPEED_LEARN_ALPHA=0.05)
 *   Stop-and-Average GPS (15 readings, keep best 9 by centroid distance)
 *   Dead reckoning via Kalman velocity injection
 *   GPS spoofing detection (physics-based jump check)
 *   Compass auto-offset calibration (fires at ≥1 km/h)
 *   Battery percent lookup table (11-point)
 *   Power mode (FULL→ECO→ULTRA_ECO by battery %)
 *   Obstacle memory map (20 entries, 3m radius, 60s expiry)
 *   State duration tracking (all 10 states)
 *   Event log (16-entry circular ring)
 *   Trip computer (maxSpeed, avgSpeed, distance, obstacles, stuckCount)
 *   RSSI-adaptive telemetry rate
 *
 * SAFETY SYSTEMS:
 *   Triple-redundant failsafes: battery RTH, geofence breach, heartbeat loss
 *   Dead man's switch (35s), Stuck recovery (3 retries), E-Stop priority
 *   Mission NVS persistence → ./nvs.json (auto-resume on restart)
 *
 * ⌨️  INTERACTIVE CONTROLS:
 *   [W/A/S/D] — Manual drive (W=fwd, S=rev, A=left, D=right)
 *   [SPACE]   — Stop (MANUAL → IDLE)
 *   [O]       — Spawn obstacle wall 2m ahead of rover
 *   [C]       — Clear all spawned obstacles
 *   [G]       — Toggle GPS lock ON/OFF
 *   [B]       — Instant battery drain to 9% (tests auto-RTH)
 *   [T]       — Teleport rover to current mission target
 *   [P]       — Cycle power mode manually
 *   [E]       — Emergency stop
 *   [R]       — Reset E-stop → IDLE
 *   [I]       — Print full diagnostic status
 *   [Ctrl+C]  — Exit
 * ════════════════════════════════════════════════════════════════════════════════
 */

'use strict';

const io = require('socket.io-client');
const readline = require('readline');
const fs = require('fs');
const path = require('path');

// ════════════════════════════════════════════════════════════════════════════
//  FIRMWARE CONSTANTS — identical values to firmware #defines
// ════════════════════════════════════════════════════════════════════════════
const FW = Object.freeze({
    // Speeds (PWM 0-255)
    MAX_SPEED: 255,
    CRUISE_SPEED: 180,
    TURN_SPEED: 190,
    CRAWL_SPEED: 130,
    MIN_SPEED: 95,
    PRECISION_SPEED: 100,
    MAX_ROVER_SPEED_MS: 0.9,

    // Radii (metres)
    ARRIVAL_RADIUS_FINAL: 4.5,
    ARRIVAL_RADIUS_MID: 5.0,
    DECEL_RADIUS: 10.0,
    CRAWL_RADIUS: 7.0,
    PRECISION_RADIUS: 3.0,

    // PID
    PID_KP: 2.0,
    PID_KI: 0.04,
    PID_KD: 1.2,
    PID_STEER_MAX: 200.0,
    PID_DEADBAND: 2.0,

    // Pure Pursuit
    PP_LOOKAHEAD_MIN: 4.0,
    PP_LOOKAHEAD_MAX: 12.0,
    PP_K: 3.5,

    // VFH
    VFH_THRESHOLD: 0.35,
    VFH_VALLEY_BONUS: 5.0,
    OBS_CLEAR: 160,

    // Obstacle thresholds (cm)
    OBS_CRITICAL: 45,
    OBS_DANGER: 70,
    OBS_CAUTION: 110,
    OBS_AVOID_ENTER: 70,
    OBS_AVOID_EXIT: 90,

    // GPS
    GPS_HDOP_MAX: 3.0,
    GPS_STALE_TIMEOUT: 3000,
    GPS_LOCK_LOST_MS: 10000,
    GPS_AVG_SETTLE_MS: 3000,
    GPS_AVG_READINGS: 15,
    GPS_AVG_KEEP: 9,
    GPS_AVG_MIN_READINGS: 3,
    GPS_AVG_TIMEOUT_MS: 30000,
    GPS_AVG_MAX_RETRIES: 3,
    GPS_AVG_TOLERANCE: 1.5,
    GPS_MAX_JUMP: 50.0,

    // Kalman (exact firmware values)
    KALMAN_Q_POS: 1.1e-11,
    KALMAN_Q_VEL: 2.0e-10,
    KALMAN_R_BASE: 3.0e-10,

    // Speed learning
    SPEED_LEARN_ALPHA: 0.05,
    SPEED_LEARN_MIN_PWM: 0.35,
    SPEED_LEARN_CLAMP_LO: 0.5,
    SPEED_LEARN_CLAMP_HI: 2.5,

    // Ramp
    RAMP_ACCEL: 6,
    RAMP_DECEL: 12,
    RAMP_TICK_MS: 20,

    // Battery
    BATT_DIVIDER_RATIO: 5.545,
    BATT_FULL_VOLTAGE: 12.6,
    BATT_EMPTY_VOLTAGE: 9.6,
    BATT_LOW_THRESHOLD: 20,
    BATT_CRITICAL_THRESHOLD: 10,
    ADC_BITS: 4095,
    ADC_REF_VOLTAGE: 3.3,

    // Compass
    MAGNETIC_DECLINATION: -1.5,
    HEADING_ALPHA: 0.3,
    COMPASS_OFFSET_MAX: 30.0,
    AUTOCAL_SPEED_KMH: 1.0,
    AUTOCAL_STRAIGHT_THRESH: 5,
    AUTOCAL_MAX_CORRECTION: 5.0,

    // Safety timeouts (ms)
    EMERGENCY_TIMEOUT: 10000,
    AVOIDANCE_TIMEOUT: 30000,
    STUCK_TIMEOUT: 5000,
    STUCK_SPEED_THRESH: 0.15,
    STUCK_MAX_RETRIES: 3,
    HEARTBEAT_TIMEOUT: 35000,
    MANUAL_TIMEOUT: 2000,
    MISSION_NVS_SAVE_MS: 10000,

    // Obstacle memory
    OBS_MEMORY_RADIUS: 3.0,
    OBS_MEMORY_EXPIRY: 60000,

    // Dead reckoning
    DR_MAX_SPEED_CLAMP: 1.2,

    // Radar
    RADAR_SLOTS: 16,
    RADAR_CENTER_DEG: 75,
    RADAR_CENTER_SLOT: 7.5,

    // Geofence
    GEOFENCE_RADIUS: 200.0,

    // Sonar (physics)
    SOUND_CM_PER_US: 1.0 / 58.0,   // cm = duration_us / 58
    SONAR_MAX_RANGE_CM: 400,
    SONAR_MIN_RANGE_CM: 2,

    // Telemetry intervals (ms)
    TELEM_EXCELLENT: 100,
    TELEM_GOOD: 150,
    TELEM_FAIR: 200,
    TELEM_POOR: 400,

    // Sonar intervals
    SONAR_INTERVAL_DANGER: 30,
    SONAR_INTERVAL_CAUTION: 45,
    SONAR_INTERVAL_CLEAR: 60,
});

// ════════════════════════════════════════════════════════════════════════════
//  UTILITY
// ════════════════════════════════════════════════════════════════════════════
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const deg2rad = d => d * Math.PI / 180;
const rad2deg = r => r * 180 / Math.PI;

function haversine(la1, lo1, la2, lo2) {
    const R = 6371000;
    const dLa = deg2rad(la2 - la1), dLo = deg2rad(lo2 - lo1);
    const a = Math.sin(dLa / 2) ** 2 + Math.cos(deg2rad(la1)) * Math.cos(deg2rad(la2)) * Math.sin(dLo / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function courseTo(la1, lo1, la2, lo2) {
    const dLo = deg2rad(lo2 - lo1);
    const y = Math.sin(dLo) * Math.cos(deg2rad(la2));
    const x = Math.cos(deg2rad(la1)) * Math.sin(deg2rad(la2)) - Math.sin(deg2rad(la1)) * Math.cos(deg2rad(la2)) * Math.cos(dLo);
    return (rad2deg(Math.atan2(y, x)) + 360) % 360;
}

function isValidCoord(lat, lng) {
    return typeof lat === 'number' && typeof lng === 'number' && isFinite(lat) && isFinite(lng) &&
        !(lat === 0 && lng === 0) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

// Gaussian noise
function gaussNoise(sigma) {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ════════════════════════════════════════════════════════════════════════════
//  2D KALMAN FILTER — exact port of firmware KalmanPos struct
// ════════════════════════════════════════════════════════════════════════════
class KalmanFilter {
    constructor() { this.reset(); }

    reset() {
        this.lat = 0; this.lng = 0;
        this.vLat = 0; this.vLng = 0;
        this.varLat = 1e-7; this.varLng = 1e-7;
        this.varVLat = 1e-11; this.varVLng = 1e-11;
        this.initialized = false;
    }

    init(lat, lng) {
        this.lat = lat; this.lng = lng;
        this.vLat = 0; this.vLng = 0;
        this.varLat = 1e-7; this.varLng = 1e-7;
        this.varVLat = 1e-11; this.varVLng = 1e-11;
        this.initialized = true;
    }

    predict(dt) {
        if (!this.initialized || dt <= 0 || dt > 5) return;
        this.lat += this.vLat * dt;
        this.lng += this.vLng * dt;
        this.varLat += FW.KALMAN_Q_POS + FW.KALMAN_Q_VEL * dt * dt;
        this.varLng += FW.KALMAN_Q_POS + FW.KALMAN_Q_VEL * dt * dt;
        this.varVLat += FW.KALMAN_Q_VEL;
        this.varVLng += FW.KALMAN_Q_VEL;
    }

    update(mLat, mLng, hdop, dt) {
        if (!this.initialized) { this.init(mLat, mLng); return; }
        const hdopSq = hdop > 0.5 ? hdop * hdop : 1.0;
        const R = FW.KALMAN_R_BASE * hdopSq;

        const KLat = this.varLat / (this.varLat + R);
        const KLng = this.varLng / (this.varLng + R);
        const innLat = mLat - this.lat;
        const innLng = mLng - this.lng;

        if (dt > 0.05 && dt < 5) {
            this.vLat = this.vLat * 0.75 + (KLat * innLat / dt) * 0.25;
            this.vLng = this.vLng * 0.75 + (KLng * innLng / dt) * 0.25;
            const maxVDeg = FW.DR_MAX_SPEED_CLAMP / 111320;
            this.vLat = clamp(this.vLat, -maxVDeg, maxVDeg);
            this.vLng = clamp(this.vLng, -maxVDeg * 2, maxVDeg * 2);
        }

        this.lat += KLat * innLat;
        this.lng += KLng * innLng;
        this.varLat = (1 - KLat) * this.varLat;
        this.varLng = (1 - KLng) * this.varLng;
        this.varVLat = (1 - KLat * 0.4) * this.varVLat;
        this.varVLng = (1 - KLng * 0.4) * this.varVLng;
    }

    injectDRVelocity(speedMs, headingDeg) {
        if (!this.initialized) return;
        const hRad = deg2rad(headingDeg);
        const cosLat = Math.max(0.0001, Math.cos(deg2rad(this.lat)));
        this.vLat = (speedMs * Math.cos(hRad)) / 111320;
        this.vLng = (speedMs * Math.sin(hRad)) / (111320 * cosLat);
    }

    uncertaintyMetres() {
        return Math.sqrt(this.varLat + this.varLng) * 111320;
    }
}

// ════════════════════════════════════════════════════════════════════════════
//  SIMULATED HARDWARE COMPONENTS
// ════════════════════════════════════════════════════════════════════════════

// ── BATTERY (GPIO 36, 100kΩ+22kΩ divider, 3S Li-ion) ─────────────────────
class SimBattery {
    constructor() {
        this.capacityPct = 100.0;
        this.voltage = FW.BATT_FULL_VOLTAGE;
        // Drain rates (% per second at full load)
        this.drainIdle = 0.002;     // 0.2%/s idle quiescent
        this.drainPerPWM = 0.000035;  // per PWM unit of average motor load
    }

    tick(dtS, avgPWM) {
        const drain = this.drainIdle + this.drainPerPWM * Math.abs(avgPWM);
        this.capacityPct = Math.max(0, this.capacityPct - drain * dtS);
        // Voltage from lookup + load sag (proportional to current demand)
        const vSag = avgPWM * 0.002;   // small droop under load
        this.voltage = this.voltageFromPercent(this.capacityPct) - vSag;
        this.voltage = Math.max(FW.BATT_EMPTY_VOLTAGE, this.voltage);
    }

    voltageFromPercent(pct) {
        return FW.BATT_EMPTY_VOLTAGE + (pct / 100) * (FW.BATT_FULL_VOLTAGE - FW.BATT_EMPTY_VOLTAGE);
    }

    percentFromVoltage(v) {
        // 11-point lookup — exact firmware battPercentFromVoltage()
        const vT = [12.6, 12.4, 12.2, 12.0, 11.8, 11.5, 11.2, 10.8, 10.4, 10.0, 9.6];
        const pT = [100, 95, 88, 78, 65, 50, 35, 20, 10, 4, 0];
        if (v >= vT[0]) return 100;
        if (v <= vT[10]) return 0;
        for (let i = 0; i < 10; i++) {
            if (v >= vT[i + 1]) {
                const t = (v - vT[i + 1]) / (vT[i] - vT[i + 1]);
                return pT[i + 1] + t * (pT[i] - pT[i + 1]);
            }
        }
        return 0;
    }

    // Simulated ADC read (matches firmware readBatteryVoltage())
    adcRead() {
        const noiseV = gaussNoise(0.01);
        const trueADC = (this.voltage / FW.BATT_DIVIDER_RATIO) * (FW.ADC_BITS / FW.ADC_REF_VOLTAGE);
        return Math.round(clamp(trueADC + gaussNoise(5), 0, FW.ADC_BITS));
    }
}

// ── GPS (Neo-6M, GPIO 16/17 Serial2) ─────────────────────────────────────
class SimGPS {
    constructor(startLat, startLng) {
        this.trueLat = startLat;
        this.trueLng = startLng;
        this.locked = false;
        this.satellites = 0;
        this.hdop = 99.9;
        this.lastUpdate = 0;
        this.speed_mps = 0;
        this.course_deg = 0;
        this._lockTimer = 0;
        // GPS starts in cold-start mode — takes a few seconds to lock
        this._acquireDelay = 6000;    // 6s simulated cold start
        this._bootTime = Date.now();
    }

    // Call every physics tick with the true rover position
    update(trueLat, trueLng, speedMs, headingDeg) {
        this.trueLat = trueLat;
        this.trueLng = trueLng;
        this.speed_mps = speedMs;
        this.course_deg = headingDeg;

        const age = Date.now() - this._bootTime;

        if (!this.locked) {
            if (age > this._acquireDelay) {
                this.locked = true;
                this.satellites = Math.round(8 + Math.random() * 4); // 8–12 sats
                this.hdop = 1.2 + Math.random() * 0.5;
                this.lastUpdate = Date.now();
                simLog('[GPS] 🛰️ Lock acquired!');
            }
            return null;
        }

        // 1Hz NMEA fix — only emit once per second
        if (Date.now() - this.lastUpdate < 1000) return null;
        this.lastUpdate = Date.now();

        // Vary satellite count and HDOP realistically
        this.satellites = clamp(this.satellites + Math.round(gaussNoise(0.3)), 6, 15);
        this.hdop = clamp(this.hdop + gaussNoise(0.05), 0.8, 2.5);

        // GPS noise proportional to HDOP (metres → degrees)
        const noiseSigmaM = this.hdop * 1.5;
        const noiseLatM = gaussNoise(noiseSigmaM);
        const noiseLngM = gaussNoise(noiseSigmaM);
        const cosLat = Math.max(0.0001, Math.cos(deg2rad(trueLat)));

        return {
            lat: trueLat + noiseLatM / 111320,
            lng: trueLng + noiseLngM / (111320 * cosLat),
            satellites: this.satellites,
            hdop: this.hdop,
            speed_mps: this.speed_mps + gaussNoise(0.05),
            course_deg: (this.course_deg + gaussNoise(0.5) + 360) % 360
        };
    }

    killLock() {
        this.locked = false;
        this.satellites = 0;
        this.hdop = 99.9;
        this._acquireDelay = 4000;   // Shorter re-lock
        this._bootTime = Date.now();
        simLog('[GPS] 🔴 Lock LOST');
    }

    restoreLock() {
        this._acquireDelay = 3000;
        this._bootTime = Date.now();
    }
}

// ── COMPASS (QMC5883L, GPIO 21/22 I2C) ───────────────────────────────────
class SimCompass {
    constructor() {
        this.trueHeading = 90.0;    // degrees, starts facing East
        this.offset = 0.0;     // Auto-calibrated compassOffset
        this.rawNoiseSigma = 1.5;     // degrees
        this.calibrated = false;
        this._headingSmoothed = 90.0;
        this._initialized = false;
    }

    read(trueHeading) {
        this.trueHeading = trueHeading;

        // Raw reading = true heading + declination inverse + noise
        const raw = (trueHeading + FW.MAGNETIC_DECLINATION + this.offset
            + gaussNoise(this.rawNoiseSigma) + 360) % 360;
        return raw;
    }

    // Firmware's smoothed heading (HEADING_ALPHA=0.3)
    smooth(raw) {
        if (!this._initialized) {
            this._headingSmoothed = raw;
            this._initialized = true;
            return raw;
        }
        let diff = raw - this._headingSmoothed;
        if (diff > 180) diff -= 360;
        if (diff < -180) diff += 360;
        this._headingSmoothed = (this._headingSmoothed + FW.HEADING_ALPHA * diff + 360) % 360;
        return this._headingSmoothed;
    }

    get smoothedHeading() { return this._headingSmoothed; }
}

// ── MOTORS (L298N, GPIO 25/26/27 + 33/14/12) ──────────────────────────────
class SimMotors {
    constructor() {
        this.currentL = 0;    // Actual PWM speed (-255 to 255)
        this.currentR = 0;
        this.targetL = 0;
        this.targetR = 0;
        this._lastRamp = 0;
        this._brakeUntil = 0;
        this.voltage = FW.BATT_FULL_VOLTAGE;
    }

    setTarget(l, r) {
        this.targetL = clamp(l, -FW.MAX_SPEED, FW.MAX_SPEED);
        this.targetR = clamp(r, -FW.MAX_SPEED, FW.MAX_SPEED);
    }

    halt() {
        this.targetL = this.targetR = 0;
        this.currentL = this.currentR = 0;
        this._brakeUntil = Date.now() + 60;   // L298N brake hold 60ms
    }

    // Called every RAMP_TICK_MS — mirrors updateSpeedRamp()
    rampTick() {
        const now = Date.now();
        if (now - this._lastRamp < FW.RAMP_TICK_MS) return;
        this._lastRamp = now;

        const ramp = (cur, target) => {
            if (cur < target) return Math.min(cur + FW.RAMP_ACCEL, target);
            if (cur > target) return Math.max(cur - FW.RAMP_DECEL, target);
            return cur;
        };
        this.currentL = ramp(this.currentL, this.targetL);
        this.currentR = ramp(this.currentR, this.targetR);
    }

    // Voltage-compensated applied PWM (mirrors applyMotors())
    get compensatedL() {
        const vm = this.voltage > 6 ? clamp(FW.BATT_FULL_VOLTAGE / this.voltage, 1, 1.5) : 1;
        return Math.abs(this.currentL) * vm;
    }
    get compensatedR() {
        const vm = this.voltage > 6 ? clamp(FW.BATT_FULL_VOLTAGE / this.voltage, 1, 1.5) : 1;
        return Math.abs(this.currentR) * vm;
    }

    get avgPWM() { return (this.compensatedL + this.compensatedR) / 2; }
    get isMoving() { return Math.abs(this.currentL) >= FW.MIN_SPEED || Math.abs(this.currentR) >= FW.MIN_SPEED; }
    get speedMs() {
        if (!this.isMoving) return 0;
        const translating = (this.currentL >= 0) === (this.currentR >= 0);
        if (!translating) return 0;
        return (this.avgPWM / FW.MAX_SPEED) * FW.MAX_ROVER_SPEED_MS;
    }

    // Convert differential PWM to turn-rate (°/s)
    get turnRateDegS() {
        const diff = this.currentR - this.currentL;   // +ve = left turn
        return (diff / FW.MAX_SPEED) * 120;           // up to 120°/s at full differential
    }
}

// ── SERVO + SONAR (GPIO 13 / GPIO 5+18) ──────────────────────────────────
class SimRadar {
    constructor() {
        this.radarIdx = 0;
        this.sweepingUp = true;
        this.radarMap = new Array(FW.RADAR_SLOTS).fill(999);
        this.attached = false;
        this.leftZone = 999;
        this.rightZone = 999;
        this.frontDist = 999;
    }

    // Get current servo angle in degrees
    get servoAngle() { return this.radarIdx * 10; }

    // Ray-cast against obstacle world — simulates sonar ping
    castRay(roverLat, roverLng, roverHeadingDeg, obstacleWorld) {
        // Servo angle relative to rover centre: slot 7.5 = straight ahead (75°)
        const relAngle = (this.radarIdx * 10) - FW.RADAR_CENTER_DEG;
        const absAngle = (roverHeadingDeg + relAngle + 360) % 360;
        const rayRad = deg2rad(absAngle);
        const cosLat = Math.max(0.0001, Math.cos(deg2rad(roverLat)));

        let minDist = 999;

        for (const obs of obstacleWorld) {
            // Vector from rover to obstacle centre
            const dLatM = (obs.lat - roverLat) * 111320;
            const dLngM = (obs.lng - roverLng) * 111320 * cosLat;
            const dist = Math.sqrt(dLatM * dLatM + dLngM * dLngM);
            if (dist > FW.SONAR_MAX_RANGE_CM / 100 + obs.radius) continue;

            // Project obstacle onto ray
            const dotProduct = dLatM * Math.cos(rayRad) + dLngM * Math.sin(rayRad);
            if (dotProduct < 0) continue;   // Behind rover

            // Perpendicular distance from ray to obstacle centre
            const perpDist = Math.abs(-dLatM * Math.sin(rayRad) + dLngM * Math.cos(rayRad));

            if (perpDist <= obs.radius) {
                // Sonar would hit this obstacle
                const hitDist = (dotProduct - Math.sqrt(Math.max(0, obs.radius ** 2 - perpDist ** 2))) * 100; // cm
                const cm = Math.round(clamp(hitDist, FW.SONAR_MIN_RANGE_CM, FW.SONAR_MAX_RANGE_CM));
                if (cm < minDist) minDist = cm;
            }
        }

        // Add sensor noise ±2 cm
        if (minDist < 999) minDist = Math.round(minDist + gaussNoise(2));
        return clamp(minDist, FW.SONAR_MIN_RANGE_CM, 999);
    }

    sweep(roverLat, roverLng, roverHeadingDeg, obstacleWorld, isActive) {
        if (!isActive) {
            this.radarMap.fill(999);
            this.frontDist = 999;
            return;
        }

        // Read current slot
        const d = this.castRay(roverLat, roverLng, roverHeadingDeg, obstacleWorld);
        this.radarMap[this.radarIdx] = d;

        // Advance sweep
        if (this.sweepingUp) {
            this.radarIdx++;
            if (this.radarIdx >= FW.RADAR_SLOTS - 1) { this.radarIdx = FW.RADAR_SLOTS - 1; this.sweepingUp = false; }
        } else {
            this.radarIdx--;
            if (this.radarIdx <= 0) { this.radarIdx = 0; this.sweepingUp = true; }
        }

        // Update zones at centre crossing
        if (this.radarIdx === 7 || this.radarIdx === 8) this._updateZones();
        this._recomputeFront();
    }

    _updateZones() {
        this.rightZone = Math.min(...this.radarMap.slice(0, 8));
        this.leftZone = Math.min(...this.radarMap.slice(8));
    }

    _recomputeFront() {
        // Front cone = slots 3–12 (30°–120°)
        this.frontDist = Math.min(...this.radarMap.slice(3, 13));
    }

    get sonarInterval() {
        if (this.frontDist < FW.OBS_DANGER) return FW.SONAR_INTERVAL_DANGER;
        if (this.frontDist < FW.OBS_CAUTION) return FW.SONAR_INTERVAL_CAUTION;
        return FW.SONAR_INTERVAL_CLEAR;
    }
}

// ════════════════════════════════════════════════════════════════════════════
//  BUZZER — non-blocking melody engine (console visual)
// ════════════════════════════════════════════════════════════════════════════
const MELODIES = {
    BOOT: '♪♫♬ — Boot fanfare',
    GPS_LOCK: '♪♫♬ — GPS lock triple chirp',
    MISSION_START: '♪♫♬ — Mission start launch sequence',
    WAYPOINT_REACHED: '♪♬ — Waypoint ding',
    MISSION_COMPLETE: '♪♫♬♬♬ — Mission complete fanfare',
    OBSTACLE: '♪♪ — Obstacle alert',
    ESTOP: '♩♩♩♩ — E-Stop alarm',
    CONNECTED: '♪♬ — Server connected',
    LOW_BATTERY: '♩♩♩ — Low battery warning',
    GPS_LOST: '♪♪♪♩ — GPS lost',
    STUCK: '♩♩♩ — Stuck recovery',
    GEOFENCE: '♩♪♩♪ — Geofence breach',
    MANUAL_OVERRIDE: '♪♩ — Manual override',
    CAL_DONE: '♪♫♬♫♬ — Calibration complete',
    RTH: '♪♩♪♩ — RTH homeward',
    POWER_ECO: '♪♩ — Power mode change',
    RESUME: '♪♫♬ — Mission resumed',
};

let currentMelody = null;

function playMelody(name, interrupt = false) {
    if (!interrupt && currentMelody) return;   // Don't interrupt unless priority
    currentMelody = name;
    simLog(`[BUZZER] ${MELODIES[name] || name}`);
    setTimeout(() => { if (currentMelody === name) currentMelody = null; }, 500);
}

// ════════════════════════════════════════════════════════════════════════════
//  NVS PERSISTENCE (mirrors ESP32 Preferences / NVS flash)
// ════════════════════════════════════════════════════════════════════════════
const NVS_PATH = path.resolve('./nvs_sim.json');

function nvsLoad() {
    try {
        return JSON.parse(fs.readFileSync(NVS_PATH, 'utf8'));
    } catch { return {}; }
}

function nvsSave(data) {
    try {
        fs.writeFileSync(NVS_PATH, JSON.stringify(data, null, 2));
    } catch (e) { simLog(`[NVS] Write error: ${e.message}`); }
}

// ════════════════════════════════════════════════════════════════════════════
//  OBSTACLE WORLD (2D physics environment)
// ════════════════════════════════════════════════════════════════════════════
//  Each obstacle: { lat, lng, radius (metres) }
const obstacleWorld = [
    // Default world — a few static obstacles around the start area
    // These will update dynamically based on rover start position at boot
];

function spawnObstacleAhead(roverLat, roverLng, roverHeadingDeg, distM = 2.0) {
    const hRad = deg2rad(roverHeadingDeg);
    const cosLat = Math.max(0.0001, Math.cos(deg2rad(roverLat)));
    const oLat = roverLat + (distM * Math.cos(hRad)) / 111320;
    const oLng = roverLng + (distM * Math.sin(hRad)) / (111320 * cosLat);
    obstacleWorld.push({ lat: oLat, lng: oLng, radius: 0.5, id: Date.now(), spawned: true });
    simLog(`[WORLD] 🧱 Obstacle spawned ${distM}m ahead (${oLat.toFixed(5)}, ${oLng.toFixed(5)})`);
}

function clearSpawnedObstacles() {
    let n = 0;
    for (let i = obstacleWorld.length - 1; i >= 0; i--) {
        if (obstacleWorld[i].spawned) { obstacleWorld.splice(i, 1); n++; }
    }
    simLog(`[WORLD] ✅ Cleared ${n} spawned obstacles`);
}

// ════════════════════════════════════════════════════════════════════════════
//  EVENT LOG — mirrors firmware 16-entry circular ring
// ════════════════════════════════════════════════════════════════════════════
const eventLog = [];
let evtIdx = 0;

function logEvent(level, msg) {
    const entry = { uptimeSec: Math.floor(process.uptime()), level, msg, ts: Date.now() };
    eventLog[evtIdx % 16] = entry;
    evtIdx++;
}

const BOOT_MS = Date.now();
function simLog(msg) {
    const elapsed = ((Date.now() - BOOT_MS) / 1000).toFixed(1);
    console.log(`\n[T+${elapsed}s] ${msg}`);
}

// ════════════════════════════════════════════════════════════════════════════
//  NAVIGATION ALGORITHMS — exact ports from firmware
// ════════════════════════════════════════════════════════════════════════════

// -- VFH Steering -----------------------------------------------------------
function computeVFHSteering(radarMap, goalBearingDeg, headingDeg) {
    const hist = new Array(FW.RADAR_SLOTS).fill(0);

    // Build density histogram
    for (let i = 0; i < FW.RADAR_SLOTS; i++) {
        const d = radarMap[i];
        hist[i] = (d >= FW.OBS_CLEAR || d === 999) ? 0
            : clamp(1 - (d - FW.OBS_CRITICAL) / (FW.OBS_CLEAR - FW.OBS_CRITICAL), 0, 1);
    }

    // 3-tap Gaussian smooth
    const tmp = [...hist];
    tmp[0] = (hist[0] * 2 + hist[1]) / 3;
    tmp[FW.RADAR_SLOTS - 1] = (hist[FW.RADAR_SLOTS - 2] + hist[FW.RADAR_SLOTS - 1] * 2) / 3;
    for (let i = 1; i < FW.RADAR_SLOTS - 1; i++) tmp[i] = (hist[i - 1] + hist[i] * 2 + hist[i + 1]) / 4;

    // Target slot from goal bearing relative to heading
    let bErr = goalBearingDeg - headingDeg;
    if (bErr > 180) bErr -= 360;
    if (bErr < -180) bErr += 360;
    const targetSlot = clamp(FW.RADAR_CENTER_SLOT + bErr / 10, 0, FW.RADAR_SLOTS - 1);

    // Score open valleys
    let bestSlot = FW.RADAR_CENTER_SLOT, bestScore = -1e9, anyOpen = false;
    for (let i = 0; i < FW.RADAR_SLOTS; i++) {
        if (tmp[i] > FW.VFH_THRESHOLD) continue;
        anyOpen = true;
        const distToTarget = Math.abs(i - targetSlot);
        let score = (1 - tmp[i]) * 100 - distToTarget * 14;
        for (let n = Math.max(0, i - 2); n <= Math.min(FW.RADAR_SLOTS - 1, i + 2); n++)
            if (tmp[n] <= FW.VFH_THRESHOLD) score += FW.VFH_VALLEY_BONUS;
        if (score > bestScore) { bestScore = score; bestSlot = i; }
    }

    if (!anyOpen) {
        let minD = 1e9;
        for (let i = 0; i < FW.RADAR_SLOTS; i++) if (tmp[i] < minD) { minD = tmp[i]; bestSlot = i; }
    }

    return clamp((FW.RADAR_CENTER_SLOT - bestSlot) / FW.RADAR_CENTER_SLOT * FW.PID_STEER_MAX,
        -FW.PID_STEER_MAX, FW.PID_STEER_MAX);
}

// -- Pure Pursuit -----------------------------------------------------------
function computePurePursuitSteering(curLat, curLng, tLat, tLng, headingDeg, speedMs) {
    const dist = haversine(curLat, curLng, tLat, tLng);
    const Ld = clamp(Math.min(FW.PP_LOOKAHEAD_MIN + speedMs * FW.PP_K, FW.PP_LOOKAHEAD_MAX), FW.PP_LOOKAHEAD_MIN, dist + 0.5);
    const bearing = courseTo(curLat, curLng, tLat, tLng);
    let alpha = bearing - headingDeg;
    if (alpha > 180) alpha -= 360;
    if (alpha < -180) alpha += 360;
    const alphaRad = deg2rad(alpha);
    const normGain = FW.PP_LOOKAHEAD_MIN / Math.max(Ld, 0.5);
    return clamp(Math.sin(alphaRad) * FW.PID_STEER_MAX * normGain * 2, -FW.PID_STEER_MAX, FW.PID_STEER_MAX);
}

// -- Adaptive PID -----------------------------------------------------------
let _prevHeadingError = 0;
let _prevPIDTime = 0;
let _integralError = 0;

function computeAdaptivePIDSteering(targetBearing, curHeading, dist, dt) {
    let error = targetBearing - curHeading;
    if (error > 180) error -= 360;
    if (error < -180) error += 360;

    if (Math.abs(error) < FW.PID_DEADBAND) { _prevHeadingError = error; return 0; }

    let kp = FW.PID_KP;
    if (dist < FW.CRAWL_RADIUS) kp *= 0.55;
    else if (dist < FW.DECEL_RADIUS) kp *= 0.80;
    if (Math.abs(error) > 60) kp *= 1.30;

    if (dt <= 0.001 || dt > 2) dt = 0.02;
    const derivative = (error - _prevHeadingError) / dt;
    _prevHeadingError = error;

    if (Math.abs(error) < 20)
        _integralError = clamp(_integralError + error * dt, -30, 30);
    else
        _integralError *= 0.92;

    const steer = kp * error + FW.PID_KI * _integralError + FW.PID_KD * derivative;
    return clamp(steer, -FW.PID_STEER_MAX, FW.PID_STEER_MAX);
}

// -- Smart speed -----------------------------------------------------------
function computeSmartSpeed(dist, frontDist, powerModeStr, obstacleMemCount) {
    let base = FW.CRUISE_SPEED;
    if (dist < FW.PRECISION_RADIUS) base = FW.PRECISION_SPEED;
    else if (dist < FW.CRAWL_RADIUS) base = FW.CRAWL_SPEED;
    else if (dist < FW.DECEL_RADIUS)
        base = Math.round(FW.CRAWL_SPEED + (dist - FW.CRAWL_RADIUS) / (FW.DECEL_RADIUS - FW.CRAWL_RADIUS) * (FW.CRUISE_SPEED - FW.CRAWL_SPEED));

    if (frontDist < FW.OBS_CAUTION && frontDist >= FW.OBS_DANGER) base = Math.min(base, FW.CRAWL_SPEED);
    if (obstacleMemCount > 0) base = Math.min(base, FW.CRAWL_SPEED);

    // Power mode scaling
    if (powerModeStr === 'ECO') base = Math.round(base * 0.85);
    if (powerModeStr === 'ULTRA_ECO') base = Math.round(base * 0.70);

    return Math.max(base, FW.MIN_SPEED);
}

// ════════════════════════════════════════════════════════════════════════════
//  MAIN DIGITAL TWIN — the full rover state machine
// ════════════════════════════════════════════════════════════════════════════

const SERVER_URL = process.env.SERVER_URL || 'http://localhost:3001';

// Hardware subsystems
const battery = new SimBattery();
const gps = new SimGPS(10.047871, 78.147971);
const compass = new SimCompass();
const motors = new SimMotors();
const radar = new SimRadar();
const kalman = new KalmanFilter();

// ── Rover world position (ground truth, invisible to Kalman) ─────────────
let trueLat = 10.047871;
let trueLng = 78.147971;
let trueHead = 90.0;         // degrees

// ── Firmware state machine ────────────────────────────────────────────────
const STATES = { IDLE: 0, MANUAL: 1, NAVIGATING: 2, AVOIDING: 3, GPS_WAIT: 4, EMERGENCY: 5, RTH: 6, CALIBRATING: 7, GPS_AVERAGE: 8, PAUSED: 9 };
const STATE_NAMES = ['IDLE', 'MANUAL', 'AUTO', 'AVOIDING', 'GPS_WAIT', 'E-STOP', 'RTH', 'CALIBRATING', 'GPS_AVG', 'PAUSED'];
let currentState = STATES.IDLE;
const stateEnteredAt = new Array(10).fill(Date.now());
const stateTotalMs = new Array(10).fill(0);

function changeState(ns) {
    if (ns === currentState) return;
    const now = Date.now();
    stateTotalMs[currentState] += now - stateEnteredAt[currentState];
    stateEnteredAt[ns] = now;
    simLog(`[STATE] ${STATE_NAMES[currentState]} → ${STATE_NAMES[ns]}`);
    currentState = ns;
}

// ── Mission queues ────────────────────────────────────────────────────────
let missionQueue = [];
let missionIdx = 0;
let breadcrumbs = [];
let crumbIdx = 0;
let isBreadcrumb = false;
let isRTH = false;
let targetLat = 0, targetLng = 0;
let missionActive = false;

// ── Sensor state (Kalman-filtered, matches curLat/curLng in firmware) ─────
let curLat = 0, curLng = 0;
let headingSmoothed = 90;
let headingInit = false;
let gpsLocked = false;
let gpsSats = 0;
let lastGPSUpdateMs = 0;
let lastRealLat = 0, lastRealLng = 0;
let learnedMaxMs = FW.MAX_ROVER_SPEED_MS;
let drActive = false;
let lastGPSSpeedMs = 0;
let compassOffset = 0;
let straightDriveCount = 0;
let totalDist = 0;

// ── PID state ─────────────────────────────────────────────────────────────
let prevPIDTime = 0;
let preemptBias = 0;
let preAvoidState = STATES.NAVIGATING;

// ── Safety state ─────────────────────────────────────────────────────────
let homeBaseLat = 0, homeBaseLng = 0, homeBaseSet = false;
let emergencyStartMs = 0;
let avoidanceStartMs = 0;
let stuckCheckStart = 0;
let stuckAttempts = 0;
let gpsWaitStart = 0;
let battWarned20 = false;
let battWarned10 = false;
let lastMissionNVSSave = 0;
let lastHeartbeatMs = Date.now();
let serverConnected = false;

// ── GPS averaging state ───────────────────────────────────────────────────
let gpsAvgStartMs = 0;
let gpsAvgCount = 0;
const gpsAvgLats = [];
const gpsAvgLngs = [];
let gpsAvgRetries = 0;
let lastGPSFix = null;

// ── Trip computer ─────────────────────────────────────────────────────────
const trip = { maxSpeedMs: 0, avgSpeedMs: 0, totalDistM: 0, movingMs: 0, startMs: Date.now(), lastTickMs: Date.now(), waypointsDone: 0, obstaclesDodged: 0, stuckCount: 0 };

function tripTick(speedMs, distDelta) {
    const now = Date.now();
    const dt = now - trip.lastTickMs;
    trip.lastTickMs = now;
    if (speedMs > trip.maxSpeedMs) trip.maxSpeedMs = speedMs;
    trip.totalDistM += distDelta;
    if (speedMs > 0.1) {
        trip.movingMs += dt;
        if (trip.movingMs > 0) trip.avgSpeedMs = trip.totalDistM / (trip.movingMs / 1000);
    }
}

// ── Obstacle memory map (20 entries) ────────────────────────────────────
const obstacleMemory = [];
let obsWriteIdx = 0;
let obsMemCount = 0;

function updateObstacleMemory() {
    const now = Date.now();
    const active = obstacleMemory.filter(o => o && now - o.ts < FW.OBS_MEMORY_EXPIRY &&
        haversine(curLat, curLng, o.lat, o.lng) < FW.OBS_MEMORY_RADIUS);
    obsMemCount = active.length;
}

// ── Health scores ─────────────────────────────────────────────────────────
const health = { compass: 100, gps: 0, sonar: 100, battery: 100 };

function updateHealth() {
    const bPct = battery.percentFromVoltage(battery.voltage);
    health.battery = clamp(bPct, 0, 100);
    if (gpsLocked) {
        const hdopScore = clamp(100 - (gps.hdop - 1) * 25, 0, 100);
        const satScore = clamp(gpsSats * 10, 0, 100);
        health.gps = health.gps * 0.8 + (hdopScore * 0.6 + satScore * 0.4) * 0.2;
    } else {
        health.gps = Math.max(0, health.gps - 2);
    }
    const sonarOK = radar.frontDist < 999;
    health.sonar = sonarOK ? Math.min(100, health.sonar + 5) : Math.max(0, health.sonar - 5);
}

// ── Power mode ────────────────────────────────────────────────────────────
let powerMode = 'FULL';

function updatePowerMode(pct) {
    const prev = powerMode;
    powerMode = pct > 50 ? 'FULL' : pct > 25 ? 'ECO' : 'ULTRA_ECO';
    if (powerMode !== prev) {
        simLog(`[PWR] Mode → ${powerMode} (${pct.toFixed(0)}%)`);
        playMelody('POWER_ECO', false);
        logEvent(0, `PWR_${powerMode}`);
    }
}

// ── Telemetry sequence ────────────────────────────────────────────────────
let seqNum = 0;
let lastTelemMs = 0;

function getTelemInterval(rssi) {
    if (rssi > -60) return FW.TELEM_EXCELLENT;
    if (rssi > -70) return FW.TELEM_GOOD;
    if (rssi > -80) return FW.TELEM_FAIR;
    return FW.TELEM_POOR;
}

// ── NVS load on boot ──────────────────────────────────────────────────────
const nvs = nvsLoad();
compassOffset = clamp(nvs.compassOffset || 0, -FW.COMPASS_OFFSET_MAX, FW.COMPASS_OFFSET_MAX);
compass.offset = compassOffset;
const compassCalibrated = nvs.calDone || false;
simLog(`[NVS] compassOffset=${compassOffset.toFixed(2)}° calDone=${compassCalibrated}`);

// ── Manual control state ──────────────────────────────────────────────────
let lastManualCmd = 0;

// ════════════════════════════════════════════════════════════════════════════
//  SOCKET.IO CONNECTION
// ════════════════════════════════════════════════════════════════════════════
console.log('\n╔════════════════════════════════════════════════════════════╗');
console.log('║  🤖 TRAXIS v54.0 DIGITAL TWIN — Hardware Physics Simulation ║');
console.log('╠════════════════════════════════════════════════════════════╣');
console.log('║  Every sensor, motor, algorithm ported 1:1 from firmware   ║');
console.log('╚════════════════════════════════════════════════════════════╝\n');

const socket = io(SERVER_URL, { reconnection: true, reconnectionDelay: 2000 });

socket.on('connect', () => {
    socket.emit('identify', 'rover');
    serverConnected = true;
    lastHeartbeatMs = Date.now();
    playMelody('CONNECTED', true);
    simLog(`✅ Connected to Mission Control: ${SERVER_URL}`);
    simLog('Controls: [W/A/S/D]=drive [O]=obstacle [C]=clear [G]=GPS [B]=batt [T]=teleport [E]=estop [R]=reset [I]=info');
});

socket.on('connect_error', err => {
    serverConnected = false;
    simLog(`❌ Connection failed: ${err.message}`);
});

socket.on('disconnect', () => {
    serverConnected = false;
    simLog('[WIFI] Disconnected from server');
});

socket.on('identify', () => { /* ACK */ });

// ── Mission commands ──────────────────────────────────────────────────────

socket.on('receive-route', data => {
    if (!gpsLocked) return;
    breadcrumbs = data.breadcrumbs || [];
    if (breadcrumbs.length > 0) {
        crumbIdx = 0; isBreadcrumb = true; missionActive = true; isRTH = false;
        targetLat = breadcrumbs[0].lat; targetLng = breadcrumbs[0].lng;
        teleportIfFar(targetLat, targetLng);
        changeState(gpsLocked ? STATES.NAVIGATING : STATES.GPS_WAIT);
        playMelody('MISSION_START', true);
        resetNavState();
        trip.totalDistM = 0; trip.startMs = Date.now(); trip.waypointsDone = 0;
        simLog(`[MISSION] 🍞 Breadcrumb route: ${breadcrumbs.length} points`);
        socket.emit('cmd-ack', { event: 'receive-route', ok: true });
    }
});

socket.on('start-mission', data => {
    if (!gpsLocked) { socket.emit('cmd-ack', { event: 'start-mission', ok: false, reason: 'GPS not locked' }); return; }
    missionQueue = (data.waypoints || []).slice(0, 20);
    if (missionQueue.length > 0) {
        missionIdx = 0; isBreadcrumb = false; missionActive = true; isRTH = false;
        targetLat = missionQueue[0].lat; targetLng = missionQueue[0].lng;
        teleportIfFar(targetLat, targetLng);
        changeState(STATES.NAVIGATING);
        playMelody('MISSION_START', true);
        resetNavState();
        trip.totalDistM = 0; trip.startMs = Date.now(); trip.waypointsDone = 0;
        simLog(`[MISSION] 🚀 ${missionQueue.length} waypoints`);
        socket.emit('cmd-ack', { event: 'start-mission', ok: true });
    }
});

socket.on('mission-target', data => {
    if (!gpsLocked || !data) return;
    missionQueue = [{ lat: data.lat, lng: data.lng }];
    missionIdx = 0; isBreadcrumb = false; missionActive = true; isRTH = false;
    targetLat = data.lat; targetLng = data.lng;
    teleportIfFar(targetLat, targetLng);
    changeState(gpsLocked ? STATES.NAVIGATING : STATES.GPS_WAIT);
    playMelody('MISSION_START', true); resetNavState();
    socket.emit('cmd-ack', { event: 'mission-target', ok: true });
    simLog(`[MISSION] 🎯 Direct target received`);
});

socket.on('set-target', data => socket.emit('mission-target', data));

socket.on('return-to-home', data => {
    const tgt = data || { lat: homeBaseLat, lng: homeBaseLng };
    if (!isValidCoord(tgt.lat, tgt.lng)) { socket.emit('cmd-ack', { event: 'return-to-home', ok: false, reason: 'Invalid coords' }); return; }
    missionQueue = [{ lat: tgt.lat, lng: tgt.lng }];
    missionIdx = 0; isBreadcrumb = false; missionActive = true; isRTH = true;
    targetLat = tgt.lat; targetLng = tgt.lng;
    changeState(gpsLocked ? STATES.RTH : STATES.GPS_WAIT);
    playMelody('RTH', true); resetNavState();
    socket.emit('cmd-ack', { event: 'return-to-home', ok: true });
    simLog('[RTH] 🏠 Return-to-Home activated');
});

socket.on('emergency-stop', () => {
    triggerEStop('Dashboard command');
});

socket.on('emergency-reset', () => {
    if (currentState === STATES.EMERGENCY) {
        changeState(STATES.IDLE); emergencyStartMs = 0;
        playMelody('CONNECTED');
        socket.emit('cmd-ack', { event: 'emergency-reset', ok: true });
        simLog('[SAFETY] E-Stop cleared → IDLE');
    }
});

socket.on('abort-mission', () => {
    changeState(STATES.IDLE);
    missionActive = false; isBreadcrumb = false; isRTH = false;
    motors.halt(); resetNavState(); clearMissionNVS();
    socket.emit('mission-update', { status: 'ABORTED' });
    socket.emit('cmd-ack', { event: 'abort-mission', ok: true });
    simLog('[MISSION] 🛑 Aborted');
});

socket.on('pause-mission', () => {
    if (missionActive && (currentState === STATES.NAVIGATING || currentState === STATES.AVOIDING || currentState === STATES.GPS_WAIT)) {
        changeState(STATES.PAUSED); motors.halt();
        socket.emit('mission-update', { status: 'PAUSED' });
        socket.emit('cmd-ack', { event: 'pause-mission', ok: true });
    }
});

socket.on('resume-mission', () => {
    if (missionActive && currentState === STATES.PAUSED) {
        changeState(gpsLocked ? (isRTH ? STATES.RTH : STATES.NAVIGATING) : STATES.GPS_WAIT);
        playMelody('RESUME');
        socket.emit('mission-update', { status: 'RESUMED' });
        socket.emit('cmd-ack', { event: 'resume-mission', ok: true });
    }
});

socket.on('skip-waypoint', () => {
    if (currentState === STATES.GPS_AVERAGE) { gpsAvgStartMs = 0; changeState(isRTH ? STATES.RTH : STATES.NAVIGATING); }
    _integralError = 0; _prevHeadingError = 0; prevPIDTime = 0;
    stuckCheckStart = 0; stuckAttempts = 0; gpsAvgRetries = 0;
    advanceWaypoint();
    socket.emit('cmd-ack', { event: 'skip-waypoint', ok: true });
});

socket.on('command', data => {
    if (currentState === STATES.EMERGENCY || !data) return;
    if (missionActive && currentState !== STATES.MANUAL) {
        missionActive = false; isBreadcrumb = false; isRTH = false;
        resetNavState(); clearMissionNVS();
        socket.emit('mission-update', { status: 'CANCELLED', reason: 'Manual override' });
        playMelody('MANUAL_OVERRIDE', true);
    }
    changeState(STATES.MANUAL); lastManualCmd = Date.now();
    const spd = clamp(data.speed || FW.CRUISE_SPEED, 0, FW.MAX_SPEED);
    const type = data.type || '';
    if (type === 'FORWARD') motors.setTarget(spd, spd);
    else if (type === 'BACKWARD') motors.setTarget(-spd, -spd);
    else if (type === 'LEFT') motors.setTarget(-FW.TURN_SPEED, FW.TURN_SPEED);
    else if (type === 'RIGHT') motors.setTarget(FW.TURN_SPEED, -FW.TURN_SPEED);
    else if (type === 'STOP' || type === 'CENTER') { motors.setTarget(0, 0); lastManualCmd = Date.now(); changeState(STATES.IDLE); }
    else if (type === 'BUZZER') playMelody('OBSTACLE');
});

socket.on('cmd-ack', () => { });   // Server echoes back — silently handled

// ════════════════════════════════════════════════════════════════════════════
//  NAVIGATION HELPERS
// ════════════════════════════════════════════════════════════════════════════

function resetNavState() {
    _prevHeadingError = 0; prevPIDTime = 0; _integralError = 0;
    stuckAttempts = 0; stuckCheckStart = 0; straightDriveCount = 0;
    gpsAvgStartMs = 0; gpsWaitStart = 0;
    lastGPSSpeedMs = 0; obsMemCount = 0; obsWriteIdx = 0;
    gpsAvgRetries = 0; avoidanceStartMs = 0; drActive = false; preemptBias = 0;
    obstacleMemory.length = 0;
}

function clearMissionNVS() {
    const d = nvsLoad();
    d.missionActive = false;
    nvsSave(d);
}

function saveMissionNVS() {
    if (!missionActive || isBreadcrumb || isRTH) { clearMissionNVS(); return; }
    const d = nvsLoad();
    d.missionActive = true;
    d.missionTotal = missionQueue.length;
    d.missionIdx = missionIdx;
    missionQueue.slice(missionIdx).forEach((wp, i) => {
        d[`mLat${missionIdx + i}`] = wp.lat;
        d[`mLng${missionIdx + i}`] = wp.lng;
    });
    nvsSave(d);
}

function teleportIfFar(tLat, tLng) {
    const dist = haversine(trueLat, trueLng, tLat, tLng);
    if (dist > 1000) {
        simLog(`[SIM] 🛸 Target ${dist.toFixed(0)}m away — auto-teleporting`);
        trueLat = tLat - 0.0002;
        trueLng = tLng - 0.0002;
        homeBaseLat = trueLat; homeBaseLng = trueLng;
        kalman.reset();
        gps.trueLat = trueLat; gps.trueLng = trueLng;
    }
}

function triggerEStop(reason) {
    changeState(STATES.EMERGENCY);
    emergencyStartMs = Date.now();
    motors.halt();
    missionActive = false; isBreadcrumb = false; isRTH = false;
    clearMissionNVS();
    resetNavState();
    playMelody('ESTOP', true);
    logEvent(2, 'ESTOP');
    socket.emit('emergency-stop-activated');
    simLog(`[SAFETY] 🚨 E-STOP — ${reason}`);
}

function triggerAutoRTH(reason) {
    if (!homeBaseSet || currentState === STATES.RTH || isRTH ||
        currentState === STATES.EMERGENCY || currentState === STATES.CALIBRATING) return;
    simLog(`[RTH] 🏠 Auto-RTH: ${reason}`);
    targetLat = homeBaseLat; targetLng = homeBaseLng;
    missionQueue = [{ lat: homeBaseLat, lng: homeBaseLng }]; missionIdx = 0;
    missionActive = true; isBreadcrumb = false; isRTH = true;
    changeState(STATES.RTH); resetNavState();
    playMelody('RTH', true);
    logEvent(1, reason.slice(0, 27));
    socket.emit('auto-rth', { reason, homeLat: homeBaseLat, homeLng: homeBaseLng });
}

function advanceWaypoint() {
    if (isBreadcrumb) {
        crumbIdx++;
        trip.waypointsDone++;
        socket.emit('breadcrumb-progress', { current: crumbIdx, total: breadcrumbs.length });
        playMelody('WAYPOINT_REACHED');
        if (crumbIdx >= breadcrumbs.length) {
            missionActive = false; isBreadcrumb = false; isRTH = false;
            motors.halt(); changeState(STATES.IDLE);
            socket.emit('mission-update', { status: 'COMPLETED', distance: trip.totalDistM });
            playMelody('MISSION_COMPLETE', true); clearMissionNVS();
            simLog('[NAV] ✅ Breadcrumb route COMPLETE!');
        } else {
            targetLat = breadcrumbs[crumbIdx].lat; targetLng = breadcrumbs[crumbIdx].lng;
        }
    } else if (missionActive) {
        missionIdx++;
        trip.waypointsDone++;
        socket.emit('waypoint-reached', { index: missionIdx - 1, lat: curLat, lng: curLng });
        playMelody('WAYPOINT_REACHED');
        if (missionIdx >= missionQueue.length) {
            missionActive = false; isRTH = false;
            motors.halt(); changeState(STATES.IDLE);
            socket.emit('mission-update', { status: 'COMPLETED', distance: trip.totalDistM, maxSpeed: trip.maxSpeedMs });
            playMelody('MISSION_COMPLETE', true); clearMissionNVS();
            simLog('[NAV] ✅ MISSION COMPLETE!');
        } else {
            targetLat = missionQueue[missionIdx].lat; targetLng = missionQueue[missionIdx].lng;
        }
    }
}

function getArrivalRadius() {
    const hdopScale = gps.hdop > 3 ? 1.5 : gps.hdop > 2 ? 1.25 : 1.0;
    if (isBreadcrumb) return (crumbIdx >= breadcrumbs.length - 1 ? FW.ARRIVAL_RADIUS_FINAL : 3.5) * hdopScale;
    return (missionActive && missionIdx >= missionQueue.length - 1 ? FW.ARRIVAL_RADIUS_FINAL : FW.ARRIVAL_RADIUS_MID) * hdopScale;
}

// ════════════════════════════════════════════════════════════════════════════
//  MAIN PHYSICS + STATE MACHINE TICK
// ════════════════════════════════════════════════════════════════════════════
let lastPhysicsTick = Date.now();
let lastSonarTick = Date.now();
let lastCompassTick = Date.now();
let lastGPSTick = Date.now();
let lastBattTick = Date.now();
let lastNVSTick = Date.now();

const PHYSICS_HZ = 50;    // 50 Hz physics tick
const PHYSICS_MS = 1000 / PHYSICS_HZ;

setInterval(() => {
    const now = Date.now();
    const dtS = Math.min((now - lastPhysicsTick) / 1000, 0.1);
    lastPhysicsTick = now;

    // ── Motor ramp (every 20ms) ────────────────────────────────────────────
    motors.voltage = battery.voltage;
    motors.rampTick();

    // ── True rover kinematics ─────────────────────────────────────────────
    const physSpeedMs = (Math.abs(motors.currentL) + Math.abs(motors.currentR)) / 2 / FW.MAX_SPEED * learnedMaxMs;
    const translating = (motors.currentL >= 0) === (motors.currentR >= 0) && motors.isMoving;

    if (translating && motors.isMoving) {
        const hRad = deg2rad(trueHead);
        const cosLat = Math.max(0.0001, Math.cos(deg2rad(trueLat)));
        const prevLat = trueLat, prevLng = trueLng;
        trueLat += (physSpeedMs * dtS * Math.cos(hRad)) / 111320;
        trueLng += (physSpeedMs * dtS * Math.sin(hRad)) / (111320 * cosLat);
        const moved = haversine(prevLat, prevLng, trueLat, trueLng);
        totalDist += moved;
        tripTick(physSpeedMs, moved);
    }

    // Apply turn rate from differential
    const turnRate = motors.turnRateDegS;
    trueHead = (trueHead + turnRate * dtS + 360) % 360;

    // ── Compass (50ms interval) ────────────────────────────────────────────
    if (now - lastCompassTick >= 50) {
        lastCompassTick = now;
        const raw = compass.read(trueHead);
        // Apply firmware smoothing
        if (!headingInit) {
            headingSmoothed = raw; headingInit = true;
        } else {
            let diff = raw - headingSmoothed;
            if (diff > 180) diff -= 360; if (diff < -180) diff += 360;
            headingSmoothed = (headingSmoothed + FW.HEADING_ALPHA * diff + 360) % 360;
        }
    }

    // ── GPS update (1Hz) ──────────────────────────────────────────────────
    if (now - lastGPSTick >= 200) {   // Check at 5Hz, GPS fires at 1Hz
        lastGPSTick = now;
        const fix = gps.update(trueLat, trueLng, translating ? physSpeedMs : 0, trueHead);

        if (fix) {
            lastGPSFix = fix;
            const dtGPS = (now - lastGPSUpdateMs) / 1000;

            // Spoofing check: reject impossible jumps
            if (gpsLocked) {
                const jump = haversine(lastRealLat, lastRealLng, fix.lat, fix.lng);
                const maxJump = learnedMaxMs * 2 * Math.max(dtGPS, 1);
                if (jump > maxJump && jump > 10) {
                    simLog(`[GPS] ⚠️ Spoofing? ${jump.toFixed(1)}m in ${dtGPS.toFixed(1)}s — REJECTED`);
                    logEvent(1, 'GPS_SPOOF_REJECT');
                    return;
                }
            }

            // Kalman update
            kalman.predict(dtGPS);
            kalman.update(fix.lat, fix.lng, fix.hdop, dtGPS);

            curLat = kalman.lat; curLng = kalman.lng;
            lastRealLat = fix.lat; lastRealLng = fix.lng;
            lastGPSUpdateMs = now; gpsSats = fix.satellites;
            drActive = false;

            if (!gpsLocked) {
                gpsLocked = true;
                if (!homeBaseSet && gpsSats >= 6 && fix.hdop <= FW.GPS_HDOP_MAX) {
                    homeBaseLat = curLat; homeBaseLng = curLng; homeBaseSet = true;
                    simLog(`[GEO] 🏠 Home set: ${curLat.toFixed(6)},${curLng.toFixed(6)}`);
                    playMelody('CONNECTED');
                }
                playMelody('GPS_LOCK', true);
                logEvent(0, 'GPS_LOCK');
                if (missionActive && currentState === STATES.GPS_WAIT)
                    changeState(isRTH ? STATES.RTH : STATES.NAVIGATING);
            }

            // Speed learning (straight drive, GPS speed valid)
            if (fix.speed_mps > 0.1 && physSpeedMs > 0.1) {
                const pwmFrac = (Math.abs(motors.currentL) + Math.abs(motors.currentR)) / 2 / 255;
                if (pwmFrac >= FW.SPEED_LEARN_MIN_PWM) {
                    const estMax = fix.speed_mps / pwmFrac;
                    if (estMax > 0.2 && estMax < 3.0)
                        learnedMaxMs = learnedMaxMs * (1 - FW.SPEED_LEARN_ALPHA) + estMax * FW.SPEED_LEARN_ALPHA;
                    learnedMaxMs = clamp(learnedMaxMs, FW.SPEED_LEARN_CLAMP_LO, FW.SPEED_LEARN_CLAMP_HI);
                }
                lastGPSSpeedMs = clamp(fix.speed_mps, 0, FW.DR_MAX_SPEED_CLAMP);
            }

            // Compass auto-offset calibration
            if (fix.speed_mps * 3.6 >= FW.AUTOCAL_SPEED_KMH &&
                (currentState === STATES.NAVIGATING || currentState === STATES.RTH)) {
                let bDiff = fix.course_deg - headingSmoothed;
                if (bDiff > 180) bDiff -= 360; if (bDiff < -180) bDiff += 360;
                if (Math.abs(bDiff) < 30) {
                    if (++straightDriveCount >= FW.AUTOCAL_STRAIGHT_THRESH) {
                        const corr = clamp(bDiff * 0.1, -FW.AUTOCAL_MAX_CORRECTION, FW.AUTOCAL_MAX_CORRECTION);
                        compassOffset = clamp(compassOffset + corr, -FW.COMPASS_OFFSET_MAX, FW.COMPASS_OFFSET_MAX);
                        compass.offset = compassOffset;
                        straightDriveCount = 0;
                    }
                } else { straightDriveCount = 0; }
            }

        } else if (!gps.locked && gpsLocked) {
            // GPS lost
            gpsLocked = false; gpsSats = 0;
            kalman.reset();
            if (currentState === STATES.NAVIGATING || currentState === STATES.RTH) {
                changeState(STATES.GPS_WAIT); motors.halt();
            }
            playMelody('GPS_LOST', true); logEvent(1, 'GPS_LOCK_LOST');
        }
    }

    // ── GPS lock-loss timeout (10s stale) ──────────────────────────────────
    if (gpsLocked && now - lastGPSUpdateMs > FW.GPS_LOCK_LOST_MS) {
        gpsLocked = false; gpsSats = 0; kalman.reset(); drActive = false;
        if (currentState === STATES.NAVIGATING || currentState === STATES.RTH) {
            changeState(STATES.GPS_WAIT); motors.halt();
        }
        playMelody('GPS_LOST', true); logEvent(1, 'GPS_STALE_LOST');
        simLog('[GPS] Lock lost (10s stale)');
    }

    // ── Dead reckoning ──────────────────────────────────────────────────
    if (gpsLocked && motors.isMoving && (now - lastGPSUpdateMs > 1500) &&
        (currentState === STATES.NAVIGATING || currentState === STATES.RTH || currentState === STATES.AVOIDING)) {
        kalman.injectDRVelocity(lastGPSSpeedMs || physSpeedMs, headingSmoothed);
        kalman.predict(dtS);
        curLat = kalman.lat; curLng = kalman.lng;
        drActive = true;
    }

    // ── Sonar sweep (dynamic interval) ───────────────────────────────────
    const isActive = (currentState === STATES.NAVIGATING || currentState === STATES.RTH ||
        currentState === STATES.AVOIDING || currentState === STATES.GPS_AVERAGE ||
        currentState === STATES.PAUSED);
    if (now - lastSonarTick >= radar.sonarInterval) {
        lastSonarTick = now;
        radar.sweep(trueLat, trueLng, trueHead, obstacleWorld, isActive);
    }

    // ── Battery (every 100ms) ──────────────────────────────────────────────
    if (now - lastBattTick >= 100) {
        lastBattTick = now;
        battery.tick(0.1, motors.avgPWM);
        updatePowerMode(battery.percentFromVoltage(battery.voltage));

        const bPct = battery.percentFromVoltage(battery.voltage);
        if (bPct <= FW.BATT_CRITICAL_THRESHOLD && currentState !== STATES.RTH && currentState !== STATES.IDLE)
            triggerAutoRTH('CRITICAL_BATTERY');
        else if (bPct <= FW.BATT_LOW_THRESHOLD && !battWarned10) {
            battWarned10 = true;
            playMelody('LOW_BATTERY');
            simLog(`[BATT] ⚠️ LOW: ${bPct.toFixed(1)}%`);
            logEvent(1, 'BATT_LOW');
        }
        if (bPct > FW.BATT_LOW_THRESHOLD + 5) { battWarned10 = false; battWarned20 = false; }
    }

    // ── Health scores ──────────────────────────────────────────────────────
    updateHealth();
    updateObstacleMemory();

    // ── Geofence check ──────────────────────────────────────────────────────
    if (homeBaseSet && gpsLocked && (currentState === STATES.NAVIGATING || currentState === STATES.AVOIDING)) {
        const gfDist = haversine(curLat, curLng, homeBaseLat, homeBaseLng);
        if (gfDist > FW.GEOFENCE_RADIUS) {
            playMelody('GEOFENCE', true); triggerAutoRTH('GEOFENCE_BREACH');
            logEvent(2, 'GEOFENCE_BREACH');
        }
    }

    // ── Heartbeat dead man's switch ────────────────────────────────────────
    if (serverConnected && now - lastHeartbeatMs > FW.HEARTBEAT_TIMEOUT) {
        serverConnected = false;
        if (currentState === STATES.MANUAL) { motors.halt(); changeState(STATES.IDLE); simLog('[SAFETY] Heartbeat lost MANUAL — stopping'); }
        else if (currentState === STATES.NAVIGATING || currentState === STATES.RTH) simLog('[AUTONOMY] Heartbeat lost — continuing mission');
        else if (homeBaseSet && gpsLocked) { simLog('[SAFETY] Heartbeat lost — dead-man RTH'); triggerAutoRTH('WIFI_SEVERED'); }
        else { motors.halt(); missionActive = false; changeState(STATES.IDLE); }
    }
    if (serverConnected) lastHeartbeatMs = now;

    // ── Manual timeout ──────────────────────────────────────────────────────
    if (currentState === STATES.MANUAL && now - lastManualCmd > FW.MANUAL_TIMEOUT) {
        motors.halt(); changeState(STATES.IDLE);
    }

    // ── Mission NVS save ────────────────────────────────────────────────────
    if (missionActive && !isBreadcrumb && !isRTH &&
        (currentState === STATES.NAVIGATING || currentState === STATES.RTH) &&
        now - lastNVSTick > FW.MISSION_NVS_SAVE_MS) {
        lastNVSTick = now; saveMissionNVS();
    }

    // ════════════════════════════════════════════════════════════════════════
    //  MAIN STATE MACHINE (LizardBrain equivalent)
    // ════════════════════════════════════════════════════════════════════════

    switch (currentState) {

        case STATES.IDLE:
        case STATES.CALIBRATING:
        case STATES.PAUSED:
            break;

        case STATES.EMERGENCY:
            if (!emergencyStartMs) emergencyStartMs = now;
            if (now - emergencyStartMs > FW.EMERGENCY_TIMEOUT) {
                changeState(STATES.IDLE); emergencyStartMs = 0;
                simLog('[SAFETY] E-Stop auto-timeout → IDLE');
            }
            break;

        case STATES.GPS_WAIT:
            if (!gpsWaitStart) gpsWaitStart = now;
            if (gpsLocked) {
                gpsWaitStart = 0;
                changeState(isRTH ? STATES.RTH : STATES.NAVIGATING);
                simLog('[NAV] GPS acquired → navigating');
            } else if (now - gpsWaitStart > 60000) {
                gpsWaitStart = 0; motors.halt(); missionActive = false;
                changeState(STATES.IDLE); clearMissionNVS();
                socket.emit('mission-update', { status: 'FAILED', reason: 'GPS timeout 60s' });
                playMelody('ESTOP', true); logEvent(2, 'GPS_TIMEOUT');
                simLog('[NAV] GPS_WAIT timeout — mission cancelled');
            }
            break;

        case STATES.NAVIGATING:
        case STATES.RTH: {
            if (!gpsLocked || now - lastGPSUpdateMs > FW.GPS_STALE_TIMEOUT) {
                motors.setTarget(0, 0); break;
            }
            if (gps.hdop > FW.GPS_HDOP_MAX) { motors.setTarget(0, 0); break; }

            // Enter avoidance
            if (radar.frontDist < FW.OBS_AVOID_ENTER) {
                preAvoidState = currentState;
                changeState(STATES.AVOIDING);
                avoidanceStartMs = now;
                simLog(`[NAV] Obstacle ${radar.frontDist}cm → AVOIDING`);
                break;
            }

            // Stuck detection
            const gpsSpd = lastGPSFix ? lastGPSFix.speed_mps : 0;
            if (motors.isMoving && gpsSpd < FW.STUCK_SPEED_THRESH && gpsLocked) {
                if (!stuckCheckStart) stuckCheckStart = now;
                if (now - stuckCheckStart > FW.STUCK_TIMEOUT) {
                    stuckAttempts++; trip.stuckCount++;
                    simLog(`[STUCK] Recovery ${stuckAttempts}/${FW.STUCK_MAX_RETRIES}`);
                    if (stuckAttempts > FW.STUCK_MAX_RETRIES) {
                        motors.halt(); missionActive = false; isRTH = false;
                        changeState(STATES.IDLE); resetNavState(); clearMissionNVS();
                        socket.emit('mission-update', { status: 'STUCK', distance: trip.totalDistM });
                        playMelody('ESTOP', true); logEvent(2, 'STUCK_ABORT');
                    } else {
                        // Reverse + turn
                        motors.setTarget(-FW.CRUISE_SPEED, -FW.CRUISE_SPEED);
                        setTimeout(() => {
                            if (stuckAttempts % 2 === 0) motors.setTarget(FW.TURN_SPEED, -FW.TURN_SPEED);
                            else motors.setTarget(-FW.TURN_SPEED, FW.TURN_SPEED);
                            setTimeout(() => { motors.halt(); playMelody('STUCK'); }, 500);
                        }, 600);
                    }
                    stuckCheckStart = 0; break;
                }
            } else { stuckCheckStart = 0; stuckAttempts = 0; }

            // Navigation math
            const dist = haversine(curLat, curLng, targetLat, targetLng);
            const bearing = courseTo(curLat, curLng, targetLat, targetLng);

            if (dist <= getArrivalRadius()) {
                motors.halt(); changeState(STATES.GPS_AVERAGE);
                gpsAvgStartMs = 0; gpsAvgCount = 0; gpsAvgLats.length = 0; gpsAvgLngs.length = 0;
                simLog(`[NAV] 🛑 Arrival (${dist.toFixed(1)}m) → GPS averaging`);
                break;
            }

            const speed = computeSmartSpeed(dist, radar.frontDist, powerMode, obsMemCount);
            const speedMs = speed / 255 * learnedMaxMs;

            // Blended PP + PID steering
            const ppSteer = computePurePursuitSteering(curLat, curLng, targetLat, targetLng, headingSmoothed, speedMs);
            const pidDt = prevPIDTime > 0 ? clamp((now - prevPIDTime) / 1000, 0.001, 2) : 0.02;
            prevPIDTime = now;
            const pidSteer = computeAdaptivePIDSteering(bearing, headingSmoothed, dist, pidDt);

            const ppW = clamp((dist - FW.CRAWL_RADIUS) / (FW.DECEL_RADIUS - FW.CRAWL_RADIUS), 0, 1);
            let steer = ppSteer * ppW + pidSteer * (1 - ppW);

            // VFH preemptive bias in caution zone
            if (radar.frontDist < FW.OBS_CAUTION && radar.frontDist >= FW.OBS_AVOID_ENTER) {
                const urgency = clamp((FW.OBS_CAUTION - radar.frontDist) / (FW.OBS_CAUTION - FW.OBS_AVOID_ENTER), 0, 1);
                const vfhSteer = computeVFHSteering(radar.radarMap, bearing, headingSmoothed);
                steer = steer * (1 - urgency * 0.45) + vfhSteer * urgency * 0.45;
            }

            steer = clamp(steer, -FW.PID_STEER_MAX, FW.PID_STEER_MAX);
            motors.setTarget(speed + (steer | 0), speed - (steer | 0));
            break;
        }

        case STATES.AVOIDING: {
            if (avoidanceStartMs && now - avoidanceStartMs > FW.AVOIDANCE_TIMEOUT) {
                simLog('[AVOID] Timeout — resuming');
                motors.halt(); changeState(preAvoidState); avoidanceStartMs = 0;
                socket.emit('mission-update', { status: 'AVOIDANCE_TIMEOUT' });
                break;
            }
            const goalBearing = missionActive && (isBreadcrumb ? breadcrumbs[crumbIdx] : missionQueue[missionIdx])
                ? courseTo(curLat, curLng, targetLat, targetLng) : headingSmoothed;
            const steer = computeVFHSteering(radar.radarMap, goalBearing, headingSmoothed);
            let base = clamp(Math.round(FW.CRAWL_SPEED / 2 + (radar.frontDist - FW.OBS_CRITICAL) / (FW.OBS_AVOID_ENTER - FW.OBS_CRITICAL) * (FW.CRAWL_SPEED / 2)), FW.CRAWL_SPEED / 2, FW.CRAWL_SPEED);
            if (powerMode === 'ECO') base = Math.round(base * 0.85);
            if (powerMode === 'ULTRA_ECO') base = Math.round(base * 0.7);

            let lM = base + (steer | 0), rM = base - (steer | 0);
            const lB = radar.leftZone < FW.OBS_CRITICAL, rB = radar.rightZone < FW.OBS_CRITICAL, fB = radar.frontDist < FW.OBS_CRITICAL;
            if (fB && lB && rB) { if (steer >= 0) { lM = FW.TURN_SPEED; rM = -FW.TURN_SPEED; } else { lM = -FW.TURN_SPEED; rM = FW.TURN_SPEED; } }
            else if (fB) { if (steer >= 0) { lM = FW.CRAWL_SPEED; rM = -FW.CRAWL_SPEED / 2; } else { lM = -FW.CRAWL_SPEED / 2; rM = FW.CRAWL_SPEED; } }

            motors.setTarget(lM, rM);
            if (!currentMelody) playMelody('OBSTACLE');

            if (radar.frontDist > FW.OBS_AVOID_EXIT) {
                changeState(preAvoidState);
                avoidanceStartMs = 0; stuckCheckStart = 0; stuckAttempts = 0;
                _integralError = 0; preemptBias = 0;
                trip.obstaclesDodged++;
                simLog('[AVOID] Gap found — resuming');
            }
            break;
        }

        case STATES.GPS_AVERAGE: {
            if (!gpsAvgStartMs) {
                gpsAvgStartMs = now; gpsAvgCount = 0;
                gpsAvgLats.length = 0; gpsAvgLngs.length = 0;
                motors.halt();
            }
            if (now - gpsAvgStartMs < FW.GPS_AVG_SETTLE_MS) { motors.halt(); break; }

            // Collect samples from GPS fixes
            if (lastGPSFix && lastGPSFix.ts !== lastGPSTick) {
                lastGPSTick = lastGPSFix.ts; // Don't re-collect
                if (gpsAvgCount < FW.GPS_AVG_READINGS) {
                    gpsAvgLats.push(lastGPSFix.lat);
                    gpsAvgLngs.push(lastGPSFix.lng);
                    gpsAvgCount++;
                }
            }

            // Timeout check
            if (now - gpsAvgStartMs > FW.GPS_AVG_TIMEOUT_MS) {
                if (gpsAvgCount >= FW.GPS_AVG_MIN_READINGS) {
                    const sl = gpsAvgLats.reduce((a, b) => a + b, 0) / gpsAvgCount;
                    const sn = gpsAvgLngs.reduce((a, b) => a + b, 0) / gpsAvgCount;
                    curLat = sl; curLng = sn; kalman.init(sl, sn);
                    advanceWaypoint();
                    if (missionActive) changeState(isRTH ? STATES.RTH : STATES.NAVIGATING);
                    else changeState(STATES.IDLE);
                } else { changeState(isRTH ? STATES.RTH : STATES.NAVIGATING); }
                gpsAvgStartMs = 0; _integralError = 0; prevPIDTime = 0; gpsAvgRetries = 0;
                break;
            }

            if (gpsAvgCount < FW.GPS_AVG_READINGS) break;

            // Sort by distance from centroid, keep best GPS_AVG_KEEP
            const cLat = gpsAvgLats.reduce((a, b) => a + b, 0) / FW.GPS_AVG_READINGS;
            const cLng = gpsAvgLngs.reduce((a, b) => a + b, 0) / FW.GPS_AVG_READINGS;
            const sorted = gpsAvgLats.map((la, i) => ({ la, ln: gpsAvgLngs[i], d: (la - cLat) ** 2 + (gpsAvgLngs[i] - cLng) ** 2 }))
                .sort((a, b) => a.d - b.d).slice(0, FW.GPS_AVG_KEEP);
            curLat = sorted.reduce((a, o) => a + o.la, 0) / FW.GPS_AVG_KEEP;
            curLng = sorted.reduce((a, o) => a + o.ln, 0) / FW.GPS_AVG_KEEP;
            kalman.init(curLat, curLng);

            const distToWP = haversine(curLat, curLng, targetLat, targetLng);
            if (distToWP <= getArrivalRadius() + FW.GPS_AVG_TOLERANCE) {
                advanceWaypoint(); gpsAvgRetries = 0;
            } else if (++gpsAvgRetries >= FW.GPS_AVG_MAX_RETRIES) {
                simLog(`[NAV] Avg retry limit (${distToWP.toFixed(1)}m) — force advance`);
                gpsAvgRetries = 0; advanceWaypoint();
            } else {
                simLog(`[NAV] Avg ${distToWP.toFixed(1)}m > tol, retry ${gpsAvgRetries}/3`);
                changeState(isRTH ? STATES.RTH : STATES.NAVIGATING);
            }
            if (missionActive) changeState(isRTH ? STATES.RTH : STATES.NAVIGATING);
            else changeState(STATES.IDLE);
            _integralError = 0; prevPIDTime = 0;
            stuckCheckStart = 0; stuckAttempts = 0; gpsAvgStartMs = 0;
            break;
        }
    }

    // ════════════════════════════════════════════════════════════════════════
    //  TELEMETRY BLAST — exact v54.0 payload structure
    // ════════════════════════════════════════════════════════════════════════
    const simRSSI = -45;   // Simulated strong WiFi signal
    const telemInt = getTelemInterval(simRSSI);
    if (now - lastTelemMs < telemInt) return;
    lastTelemMs = now;

    const bPct = battery.percentFromVoltage(battery.voltage);
    const bV = battery.voltage;
    const speedMs = motors.speedMs;
    const uptime = Math.floor(process.uptime());

    socket.emit('esp32-update', {
        // Sequence — dashboard uses this for packet-loss detection
        seq: ++seqNum,

        // Position (Kalman-filtered)
        lat: curLat,
        lng: curLng,
        heading: Math.round(headingSmoothed),

        // Motion
        speed: parseFloat(speedMs.toFixed(3)),

        // Battery
        battery: parseFloat(bPct.toFixed(1)),
        batteryVoltage: parseFloat(bV.toFixed(2)),
        batteryMinutes: bPct > 0 ? parseFloat((bPct / 0.12 * (telemInt / 60000)).toFixed(1)) : 0,

        // Radar & obstacles
        obstacleDist: radar.frontDist,
        radar: [...radar.radarMap],   // 16 slots — exact RADAR_SLOTS=16
        servoAngle: radar.servoAngle,
        obstaclesFound: obsMemCount,

        // State
        status: STATE_NAMES[currentState],

        // GPS
        gpsLock: gpsLocked,
        satellites: gpsSats,
        gpsAccuracy: parseFloat(gps.hdop.toFixed(1)),
        gpsAge: gpsLocked ? Math.round(now - lastGPSUpdateMs) : -1,

        // WiFi (simulated)
        signal: simRSSI,
        signalQuality: 'EXCELLENT',

        // Navigation
        distance: parseFloat(totalDist.toFixed(2)),
        compassOffset: parseFloat(compassOffset.toFixed(2)),
        drActive: drActive,

        // Kalman uncertainty
        kalmanUncert: parseFloat(kalman.uncertaintyMetres().toFixed(2)),

        // Sensor health scores (0–100)
        healthCompass: Math.round(health.compass),
        healthGPS: Math.round(health.gps),
        healthSonar: Math.round(health.sonar),
        healthBattery: Math.round(health.battery),
        healthOverall: Math.round((health.compass + health.gps + health.sonar + health.battery) / 4),

        // Legacy OK flags
        compassOK: health.compass > 50,
        gpsOK: gpsLocked,
        sonarOK: health.sonar > 50,
        batteryOK: bV > FW.BATT_EMPTY_VOLTAGE,

        // Power mode
        powerMode: powerMode,
        learnedMaxMs: parseFloat(learnedMaxMs.toFixed(3)),

        // Trip computer
        tripMaxSpeed: parseFloat(trip.maxSpeedMs.toFixed(3)),
        tripAvgSpeed: parseFloat(trip.avgSpeedMs.toFixed(3)),
        tripObstacles: trip.obstaclesDodged,
        tripStuck: trip.stuckCount,

        // Mission progress
        ...(missionActive || isBreadcrumb ? {
            targetLat: targetLat,
            targetLng: targetLng,
            distToWaypoint: parseFloat(haversine(curLat, curLng, targetLat, targetLng).toFixed(2)),
            missionProgress: isBreadcrumb
                ? Math.round(crumbIdx / breadcrumbs.length * 100)
                : Math.round(missionIdx / (missionQueue.length || 1) * 100),
            waypointIdx: missionIdx,
            waypointTotal: missionQueue.length,
        } : {}),

        // System
        freeHeap: 180000,
        uptime: uptime,
        cpuTemp: parseFloat((44 + gaussNoise(1)).toFixed(1)),
        firmwareVersion: '54.0-SIM-TWIN',
    });

    // Console status line (overwrites)
    process.stdout.write(
        `\r[${seqNum}] ${STATE_NAMES[currentState].padEnd(10)} ` +
        `Lat:${curLat.toFixed(5)} Lng:${curLng.toFixed(5)} ` +
        `Head:${Math.round(headingSmoothed).toString().padStart(3)}° ` +
        `Bat:${bPct.toFixed(1).padStart(5)}% ${powerMode.padEnd(9)} ` +
        `F:${radar.frontDist.toString().padStart(3)}cm ` +
        `GPS:${gpsLocked ? '🔒' : '  '} Sats:${gpsSats.toString().padStart(2)}`
    );

}, Math.round(PHYSICS_MS));

// ════════════════════════════════════════════════════════════════════════════
//  INTERACTIVE KEYBOARD CONTROLS
// ════════════════════════════════════════════════════════════════════════════
readline.emitKeypressEvents(process.stdin);
if (process.stdin.isTTY) process.stdin.setRawMode(true);

process.stdin.on('keypress', (str, key) => {
    if (!key) return;
    if (key.ctrl && key.name === 'c') { console.log('\n[SIM] Shutdown.'); process.exit(0); }

    const k = key.name?.toLowerCase();

    // ── Manual drive ────────────────────────────────────────────────────
    if ('wasd'.includes(k || '')) {
        if (currentState === STATES.EMERGENCY) return;
        if (missionActive && currentState !== STATES.MANUAL) {
            missionActive = false; isBreadcrumb = false; isRTH = false;
            resetNavState(); clearMissionNVS();
            socket.emit('mission-update', { status: 'CANCELLED', reason: 'Manual override' });
            playMelody('MANUAL_OVERRIDE', true);
        }
        changeState(STATES.MANUAL); lastManualCmd = Date.now();
        if (k === 'w') motors.setTarget(FW.CRUISE_SPEED, FW.CRUISE_SPEED);
        else if (k === 's') motors.setTarget(-FW.CRUISE_SPEED, -FW.CRUISE_SPEED);
        else if (k === 'a') motors.setTarget(-FW.TURN_SPEED, FW.TURN_SPEED);
        else if (k === 'd') motors.setTarget(FW.TURN_SPEED, -FW.TURN_SPEED);
    }

    // ── Space = stop ─────────────────────────────────────────────────────
    if (k === 'space') {
        motors.halt(); if (currentState === STATES.MANUAL) changeState(STATES.IDLE);
    }

    // ── Spawn obstacle 2m ahead ──────────────────────────────────────────
    if (k === 'o') spawnObstacleAhead(trueLat, trueLng, trueHead, 2.0);

    // ── Clear spawned obstacles ──────────────────────────────────────────
    if (k === 'c') clearSpawnedObstacles();

    // ── GPS kill / restore ───────────────────────────────────────────────
    if (k === 'g') {
        if (gps.locked) { gps.killLock(); }
        else { gps.restoreLock(); simLog('[GPS] Restoring lock...'); }
    }

    // ── Battery drain ────────────────────────────────────────────────────
    if (k === 'b') {
        battery.capacityPct = 9; battery.voltage = battery.voltageFromPercent(9);
        simLog('[BATT] 🔋 Battery hard-drained to 9%!');
    }

    // ── Teleport ─────────────────────────────────────────────────────────
    if (k === 't') {
        if (isValidCoord(targetLat, targetLng)) {
            trueLat = targetLat - 0.0002; trueLng = targetLng - 0.0002;
            gps.trueLat = trueLat; gps.trueLng = trueLng;
            homeBaseLat = trueLat; homeBaseLng = trueLng;
            kalman.reset();
            simLog(`[SIM] 🛸 Teleported near target (${targetLat.toFixed(5)},${targetLng.toFixed(5)})`);
        } else simLog('[SIM] No target set — click map first');
    }

    // ── Cycle power mode ─────────────────────────────────────────────────
    if (k === 'p') {
        battery.capacityPct = powerMode === 'FULL' ? 40 : powerMode === 'ECO' ? 20 : 60;
        battery.voltage = battery.voltageFromPercent(battery.capacityPct);
        simLog(`[PWR] Manual power mode test — battery set to ${battery.capacityPct.toFixed(0)}%`);
    }

    // ── Emergency stop ───────────────────────────────────────────────────
    if (k === 'e') triggerEStop('Keyboard [E]');

    // ── Reset E-stop ─────────────────────────────────────────────────────
    if (k === 'r') {
        if (currentState === STATES.EMERGENCY) {
            changeState(STATES.IDLE); emergencyStartMs = 0;
            playMelody('CONNECTED'); simLog('[SAFETY] E-Stop cleared → IDLE');
        }
    }

    // ── Full diagnostics ─────────────────────────────────────────────────
    if (k === 'i') {
        console.log('\n');
        console.log('════════════════════════════════════════════════════════');
        console.log(' TRAXIS v54.0 DIGITAL TWIN — FULL DIAGNOSTIC DUMP');
        console.log('════════════════════════════════════════════════════════');
        console.log(`State:          ${STATE_NAMES[currentState]}`);
        console.log(`Position:       ${trueLat.toFixed(6)},${trueLng.toFixed(6)} (true)`);
        console.log(`Kalman:         ${curLat.toFixed(6)},${curLng.toFixed(6)} ±${kalman.uncertaintyMetres().toFixed(2)}m`);
        console.log(`Heading:        ${trueHead.toFixed(1)}° true  /  ${headingSmoothed.toFixed(1)}° smoothed`);
        console.log(`compassOffset:  ${compassOffset.toFixed(2)}°`);
        console.log(`GPS:            ${gpsLocked ? 'LOCKED' : 'SEARCHING'} Sats:${gpsSats} HDOP:${gps.hdop.toFixed(2)}`);
        console.log(`Battery:        ${battery.capacityPct.toFixed(1)}%  ${battery.voltage.toFixed(2)}V  ${powerMode}`);
        console.log(`Motors:         L=${motors.currentL.toString().padStart(4)} R=${motors.currentR.toString().padStart(4)}  (tgt L=${motors.targetL} R=${motors.targetR})`);
        console.log(`Speed:          ${motors.speedMs.toFixed(3)} m/s (learned max ${learnedMaxMs.toFixed(3)})`);
        console.log(`Front sonar:    ${radar.frontDist}cm  Left:${radar.leftZone}cm  Right:${radar.rightZone}cm`);
        console.log(`Servo:          ${radar.servoAngle}° (slot ${radar.radarIdx})`);
        console.log(`Radar map:      [${radar.radarMap.join(',')}]`);
        console.log(`Health:         C:${health.compass.toFixed(0)} G:${health.gps.toFixed(0)} S:${health.sonar.toFixed(0)} B:${health.battery.toFixed(0)}`);
        console.log(`Trip:           dist=${trip.totalDistM.toFixed(1)}m maxV=${trip.maxSpeedMs.toFixed(2)} avgV=${trip.avgSpeedMs.toFixed(2)} obs=${trip.obstaclesDodged} stuck=${trip.stuckCount}`);
        console.log(`Mission:        active=${missionActive} breadcrumb=${isBreadcrumb} RTH=${isRTH} idx=${missionIdx}`);
        if (missionActive) console.log(`Target:         ${targetLat.toFixed(6)},${targetLng.toFixed(6)} dist=${haversine(curLat, curLng, targetLat, targetLng).toFixed(1)}m`);
        console.log(`Home:           set=${homeBaseSet} ${homeBaseLat.toFixed(6)},${homeBaseLng.toFixed(6)}`);
        console.log(`Geofence:       ${homeBaseSet ? haversine(curLat, curLng, homeBaseLat, homeBaseLng).toFixed(0) + 'm from home' : '--'}  (limit ${FW.GEOFENCE_RADIUS}m)`);
        console.log(`Obstacles:      world=${obstacleWorld.length} (${obstacleWorld.filter(o => o.spawned).length} spawned)`);
        console.log(`Seq num:        ${seqNum}  Uptime: ${Math.floor(process.uptime())}s`);
        console.log('── State time (ms) ──────────────────────────────────');
        STATE_NAMES.forEach((name, i) => { if (stateTotalMs[i] > 0) console.log(`  ${name.padEnd(12)}: ${(stateTotalMs[i] / 1000).toFixed(1)}s`); });
        console.log('── Event log ─────────────────────────────────────────');
        const lvl = ['INFO', 'WARN', 'ERR '];
        eventLog.filter(Boolean).forEach(e => console.log(`  [${lvl[e.level]}] t+${e.uptimeSec}s ${e.msg}`));
        console.log('════════════════════════════════════════════════════════\n');
    }
});