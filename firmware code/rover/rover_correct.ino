/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🧠 TRAXIS FIRMWARE v54.0 — SAE LEVEL 4 AUTONOMOUS UGV
 *    T — Terrain  R — Responsive  A — Autonomous  X — eXploration
 *    I — Intelligent  S — System
 *
 *  v54.0 OVERHAUL vs v53.0  — pure firmware, zero new hardware:
 *
 *  🔬 ALGORITHMS
 *  ✅ NEW  — 2D Kalman Filter replaces GPS moving-average (HDOP-adaptive noise)
 *  ✅ NEW  — Vector Field Histogram (VFH) replaces widest-gap for avoidance
 *  ✅ NEW  — Pure Pursuit controller replaces raw PID for navigation
 *  ✅ NEW  — PP+PID blended steering: PP at range, PID for precision
 *  ✅ NEW  — Adaptive PID gains: KP scales with dist-to-target + heading error
 *  ✅ NEW  — PID deadband (< 2°) eliminates motor chatter on straight runs
 *  ✅ NEW  — Integral separation: only accumulates inside ±20° error window
 *  ✅ NEW  — VFH preemptive bias blended into normal nav (not just avoidance)
 *  ✅ NEW  — Dynamic sonar interval: 30 ms danger / 45 ms caution / 60 ms clear
 *  ✅ NEW  — GPS spoofing detection via physics-based max-speed sanity check
 *  ✅ NEW  — Auto speed learning: Kalman-tracks actual m/s from GPS vs PWM
 *
 *  💾 PERSISTENCE & RECOVERY
 *  ✅ NEW  — Mission persistence: full waypoint state saved to NVS every 10 s
 *  ✅ NEW  — Auto-resume on power-cycle mid-mission (GPS must re-lock first)
 *  ✅ NEW  — Event log: circular 16-entry ring in RAM, printed on STATUS cmd
 *  ✅ NEW  — State duration tracking: time-in-each-state for diagnostics
 *
 *  🔋 ADAPTIVE SYSTEMS
 *  ✅ NEW  — Three-tier power mode: FULL / ECO (85%) / ULTRA-ECO (70%)
 *             auto-selected by battery %, adjusts all speed constants
 *  ✅ NEW  — RSSI-adaptive telemetry rate: 10 Hz excellent → 2.5 Hz poor
 *  ✅ NEW  — Telemetry sequence number: dashboard detects packet loss
 *  ✅ NEW  — Command ACK: every mission command echoed back with ok/fail
 *
 *  📊 DIAGNOSTICS & QUALITY
 *  ✅ NEW  — Sensor health score 0–100 (float) per sensor, overall score
 *  ✅ NEW  — Trip computer: max speed, avg speed, obstacles avoided, stuck count
 *  ✅ NEW  — changeState() wrapper: logs every transition + duration
 *  ✅ NEW  — isValidCoord() helper deduplicates all coordinate validation
 *  ✅ NEW  — Kalman position uncertainty (metres) reported in telemetry
 *  ✅ NEW  — IPLAY() interrupting melody macro (priority events override music)
 *
 *  🐛 BUGS FIXED
 *  ✅ FIX  — GPS_AVERAGE reseeds Kalman filter with averaged position
 *  ✅ FIX  — DR velocity fed into Kalman predict() (no more DR/Kalman drift fight)
 *  ✅ FIX  — changeState() guards double-transition (no re-entry noise on Serial)
 *  ✅ FIX  — Obstacle memory bearing uses RADAR_CENTER_DEG correctly
 *  ✅ FIX  — haltMotors() zero-writes currentSpeed before brake hold
 *  ✅ FIX  — VFH threshold guards all-blocked scenario with best-slot fallback
 *  ✅ FIX  — PP lookahead clamped to dist-to-target (no overshoot on close WP)
 *  ✅ FIX  — learnedMaxSpeedMs prevents DR drift when GPS speed not available
 *  ✅ FIX  — batteryWarned reset level raised +5% hysteresis (was flickering)
 *  ✅ KEEP — All v53.0 pins, PWM channels, single servo, single sonar
 *
 *  ─── PIN DIAGRAM ──────────────────────────────────────────────────────────
 *  MOTORS (L298N)
 *    IN1 → GPIO 26  IN2 → GPIO 27  ENA → GPIO 25  (Motor PWM CH 1)
 *    IN3 → GPIO 14  IN4 → GPIO 12  ENB → GPIO 33  (Motor PWM CH 2)
 *    ⚠️  GPIO 12: 10kΩ pull-down to GND for clean boot
 *  RADAR
 *    Servo  → GPIO 13              (Servo PWM CH 0 — auto-claimed first)
 *    TRIG   → GPIO 5
 *    ECHO   → GPIO 18              ⚠️  1kΩ+2kΩ voltage divider required!
 *  NAVIGATION
 *    GPS TX → GPIO 16 (RX2)        GPS RX → GPIO 17 (TX2)
 *    SDA    → GPIO 21              SCL    → GPIO 22
 *    Compass VCC → 3.3V ONLY
 *  ALERTS
 *    Buzzer (+) → GPIO 4           (Buzzer PWM CH 3)
 *    Battery ADC → GPIO 36         ⚠️  100kΩ + 22kΩ divider ONLY
 *
 *  HOW TO CONFIGURE:
 *    1. Set WIFI_SSID / WIFI_PASS / SERVER_IP below
 *    2. Flash → Serial at 115200 baud
 *    3. Type CAL to calibrate compass before first autonomous mission
 * ════════════════════════════════════════════════════════════════════════════════
 */

// ── Forward declarations ──────────────────────────────────────────────────────
void NetworkBrainTask(void* p);
void LizardBrainTask(void* p);
void haltMotors();
void applyMotors(int l, int r);
void setMotorTarget(int l, int r);
void updateCompass();
void updateSpeedRamp();
void updateMelody();
void resetNavigationState();
void triggerAutoRTH(const char* reason);
void advanceToNextTarget();
void beginWebSocket();
void sendSocketIO(const char* event, const char* payload);
void sendBreadcrumbProgress();
void sendWaypointReached(int index);
void sendMissionComplete();
void changeState(int newState);      // Uses int to avoid forward-enum issues
static bool isValidCoord(double lat, double lng);
struct BuzzerNote;

// ── Includes ──────────────────────────────────────────────────────────────────
#include <WiFi.h>
#include <WebSocketsClient.h>
#include <ArduinoJson.h>
#include <TinyGPS++.h>
#include <Wire.h>
#include <QMC5883LCompass.h>
#include <ESP32Servo.h>
#include <esp_task_wdt.h>
#include <Preferences.h>
#include <ArduinoOTA.h>
#include <math.h>

Preferences nvs;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔑  NETWORK CONFIGURATION — EDIT ONLY THESE LINES                      ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define WIFI_SSID    "YourWiFiName"       // ← Your WiFi SSID
#define WIFI_PASS    "YourWiFiPassword"   // ← Your WiFi password
#define SERVER_IP    "192.168.1.100"      // ← Laptop local IP
#define SERVER_PORT  3001                 // ← 3001=WS local, 443=WSS internet

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧭  COMPASS CALIBRATION DEFAULTS                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
int CAL_X_MIN = -1500, CAL_X_MAX = 1500;
int CAL_Y_MIN = -1500, CAL_Y_MAX = 1500;
int CAL_Z_MIN = -1500, CAL_Z_MAX = 1500;
const float MAGNETIC_DECLINATION = -1.5f;
bool compassCalibrated = false;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔋  BATTERY                                                              ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define PIN_BATTERY_ADC          36
#define BATT_DIVIDER_RATIO       5.545f
#define BATT_FULL_VOLTAGE        12.6f
#define BATT_EMPTY_VOLTAGE        9.6f
#define BATT_LOW_THRESHOLD       20
#define BATT_CRITICAL_THRESHOLD  10

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🛡️  GEOFENCE                                                             ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define GEOFENCE_ENABLED true
#define GEOFENCE_RADIUS  200.0
double homeBaseLat = 0.0, homeBaseLng = 0.0;
bool   homeBaseSet = false;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📍  HARDWARE PINS                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define PIN_ENA     25
#define PIN_IN1     26
#define PIN_IN2     27
#define PIN_ENB     33
#define PIN_IN3     14
#define PIN_IN4     12    // ⚠️ 10kΩ pull-down to GND required

#define PIN_TRIG     5
#define PIN_ECHO    18    // ⚠️ 1kΩ+2kΩ voltage divider required

#define PIN_SERVO   13

#define PIN_GPS_RX  16
#define PIN_GPS_TX  17
#define PIN_SDA     21
#define PIN_SCL     22

#define PIN_BUZZER   4

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ ⚡  PWM CHANNEL MAP  (conflict-free — servo first!)                      ║
// ║   CH 0 → Servo (auto-claimed by ESP32Servo::attach — MUST init first)  ║
// ║   CH 1 → Motor ENA (left)                                               ║
// ║   CH 2 → Motor ENB (right)                                              ║
// ║   CH 3 → Buzzer                                                         ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define PWM_CH_ENA       1
#define PWM_CH_ENB       2
#define BUZZER_PWM_CH    3
#define BUZZER_PWM_FREQ  2000
#define BUZZER_PWM_RES      8

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ ⚙️  TUNING CONSTANTS                                                     ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define MAX_SPEED          255
#define CRUISE_SPEED       180
#define TURN_SPEED         190
#define MAX_ROVER_SPEED_MS 0.9f    // Initial estimate — auto-learned from GPS
#define CRAWL_SPEED        130
#define MIN_SPEED           95

// Arrival radii
#define ARRIVAL_RADIUS_FINAL  4.5
#define ARRIVAL_RADIUS_MID    5.0
#define DECEL_RADIUS         10.0
#define CRAWL_RADIUS          7.0
#define PRECISION_RADIUS      3.0
#define PRECISION_SPEED       100

// PID
#define PID_KP        2.0f
#define PID_KI        0.04f
#define PID_KD        1.2f
#define PID_STEER_MAX 200.0f
#define PID_DEADBAND  2.0f    // ° — errors smaller than this ignored (no chatter)

// Pure Pursuit
#define PP_LOOKAHEAD_MIN  4.0f    // m
#define PP_LOOKAHEAD_MAX 12.0f    // m
#define PP_K              3.5f    // Ld = PP_LOOKAHEAD_MIN + speed_ms * PP_K

// VFH
#define VFH_THRESHOLD     0.35f   // Obstacle density above = blocked sector
#define VFH_VALLEY_BONUS   5.0f   // Score bonus per clear neighbor slot
#define OBS_CLEAR         160     // cm — beyond this sonar reading = free space

// Obstacle distances (cm)
#define OBS_CRITICAL     45
#define OBS_DANGER       70
#define OBS_CAUTION     110
#define OBS_AVOID_ENTER  70
#define OBS_AVOID_EXIT   90

// GPS
#define GPS_FILTER_SIZE       5
#define GPS_MAX_JUMP         50.0
#define GPS_HDOP_MAX          3.0
#define GPS_STALE_TIMEOUT  3000
#define GPS_LOCK_LOST_MS  10000
#define GPS_AVG_SETTLE_MS  3000
#define GPS_AVG_READINGS     15
#define GPS_AVG_KEEP          9
#define GPS_AVG_MIN_READINGS  3
#define GPS_AVG_TIMEOUT_MS 30000
#define GPS_AVG_MAX_RETRIES   3
#define GPS_AVG_TOLERANCE   1.5

// Kalman GPS filter noise (tuned for u-blox-class modules)
#define KALMAN_Q_POS   1.1e-11   // Process noise: position
#define KALMAN_Q_VEL   2.0e-10   // Process noise: velocity
#define KALMAN_R_BASE  3.0e-10   // Measurement noise base (scaled by HDOP²)

// Speed learning
#define SPEED_LEARN_ALPHA   0.05f   // EMA weight for learned speed
#define SPEED_LEARN_MIN_PWM 0.35f   // Min PWM fraction to sample
#define SPEED_LEARN_CLAMP_LO 0.5f
#define SPEED_LEARN_CLAMP_HI 2.5f

// Intervals (ms)
#define TELEMETRY_INTERVAL_EXCELLENT  100   // RSSI > -60 dBm
#define TELEMETRY_INTERVAL_GOOD       150
#define TELEMETRY_INTERVAL_FAIR       200
#define TELEMETRY_INTERVAL_POOR       400
#define SONAR_INTERVAL_DANGER          30   // ms — very fast near obstacle
#define SONAR_INTERVAL_CAUTION         45
#define SONAR_INTERVAL_CLEAR           60
#define COMPASS_INTERVAL               50
#define HEARTBEAT_TIMEOUT           35000
#define MANUAL_TIMEOUT               2000
#define MISSION_NVS_SAVE_INTERVAL   10000   // Save mission state every 10 s

// Compass auto-cal
#define NVS_WRITE_INTERVAL     60000
#define COMPASS_OFFSET_MAX     30.0f
#define AUTOCAL_SPEED_KMH       1.0f
#define AUTOCAL_STRAIGHT_THRESH    5
#define AUTOCAL_MAX_CORRECTION  5.0f

// Calibration
#define CAL_SPIN_DURATION  15000
#define CAL_MIN_AXIS_RANGE   100

// State machine timeouts
#define EMERGENCY_TIMEOUT  10000
#define AVOIDANCE_TIMEOUT  30000
#define STUCK_TIMEOUT       5000
#define STUCK_SPEED_THRESH  0.15f
#define STUCK_MAX_RETRIES      3

// Obstacle memory
#define OBS_MEMORY_RADIUS  3.0
#define OBS_MEMORY_EXPIRY  60000

// Dead reckoning
#define DR_MAX_SPEED_CLAMP  1.2f

// Radar
#define RADAR_SLOTS         16          // Slots 0–15 → 0°–150° in 10° steps
#define RADAR_CENTER_DEG    75          // Servo angle = straight ahead
#define RADAR_CENTER_SLOT   7.5f        // Fractional centre slot

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔬  2D KALMAN FILTER (position + velocity states)                       ║
// ╚══════════════════════════════════════════════════════════════════════════╝
struct KalmanPos {
    double  lat,  lng;           // Estimated position
    double vLat, vLng;           // Estimated velocity (°/s)
    double varLat,  varLng;      // Position variance
    double varVLat, varVLng;     // Velocity variance
    bool   initialized;

    void init(double iLat, double iLng) {
        lat = iLat;  lng = iLng;
        vLat = 0.0;  vLng = 0.0;
        varLat  = 1.0e-7;  varLng  = 1.0e-7;
        varVLat = 1.0e-11; varVLng = 1.0e-11;
        initialized = true;
    }

    // Predict forward dt seconds using constant-velocity model
    void predict(float dt) {
        if (!initialized || dt <= 0.0f || dt > 5.0f) return;
        lat  += vLat  * (double)dt;
        lng  += vLng  * (double)dt;
        // Propagate covariance: P += F*Q*F'
        varLat  += (double)(KALMAN_Q_POS) + (double)(KALMAN_Q_VEL) * dt * dt;
        varLng  += (double)(KALMAN_Q_POS) + (double)(KALMAN_Q_VEL) * dt * dt;
        varVLat += (double)(KALMAN_Q_VEL);
        varVLng += (double)(KALMAN_Q_VEL);
    }

    // Update with GPS measurement; hdop adjusts measurement noise
    void update(double mLat, double mLng, float hdop, float dt) {
        if (!initialized) { init(mLat, mLng); return; }
        double hdopSq = (hdop > 0.5f) ? (double)(hdop * hdop) : 1.0;
        double R      = KALMAN_R_BASE * hdopSq;

        // Kalman gain
        double KLat = varLat / (varLat + R);
        double KLng = varLng / (varLng + R);

        // Innovation
        double innLat = mLat - lat;
        double innLng = mLng - lng;

        // Update velocity estimate via innovation (smoothed)
        if (dt > 0.05f && dt < 5.0f) {
            vLat = vLat * 0.75 + (KLat * innLat / dt) * 0.25;
            vLng = vLng * 0.75 + (KLng * innLng / dt) * 0.25;
            // Clamp velocity to physical rover maximum
            double maxVDeg = (double)(DR_MAX_SPEED_CLAMP) / 111320.0;
            vLat = constrain(vLat, -maxVDeg, maxVDeg);
            vLng = constrain(vLng, -maxVDeg * 2.0, maxVDeg * 2.0);
        }

        // Update position
        lat += KLat * innLat;
        lng += KLng * innLng;

        // Joseph-form covariance update (numerically stable)
        varLat  = (1.0 - KLat) * varLat;
        varLng  = (1.0 - KLng) * varLng;
        varVLat = (1.0 - KLat * 0.4) * varVLat;
        varVLng = (1.0 - KLng * 0.4) * varVLng;
    }

    // Feed dead-reckoning velocity directly into state
    void injectDRVelocity(float speedMs, float headingDeg) {
        if (!initialized) return;
        float headRad = headingDeg * (float)M_PI / 180.0f;
        double cosLat = cos(lat * M_PI / 180.0);
        if (cosLat < 0.0001) cosLat = 0.0001;
        vLat = (double)(speedMs * cosf(headRad)) / 111320.0;
        vLng = (double)(speedMs * sinf(headRad)) / (111320.0 * cosLat);
    }

    // Position uncertainty in metres (1-sigma)
    float uncertaintyMetres() const {
        return (float)(sqrt(varLat + varLng) * 111320.0);
    }

    void reset() { initialized = false; }
};

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔧  HARDWARE OBJECTS                                                     ║
// ╚══════════════════════════════════════════════════════════════════════════╝
WebSocketsClient  webSocket;
TinyGPSPlus       gps;
QMC5883LCompass   compass;
Servo             radarServo;
KalmanPos         kalmanGPS;

static bool servoAttached = false;

// Radar state
int  radarIdx   = 0;
bool sweepingUp = true;
int  radarMap[RADAR_SLOTS];
int  leftZoneDist  = 999;
int  rightZoneDist = 999;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧠  FREERTOS DUAL-CORE                                                   ║
// ╚══════════════════════════════════════════════════════════════════════════╝
TaskHandle_t TaskNetworkBrain;
TaskHandle_t TaskLizardBrain;
SemaphoreHandle_t stateMutex;
QueueHandle_t     commandQueue;

struct CommandPacket { uint8_t type; int speedL; int speedR; };

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧠  STATE MACHINE                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
enum RoverState {
    STATE_IDLE = 0, STATE_MANUAL, STATE_NAVIGATING, STATE_AVOIDING,
    STATE_GPS_WAIT,  STATE_EMERGENCY, STATE_RTH, STATE_CALIBRATING,
    STATE_GPS_AVERAGE, STATE_PAUSED
};
#define NUM_STATES 10

RoverState currentState = STATE_IDLE;

const char* getStateName(RoverState s) {
    switch (s) {
        case STATE_IDLE:        return "IDLE";
        case STATE_MANUAL:      return "MANUAL";
        case STATE_NAVIGATING:  return "AUTO";
        case STATE_AVOIDING:    return "AVOIDING";
        case STATE_GPS_WAIT:    return "GPS_WAIT";
        case STATE_EMERGENCY:   return "E-STOP";
        case STATE_RTH:         return "RTH";
        case STATE_CALIBRATING: return "CALIBRATING";
        case STATE_GPS_AVERAGE: return "GPS_AVG";
        case STATE_PAUSED:      return "PAUSED";
        default:                return "UNKNOWN";
    }
}

// ── State duration tracking ───────────────────────────────────────────────
unsigned long stateEnteredAt[NUM_STATES] = {};
unsigned long stateTotalMs[NUM_STATES]   = {};

void changeState(int ns) {
    RoverState newState = (RoverState)ns;
    if (newState == currentState) return;
    unsigned long now = millis();
    int old = (int)currentState;
    if (stateEnteredAt[old] > 0)
        stateTotalMs[old] += now - stateEnteredAt[old];
    stateEnteredAt[ns] = now;
    Serial.printf("[STATE] %s → %s\n", getStateName(currentState), getStateName(newState));
    currentState = newState;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📝  EVENT LOG  (16-entry circular buffer, survives in RAM until reboot)  ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define EVT_INFO  0
#define EVT_WARN  1
#define EVT_ERROR 2
struct EventEntry { uint32_t uptimeSec; uint8_t level; char msg[28]; };
EventEntry eventLog[16];
int  evtIdx  = 0;
bool evtFull = false;

void logEvent(uint8_t level, const char* msg) {
    eventLog[evtIdx] = { (uint32_t)(millis() / 1000), level, {} };
    strncpy(eventLog[evtIdx].msg, msg, 27);
    eventLog[evtIdx].msg[27] = '\0';
    evtIdx = (evtIdx + 1) % 16;
    if (evtIdx == 0) evtFull = true;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📊  TRIP COMPUTER                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
struct TripComputer {
    float        maxSpeedMs    = 0.0f;
    float        avgSpeedMs    = 0.0f;
    float        totalDistM    = 0.0f;
    unsigned long movingMs     = 0;
    unsigned long startMs      = 0;
    int          waypointsDone = 0;
    int          obstaclesDodged = 0;
    int          stuckCount    = 0;
    unsigned long lastTickMs   = 0;

    void reset() {
        maxSpeedMs = avgSpeedMs = totalDistM = 0.0f;
        movingMs = 0; startMs = millis(); waypointsDone = 0;
        obstaclesDodged = 0; stuckCount = 0; lastTickMs = millis();
    }

    void tick(float speedMs, float distDeltaM) {
        unsigned long now = millis();
        unsigned long dt  = now - lastTickMs;
        lastTickMs = now;
        if (speedMs > maxSpeedMs) maxSpeedMs = speedMs;
        totalDistM += distDeltaM;
        if (speedMs > 0.1f) {
            movingMs += dt;
            if (movingMs > 0)
                avgSpeedMs = totalDistM / ((float)movingMs / 1000.0f);
        }
    }
} trip;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🏥  SENSOR HEALTH SCORES  (0.0–100.0 float per sensor)                  ║
// ╚══════════════════════════════════════════════════════════════════════════╝
struct HealthScores {
    float compass = 0.0f, gps = 0.0f, sonar = 0.0f, battery = 100.0f;

    float overall() const {
        return (compass + gps + sonar + battery) * 0.25f;
    }
} health;

void updateHealthScores(float battPct, float hdop, int sats,
                        bool compassOK, bool sonarOK) {
    // Battery: linear 0–100
    health.battery = constrain(battPct, 0.0f, 100.0f);

    // GPS: perfect at hdop=1, sats=10; degrades proportionally
    if (hdop > 0.0f && hdop <= (float)GPS_HDOP_MAX) {
        float hdopScore = constrain(100.0f - (hdop - 1.0f) * 25.0f, 0.0f, 100.0f);
        float satScore  = constrain((float)sats * 10.0f, 0.0f, 100.0f);
        health.gps = health.gps * 0.8f + (hdopScore * 0.6f + satScore * 0.4f) * 0.2f;
    } else {
        health.gps = max(health.gps - 2.0f, 0.0f);
    }

    // Compass: binary but smoothed
    health.compass = compassOK
                     ? min(health.compass + 5.0f, 100.0f)
                     : max(health.compass - 10.0f, 0.0f);

    // Sonar: binary but smoothed
    health.sonar = sonarOK
                   ? min(health.sonar + 5.0f, 100.0f)
                   : max(health.sonar - 5.0f, 0.0f);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔋  POWER MODE                                                           ║
// ╚══════════════════════════════════════════════════════════════════════════╝
enum PowerMode { PWR_FULL = 0, PWR_ECO, PWR_ULTRA_ECO };
PowerMode powerMode = PWR_FULL;

void updatePowerMode(float battPct) {
    PowerMode prev = powerMode;
    if      (battPct > 50.0f) powerMode = PWR_FULL;
    else if (battPct > 25.0f) powerMode = PWR_ECO;
    else                      powerMode = PWR_ULTRA_ECO;
    if (powerMode != prev) {
        const char* names[] = {"FULL","ECO","ULTRA-ECO"};
        Serial.printf("[PWR] Mode → %s (%.0f%%)\n", names[(int)powerMode], battPct);
        logEvent(EVT_INFO, powerMode == PWR_ULTRA_ECO ? "PWR_ULTRAECO" : "PWR_ECO");
    }
}

int applyPowerMode(int baseSpeed) {
    switch (powerMode) {
        case PWR_ECO:       return (int)((float)baseSpeed * 0.85f);
        case PWR_ULTRA_ECO: return (int)((float)baseSpeed * 0.70f);
        default:            return baseSpeed;
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🗺️  MISSION QUEUES                                                       ║
// ╚══════════════════════════════════════════════════════════════════════════╝
struct Waypoint { double lat; double lng; };
Waypoint missionQueue[20];
int  totalMissionWaypoints = 0;
int  currentMissionIdx     = 0;
bool missionActive         = false;

Waypoint breadcrumbQueue[50];
int  totalBreadcrumbs     = 0;
int  currentBreadcrumbIdx = 0;
bool breadcrumbMode       = false;

double targetLat = 0.0, targetLng = 0.0;
bool   isRTHActive = false;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📊  SENSOR STATE                                                         ║
// ╚══════════════════════════════════════════════════════════════════════════╝
double curLat = 0.0, curLng = 0.0;
double lastRealGPSLat = 0.0, lastRealGPSLng = 0.0;
bool   gpsLocked   = false;
int    gpsSatellites = 0;
unsigned long lastGPSUpdate = 0;

float curHeading       = 0.0f;
float headingSmoothed  = 0.0f;
bool  headingInitialized = false;
const float HEADING_ALPHA = 0.3f;

float prevHeadingError = 0.0f;
unsigned long prevPIDTime = 0;
float integralError = 0.0f;

int frontDistance = 999;

int  currentSpeedL = 0, currentSpeedR = 0;
int  targetSpeedL  = 0, targetSpeedR  = 0;
const int RAMP_ACCEL = 6;
const int RAMP_DECEL = 12;
unsigned long brakeReleaseTime = 0;

float cachedBatteryVoltage = 12.0f;
bool  serverConnected      = false;
unsigned long lastServerMsg = 0;
bool  socketIOHandshake    = false;

float learnedMaxSpeedMs     = MAX_ROVER_SPEED_MS;  // Auto-calibrated
bool  drActive              = false;
float lastGPSSpeedMs        = 0.0f;

float  totalDistanceTraveled = 0.0f;
float  estimatedMinutesLeft  = -1.0f;

// Battery history for time-remaining estimate
float battVoltageHistory[10];
unsigned long battTimeHistory[10];
int  battHistIdx = 0;
bool battHistFull = false;

float compassOffset    = 0.0f;
float compassGPSBearing = 0.0f;
int   straightDriveCount = 0;
unsigned long lastNVSWrite = 0;

// Obstacle memory
struct ObstacleMem { double lat; double lng; unsigned long ts; };
ObstacleMem obstacleMap[20];
int obstacleCount    = 0;
int obstacleWriteIdx = 0;

// Stuck / avoidance
unsigned long stuckCheckStart    = 0;
int stuckRecoveryAttempts = 0;
unsigned long avoidanceStartTime = 0;
unsigned long emergencyStartTime = 0;
RoverState preAvoidState = STATE_NAVIGATING;

// Telemetry sequencing
uint32_t telemetrySeqNum = 0;
unsigned long lastTelemetry = 0;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ ⏱️  TIMING GUARDS                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
unsigned long lastSonarRead     = 0;
unsigned long lastCompassRead   = 0;
unsigned long lastSpeedRamp     = 0;
unsigned long gpsWaitStart      = 0;
unsigned long lastDeadReckoning = 0;
unsigned long lastBatteryCheck  = 0;
unsigned long lastMissionNVSSave = 0;

// GPS averaging state
unsigned long gpsAvgStartTime = 0;
int    gpsAvgCount = 0;
double gpsAvgLats[GPS_AVG_READINGS];
double gpsAvgLngs[GPS_AVG_READINGS];
int    gpsAvgRetryCount = 0;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🎵  BUZZER — Musical note frequencies + non-blocking PWM engine          ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define N_B3  247  // Musical note frequencies (Hz)
#define N_C4  262
#define N_D4  294
#define N_E4  330
#define N_F4  349
#define N_G4  392
#define N_A4  440
#define N_B4  494
#define N_C5  523
#define N_D5  587
#define N_E5  659
#define N_F5  698
#define N_G5  784
#define N_A5  880
#define N_B5  988
#define N_C6 1047
#define N_D6 1175
#define N_E6 1319
#define N_F6 1397
#define N_G6 1568

struct BuzzerNote { int freqHz; int durationMs; };

// ── Melody definitions ────────────────────────────────────────────────────
const BuzzerNote MELODY_BOOT[] = {
    {N_C5,70},{0,20},{N_E5,70},{0,20},{N_G5,70},{0,20},{N_C6,200},{0,0}};
const BuzzerNote MELODY_GPS_LOCK[] = {
    {N_G5,55},{0,25},{N_B5,55},{0,25},{N_D6,160},{0,0}};
const BuzzerNote MELODY_MISSION_START[] = {
    {N_E5,80},{0,30},{N_E5,80},{0,40},{N_E5,80},{0,40},
    {N_C5,80},{0,30},{N_E5,130},{0,30},{N_G5,260},{0,0}};
const BuzzerNote MELODY_WAYPOINT_REACHED[] = {
    {N_D5,75},{0,30},{N_G5,200},{0,0}};
const BuzzerNote MELODY_MISSION_COMPLETE[] = {
    {N_C5,90},{0,30},{N_E5,90},{0,30},{N_G5,90},{0,30},
    {N_C6,280},{0,80},{N_G5,130},{0,60},{N_C6,400},{0,0}};
const BuzzerNote MELODY_OBSTACLE[] = {
    {N_A5,35},{0,25},{N_A5,35},{0,0}};
const BuzzerNote MELODY_ESTOP[] = {
    {N_C6,140},{0,40},{N_A5,140},{0,40},{N_F5,140},{0,40},{N_D5,310},{0,0}};
const BuzzerNote MELODY_CONNECTED[] = {
    {N_G5,110},{0,50},{N_C6,220},{0,0}};
const BuzzerNote MELODY_LOW_BATTERY[] = {
    {N_A5,110},{0,50},{N_E5,110},{0,50},{N_B4,250},{0,0}};
const BuzzerNote MELODY_GPS_LOST[] = {
    {N_G5,75},{0,55},{N_E5,75},{0,55},{N_C5,75},{0,75},
    {N_C5,75},{0,180},{N_B4,150},{0,0}};
const BuzzerNote MELODY_STUCK[] = {
    {N_D4,170},{0,35},{N_E4,170},{0,35},{N_D4,190},{0,0}};
const BuzzerNote MELODY_GEOFENCE[] = {
    {N_C6,150},{N_G4,150},{N_C6,150},{N_G4,150},{N_C6,310},{0,0}};
const BuzzerNote MELODY_MANUAL_OVERRIDE[] = {
    {N_E6,55},{0,35},{N_C6,55},{0,0}};
const BuzzerNote MELODY_CAL_DONE[] = {
    {N_C5,75},{0,25},{N_E5,75},{0,25},{N_G5,75},{0,25},
    {N_E5,75},{0,25},{N_G5,75},{0,25},{N_C6,310},{0,0}};
const BuzzerNote MELODY_RTH[] = {
    {N_G5,95},{0,45},{N_E5,95},{0,45},{N_G5,95},{0,45},{N_D5,310},{0,0}};
const BuzzerNote MELODY_POWER_ECO[] = {
    {N_G5,60},{0,30},{N_E5,60},{0,0}};
const BuzzerNote MELODY_RESUME[] = {
    {N_C5,70},{0,30},{N_E5,70},{0,30},{N_G5,70},{0,0}};

const BuzzerNote* currentMelody = nullptr;
int   melodyIdx = 0, melodyLen = 0;
unsigned long melodyStepStart = 0;
bool  melodyPlaying = false;

void playMelody(const BuzzerNote* m, int len) {
    if (!m || len == 0) return;
    currentMelody = m; melodyLen = len; melodyIdx = 0;
    melodyStepStart = millis(); melodyPlaying = true;
    ledcWriteTone(BUZZER_PWM_CH, m[0].freqHz > 0 ? m[0].freqHz : 0);
}

// Interrupt current melody — for priority events (E-stop, RTH, geofence)
void playMelodyInterrupt(const BuzzerNote* m, int len) {
    melodyPlaying = false;
    ledcWriteTone(BUZZER_PWM_CH, 0);
    playMelody(m, len);
}

void updateMelody() {
    if (!melodyPlaying || !currentMelody) return;
    if (currentMelody[melodyIdx].durationMs == 0) {
        melodyPlaying = false; ledcWriteTone(BUZZER_PWM_CH, 0); return;
    }
    if (millis() - melodyStepStart >= (unsigned long)currentMelody[melodyIdx].durationMs) {
        melodyIdx++;
        if (melodyIdx >= melodyLen || currentMelody[melodyIdx].durationMs == 0) {
            melodyPlaying = false; ledcWriteTone(BUZZER_PWM_CH, 0); return;
        }
        melodyStepStart = millis();
        ledcWriteTone(BUZZER_PWM_CH,
            currentMelody[melodyIdx].freqHz > 0 ? currentMelody[melodyIdx].freqHz : 0);
    }
}

#define PLAY(m)  playMelody(m, sizeof(m)/sizeof(m[0]))
#define IPLAY(m) playMelodyInterrupt(m, sizeof(m)/sizeof(m[0]))

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🦿  MOTOR CONTROL                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void setMotorTarget(int l, int r) {
    targetSpeedL = constrain(l, -MAX_SPEED, MAX_SPEED);
    targetSpeedR = constrain(r, -MAX_SPEED, MAX_SPEED);
}

void applyMotors(int l, int r) {
    // Voltage compensation: boost PWM when battery droops
    float vm = 1.0f;
    if (cachedBatteryVoltage > 6.0f)
        vm = constrain(BATT_FULL_VOLTAGE / cachedBatteryVoltage, 1.0f, 1.5f);

    int sL = constrain((int)(abs(l) * vm), 0, MAX_SPEED);
    int sR = constrain((int)(abs(r) * vm), 0, MAX_SPEED);

    if (l  >= 0) { digitalWrite(PIN_IN1, HIGH); digitalWrite(PIN_IN2, LOW);  }
    else         { digitalWrite(PIN_IN1, LOW);  digitalWrite(PIN_IN2, HIGH); }
    ledcWrite(PWM_CH_ENA, sL);

    if (r  >= 0) { digitalWrite(PIN_IN3, HIGH); digitalWrite(PIN_IN4, LOW);  }
    else         { digitalWrite(PIN_IN3, LOW);  digitalWrite(PIN_IN4, HIGH); }
    ledcWrite(PWM_CH_ENB, sR);
}

void haltMotors() {
    targetSpeedL = targetSpeedR = 0;
    currentSpeedL = currentSpeedR = 0;
    drActive = false;
    // L298N active braking: direction LOW, PWM HIGH
    ledcWrite(PWM_CH_ENA, 255); ledcWrite(PWM_CH_ENB, 255);
    digitalWrite(PIN_IN1, LOW); digitalWrite(PIN_IN2, LOW);
    digitalWrite(PIN_IN3, LOW); digitalWrite(PIN_IN4, LOW);
    brakeReleaseTime = millis() + 60;
}

void updateSpeedRamp() {
    if (millis() - lastSpeedRamp < 20) return;
    lastSpeedRamp = millis();
    if (brakeReleaseTime > 0 && millis() >= brakeReleaseTime) {
        ledcWrite(PWM_CH_ENA, 0); ledcWrite(PWM_CH_ENB, 0);
        brakeReleaseTime = 0;
    }
    if      (currentSpeedL < targetSpeedL) currentSpeedL = min(currentSpeedL + RAMP_ACCEL, targetSpeedL);
    else if (currentSpeedL > targetSpeedL) currentSpeedL = max(currentSpeedL - RAMP_DECEL, targetSpeedL);
    if      (currentSpeedR < targetSpeedR) currentSpeedR = min(currentSpeedR + RAMP_ACCEL, targetSpeedR);
    else if (currentSpeedR > targetSpeedR) currentSpeedR = max(currentSpeedR - RAMP_DECEL, targetSpeedR);
    applyMotors(currentSpeedL, currentSpeedR);
}

// eliteDelay — blocking but keeps WDT + sensors alive; aborts on E-stop
void eliteDelay(unsigned long ms) {
    unsigned long start = millis();
    while (millis() - start < ms) {
        CommandPacket peek;
        if (xQueuePeek(commandQueue, &peek, 0) == pdTRUE && peek.type == 1) {
            haltMotors();
            Serial.println("[SAFETY] E-Stop during blocking maneuver — halted");
            return;
        }
        int mb = 128;
        while (Serial2.available() > 0 && mb-- > 0) gps.encode(Serial2.read());
        updateCompass(); updateMelody(); updateSpeedRamp();
        esp_task_wdt_reset();
        vTaskDelay(10 / portTICK_PERIOD_MS);
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🦇  SONAR — ISR-based non-blocking                                       ║
// ╚══════════════════════════════════════════════════════════════════════════╝
volatile unsigned long sonarEchoStart   = 0;
volatile int           sonarResultISR   = 999;
volatile bool          sonarNewReading  = false;
volatile bool          sonarRisingRecvd = false;
unsigned long sonarTriggerTime = 0;

void IRAM_ATTR sonarEchoISR() {
    if (digitalRead(PIN_ECHO) == HIGH) {
        sonarEchoStart = micros(); sonarRisingRecvd = true;
    } else {
        if (!sonarRisingRecvd) return;
        sonarRisingRecvd = false;
        unsigned long dur = micros() - sonarEchoStart;
        if (dur > 0 && dur < 25000) {
            int d = (int)(dur / 58);
            sonarResultISR = (d > 2 && d < 400) ? d : 999;
        } else {
            sonarResultISR = 999;
        }
        sonarNewReading = true;
    }
}

void triggerSonarPing() {
    digitalWrite(PIN_TRIG, LOW);  delayMicroseconds(2);
    digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10);
    digitalWrite(PIN_TRIG, LOW);
    sonarTriggerTime = millis();
}

// Dynamic sonar rate: scan faster when obstacle is near
uint32_t getSonarInterval() {
    if (frontDistance < OBS_DANGER)  return SONAR_INTERVAL_DANGER;
    if (frontDistance < OBS_CAUTION) return SONAR_INTERVAL_CAUTION;
    return SONAR_INTERVAL_CLEAR;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🎯  RADAR HELPERS                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void recomputeFrontDistance() {
    int mn = 999;
    for (int i = 3; i <= 12; i++) if (radarMap[i] < mn) mn = radarMap[i];
    frontDistance = mn;
}

void updateZoneDistances() {
    int lMin = 999, rMin = 999;
    for (int i = 8;  i < RADAR_SLOTS; i++) if (radarMap[i] < lMin) lMin = radarMap[i];
    for (int i = 0;  i <= 7;          i++) if (radarMap[i] < rMin) rMin = radarMap[i];
    leftZoneDist  = lMin;
    rightZoneDist = rMin;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🌊  VECTOR FIELD HISTOGRAM (VFH) STEERING                               ║
// ║  Builds polar obstacle-density histogram, smooths it, finds the         ║
// ║  best open valley aligned with the goal bearing.                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
float computeVFHSteering(float goalBearing) {
    static float hist[RADAR_SLOTS];

    // 1. Build density histogram
    for (int i = 0; i < RADAR_SLOTS; i++) {
        int d = radarMap[i];
        if (d >= OBS_CLEAR || d == 999)
            hist[i] = 0.0f;
        else
            hist[i] = constrain(1.0f - (float)(d - OBS_CRITICAL) /
                                (float)(OBS_CLEAR - OBS_CRITICAL), 0.0f, 1.0f);
    }

    // 2. 3-tap Gaussian-like smoothing
    float tmp[RADAR_SLOTS];
    tmp[0]            = (hist[0] * 2.0f + hist[1]) / 3.0f;
    tmp[RADAR_SLOTS-1] = (hist[RADAR_SLOTS-2] + hist[RADAR_SLOTS-1] * 2.0f) / 3.0f;
    for (int i = 1; i < RADAR_SLOTS - 1; i++)
        tmp[i] = (hist[i-1] + hist[i] * 2.0f + hist[i+1]) / 4.0f;
    memcpy(hist, tmp, sizeof(hist));

    // 3. Target slot from goal bearing relative to heading
    float bearingErr = goalBearing - headingSmoothed;
    if (bearingErr >  180.0f) bearingErr -= 360.0f;
    if (bearingErr < -180.0f) bearingErr += 360.0f;
    float targetSlot = constrain(RADAR_CENTER_SLOT + bearingErr / 10.0f,
                                 0.0f, (float)(RADAR_SLOTS - 1));

    // 4. Score every open slot; pick best
    float bestSlot  = RADAR_CENTER_SLOT;
    float bestScore = -1.0e9f;
    bool  anyOpen   = false;

    for (int i = 0; i < RADAR_SLOTS; i++) {
        if (hist[i] > VFH_THRESHOLD) continue;
        anyOpen = true;
        float distToTarget = fabsf((float)i - targetSlot);
        float clearance    = 1.0f - hist[i];
        float score = clearance * 100.0f - distToTarget * 14.0f;
        // Valley width bonus: reward wide clear corridors
        for (int n = max(0, i-2); n <= min(RADAR_SLOTS-1, i+2); n++)
            if (hist[n] <= VFH_THRESHOLD) score += VFH_VALLEY_BONUS;
        if (score > bestScore) { bestScore = score; bestSlot = (float)i; }
    }

    // Fallback when fully blocked: steer toward least-dense slot
    if (!anyOpen) {
        float minDens = 1.0e9f;
        for (int i = 0; i < RADAR_SLOTS; i++)
            if (hist[i] < minDens) { minDens = hist[i]; bestSlot = (float)i; }
    }

    float steer = (RADAR_CENTER_SLOT - bestSlot) / RADAR_CENTER_SLOT * PID_STEER_MAX;
    return constrain(steer, -PID_STEER_MAX, PID_STEER_MAX);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧮  NAVIGATION MATH                                                      ║
// ╚══════════════════════════════════════════════════════════════════════════╝
inline double calcDistance(double la1, double lo1, double la2, double lo2) {
    return TinyGPSPlus::distanceBetween(la1, lo1, la2, lo2);
}
inline double calcBearing(double la1, double lo1, double la2, double lo2) {
    return TinyGPSPlus::courseTo(la1, lo1, la2, lo2);
}

// ── Adaptive PID (gain-scheduled + deadband + integral-separation) ─────────
float computeAdaptivePIDSteering(float targetBearing, double dist) {
    float error = targetBearing - headingSmoothed;
    if (error >  180.0f) error -= 360.0f;
    if (error < -180.0f) error += 360.0f;

    // Deadband: ignore micro-errors (eliminates motor chatter on straight runs)
    if (fabsf(error) < PID_DEADBAND) {
        prevHeadingError = error; return 0.0f;
    }

    // Adaptive KP: reduce near target (smooth arrival), boost on large error
    float kp = PID_KP;
    if      (dist < CRAWL_RADIUS)  kp *= 0.55f;
    else if (dist < DECEL_RADIUS)  kp *= 0.80f;
    if      (fabsf(error) > 60.0f) kp *= 1.30f;

    unsigned long now = millis();
    float dt = (prevPIDTime == 0)
               ? 0.02f
               : constrain((float)(now - prevPIDTime) / 1000.0f, 0.001f, 2.0f);
    prevPIDTime = now;

    float derivative = (dt > 0.001f) ? (error - prevHeadingError) / dt : 0.0f;
    prevHeadingError = error;

    // Integral separation: only accumulate within ±20° (prevents windup on big turns)
    if (fabsf(error) < 20.0f)
        integralError = constrain(integralError + error * dt, -30.0f, 30.0f);
    else
        integralError *= 0.92f;   // Decay when far off course

    float steer = kp * error + PID_KI * integralError + PID_KD * derivative;
    return constrain(steer, -PID_STEER_MAX, PID_STEER_MAX);
}

// ── Pure Pursuit controller ────────────────────────────────────────────────
// steer > 0 → left faster → rover turns RIGHT
// steer < 0 → right faster → rover turns LEFT
float computePurePursuitSteering(double tLat, double tLng, float speedMs) {
    double dist = calcDistance(curLat, curLng, tLat, tLng);
    // Dynamic lookahead: farther at speed, but never past target
    float Ld = min(
        constrain(PP_LOOKAHEAD_MIN + speedMs * PP_K, PP_LOOKAHEAD_MIN, PP_LOOKAHEAD_MAX),
        (float)dist + 0.5f
    );

    double bearing = calcBearing(curLat, curLng, tLat, tLng);
    float  alpha   = (float)bearing - headingSmoothed;
    if (alpha >  180.0f) alpha -= 360.0f;
    if (alpha < -180.0f) alpha += 360.0f;

    // Pure pursuit: kappa = 2*sin(alpha)/Ld, steer ∝ kappa * normalised_gain
    float alphaRad      = alpha * (float)M_PI / 180.0f;
    float normalizedGain = PP_LOOKAHEAD_MIN / max(Ld, 0.5f);   // Gain at Ld=4→1, Ld=12→0.33
    float steer = sinf(alphaRad) * PID_STEER_MAX * normalizedGain * 2.0f;
    return constrain(steer, -PID_STEER_MAX, PID_STEER_MAX);
}

int computeSmartSpeed(double dist) {
    int base = CRUISE_SPEED;
    if      (dist < PRECISION_RADIUS) base = PRECISION_SPEED;
    else if (dist < CRAWL_RADIUS)     base = CRAWL_SPEED;
    else if (dist < DECEL_RADIUS)
        base = (int)map((long)(dist * 10),
                        (long)(CRAWL_RADIUS * 10), (long)(DECEL_RADIUS * 10),
                        CRAWL_SPEED, CRUISE_SPEED);

    if (frontDistance < OBS_CAUTION && frontDistance >= OBS_DANGER)
        base = min(base, CRAWL_SPEED);

    // Slow near known active obstacles
    int activeObs = 0;
    for (int i = 0; i < 20; i++) {
        if (!obstacleMap[i].ts) continue;
        if (millis() - obstacleMap[i].ts > OBS_MEMORY_EXPIRY) continue;
        activeObs++;
        if (calcDistance(curLat, curLng, obstacleMap[i].lat, obstacleMap[i].lng) < OBS_MEMORY_RADIUS)
            base = min(base, CRAWL_SPEED);
    }
    obstacleCount = activeObs;
    return max(applyPowerMode(base), MIN_SPEED);
}

// ── Auto speed learning (GPS m/s vs PWM fraction) ─────────────────────────
void updateSpeedLearning() {
    if (!gpsLocked || !gps.speed.isValid()) return;
    if (abs(currentSpeedL) < MIN_SPEED || abs(currentSpeedR) < MIN_SPEED) return;
    bool straight = (currentSpeedL > 0 && currentSpeedR > 0 &&
                     abs(currentSpeedL - currentSpeedR) < 20);
    if (!straight) return;
    float pwmFrac = (abs(currentSpeedL) + abs(currentSpeedR)) / 2.0f / 255.0f;
    float gpsSpd  = (float)gps.speed.mps();
    if (gpsSpd < 0.1f || pwmFrac < SPEED_LEARN_MIN_PWM) return;
    // Estimated max speed at 100% PWM
    float estMax = gpsSpd / pwmFrac;
    if (estMax > 0.2f && estMax < 3.0f) {
        learnedMaxSpeedMs = learnedMaxSpeedMs * (1.0f - SPEED_LEARN_ALPHA)
                          + estMax * SPEED_LEARN_ALPHA;
        learnedMaxSpeedMs = constrain(learnedMaxSpeedMs,
                                      SPEED_LEARN_CLAMP_LO, SPEED_LEARN_CLAMP_HI);
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🛰️  GPS FILTER + KALMAN UPDATE                                           ║
// ╚══════════════════════════════════════════════════════════════════════════╝
// GPS spoofing check: position jump must be physically achievable
bool checkGPSSpoofing(double rawLat, double rawLng) {
    if (!gpsLocked) return true;
    double jump    = calcDistance(lastRealGPSLat, lastRealGPSLng, rawLat, rawLng);
    unsigned long dtMs = millis() - lastGPSUpdate;
    if (dtMs > 0 && dtMs < 5000) {
        float maxPossible = learnedMaxSpeedMs * 2.0f * (float)(dtMs) / 1000.0f;
        if (jump > max((double)maxPossible, GPS_MAX_JUMP)) {
            Serial.printf("[GPS] ⚠️ Spoofing? %.1f m in %lu ms — REJECTED\n", jump, dtMs);
            logEvent(EVT_WARN, "GPS_SPOOF_REJECT");
            return false;
        }
    }
    return true;
}

void updateGPSFilter() {
    int mb = 256;
    while (Serial2.available() > 0 && mb-- > 0) gps.encode(Serial2.read());
    if (!gps.location.isUpdated()) return;

    double rawLat = gps.location.lat();
    double rawLng = gps.location.lng();
    gpsSatellites = (int)gps.satellites.value();
    float  hdop   = gps.hdop.isValid() ? gps.hdop.hdop() : 3.0f;

    if ((rawLat == 0.0 && rawLng == 0.0) || isnan(rawLat) || isnan(rawLng) ||
        isinf(rawLat) || isinf(rawLng)) return;

    if (!checkGPSSpoofing(rawLat, rawLng)) return;

    // ── Kalman update ──────────────────────────────────────────────────────
    float dtSec = (lastGPSUpdate > 0)
                  ? constrain((float)(millis() - lastGPSUpdate) / 1000.0f, 0.01f, 5.0f)
                  : 1.0f;

    if (!kalmanGPS.initialized) {
        kalmanGPS.init(rawLat, rawLng);
    } else {
        kalmanGPS.predict(dtSec);
        kalmanGPS.update(rawLat, rawLng, hdop, dtSec);
    }

    double newLat = kalmanGPS.lat;
    double newLng = kalmanGPS.lng;

    // Trip computer: accumulate distance only when motors are active
    if (gpsLocked) {
        bool motorActive = (abs(targetSpeedL) >= MIN_SPEED || abs(targetSpeedR) >= MIN_SPEED);
        double step = calcDistance(curLat, curLng, newLat, newLng);
        if (motorActive && step > 0.3 && step < 10.0) {
            totalDistanceTraveled += (float)step;
            float speedMs = (float)(step / dtSec);
            trip.tick(speedMs, (float)step);
        }
    }

    curLat = newLat; curLng = newLng;
    lastRealGPSLat = rawLat; lastRealGPSLng = rawLng;
    lastGPSUpdate  = millis();
    drActive = false;

    // Update health score
    updateHealthScores(battPercentFromVoltage(cachedBatteryVoltage), hdop,
                       gpsSatellites, true, (frontDistance < 999));
    updateSpeedLearning();

    if (!gpsLocked) {
        gpsLocked = true;
        Serial.printf("[GPS] 🛰️ LOCK! Sats:%d HDOP:%.1f Pos:%.6f,%.6f\n",
                      gpsSatellites, hdop, curLat, curLng);
        PLAY(MELODY_GPS_LOCK);
        logEvent(EVT_INFO, "GPS_LOCK");
    }

    if (gps.speed.isValid() && gps.speed.mps() > 0.1f &&
        (currentState == STATE_NAVIGATING || currentState == STATE_RTH ||
         currentState == STATE_AVOIDING)) {
        lastGPSSpeedMs = constrain((float)gps.speed.mps(), 0.0f, DR_MAX_SPEED_CLAMP);
    }

    // Compass auto-offset calibration (fires at rover-realistic speeds ≥ 1 km/h)
    if (gps.speed.kmph() >= AUTOCAL_SPEED_KMH && gps.course.isValid() &&
        (currentState == STATE_NAVIGATING || currentState == STATE_RTH)) {
        compassGPSBearing = (float)gps.course.deg();
        float diff = compassGPSBearing - headingSmoothed;
        if (diff >  180.0f) diff -= 360.0f;
        if (diff < -180.0f) diff += 360.0f;
        if (fabsf(diff) < 30.0f) {
            if (++straightDriveCount >= AUTOCAL_STRAIGHT_THRESH) {
                float corr = constrain(diff * 0.1f, -AUTOCAL_MAX_CORRECTION, AUTOCAL_MAX_CORRECTION);
                compassOffset = constrain(compassOffset + corr,
                                          -COMPASS_OFFSET_MAX, COMPASS_OFFSET_MAX);
                if (millis() - lastNVSWrite > NVS_WRITE_INTERVAL) {
                    nvs.putFloat("compassOff", compassOffset);
                    lastNVSWrite = millis();
                }
                straightDriveCount = 0;
            }
        } else {
            straightDriveCount = 0;
        }
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧭  COMPASS                                                              ║
// ╚══════════════════════════════════════════════════════════════════════════╝
bool compassOKGlobal = false;

void updateCompass() {
    if (millis() - lastCompassRead < COMPASS_INTERVAL) return;
    lastCompassRead = millis();

    compass.read();
    float raw = compass.getAzimuth();

    if (isnan(raw) || isinf(raw)) {
        compassOKGlobal = false; return;
    }
    compassOKGlobal = true;

    raw += MAGNETIC_DECLINATION + compassOffset;
    if (raw >= 360.0f) raw -= 360.0f;
    if (raw <    0.0f) raw += 360.0f;

    if (!headingInitialized) {
        headingSmoothed = raw; headingInitialized = true; curHeading = raw; return;
    }
    float diff = raw - headingSmoothed;
    if (diff >  180.0f) diff -= 360.0f;
    if (diff < -180.0f) diff += 360.0f;
    headingSmoothed += HEADING_ALPHA * diff;
    if (headingSmoothed >= 360.0f) headingSmoothed -= 360.0f;
    if (headingSmoothed <    0.0f) headingSmoothed += 360.0f;
    curHeading = headingSmoothed;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🚀  NAVIGATION ENGINE                                                    ║
// ║  Blended PP + PID steering: PP at range, PID for precision              ║
// ║  VFH preemptive bias blended in when obstacles in caution zone          ║
// ╚══════════════════════════════════════════════════════════════════════════╝
float getArrivalRadius() {
    float hs = 1.0f;
    if (gps.hdop.isValid()) {
        float h = gps.hdop.hdop();
        if      (h > 3.0f) hs = 1.5f;
        else if (h > 2.0f) hs = 1.25f;
    }
    if (breadcrumbMode) {
        float base = (currentBreadcrumbIdx >= totalBreadcrumbs - 1) ? ARRIVAL_RADIUS_FINAL : 3.5f;
        return base * hs;
    }
    float base = (missionActive && currentMissionIdx >= totalMissionWaypoints - 1)
                 ? ARRIVAL_RADIUS_FINAL : ARRIVAL_RADIUS_MID;
    return base * hs;
}

void advanceToNextTarget() {
    if (breadcrumbMode) {
        currentBreadcrumbIdx++;
        trip.waypointsDone++;
        Serial.printf("[NAV] 🍞 Breadcrumb %d/%d\n", currentBreadcrumbIdx, totalBreadcrumbs);
        sendBreadcrumbProgress();
        PLAY(MELODY_WAYPOINT_REACHED);
        if (currentBreadcrumbIdx >= totalBreadcrumbs) {
            breadcrumbMode = false; missionActive = false; isRTHActive = false;
            haltMotors(); changeState(STATE_IDLE);
            sendMissionComplete(); IPLAY(MELODY_MISSION_COMPLETE);
            Serial.println("[NAV] ✅ BREADCRUMB ROUTE COMPLETE!");
            return;
        }
        targetLat = breadcrumbQueue[currentBreadcrumbIdx].lat;
        targetLng = breadcrumbQueue[currentBreadcrumbIdx].lng;
    } else if (missionActive) {
        currentMissionIdx++;
        trip.waypointsDone++;
        Serial.printf("[NAV] 🎯 Waypoint %d/%d\n", currentMissionIdx, totalMissionWaypoints);
        sendWaypointReached(currentMissionIdx - 1);
        PLAY(MELODY_WAYPOINT_REACHED);
        if (currentMissionIdx >= totalMissionWaypoints) {
            missionActive = false; isRTHActive = false;
            haltMotors(); changeState(STATE_IDLE);
            sendMissionComplete(); IPLAY(MELODY_MISSION_COMPLETE);
            Serial.println("[NAV] ✅ MISSION COMPLETE!");
            return;
        }
        targetLat = missionQueue[currentMissionIdx].lat;
        targetLng = missionQueue[currentMissionIdx].lng;
    }
}

void executeNavigation() {
    // GPS staleness guard
    if (millis() - lastGPSUpdate > GPS_STALE_TIMEOUT) {
        setMotorTarget(0, 0); drActive = false;
        static unsigned long lastLog = 0;
        if (millis() - lastLog > 3000) { lastLog = millis(); Serial.println("[NAV] GPS stale — paused."); }
        return;
    }
    if (!gpsLocked) { setMotorTarget(0, 0); return; }

    float hdop = gps.hdop.isValid() ? gps.hdop.hdop() : 99.9f;
    if (hdop <= 0.0f || hdop > (float)GPS_HDOP_MAX) {
        setMotorTarget(0, 0);
        static unsigned long lastHlog = 0;
        if (millis() - lastHlog > 2000) { lastHlog = millis(); Serial.printf("[GPS] HDOP %.1f\n", hdop); }
        return;
    }

    double dist    = calcDistance(curLat, curLng, targetLat, targetLng);
    double bearing = calcBearing(curLat, curLng, targetLat, targetLng);

    if (dist <= getArrivalRadius()) {
        haltMotors(); changeState(STATE_GPS_AVERAGE);
        Serial.println("[NAV] 🛑 Arrival → GPS averaging");
        return;
    }

    int   speed   = computeSmartSpeed(dist);
    float speedMs = (float)speed / 255.0f * learnedMaxSpeedMs;

    // ── Blended PP + PID ──────────────────────────────────────────────────
    float ppSteer  = computePurePursuitSteering(targetLat, targetLng, speedMs);
    float pidSteer = computeAdaptivePIDSteering((float)bearing, dist);

    // PP dominates far from target; PID dominates close (precision phase)
    float ppWeight = constrain(((float)dist - (float)CRAWL_RADIUS)
                               / ((float)DECEL_RADIUS - (float)CRAWL_RADIUS),
                               0.0f, 1.0f);
    float steer = ppSteer * ppWeight + pidSteer * (1.0f - ppWeight);

    // ── VFH preemptive bias (smooth wall-avoidance during normal nav) ─────
    if (frontDistance < OBS_CAUTION && frontDistance >= OBS_AVOID_ENTER) {
        float urgency = constrain((float)(OBS_CAUTION - frontDistance)
                                  / (float)(OBS_CAUTION - OBS_AVOID_ENTER), 0.0f, 1.0f);
        float vfhSteer = computeVFHSteering((float)bearing);
        steer = steer * (1.0f - urgency * 0.45f) + vfhSteer * urgency * 0.45f;
    }

    steer = constrain(steer, -PID_STEER_MAX, PID_STEER_MAX);
    setMotorTarget(speed + (int)steer, speed - (int)steer);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📍  GPS AVERAGING  (Stop-and-Average at waypoint)                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void executeGPSAverage() {
    if (gpsAvgStartTime == 0) {
        gpsAvgStartTime = millis(); gpsAvgCount = 0; haltMotors();
    }
    if (millis() - gpsAvgStartTime < GPS_AVG_SETTLE_MS) { haltMotors(); return; }

    if (gpsAvgCount < GPS_AVG_READINGS) {
        if (millis() - gpsAvgStartTime > GPS_AVG_TIMEOUT_MS) {
            Serial.println("[NAV] GPS avg timeout — using partial");
            if (gpsAvgCount >= GPS_AVG_MIN_READINGS) {
                double sl = 0, sn = 0;
                for (int i = 0; i < gpsAvgCount; i++) { sl += gpsAvgLats[i]; sn += gpsAvgLngs[i]; }
                curLat = sl / gpsAvgCount; curLng = sn / gpsAvgCount;
                kalmanGPS.init(curLat, curLng);   // Reseed Kalman with averaged pos
                advanceToNextTarget();
                changeState((missionActive || breadcrumbMode)
                            ? (isRTHActive ? STATE_RTH : STATE_NAVIGATING) : STATE_IDLE);
            } else {
                changeState(isRTHActive ? STATE_RTH : STATE_NAVIGATING);
            }
            integralError = 0.0f; prevPIDTime = 0; gpsAvgRetryCount = 0;
            stuckCheckStart = 0; stuckRecoveryAttempts = 0; lastDeadReckoning = 0;
            gpsAvgStartTime = 0; return;
        }
        static unsigned long lastLocalUpdate = 0;
        if (gpsAvgCount == 0 && lastLocalUpdate != 0) lastLocalUpdate = 0;
        if (lastGPSUpdate != lastLocalUpdate) {
            lastLocalUpdate = lastGPSUpdate;
            double rL = gps.location.lat(), rN = gps.location.lng();
            if (rL != 0.0 && !isnan(rL) && !isinf(rL)) {
                gpsAvgLats[gpsAvgCount] = rL;
                gpsAvgLngs[gpsAvgCount] = rN;
                gpsAvgCount++;
            }
        }
        return;
    }

    // Compute centroid, sort by closeness, keep best GPS_AVG_KEEP
    double cLat = 0, cLng = 0;
    for (int i = 0; i < GPS_AVG_READINGS; i++) { cLat += gpsAvgLats[i]; cLng += gpsAvgLngs[i]; }
    cLat /= GPS_AVG_READINGS; cLng /= GPS_AVG_READINGS;

    double dists[GPS_AVG_READINGS]; int idx[GPS_AVG_READINGS];
    for (int i = 0; i < GPS_AVG_READINGS; i++) {
        double dl = gpsAvgLats[i]-cLat, dn = gpsAvgLngs[i]-cLng;
        dists[i] = dl*dl + dn*dn; idx[i] = i;
    }
    for (int i = 1; i < GPS_AVG_READINGS; i++) {
        int key = idx[i], j = i-1;
        while (j >= 0 && dists[idx[j]] > dists[key]) { idx[j+1] = idx[j]; j--; }
        idx[j+1] = key;
    }

    double sl = 0, sn = 0;
    for (int i = 0; i < GPS_AVG_KEEP; i++) { sl += gpsAvgLats[idx[i]]; sn += gpsAvgLngs[idx[i]]; }
    curLat = sl / GPS_AVG_KEEP; curLng = sn / GPS_AVG_KEEP;

    // Reseed Kalman filter with clean averaged position (critical fix)
    kalmanGPS.init(curLat, curLng);

    double dist = calcDistance(curLat, curLng, targetLat, targetLng);
    if (dist <= getArrivalRadius() + GPS_AVG_TOLERANCE) {
        advanceToNextTarget();
        changeState((missionActive || breadcrumbMode)
                    ? (isRTHActive ? STATE_RTH : STATE_NAVIGATING) : STATE_IDLE);
        gpsAvgRetryCount = 0;
    } else {
        gpsAvgRetryCount++;
        if (gpsAvgRetryCount >= GPS_AVG_MAX_RETRIES) {
            Serial.printf("[NAV] Avg retry limit — %.1f m — forcing advance\n", dist);
            gpsAvgRetryCount = 0;
            advanceToNextTarget();
            changeState((missionActive || breadcrumbMode)
                        ? (isRTHActive ? STATE_RTH : STATE_NAVIGATING) : STATE_IDLE);
        } else {
            Serial.printf("[NAV] Avg %.1f m > tol, retry %d/%d\n", dist, gpsAvgRetryCount, GPS_AVG_MAX_RETRIES);
            changeState(isRTHActive ? STATE_RTH : STATE_NAVIGATING);
        }
    }
    integralError = 0.0f; prevPIDTime = 0;
    stuckCheckStart = 0; stuckRecoveryAttempts = 0; lastDeadReckoning = 0;
    gpsAvgStartTime = 0;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🛡️  OBSTACLE AVOIDANCE — VFH-driven                                      ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void executeObstacleAvoidance() {
    if (avoidanceStartTime > 0 && millis() - avoidanceStartTime > AVOIDANCE_TIMEOUT) {
        Serial.println("[AVOID] Timeout — resuming mission.");
        haltMotors(); changeState((int)preAvoidState);
        avoidanceStartTime = 0; stuckCheckStart = millis();
        sendSocketIO("mission-update", "{\"status\":\"AVOIDANCE_TIMEOUT\"}");
        return;
    }

    if (!melodyPlaying) PLAY(MELODY_OBSTACLE);

    // Goal bearing: align with current waypoint if available
    float goalBearing = headingSmoothed;
    if (totalMissionWaypoints > 0 && currentMissionIdx < totalMissionWaypoints)
        goalBearing = (float)calcBearing(curLat, curLng,
                          missionQueue[currentMissionIdx].lat,
                          missionQueue[currentMissionIdx].lng);

    float steer    = computeVFHSteering(goalBearing);
    int baseSpeed  = constrain((int)map(frontDistance, OBS_CRITICAL, OBS_AVOID_ENTER,
                                        CRAWL_SPEED/2, CRAWL_SPEED),
                               CRAWL_SPEED/2, CRAWL_SPEED);
    baseSpeed = applyPowerMode(baseSpeed);

    int leftMot  = baseSpeed + (int)steer;
    int rightMot = baseSpeed - (int)steer;

    bool lB = (leftZoneDist  < OBS_CRITICAL);
    bool rB = (rightZoneDist < OBS_CRITICAL);
    bool fB = (frontDistance < OBS_CRITICAL);

    if (fB && lB && rB) {
        // Fully boxed — pivot based on VFH steer direction
        if (steer >= 0.0f) { leftMot =  TURN_SPEED; rightMot = -TURN_SPEED; }
        else               { leftMot = -TURN_SPEED; rightMot =  TURN_SPEED; }
    } else if (fB) {
        if (steer >= 0.0f) { leftMot = CRAWL_SPEED;    rightMot = -CRAWL_SPEED/2; }
        else               { leftMot = -CRAWL_SPEED/2;  rightMot = CRAWL_SPEED;   }
    }

    setMotorTarget(leftMot, rightMot);

    // Record obstacle in memory map
    if (gpsLocked && frontDistance < OBS_DANGER) {
        static unsigned long lastMemSave = 0;
        if (millis() - lastMemSave > 2000) {
            lastMemSave = millis();
            float relAngle  = radarIdx * 10.0f - (float)RADAR_CENTER_DEG;
            float absAngle  = headingSmoothed + relAngle;
            if (absAngle >= 360.0f) absAngle -= 360.0f;
            if (absAngle <    0.0f) absAngle += 360.0f;
            float angleRad  = absAngle * (float)M_PI / 180.0f;
            float dist_m    = (float)frontDistance / 100.0f;
            double cosLat   = cos(curLat * M_PI / 180.0);
            if (cosLat < 0.0001) cosLat = 0.0001;
            double oLat = curLat + (dist_m / 111320.0) * cos(angleRad);
            double oLng = curLng + (dist_m / (111320.0 * cosLat)) * sin(angleRad);
            if (!isnan(oLat) && !isnan(oLng)) {
                obstacleMap[obstacleWriteIdx] = {oLat, oLng, millis()};
                obstacleWriteIdx = (obstacleWriteIdx + 1) % 20;
            }
        }
    }

    if (frontDistance > OBS_AVOID_EXIT) {
        changeState((int)preAvoidState);
        avoidanceStartTime = 0; stuckCheckStart = 0; stuckRecoveryAttempts = 0;
        prevPIDTime = 0; integralError = 0.0f;
        trip.obstaclesDodged++;
        Serial.println("[AVOID] Gap found — resuming.");
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔋  BATTERY                                                              ║
// ╚══════════════════════════════════════════════════════════════════════════╝
float battPercentFromVoltage(float v);   // forward

float readBatteryVoltage() {
    int r[10];
    for (int i = 0; i < 10; i++) { r[i] = analogRead(PIN_BATTERY_ADC); delayMicroseconds(10); }
    for (int i = 1; i < 10; i++) {
        int key = r[i], j = i-1;
        while (j >= 0 && r[j] > key) { r[j+1] = r[j]; j--; }
        r[j+1] = key;
    }
    long tot = 0; for (int i = 2; i < 8; i++) tot += r[i];
    return (tot / 6.0f) / 4095.0f * 3.3f * BATT_DIVIDER_RATIO;
}

float battPercentFromVoltage(float v) {
    // Extended 11-point lookup for fine accuracy at low end
    const float vT[] = {12.6f,12.4f,12.2f,12.0f,11.8f,11.5f,11.2f,10.8f,10.4f,10.0f,9.6f};
    const float pT[] = {100.0f,95.0f,88.0f,78.0f,65.0f,50.0f,35.0f,20.0f,10.0f,4.0f,0.0f};
    const int N = 11;
    if (v >= vT[0])   return 100.0f;
    if (v <= vT[N-1]) return 0.0f;
    for (int i = 0; i < N-1; i++) {
        if (v >= vT[i+1]) {
            float t = (v - vT[i+1]) / (vT[i] - vT[i+1]);
            return pT[i+1] + t * (pT[i] - pT[i+1]);
        }
    }
    return 0.0f;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔁  NAVIGATION RESET                                                     ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void resetNavigationState() {
    prevHeadingError = 0.0f; prevPIDTime = 0; integralError = 0.0f;
    stuckRecoveryAttempts = 0; stuckCheckStart = 0; straightDriveCount = 0;
    gpsAvgStartTime = 0; gpsWaitStart = 0; lastDeadReckoning = 0;
    lastGPSSpeedMs = 0.0f; obstacleCount = 0; obstacleWriteIdx = 0;
    gpsAvgRetryCount = 0; avoidanceStartTime = 0; drActive = false;
    for (int i = 0; i < 20; i++) obstacleMap[i].ts = 0;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🛡️  GEOFENCE                                                             ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void setHomeBase() {
    if (!gpsLocked || homeBaseSet || gpsSatellites < 6) return;
    float hdop = gps.hdop.isValid() ? gps.hdop.hdop() : 99.9f;
    if (hdop <= 0.0f || hdop > (float)GPS_HDOP_MAX) return;
    homeBaseLat = curLat; homeBaseLng = curLng; homeBaseSet = true;
    Serial.printf("[GEO] 🏠 Home: %.6f,%.6f (Sats:%d HDOP:%.1f)\n",
                  homeBaseLat, homeBaseLng, gpsSatellites, hdop);
    PLAY(MELODY_CONNECTED);
    logEvent(EVT_INFO, "HOME_SET");
}

bool checkGeofence() {
    if (!GEOFENCE_ENABLED || !homeBaseSet || !gpsLocked) return true;
    if (calcDistance(curLat, curLng, homeBaseLat, homeBaseLng) > GEOFENCE_RADIUS) {
        Serial.println("[GEO] ❌ BREACH"); return false;
    }
    return true;
}

void triggerAutoRTH(const char* reason) {
    if (!homeBaseSet || currentState == STATE_RTH || isRTHActive ||
        currentState == STATE_EMERGENCY || currentState == STATE_CALIBRATING) return;
    Serial.printf("[RTH] 🏠 Auto-RTH: %s\n", reason);
    targetLat = homeBaseLat; targetLng = homeBaseLng;
    missionQueue[0] = {homeBaseLat, homeBaseLng};
    totalMissionWaypoints = 1; currentMissionIdx = 0;
    missionActive = true; breadcrumbMode = false; isRTHActive = true;
    changeState(STATE_RTH);
    resetNavigationState();
    IPLAY(MELODY_RTH);
    StaticJsonDocument<128> doc;
    doc["reason"] = reason; doc["homeLat"] = homeBaseLat; doc["homeLng"] = homeBaseLng;
    char buf[128]; serializeJson(doc, buf, sizeof(buf));
    sendSocketIO("auto-rth", buf);
    logEvent(EVT_WARN, reason);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 💾  MISSION PERSISTENCE  (NVS save + restore)                            ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void saveMissionToNVS() {
    if (!missionActive || breadcrumbMode || isRTHActive) {
        nvs.putBool("mActive", false); return;
    }
    nvs.putBool("mActive", true);
    nvs.putInt("mTotal",   totalMissionWaypoints);
    nvs.putInt("mCurrent", currentMissionIdx);
    for (int i = currentMissionIdx; i < totalMissionWaypoints && i < 20; i++) {
        char kL[14], kN[14];
        snprintf(kL, sizeof(kL), "mLat%d", i);
        snprintf(kN, sizeof(kN), "mLng%d", i);
        nvs.putDouble(kL, missionQueue[i].lat);
        nvs.putDouble(kN, missionQueue[i].lng);
    }
}

bool loadMissionFromNVS() {
    if (!nvs.getBool("mActive", false)) return false;
    int total   = nvs.getInt("mTotal",   0);
    int current = nvs.getInt("mCurrent", 0);
    if (total <= 0 || current >= total) { nvs.putBool("mActive", false); return false; }

    for (int i = current; i < total && i < 20; i++) {
        char kL[14], kN[14];
        snprintf(kL, sizeof(kL), "mLat%d", i);
        snprintf(kN, sizeof(kN), "mLng%d", i);
        missionQueue[i].lat = nvs.getDouble(kL, 0.0);
        missionQueue[i].lng = nvs.getDouble(kN, 0.0);
        if (!isValidCoord(missionQueue[i].lat, missionQueue[i].lng)) {
            nvs.putBool("mActive", false); return false;
        }
    }
    totalMissionWaypoints = total;
    currentMissionIdx     = current;
    missionActive         = true;
    breadcrumbMode        = false;
    isRTHActive           = false;
    targetLat = missionQueue[current].lat;
    targetLng = missionQueue[current].lng;
    Serial.printf("[NVS] 📂 Mission resumed: WP %d/%d\n", current + 1, total);
    logEvent(EVT_INFO, "MISSION_RESUME");
    return true;
}

void clearMissionNVS() { nvs.putBool("mActive", false); }

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧭  COMPASS CALIBRATION                                                  ║
// ╚══════════════════════════════════════════════════════════════════════════╝
bool compassCalMode = false;
unsigned long calStartTime = 0;
int calXMin=32767,calXMax=-32768,calYMin=32767,calYMax=-32768,calZMin=32767,calZMax=-32768;

void startCompassCalibration() {
    if (missionActive || currentState == STATE_EMERGENCY || currentState == STATE_AVOIDING) {
        Serial.println("[CAL] Cannot calibrate during mission or emergency"); return;
    }
    if (compassCalMode) { Serial.println("[CAL] Already calibrating"); return; }
    compassCalMode = true; calStartTime = millis();
    calXMin=32767; calXMax=-32768; calYMin=32767; calYMax=-32768;
    calZMin=32767; calZMax=-32768;
    changeState(STATE_CALIBRATING);
    Serial.println("\n╔════════════════════════════════════════╗");
    Serial.println("║  🧭 CALIBRATION — 15 s  Spinning...   ║");
    Serial.println("╚════════════════════════════════════════╝");
}

void updateCompassCalibration() {
    if (!compassCalMode) return;
    setMotorTarget(-120, 120);

    compass.read();
    int x = compass.getX(), y = compass.getY(), z = compass.getZ();
    if (x<calXMin) calXMin=x; if (x>calXMax) calXMax=x;
    if (y<calYMin) calYMin=y; if (y>calYMax) calYMax=y;
    if (z<calZMin) calZMin=z; if (z>calZMax) calZMax=z;

    static unsigned long lp = 0;
    if (millis()-lp > 1000) {
        lp = millis();
        Serial.printf("[CAL] %ds X[%d,%d] Y[%d,%d]\n",
                      (int)((millis()-calStartTime)/1000), calXMin,calXMax, calYMin,calYMax);
    }

    if (millis() - calStartTime > CAL_SPIN_DURATION) {
        compassCalMode = false; haltMotors(); changeState(STATE_IDLE);
        int xR = calXMax-calXMin, yR = calYMax-calYMin;
        if (xR < CAL_MIN_AXIS_RANGE || yR < CAL_MIN_AXIS_RANGE) {
            Serial.printf("[CAL] FAILED — range too small (X:%d Y:%d)\n", xR, yR);
            IPLAY(MELODY_ESTOP); return;
        }
        CAL_X_MIN=calXMin; CAL_X_MAX=calXMax;
        CAL_Y_MIN=calYMin; CAL_Y_MAX=calYMax;
        CAL_Z_MIN=calZMin; CAL_Z_MAX=calZMax;
        compass.setCalibration(CAL_X_MIN,CAL_X_MAX, CAL_Y_MIN,CAL_Y_MAX, CAL_Z_MIN,CAL_Z_MAX);
        headingInitialized = false; compassCalibrated = true;
        nvs.putBool("calDone", true);
        nvs.putInt("calXMin",calXMin); nvs.putInt("calXMax",calXMax);
        nvs.putInt("calYMin",calYMin); nvs.putInt("calYMax",calYMax);
        nvs.putInt("calZMin",calZMin); nvs.putInt("calZMax",calZMax);
        Serial.printf("[CAL] ✅ X[%d,%d] Y[%d,%d]\n", calXMin,calXMax, calYMin,calYMax);
        IPLAY(MELODY_CAL_DONE);
        logEvent(EVT_INFO, "CAL_DONE");
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 💻  SERIAL COMMANDS                                                      ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void checkSerialCommands() {
    if (!Serial.available()) return;
    char buf[32]; int idx = 0;
    unsigned long t0 = millis();
    while (Serial.available() && idx < 31 && millis()-t0 < 10) {
        char c = Serial.read();
        if (c == '\n' || c == '\r') break;
        if (c >= 'a' && c <= 'z') c -= 32;
        buf[idx++] = c;
    }
    buf[idx] = '\0';
    while (idx > 0 && buf[idx-1] == ' ') buf[--idx] = '\0';
    if (idx == 0) return;

    if (strcmp(buf,"CAL") == 0) {
        startCompassCalibration();
    } else if (strcmp(buf,"STATUS") == 0) {
        Serial.printf("[STATUS] State:%-10s GPS:%s Sats:%-2d HDOP:%.1f Batt:%.1f%% Head:%.0f°\n",
            getStateName(currentState), gpsLocked?"YES":"NO", gpsSatellites,
            gps.hdop.isValid()?gps.hdop.hdop():99.9f,
            battPercentFromVoltage(cachedBatteryVoltage), headingSmoothed);
        Serial.printf("[STATUS] Front:%-4d L:%-4d R:%-4d LearnedMax:%.2f m/s\n",
            frontDistance, leftZoneDist, rightZoneDist, learnedMaxSpeedMs);
        Serial.printf("[STATUS] Trip: Max:%.2f Avg:%.2f m/s Dist:%.1f m WP:%d Obs:%d Stuck:%d\n",
            trip.maxSpeedMs, trip.avgSpeedMs, trip.totalDistM,
            trip.waypointsDone, trip.obstaclesDodged, trip.stuckCount);
        Serial.printf("[STATUS] Health: Compass:%.0f GPS:%.0f Sonar:%.0f Batt:%.0f Overall:%.0f\n",
            health.compass, health.gps, health.sonar, health.battery, health.overall());
        Serial.printf("[STATUS] Power:%s KalmanUncert:%.1f m compassOffset:%.1f°\n",
            powerMode==PWR_FULL?"FULL":powerMode==PWR_ECO?"ECO":"ULTRA-ECO",
            kalmanGPS.uncertaintyMetres(), compassOffset);
        Serial.printf("[STATUS] Stack Net=%d Liz=%d Heap=%d\n",
            (int)uxTaskGetStackHighWaterMark(TaskNetworkBrain),
            (int)uxTaskGetStackHighWaterMark(TaskLizardBrain),
            (int)ESP.getFreeHeap());
        // Print event log
        Serial.println("[EVENTS]");
        int start = evtFull ? evtIdx : 0;
        int count = evtFull ? 16 : evtIdx;
        const char* lvl[] = {"INFO","WARN","ERR "};
        for (int i = 0; i < count; i++) {
            int j = (start + i) % 16;
            Serial.printf("  [%s] t+%us %s\n",
                lvl[min((int)eventLog[j].level, 2)], eventLog[j].uptimeSec, eventLog[j].msg);
        }
    } else if (strcmp(buf,"RESET") == 0) {
        if (currentState == STATE_EMERGENCY) {
            changeState(STATE_IDLE); emergencyStartTime = 0;
            Serial.println("[SAFETY] E-Stop cleared → IDLE");
            PLAY(MELODY_CONNECTED);
        }
    } else if (strcmp(buf,"STATETIME") == 0) {
        Serial.println("[STATE TIMES]");
        for (int i = 0; i < NUM_STATES; i++) {
            if (stateTotalMs[i] > 0)
                Serial.printf("  %-12s %.1f s\n",
                    getStateName((RoverState)i), stateTotalMs[i]/1000.0f);
        }
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🌐  SOCKET.IO v4 PROTOCOL                                                ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void sendSocketIO(const char* event, const char* payload) {
    if (!serverConnected || !socketIOHandshake) return;
    char buf[2048];
    snprintf(buf, sizeof(buf), "42[\"%s\",%s]", event, payload);
    webSocket.sendTXT(buf);
}

// RSSI-adaptive telemetry rate
uint32_t getTelemetryInterval() {
    int rssi = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : -100;
    if (rssi > -60) return TELEMETRY_INTERVAL_EXCELLENT;
    if (rssi > -70) return TELEMETRY_INTERVAL_GOOD;
    if (rssi > -80) return TELEMETRY_INTERVAL_FAIR;
    return TELEMETRY_INTERVAL_POOR;
}

void sendTelemetry() {
    if (millis() - lastTelemetry < getTelemetryInterval()) return;
    if (!serverConnected || !socketIOHandshake) return;
    lastTelemetry = millis();

    StaticJsonDocument<3072> doc;

    // Core position + orientation
    doc["seq"]     = telemetrySeqNum++;
    doc["lat"]     = curLat;
    doc["lng"]     = curLng;
    doc["heading"] = (int)headingSmoothed;

    bool translating = ((currentSpeedL >= 0) == (currentSpeedR >= 0));
    float speedMs = translating
                    ? (abs(currentSpeedL)+abs(currentSpeedR)) / 2.0f / 255.0f * learnedMaxSpeedMs
                    : 0.0f;
    doc["speed"]         = speedMs;
    doc["battery"]       = battPercentFromVoltage(cachedBatteryVoltage);
    doc["batteryVoltage"] = cachedBatteryVoltage;
    if (estimatedMinutesLeft >= 0.0f) doc["batteryMinutes"] = estimatedMinutesLeft;

    doc["obstacleDist"]   = frontDistance;
    doc["servoAngle"]     = radarIdx * 10;
    doc["obstaclesFound"] = obstacleCount;
    doc["status"]         = getStateName(currentState);
    doc["gpsLock"]        = gpsLocked;
    doc["satellites"]     = gpsSatellites;
    doc["gpsAccuracy"]    = gps.hdop.isValid() ? gps.hdop.hdop() : 99.9;
    doc["kalmanUncert"]   = kalmanGPS.uncertaintyMetres();

    int rssi = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : -100;
    doc["signal"] = (rssi == -100) ? 0 : rssi;
    if      (rssi > -60) doc["signalQuality"] = "EXCELLENT";
    else if (rssi > -70) doc["signalQuality"] = "GOOD";
    else if (rssi > -80) doc["signalQuality"] = "FAIR";
    else if (rssi > -99) doc["signalQuality"] = "POOR";
    else                 doc["signalQuality"] = "DISCONNECTED";

    doc["distance"]        = totalDistanceTraveled;
    doc["compassOffset"]   = compassOffset;
    doc["drActive"]        = drActive;
    doc["freeHeap"]        = (int)ESP.getFreeHeap();
    doc["uptime"]          = (long)(millis() / 1000);
    doc["gpsAge"]          = gpsLocked ? (long)(millis() - lastGPSUpdate) : -1L;
    doc["firmwareVersion"] = "54.0";
    doc["cpuTemp"]         = temperatureRead();

    // Health scores
    doc["healthCompass"]  = (int)health.compass;
    doc["healthGPS"]      = (int)health.gps;
    doc["healthSonar"]    = (int)health.sonar;
    doc["healthBattery"]  = (int)health.battery;
    doc["healthOverall"]  = (int)health.overall();

    // Power mode
    const char* pmNames[] = {"FULL","ECO","ULTRA_ECO"};
    doc["powerMode"]     = pmNames[(int)powerMode];
    doc["learnedMaxMs"]  = learnedMaxSpeedMs;

    // Trip computer
    doc["tripMaxSpeed"]   = trip.maxSpeedMs;
    doc["tripAvgSpeed"]   = trip.avgSpeedMs;
    doc["tripObstacles"]  = trip.obstaclesDodged;
    doc["tripStuck"]      = trip.stuckCount;

    // Radar map
    JsonArray radar = doc.createNestedArray("radar");
    for (int i = 0; i < RADAR_SLOTS; i++) radar.add(radarMap[i]);

    if (missionActive || breadcrumbMode) {
        doc["targetLat"]      = targetLat;
        doc["targetLng"]      = targetLng;
        doc["distToWaypoint"] = calcDistance(curLat, curLng, targetLat, targetLng);
    }
    if (breadcrumbMode) {
        doc["breadcrumbIdx"]   = currentBreadcrumbIdx;
        doc["breadcrumbTotal"] = totalBreadcrumbs;
        doc["missionProgress"] = totalBreadcrumbs > 0
                                 ? (int)((currentBreadcrumbIdx*100.0)/totalBreadcrumbs) : 0;
    } else if (missionActive) {
        doc["waypointIdx"]     = currentMissionIdx;
        doc["waypointTotal"]   = totalMissionWaypoints;
        doc["missionProgress"] = totalMissionWaypoints > 0
                                 ? (int)((currentMissionIdx*100.0)/totalMissionWaypoints) : 0;
    }
    if ((missionActive || breadcrumbMode) && gpsLocked && lastGPSSpeedMs > 0.1f) {
        double d = calcDistance(curLat, curLng, targetLat, targetLng);
        if (d > 0.0) doc["missionETA"] = d / lastGPSSpeedMs;
    }

    char payload[3072];
    serializeJson(doc, payload, sizeof(payload));
    sendSocketIO("esp32-update", payload);
}

void sendMissionComplete() {
    if (fabsf(compassOffset) > 0.001f) { nvs.putFloat("compassOff", compassOffset); lastNVSWrite = millis(); }
    clearMissionNVS();
    StaticJsonDocument<192> doc;
    doc["status"]   = "COMPLETED";
    doc["distance"] = totalDistanceTraveled;
    doc["maxSpeed"] = trip.maxSpeedMs;
    doc["avgSpeed"] = trip.avgSpeedMs;
    doc["obstacles"]= trip.obstaclesDodged;
    char buf[192]; serializeJson(doc, buf, sizeof(buf));
    sendSocketIO("mission-update", buf);
    logEvent(EVT_INFO, "MISSION_COMPLETE");
}

void sendWaypointReached(int index) {
    StaticJsonDocument<128> doc;
    doc["index"]=index; doc["lat"]=curLat; doc["lng"]=curLng;
    char buf[128]; serializeJson(doc, buf, sizeof(buf));
    sendSocketIO("waypoint-reached", buf);
}

void sendBreadcrumbProgress() {
    StaticJsonDocument<64> doc;
    doc["current"]=currentBreadcrumbIdx; doc["total"]=totalBreadcrumbs;
    char buf[64]; serializeJson(doc, buf, sizeof(buf));
    sendSocketIO("breadcrumb-progress", buf);
}

// Coordinate validation helper
static bool isValidCoord(double lat, double lng) {
    return !(lat==0.0 && lng==0.0) && !isnan(lat) && !isnan(lng) &&
           !isinf(lat) && !isinf(lng) &&
           lat >= -90.0 && lat <= 90.0 && lng >= -180.0 && lng <= 180.0;
}

// Send command acknowledgment to dashboard
static void sendCmdAck(const char* event, bool ok, const char* reason = nullptr) {
    StaticJsonDocument<128> doc;
    doc["event"] = event; doc["ok"] = ok;
    if (reason) doc["reason"] = reason;
    char buf[128]; serializeJson(doc, buf, sizeof(buf));
    sendSocketIO("cmd-ack", buf);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📨  SOCKET.IO EVENT PARSER                                               ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void parseSocketIOEvent(const char* payload) {
    const char* arr = strchr(payload, '[');
    if (!arr) return;

    DynamicJsonDocument doc(6144);
    if (deserializeJson(doc, arr)) return;

    const char* event = doc[0];
    if (!event) return;

    // ━━━ MANUAL DRIVE ━━━
    if (strcmp(event, "command") == 0) {
        JsonObject data = doc[1];
        const char* type = data["type"];
        if (!type) return;
        CommandPacket p; p.type = 0;
        int spd = constrain((int)(data["speed"] | CRUISE_SPEED), 0, MAX_SPEED);
        if      (strcmp(type,"FORWARD")  == 0) { p.speedL =  spd;        p.speedR =  spd; }
        else if (strcmp(type,"BACKWARD") == 0) { p.speedL = -spd;        p.speedR = -spd; }
        else if (strcmp(type,"LEFT")     == 0) { p.speedL = -TURN_SPEED; p.speedR =  TURN_SPEED; }
        else if (strcmp(type,"RIGHT")    == 0) { p.speedL =  TURN_SPEED; p.speedR = -TURN_SPEED; }
        else if (strcmp(type,"STOP")     == 0 ||
                 strcmp(type,"CENTER")   == 0) { p.type=2; p.speedL=0; p.speedR=0; }
        else if (strcmp(type,"BUZZER")   == 0) { PLAY(MELODY_OBSTACLE); return; }
        else return;
        xQueueSend(commandQueue, &p, pdMS_TO_TICKS(50));
    }

    // ━━━ MULTI-WAYPOINT MISSION ━━━
    else if (strcmp(event, "start-mission") == 0) {
        if (!compassCalibrated) { sendCmdAck(event,false,"Compass uncalibrated — type CAL"); return; }
        JsonArray wps = doc[1]["waypoints"];
        totalMissionWaypoints = min((int)wps.size(), 20);
        for (int i=0; i<totalMissionWaypoints; i++) {
            missionQueue[i].lat = wps[i]["lat"];
            missionQueue[i].lng = wps[i]["lng"];
        }
        for (int i=0; i<totalMissionWaypoints; i++) {
            if (!isValidCoord(missionQueue[i].lat, missionQueue[i].lng)) {
                sendCmdAck(event,false,"Invalid waypoint coordinates");
                totalMissionWaypoints=0; return;
            }
        }
        currentMissionIdx=0; breadcrumbMode=false; isRTHActive=false;
        totalDistanceTraveled=0.0f; trip.reset(); resetNavigationState();
        if (totalMissionWaypoints > 0) {
            missionActive=true;
            targetLat=missionQueue[0].lat; targetLng=missionQueue[0].lng;
            changeState(gpsLocked ? STATE_NAVIGATING : STATE_GPS_WAIT);
            IPLAY(MELODY_MISSION_START);
            sendCmdAck(event, true);
            Serial.printf("[MISSION] 🚀 %d waypoints\n", totalMissionWaypoints);
            logEvent(EVT_INFO, "MISSION_START");
        }
    }

    // ━━━ SINGLE TARGET ━━━
    else if (strcmp(event,"mission-target")==0 || strcmp(event,"set-target")==0) {
        if (!compassCalibrated) { sendCmdAck(event,false,"Compass uncalibrated"); return; }
        double tL=doc[1]["lat"], tN=doc[1]["lng"];
        if (!isValidCoord(tL,tN)) { sendCmdAck(event,false,"Invalid coordinates"); return; }
        targetLat=tL; targetLng=tN;
        missionQueue[0]={targetLat,targetLng};
        totalMissionWaypoints=1; currentMissionIdx=0;
        missionActive=true; breadcrumbMode=false; isRTHActive=false;
        totalDistanceTraveled=0.0f; trip.reset(); resetNavigationState();
        changeState(gpsLocked ? STATE_NAVIGATING : STATE_GPS_WAIT);
        IPLAY(MELODY_MISSION_START);
        sendCmdAck(event, true);
    }

    // ━━━ BREADCRUMB ROUTE ━━━
    else if (strcmp(event, "receive-route") == 0) {
        if (!compassCalibrated) { sendCmdAck(event,false,"Compass uncalibrated"); return; }
        JsonArray crumbs = doc[1]["breadcrumbs"];
        totalBreadcrumbs = min((int)crumbs.size(), 50);
        for (int i=0; i<totalBreadcrumbs; i++) {
            breadcrumbQueue[i].lat=crumbs[i]["lat"];
            breadcrumbQueue[i].lng=crumbs[i]["lng"];
        }
        for (int i=0; i<totalBreadcrumbs; i++) {
            if (!isValidCoord(breadcrumbQueue[i].lat, breadcrumbQueue[i].lng)) {
                sendCmdAck(event,false,"Invalid breadcrumb coordinates");
                totalBreadcrumbs=0; return;
            }
        }
        currentBreadcrumbIdx=0; isRTHActive=false;
        totalDistanceTraveled=0.0f; trip.reset(); resetNavigationState();
        if (totalBreadcrumbs > 0) {
            breadcrumbMode=true; missionActive=true;
            targetLat=breadcrumbQueue[0].lat; targetLng=breadcrumbQueue[0].lng;
            changeState(gpsLocked ? STATE_NAVIGATING : STATE_GPS_WAIT);
            IPLAY(MELODY_MISSION_START);
        }
        StaticJsonDocument<64> ack; ack["loaded"]=totalBreadcrumbs;
        char ab[64]; serializeJson(ack,ab,sizeof(ab));
        sendSocketIO("breadcrumb-ack", ab);
        sendCmdAck(event, true);
    }

    // ━━━ EMERGENCY STOP ━━━
    else if (strcmp(event, "emergency-stop") == 0) {
        CommandPacket p={1,0,0};
        xQueueSendToFront(commandQueue, &p, pdMS_TO_TICKS(100));
        Serial.println("[SAFETY] 🚨 E-STOP");
    }

    // ━━━ ABORT MISSION ━━━
    else if (strcmp(event,"abort-mission")==0 || strcmp(event,"mission-abort")==0) {
        changeState(STATE_IDLE); haltMotors();
        missionActive=false; breadcrumbMode=false; isRTHActive=false;
        if (compassCalMode) { compassCalMode=false; }
        resetNavigationState(); clearMissionNVS();
        sendSocketIO("mission-update", "{\"status\":\"ABORTED\"}");
        sendCmdAck(event, true);
        logEvent(EVT_INFO, "MISSION_ABORT");
    }

    // ━━━ PAUSE / RESUME ━━━
    else if (strcmp(event, "pause-mission") == 0) {
        if (missionActive && (currentState==STATE_NAVIGATING ||
                              currentState==STATE_GPS_WAIT   ||
                              currentState==STATE_AVOIDING)) {
            changeState(STATE_PAUSED); haltMotors();
            sendSocketIO("mission-update","{\"status\":\"PAUSED\"}");
            sendCmdAck(event, true);
        }
    }
    else if (strcmp(event, "resume-mission") == 0) {
        if (missionActive && currentState==STATE_PAUSED) {
            changeState(gpsLocked ? STATE_NAVIGATING : STATE_GPS_WAIT);
            sendSocketIO("mission-update","{\"status\":\"RESUMED\"}");
            sendCmdAck(event, true);
            PLAY(MELODY_RESUME);
        }
    }

    // ━━━ RETURN TO HOME ━━━
    else if (strcmp(event, "return-to-home") == 0) {
        double rL=doc[1]["lat"], rN=doc[1]["lng"];
        if (!isValidCoord(rL,rN)) { sendCmdAck(event,false,"Invalid RTH coordinates"); return; }
        if (!compassCalibrated)
            sendSocketIO("warning","{\"msg\":\"Compass uncalibrated — RTH may be inaccurate\"}");
        targetLat=rL; targetLng=rN;
        missionQueue[0]={targetLat,targetLng};
        totalMissionWaypoints=1; currentMissionIdx=0;
        missionActive=true; breadcrumbMode=false; isRTHActive=true;
        totalDistanceTraveled=0.0f; trip.reset(); resetNavigationState();
        changeState(gpsLocked ? STATE_RTH : STATE_GPS_WAIT);
        IPLAY(MELODY_RTH);
        sendCmdAck(event, true);
    }

    // ━━━ SKIP WAYPOINT ━━━
    else if (strcmp(event, "skip-waypoint") == 0) {
        if (currentState==STATE_GPS_AVERAGE) {
            gpsAvgStartTime=0;
            changeState(isRTHActive ? STATE_RTH : STATE_NAVIGATING);
        }
        integralError=0.0f; prevHeadingError=0.0f; prevPIDTime=0;
        stuckCheckStart=0; stuckRecoveryAttempts=0; gpsAvgRetryCount=0;
        advanceToNextTarget();
        sendCmdAck(event, true);
    }

    // ━━━ EMERGENCY RESET ━━━
    else if (strcmp(event, "emergency-reset") == 0) {
        if (currentState==STATE_EMERGENCY) {
            changeState(STATE_IDLE); emergencyStartTime=0;
            Serial.println("[SAFETY] E-Stop cleared by dashboard");
            PLAY(MELODY_CONNECTED);
            sendCmdAck(event, true);
        }
    }
}

void onWebSocketEvent(WStype_t type, uint8_t* payload, size_t length) {
    switch (type) {
        case WStype_DISCONNECTED:
            serverConnected=false; socketIOHandshake=false;
            Serial.println("[WS] ❌ Disconnected");
            if (currentState==STATE_MANUAL) { haltMotors(); changeState(STATE_IDLE); }
            break;

        case WStype_CONNECTED:
            serverConnected=true; lastServerMsg=millis();
            Serial.println("[WS] ✅ Connected — Socket.IO handshake");
            webSocket.sendTXT("40");
            break;

        case WStype_TEXT: {
            lastServerMsg=millis(); serverConnected=true;
            const char* msg=(const char*)payload;
            if      (length>=2  && msg[0]=='0' && msg[1]=='{') { /* EIO — ignore */ }
            else if (length==2  && msg[0]=='4' && msg[1]=='0') {
                socketIOHandshake=true; PLAY(MELODY_CONNECTED);
                Serial.printf("[SIO] ✅ Connected → %s:%d\n", SERVER_IP, SERVER_PORT);
            }
            else if (length==1  && msg[0]=='2') { webSocket.sendTXT("3"); }   // ping→pong
            else if (length==2  && msg[0]=='4' && msg[1]=='1') {
                socketIOHandshake=false;
                Serial.println("[SIO] Namespace drop — re-handshaking");
                webSocket.sendTXT("40");
            }
            else if (length>=2  && msg[0]=='4' && msg[1]=='2') {
                parseSocketIOEvent(msg+2);
            }
            break;
        }
        default: break;
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔌  WEBSOCKET CONNECT                                                    ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void beginWebSocket() {
    webSocket.disconnect();
    if (SERVER_PORT == 443) {
        webSocket.beginSSL(SERVER_IP, SERVER_PORT, "/socket.io/?EIO=4&transport=websocket");
        Serial.printf("[WS] WSS → %s:443\n", SERVER_IP);
    } else {
        webSocket.begin(SERVER_IP, SERVER_PORT, "/socket.io/?EIO=4&transport=websocket");
        Serial.printf("[WS] WS → %s:%d\n", SERVER_IP, SERVER_PORT);
    }
    webSocket.onEvent(onWebSocketEvent);
    webSocket.setReconnectInterval(5000);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🚀  SETUP                                                                ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void setup() {
    Serial.begin(115200);
    Serial.println();
    Serial.println("╔══════════════════════════════════════════════════════════╗");
    Serial.println("║  🧠 TRAXIS FIRMWARE v54.0 — SAE LEVEL 4 UGV             ║");
    Serial.println("║  Kalman GPS | VFH Avoidance | Pure Pursuit Nav           ║");
    Serial.println("║  Mission Persist | Adaptive Systems | Auto Speed Learn   ║");
    Serial.println("╚══════════════════════════════════════════════════════════╝");
    Serial.printf("[BOOT] WiFi: %s  Server: %s:%d\n", WIFI_SSID, SERVER_IP, SERVER_PORT);

    // Init state timing (state 0=IDLE entered at boot)
    stateEnteredAt[STATE_IDLE] = millis();

    // ━━━ GPIO ━━━
    pinMode(PIN_IN1,OUTPUT); pinMode(PIN_IN2,OUTPUT);
    pinMode(PIN_IN3,OUTPUT); pinMode(PIN_IN4,OUTPUT);
    pinMode(PIN_TRIG,OUTPUT); pinMode(PIN_ECHO,INPUT);
    attachInterrupt(digitalPinToInterrupt(PIN_ECHO), sonarEchoISR, CHANGE);

    // ━━━ Init radar map ━━━
    for (int i=0; i<RADAR_SLOTS; i++) radarMap[i] = 999;

    // ━━━ SERVO FIRST — auto-claims PWM CH 0 before any ledcSetup() ━━━
    radarServo.setPeriodHertz(50);
    radarServo.attach(PIN_SERVO, 500, 2400);
    radarServo.write(RADAR_CENTER_DEG);
    servoAttached = true;
    delay(300);

    // ━━━ Motor PWM (CH 1 + CH 2 — after servo) ━━━
    ledcSetup(PWM_CH_ENA, 5000, 8); ledcAttachPin(PIN_ENA, PWM_CH_ENA);
    ledcSetup(PWM_CH_ENB, 5000, 8); ledcAttachPin(PIN_ENB, PWM_CH_ENB);
    haltMotors();

    // ━━━ Buzzer PWM (CH 3) ━━━
    ledcSetup(BUZZER_PWM_CH, BUZZER_PWM_FREQ, BUZZER_PWM_RES);
    ledcAttachPin(PIN_BUZZER, BUZZER_PWM_CH);
    ledcWriteTone(BUZZER_PWM_CH, 0);

    // ━━━ GPS UART ━━━
    Serial2.begin(9600, SERIAL_8N1, PIN_GPS_RX, PIN_GPS_TX);

    // ━━━ Compass — I2C bus-reset sequence then init ━━━
    pinMode(PIN_SDA,OUTPUT); pinMode(PIN_SCL,OUTPUT);
    for (int i=0; i<9; i++) {
        digitalWrite(PIN_SCL,HIGH); delayMicroseconds(5);
        digitalWrite(PIN_SCL,LOW);  delayMicroseconds(5);
    }
    Wire.begin(PIN_SDA, PIN_SCL);
    Wire.setTimeOut(10);
    compass.init();
    compass.setCalibration(CAL_X_MIN,CAL_X_MAX, CAL_Y_MIN,CAL_Y_MAX, CAL_Z_MIN,CAL_Z_MAX);

    // ━━━ NVS — restore compass calibration + offset ━━━
    nvs.begin("rover", false);
    compassOffset = constrain(nvs.getFloat("compassOff",0.0f), -COMPASS_OFFSET_MAX, COMPASS_OFFSET_MAX);
    if (nvs.getBool("calDone", false)) {
        int xn=nvs.getInt("calXMin",CAL_X_MIN), xx=nvs.getInt("calXMax",CAL_X_MAX);
        int yn=nvs.getInt("calYMin",CAL_Y_MIN), yx=nvs.getInt("calYMax",CAL_Y_MAX);
        int zn=nvs.getInt("calZMin",CAL_Z_MIN), zx=nvs.getInt("calZMax",CAL_Z_MAX);
        if ((xx-xn)>=CAL_MIN_AXIS_RANGE && (yx-yn)>=CAL_MIN_AXIS_RANGE) {
            CAL_X_MIN=xn; CAL_X_MAX=xx; CAL_Y_MIN=yn; CAL_Y_MAX=yx;
            CAL_Z_MIN=zn; CAL_Z_MAX=zx;
            compass.setCalibration(CAL_X_MIN,CAL_X_MAX, CAL_Y_MIN,CAL_Y_MAX, CAL_Z_MIN,CAL_Z_MAX);
            compassCalibrated=true;
            Serial.printf("[NVS] Cal: X[%d,%d] Y[%d,%d] offset=%.1f°\n",
                          CAL_X_MIN,CAL_X_MAX, CAL_Y_MIN,CAL_Y_MAX, compassOffset);
        } else {
            compassCalibrated=false; nvs.putBool("calDone",false);
            Serial.println("[NVS] Cal INVALID — please run CAL!");
        }
    }
    Serial.printf("[BOOT] Compass calibrated: %s\n", compassCalibrated ? "YES" : "NO — type CAL");

    // ━━━ Compass POST ━━━
    compass.read();
    float testAz = compass.getAzimuth();
    if (isnan(testAz) || (compass.getX()==0 && compass.getY()==0 && compass.getZ()==0)) {
        Serial.println("[BOOT] ❌ COMPASS FAIL — check I2C wiring (SDA:21 SCL:22 3.3V)!");
        IPLAY(MELODY_ESTOP);
        while (true) { esp_task_wdt_reset(); vTaskDelay(1000/portTICK_PERIOD_MS); }
    }
    Serial.printf("[BOOT] ✅ Compass: %.1f°\n", testAz);
    compassOKGlobal = true;
    health.compass  = 100.0f;

    // ━━━ Battery boot read ━━━
    cachedBatteryVoltage = readBatteryVoltage();
    float battPct = battPercentFromVoltage(cachedBatteryVoltage);
    Serial.printf("[BOOT] 🔋 Battery: %.2f V (%.0f%%)\n", cachedBatteryVoltage, battPct);
    health.battery = battPct;
    battVoltageHistory[0]=cachedBatteryVoltage; battTimeHistory[0]=millis(); battHistIdx=1;
    updatePowerMode(battPct);

    // ━━━ Mission persistence — attempt resume ━━━
    if (compassCalibrated && loadMissionFromNVS()) {
        Serial.printf("[BOOT] 🔁 Mission resume pending GPS lock (%d WPs remaining)\n",
                      totalMissionWaypoints - currentMissionIdx);
        // Will transition to navigating once GPS locks in LizardBrain
    }

    // ━━━ Boot melody ━━━
    PLAY(MELODY_BOOT);
    unsigned long mEnd = millis() + 1200;
    while (millis() < mEnd) { updateMelody(); delay(10); }

    // ━━━ OTA ━━━
    ArduinoOTA.setHostname("traxis-rover");
    ArduinoOTA.setPassword("admin123");
    ArduinoOTA.onStart([]() { Serial.println("[OTA] Updating..."); haltMotors(); IPLAY(MELODY_ESTOP); });
    ArduinoOTA.onEnd([]()   { Serial.println("[OTA] Done!"); IPLAY(MELODY_MISSION_COMPLETE); });
    ArduinoOTA.onError([](ota_error_t e){ Serial.printf("[OTA] Error[%u]\n",e); });
    ArduinoOTA.begin();

    // ━━━ WiFi ━━━
    Serial.printf("[WIFI] Connecting '%s'...\n", WIFI_SSID);
    WiFi.mode(WIFI_STA);
    WiFi.setAutoReconnect(true);
    WiFi.persistent(false);
    WiFi.begin(WIFI_SSID, WIFI_PASS);
    unsigned long ws = millis();
    while (WiFi.status()!=WL_CONNECTED && millis()-ws<15000) { delay(250); Serial.print("."); }
    Serial.println();
    if (WiFi.status()==WL_CONNECTED)
        Serial.printf("[WIFI] ✅ %s  RSSI: %d dBm\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());
    else
        Serial.println("[WIFI] ⚠️ Timeout — offline mode (auto-retry)");

    // ━━━ WebSocket ━━━
    beginWebSocket();

    // ━━━ FreeRTOS ━━━
    stateMutex   = xSemaphoreCreateMutex();
    commandQueue = xQueueCreate(20, sizeof(CommandPacket));
    xTaskCreatePinnedToCore(NetworkBrainTask, "NetBrain", 16000, NULL, 1, &TaskNetworkBrain, 0);
    xTaskCreatePinnedToCore(LizardBrainTask,  "LizBrain", 13000, NULL, 1, &TaskLizardBrain,  1);

    // ━━━ Watchdog ━━━
    esp_task_wdt_init(30, true);
    esp_task_wdt_add(NULL);

    Serial.println("[BOOT] 🛡️ Watchdog armed (30 s)");
    Serial.printf("[BOOT] Free heap: %d bytes\n", (int)ESP.getFreeHeap());
    Serial.println("[BOOT] ─────────────────────────────────────────────────────────");
    Serial.println("[BOOT] CAL=compass | STATUS=diagnostics | RESET=clear estop | STATETIME=timing");
    Serial.println("[BOOT] TRAXIS v54.0 ready 🚀");
    logEvent(EVT_INFO, "BOOT_v54.0");
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🌐  CORE 0 — NetworkBrain                                                ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void NetworkBrainTask(void* pvParameters) {
    esp_task_wdt_add(NULL);
    static bool wifiDown = false;

    for (;;) {
        esp_task_wdt_reset();

        if (WiFi.status() != WL_CONNECTED) {
            wifiDown = true;
            static unsigned long lastWLog = 0;
            if (millis()-lastWLog > 10000) { lastWLog=millis(); Serial.println("[WIFI] Reconnecting..."); }
        } else if (wifiDown) {
            wifiDown = false; socketIOHandshake = false;
            Serial.printf("[WIFI] ✅ Reconnected: %s\n", WiFi.localIP().toString().c_str());
            beginWebSocket();
        }

        if (xSemaphoreTake(stateMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
            webSocket.loop();
            sendTelemetry();
            ArduinoOTA.handle();
            checkSerialCommands();
            xSemaphoreGive(stateMutex);
        }
        vTaskDelay(20 / portTICK_PERIOD_MS);
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🦎  CORE 1 — LizardBrain (sensors, state machine, motors)               ║
// ╚══════════════════════════════════════════════════════════════════════════╝
static bool batteryWarned         = false;
static unsigned long lastManualCmd = 0;

void LizardBrainTask(void* pvParameters) {
    esp_task_wdt_add(NULL);

    for (;;) {
        esp_task_wdt_reset();

        // ── Process command queue ──────────────────────────────────────────
        CommandPacket p;
        if (xQueueReceive(commandQueue, &p, 0) == pdTRUE) {
            if (xSemaphoreTake(stateMutex, pdMS_TO_TICKS(200)) != pdTRUE) {
                xQueueSendToFront(commandQueue, &p, 0);
                vTaskDelay(5/portTICK_PERIOD_MS); continue;
            }
            switch (p.type) {
                case 0:   // Manual drive
                    if (missionActive && currentState != STATE_MANUAL) {
                        missionActive=false; breadcrumbMode=false; isRTHActive=false;
                        resetNavigationState(); clearMissionNVS();
                        sendSocketIO("mission-update",
                            "{\"status\":\"CANCELLED\",\"reason\":\"Manual override\"}");
                        IPLAY(MELODY_MANUAL_OVERRIDE);
                        logEvent(EVT_WARN,"MANUAL_OVERRIDE");
                    }
                    changeState(STATE_MANUAL);
                    lastManualCmd=millis();
                    setMotorTarget(p.speedL, p.speedR);
                    break;
                case 1:   // E-Stop
                    changeState(STATE_EMERGENCY);
                    emergencyStartTime=millis();
                    haltMotors();
                    missionActive=false; breadcrumbMode=false; isRTHActive=false;
                    if (compassCalMode) { compassCalMode=false; }
                    resetNavigationState(); clearMissionNVS();
                    IPLAY(MELODY_ESTOP);
                    logEvent(EVT_ERROR,"ESTOP");
                    break;
                case 2:   // Soft stop
                    if (currentState==STATE_MANUAL) { setMotorTarget(0,0); lastManualCmd=millis(); }
                    break;
                case 3:   // Cal spin (direct apply)
                    applyMotors(p.speedL, p.speedR);
                    break;
            }
            xSemaphoreGive(stateMutex);
        }

        // ── Main sensor + control loop ─────────────────────────────────────
        if (xSemaphoreTake(stateMutex, pdMS_TO_TICKS(200)) != pdTRUE) {
            vTaskDelay(5/portTICK_PERIOD_MS); continue;
        }

        updateGPSFilter();
        updateCompass();
        updateMelody();
        updateSpeedRamp();

        // ── GPS lock-loss ──────────────────────────────────────────────────
        if (gpsLocked && millis()-lastGPSUpdate > GPS_LOCK_LOST_MS) {
            gpsLocked=false; gpsSatellites=0; drActive=false;
            kalmanGPS.reset();
            if (currentState==STATE_NAVIGATING || currentState==STATE_RTH) {
                changeState(STATE_GPS_WAIT); haltMotors();
                stuckCheckStart=0; stuckRecoveryAttempts=0;
            }
            Serial.println("[GPS] 🔴 Lock LOST");
            PLAY(MELODY_GPS_LOST);
            logEvent(EVT_WARN,"GPS_LOCK_LOST");
        }

        // ── Sonar health ───────────────────────────────────────────────────
        {
            noInterrupts();
            int raw = sonarResultISR;
            interrupts();
            bool sonarOK = (raw < 999 && raw > 0);
            if (!sonarOK && millis()-sonarTriggerTime > 500) sonarOK = false;
            health.sonar = sonarOK ? min(health.sonar+5.0f,100.0f)
                                   : max(health.sonar-5.0f,  0.0f);
        }

        // ── Calibration mode — overrides state machine ────────────────────
        if (compassCalMode) {
            updateCompassCalibration();
            xSemaphoreGive(stateMutex);
            vTaskDelay(10/portTICK_PERIOD_MS); continue;
        }

        // ── Dynamic sonar sweep ───────────────────────────────────────────
        if (millis()-lastSonarRead > getSonarInterval()) {
            lastSonarRead = millis();

            noInterrupts();
            bool gotRd  = sonarNewReading;
            int  dist   = gotRd ? sonarResultISR : 999;
            sonarNewReading = false;
            interrupts();
            if (!gotRd && millis()-sonarTriggerTime > 50) dist = 999;

            radarMap[radarIdx] = dist;

            bool activeState = (currentState==STATE_NAVIGATING ||
                                currentState==STATE_RTH         ||
                                currentState==STATE_AVOIDING    ||
                                currentState==STATE_GPS_AVERAGE ||
                                currentState==STATE_PAUSED);

            if (activeState) {
                if (!servoAttached) { radarServo.attach(PIN_SERVO,500,2400); servoAttached=true; }
                if (sweepingUp) { radarIdx++; if (radarIdx>=RADAR_SLOTS-1){ radarIdx=RADAR_SLOTS-1; sweepingUp=false; } }
                else            { radarIdx--; if (radarIdx<=0)            { radarIdx=0;             sweepingUp=true;  } }
                radarServo.write(radarIdx * 10);
                if (radarIdx==7 || radarIdx==8) updateZoneDistances();
                recomputeFrontDistance();
                triggerSonarPing();
            } else {
                // Passive: centre then detach
                static unsigned long cenT = 0;
                if (servoAttached) { radarServo.write(RADAR_CENTER_DEG); radarIdx=7; cenT=millis(); servoAttached=false; }
                if (!servoAttached && cenT>0 && millis()-cenT>200) { radarServo.detach(); cenT=0; }
                frontDistance=999;
                triggerSonarPing();   // Keep front distance updated even when passive
            }
        }

        // ── Home base auto-set ────────────────────────────────────────────
        if (gpsLocked && !homeBaseSet) setHomeBase();

        // ── Dead reckoning (GPS gap filler → feeds Kalman) ────────────────
        {
            bool drOK = (abs(currentSpeedL)>=MIN_SPEED || abs(currentSpeedR)>=MIN_SPEED);
            if (gpsLocked && drOK &&
                millis()-lastGPSUpdate   > 1500 &&
                millis()-lastDeadReckoning > 500 &&
                (currentState==STATE_NAVIGATING || currentState==STATE_RTH ||
                 currentState==STATE_AVOIDING)) {
                unsigned long now=millis();
                float dt = (lastDeadReckoning>0)
                           ? constrain((float)(now-lastDeadReckoning)/1000.0f, 0.01f, 1.5f)
                           : 0.5f;
                lastDeadReckoning = now;
                float speedMs = (lastGPSSpeedMs > 0.1f)
                    ? lastGPSSpeedMs
                    : constrain((abs(currentSpeedL)+abs(currentSpeedR))/2.0f
                                / 255.0f * learnedMaxSpeedMs,
                                0.0f, DR_MAX_SPEED_CLAMP);
                if (speedMs > 0.05f) {
                    // Inject DR velocity into Kalman and let it predict forward
                    kalmanGPS.injectDRVelocity(speedMs, headingSmoothed);
                    kalmanGPS.predict(dt);
                    curLat = kalmanGPS.lat;
                    curLng = kalmanGPS.lng;
                    drActive = true;
                }
            }
        }

        // ── Battery monitoring (every 5 s) ────────────────────────────────
        if (millis()-lastBatteryCheck > 5000) {
            lastBatteryCheck = millis();
            float battV   = readBatteryVoltage();
            cachedBatteryVoltage = battV;
            float battPct = battPercentFromVoltage(battV);

            battVoltageHistory[battHistIdx] = battV;
            battTimeHistory[battHistIdx]    = millis();
            battHistIdx = (battHistIdx+1)%10;
            if (battHistIdx==0) battHistFull=true;

            if (battHistFull) {
                int old = battHistIdx;
                float vDrop  = battVoltageHistory[old]-battV;
                float tDelta = (millis()-battTimeHistory[old])/60000.0f;
                if (tDelta>0.0f && vDrop>0.05f) {
                    float raw = constrain((battV-BATT_EMPTY_VOLTAGE)/(vDrop/tDelta),0.0f,999.0f);
                    estimatedMinutesLeft = (estimatedMinutesLeft<0.0f)
                                          ? raw : estimatedMinutesLeft*0.7f+raw*0.3f;
                } else if (vDrop<=0.0f) {
                    estimatedMinutesLeft = 999.0f;
                }
            }

            updatePowerMode(battPct);
            updateHealthScores(battPct,
                gps.hdop.isValid()?gps.hdop.hdop():3.0f,
                gpsSatellites, compassOKGlobal, frontDistance<999);

            if (battPct<=BATT_CRITICAL_THRESHOLD &&
                currentState!=STATE_RTH && currentState!=STATE_IDLE) {
                triggerAutoRTH("CRITICAL_BATTERY");
            } else if (battPct<=BATT_LOW_THRESHOLD && !batteryWarned) {
                batteryWarned=true;
                Serial.printf("[BATT] ⚠️ LOW: %.1f%% (~%.0f min)\n", battPct, estimatedMinutesLeft);
                PLAY(MELODY_LOW_BATTERY);
                logEvent(EVT_WARN,"BATT_LOW");
            }
            if (battPct>(float)(BATT_LOW_THRESHOLD+5)) batteryWarned=false;
        }

        // ── Mission persistence save (every 10 s during active nav) ───────
        if (missionActive && !breadcrumbMode && !isRTHActive &&
            (currentState==STATE_NAVIGATING || currentState==STATE_RTH) &&
            millis()-lastMissionNVSSave > MISSION_NVS_SAVE_INTERVAL) {
            lastMissionNVSSave = millis();
            saveMissionToNVS();
        }

        // ── Geofence ──────────────────────────────────────────────────────
        if ((currentState==STATE_NAVIGATING || currentState==STATE_AVOIDING) &&
            !checkGeofence()) {
            IPLAY(MELODY_GEOFENCE);
            triggerAutoRTH("GEOFENCE_BREACH");
            logEvent(EVT_ERROR,"GEOFENCE_BREACH");
        }

        // ── Heartbeat / dead-man's switch ─────────────────────────────────
        if (serverConnected && millis()-lastServerMsg > HEARTBEAT_TIMEOUT) {
            serverConnected=false; socketIOHandshake=false;
            if (currentState==STATE_NAVIGATING || currentState==STATE_RTH ||
                currentState==STATE_AVOIDING    || currentState==STATE_GPS_AVERAGE) {
                Serial.println("[AUTONOMY] Heartbeat lost — continuing mission.");
                logEvent(EVT_WARN,"HEARTBEAT_LOST");
            } else if (currentState==STATE_MANUAL) {
                Serial.println("[SAFETY] Heartbeat lost (MANUAL) — stopping.");
                haltMotors(); changeState(STATE_IDLE);
                xSemaphoreGive(stateMutex); vTaskDelay(10/portTICK_PERIOD_MS); continue;
            } else if (gpsLocked && homeBaseSet) {
                Serial.println("[SAFETY] Heartbeat lost — dead-man RTH");
                triggerAutoRTH("WIFI_SEVERED");
                xSemaphoreGive(stateMutex); vTaskDelay(10/portTICK_PERIOD_MS); continue;
            } else {
                if (compassCalMode) compassCalMode=false;
                haltMotors(); missionActive=false; breadcrumbMode=false; isRTHActive=false;
                changeState(STATE_IDLE);
                xSemaphoreGive(stateMutex); vTaskDelay(10/portTICK_PERIOD_MS); continue;
            }
        }

        // ── GPS_WAIT ──────────────────────────────────────────────────────
        if (currentState==STATE_GPS_WAIT) {
            if (gpsWaitStart==0) gpsWaitStart=millis();
            if (gpsLocked) {
                gpsWaitStart=0;
                changeState(isRTHActive ? STATE_RTH : STATE_NAVIGATING);
                Serial.printf("[NAV] GPS acquired → %s\n", isRTHActive?"RTH":"NAVIGATING");
            } else if (millis()-gpsWaitStart > 60000) {
                gpsWaitStart=0; haltMotors();
                missionActive=false; breadcrumbMode=false; isRTHActive=false;
                clearMissionNVS(); changeState(STATE_IDLE);
                sendSocketIO("mission-update","{\"status\":\"FAILED\",\"reason\":\"GPS timeout 60s\"}");
                Serial.println("[NAV] GPS_WAIT timeout — mission cancelled");
                IPLAY(MELODY_ESTOP);
                logEvent(EVT_ERROR,"GPS_TIMEOUT");
            }
            xSemaphoreGive(stateMutex); vTaskDelay(10/portTICK_PERIOD_MS); continue;
        } else { gpsWaitStart=0; }

        // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        // MAIN STATE MACHINE
        // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        switch (currentState) {

            case STATE_IDLE:
            case STATE_CALIBRATING:
                break;

            case STATE_EMERGENCY:
                if (emergencyStartTime==0) emergencyStartTime=millis();
                if (millis()-emergencyStartTime > EMERGENCY_TIMEOUT) {
                    changeState(STATE_IDLE); emergencyStartTime=0;
                    Serial.println("[SAFETY] E-Stop timeout → IDLE");
                }
                break;

            case STATE_MANUAL:
                if (millis()-lastManualCmd > MANUAL_TIMEOUT) {
                    haltMotors(); changeState(STATE_IDLE);
                    Serial.println("[SAFETY] Manual timeout — stopped");
                }
                break;

            case STATE_NAVIGATING:
            case STATE_RTH: {
                // Enter obstacle avoidance when obstacle enters avoid-enter threshold
                if (frontDistance < OBS_AVOID_ENTER) {
                    preAvoidState = currentState;
                    changeState(STATE_AVOIDING);
                    avoidanceStartTime = millis();
                    for (int i=0; i<RADAR_SLOTS; i++) radarMap[i] = frontDistance;
                    Serial.printf("[NAV] Obstacle %d cm → AVOIDING\n", frontDistance);
                    break;
                }

                // Stuck detection
                float gpsSpd = (gps.speed.isValid() &&
                                gps.speed.age() < (unsigned long)GPS_STALE_TIMEOUT)
                               ? gps.speed.mps() : 0.0f;
                bool mRunning = (abs(targetSpeedL)>=MIN_SPEED || abs(targetSpeedR)>=MIN_SPEED);
                if (mRunning && gpsSpd < STUCK_SPEED_THRESH && gpsLocked) {
                    if (stuckCheckStart==0) stuckCheckStart=millis();
                    if (millis()-stuckCheckStart > STUCK_TIMEOUT) {
                        stuckRecoveryAttempts++;
                        trip.stuckCount++;
                        Serial.printf("[STUCK] Recovery %d/%d\n",
                                      stuckRecoveryAttempts, STUCK_MAX_RETRIES);
                        if (stuckRecoveryAttempts > STUCK_MAX_RETRIES) {
                            if (currentState==STATE_RTH) {
                                stuckRecoveryAttempts=0; IPLAY(MELODY_ESTOP);
                            } else {
                                haltMotors(); clearMissionNVS();
                                missionActive=false; breadcrumbMode=false; isRTHActive=false;
                                resetNavigationState(); changeState(STATE_IDLE);
                                StaticJsonDocument<128> sd;
                                sd["status"]="STUCK"; sd["distance"]=totalDistanceTraveled;
                                char sb[128]; serializeJson(sd,sb,sizeof(sb));
                                sendSocketIO("mission-update",sb);
                                IPLAY(MELODY_ESTOP);
                                logEvent(EVT_ERROR,"STUCK_ABORT");
                            }
                        } else {
                            // Reverse + alternate turn recovery
                            setMotorTarget(-CRUISE_SPEED,-CRUISE_SPEED);
                            currentSpeedL=-CRUISE_SPEED; currentSpeedR=-CRUISE_SPEED;
                            applyMotors(-CRUISE_SPEED,-CRUISE_SPEED); eliteDelay(600);
                            if (stuckRecoveryAttempts%2==0) {
                                setMotorTarget(TURN_SPEED,-TURN_SPEED);
                                applyMotors(TURN_SPEED,-TURN_SPEED);
                            } else {
                                setMotorTarget(-TURN_SPEED,TURN_SPEED);
                                applyMotors(-TURN_SPEED,TURN_SPEED);
                            }
                            eliteDelay(500); haltMotors();
                            prevHeadingError=0.0f; prevPIDTime=0;
                            PLAY(MELODY_STUCK);
                            logEvent(EVT_WARN,"STUCK_RECOVERY");
                        }
                        stuckCheckStart=0; break;
                    }
                } else {
                    stuckCheckStart=0; stuckRecoveryAttempts=0;
                }

                executeNavigation();
                break;
            }

            case STATE_AVOIDING:
                executeObstacleAvoidance();
                break;

            case STATE_GPS_AVERAGE:
                executeGPSAverage();
                break;

            case STATE_PAUSED:
                // Hold position — motors halted on entry
                break;

            default: break;
        }

        xSemaphoreGive(stateMutex);
        vTaskDelay(20 / portTICK_PERIOD_MS);
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ Arduino loop() — FreeRTOS owns execution; loop() self-deletes            ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void loop() {
    esp_task_wdt_delete(NULL);
    vTaskDelete(NULL);
}