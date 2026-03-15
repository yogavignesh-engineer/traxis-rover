/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * 🧠 TRAXIS FIRMWARE v50.0 — SAE LEVEL 4 AUTONOMOUS UGV
 *    (Terrain Responsive Autonomous Exploration & Intelligent System)
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 */
#include <WiFi.h>
#include <WiFiMulti.h>
#include <WebSocketsClient.h>
#include <ArduinoJson.h>
#include <TinyGPS++.h>
#include <Wire.h>
#include <QMC5883LCompass.h>
#include <ESP32Servo.h>
#include <esp_task_wdt.h>  // Hardware Watchdog Timer
#include <Preferences.h>   // v31.0: Non-volatile storage for compass calibration
#include <ArduinoOTA.h>    // v50.0: Over-The-Air firmware updates

WiFiMulti wifiMulti; // 🛡️ INITIALIZE THE MULTI-NETWORK ENGINE
Preferences nvs;          // v31.0: NVS for persistent compass offset

struct BuzzerNote; // Forward declaration for Arduino auto-generated prototypes

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ ⚙️  CONFIGURATION — CHANGE THESE TO MATCH YOUR SETUP                               ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

// v46.0 Minor #1: WiFi/server credentials extracted to credentials.h
// ⚠️ Add credentials.h to .gitignore! See credentials.h.example for template.
#include "credentials.h"

// 🧭 COMPASS CALIBRATION — Run 'CAL' via Serial to calibrate, then paste values here
// ⚠️ CRITICAL: These MUST be calibrated or the rover will zigzag like a drunk driver!
int CAL_X_MIN = -1500, CAL_X_MAX = 1500;
int CAL_Y_MIN = -1500, CAL_Y_MAX = 1500;
int CAL_Z_MIN = -1500, CAL_Z_MAX = 1500;
const float MAGNETIC_DECLINATION = -1.5;  // India avg ~-1.5° (check magnetic-declination.com)
bool compassCalibrated = false;  // v31.0: Blocks mission launch until compass is calibrated

// 🔋 BATTERY MONITORING — Connect battery via voltage divider to this ADC pin
//    Use a 100kΩ + 22kΩ divider for 12V battery → safe 2.27V ADC reading
//    ⚠️ DO NOT use 47kΩ — it pushes 4.02V to GPIO 36 and FRIES the ESP32!
#define PIN_BATTERY_ADC  36   // VP pin (ADC1_CH0, input only)
#define BATT_DIVIDER_RATIO 5.545  // (100k+22k)/22k = 5.545
#define BATT_FULL_VOLTAGE  12.6
#define BATT_EMPTY_VOLTAGE  9.6
#define BATT_LOW_THRESHOLD  20   // % — triggers warning
#define BATT_CRITICAL_THRESHOLD 10  // % — triggers auto-RTH

// 🛡️ GEOFENCE — Safety boundary (auto-RTH if rover exits this radius)
#define GEOFENCE_ENABLED     true
#define GEOFENCE_RADIUS      200.0  // meters from home base
double homeBaseLat = 0.0, homeBaseLng = 0.0;
bool homeBaseSet = false;

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 📍  HARDWARE PINOUT — EXACTLY MATCHING YOUR WIRING DIAGRAM                         ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

// L298N Motor Driver
#define PIN_ENA  25   // PWM Channel 0 — Left motors speed
#define PIN_IN1  26   // Left motors direction A
#define PIN_IN2  27   // Left motors direction B
#define PIN_ENB  33   // PWM Channel 1 — Right motors speed
#define PIN_IN3  14   // Right motors direction A
#define PIN_IN4  12   // Right motors direction B

// HC-SR04 Ultrasonic Sensor
#define PIN_TRIG 5
#define PIN_ECHO 18   // Use voltage divider 5V → 3.3V!

// SG90 Servo (Radar Scanner)
#define PIN_SERVO 13

// NEO-6M GPS (Serial2)
#define PIN_GPS_RX 16  // ESP32 RX2 ← GPS TX
#define PIN_GPS_TX 17  // ESP32 TX2 → GPS RX

// GY-271 Compass (I2C)
#define PIN_SDA 21
#define PIN_SCL 22

// Buzzer
#define PIN_BUZZER 4
#define BUZZER_PWM_CH    4    // v50.0: ledc channel 4 (0-1=motors, 2-3=lights)
#define BUZZER_PWM_FREQ  2000 // Default frequency (overridden per note)
#define BUZZER_PWM_RES   8    // 8-bit resolution

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// v48.1: NEW HARDWARE — Dual Servo Radar + Side Sonar + Lighting
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// LEFT servo (new) — sweeps 0° to 90°, covers rover's RIGHT side approach
// RIGHT servo (existing PIN_SERVO GPIO 13) — sweeps 90° to 180°, covers rover's LEFT side approach
#define PIN_SERVO_L  15   // New left-zone servo signal — 3.3V safe, no divider needed

// Side sonar pair (alternates with front sonar, 200ms per sensor cycle)
// Mounted fixed (no servo), reads the side the servo is sweeping away from
#define PIN_TRIG_SIDE 19  // Side sonar TRIG (output — no divider needed)
#define PIN_ECHO_SIDE 23  // Side sonar ECHO — USE 1kΩ+2kΩ voltage divider! (5V→3.3V)



// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ ⚡  TUNING CONSTANTS                                                                ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

// Speed
// v48.1 CHASSIS TUNE: 1.9×1.9ft (58cm) aluminium+MS platform, ~5kg loaded
// Higher MIN_SPEED (was 80) — heavier static friction needs more kick to break inertia
// CRAWL_SPEED unchanged — keeps sensor-approach gentle
#define MAX_SPEED       255
#define CRUISE_SPEED    180
#define TURN_SPEED      190           // Was 200 — slightly gentler on 5kg chassis (less wheel slip)
#define MAX_ROVER_SPEED_MS 0.9        // Was 1.5 — 5kg chassis is ~0.8-1.0 m/s realistic
                                      // ⚠️ CALIBRATE: drive 5m, time it, divide 5/seconds = actual m/s
#define CRAWL_SPEED     130           // Was 120 — 5kg needs slightly more PWM to crawl reliably
#define MIN_SPEED        95           // Was 80  — heavier chassis stalls below this

// Navigation
#define ARRIVAL_RADIUS_FINAL   4.5     // meters — Adjusted for NEO-6M tolerance
#define ARRIVAL_RADIUS_MID     5.0     // meters — Adjusted for NEO-6M tolerance
#define DECEL_RADIUS          10.0     // meters — start slowing down
#define CRAWL_RADIUS           7.0     // meters — crawl speed zone

// PID Steering
// v48.1 CHASSIS TUNE: 58cm wide base has higher angular inertia than small platforms
// KP reduced (was 2.5) — prevents overshoot/oscillation on wide, heavy chassis
// KD increased (was 0.8) — more damping needed to settle heavier rotation
#define PID_KP           2.0          // Was 2.5 — less aggressive on 58cm wide platform
#define PID_KI           0.04         // Was 0.05 — lower integral on heavier chassis
#define PID_KD           1.2          // Was 0.8  — more damping for 5kg inertia
#define PID_STEER_MAX  200.0          // Unchanged

// Obstacle Avoidance
// v48.1 CHASSIS TUNE: CRITICAL FIX for 58cm wide rover
// Chassis half-width = 29cm, half-diagonal (corner) = 41cm
// OLD OBS_CRITICAL = 30cm → rover CORNERS TOUCHING obstacle when sonar reads "safe"!
// All thresholds scaled up proportionally to chassis size
#define OBS_CRITICAL     45           // Was 30cm — half-diagonal 41cm + 4cm margin
#define OBS_DANGER       70           // Was 50cm — scaled for 58cm chassis
#define OBS_CAUTION     110           // Was 80cm — start slowing at 110cm
#define OBS_CLEAR       150           // Was 120cm — clear zone scaled
// Hysteresis thresholds — must maintain OBS_AVOID_EXIT > OBS_AVOID_ENTER gap
#define OBS_AVOID_ENTER  70           // Was 50cm — enter avoiding at 70cm
#define OBS_AVOID_EXIT   90           // Was 70cm — exit only when fully clear

// GPS Averaging (Stop-and-Average waypoint confirmation) — v48.0: extracted from magic numbers
#define GPS_AVG_SETTLE_MS     3000    // ms — settle time before collecting readings
#define GPS_AVG_READINGS      15      // readings to collect per averaging cycle
#define GPS_AVG_KEEP          9       // keep closest N to centroid (reject outliers)
#define GPS_AVG_MIN_READINGS  3       // minimum viable readings for partial average on timeout
#define GPS_AVG_TIMEOUT_MS    30000   // ms — timeout for entire averaging cycle
#define GPS_AVG_MAX_RETRIES   3       // force-accept waypoint after N consecutive retries
#define GPS_AVG_TOLERANCE     1.5     // meters — extra tolerance after precision averaging

// Compass Calibration
#define CAL_SPIN_DURATION     15000   // ms — how long to spin for calibration
#define CAL_MIN_AXIS_RANGE    100     // minimum X/Y axis range for valid calibration data

// GPS Lock Loss
#define GPS_LOCK_LOST_MS      10000   // ms — declare GPS completely lost after this



// Timing (milliseconds)
// 🛡️ ELITE CONFIG: Throttled to 4Hz to prevent WebSocket firehose network crash
#define TELEMETRY_INTERVAL   250      // 250ms (4 frames per second)
#define SONAR_INTERVAL       100      // 10 Hz sonar
#define COMPASS_INTERVAL      50      // 20 Hz compass
#define GPS_STALE_TIMEOUT   3000      // GPS data too old
#define HEARTBEAT_TIMEOUT  35000      // Server heartbeat (must exceed EIO ping ~25s)
#define MANUAL_TIMEOUT      2000      // ms — Stop if no WASD commands received


// GPS Filter
#define GPS_FILTER_SIZE       5       // Moving average window
#define GPS_MAX_JUMP         50.0     // meters — reject jumps larger than this

// v31.0: HDOP Quality Gate — reject poor GPS for active navigation
#define GPS_HDOP_MAX         3.0      // HDOP > 3.0 = poor accuracy, pause nav

// Calibration Mode
bool compassCalMode = false;
unsigned long calStartTime = 0;
int calXMin = 32767, calXMax = -32768;
int calYMin = 32767, calYMax = -32768;
int calZMin = 32767, calZMax = -32768;

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🔧  HARDWARE OBJECTS                                                                ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

WebSocketsClient webSocket;
TinyGPSPlus gps;
QMC5883LCompass compass;
Servo radarServo;    // RIGHT zone sweep — GPIO 13, covers 90°-180° (front-to-left)
Servo radarServoL;  // LEFT zone sweep  — GPIO 15, covers 0°-90°  (right-to-front)

// ━━━ v48.1: Dual-servo radar sweep state ━━━
int  rightRadarIdx   = 9;     // Right servo index 9-17 (90°-170°)
bool rightSweepingLeft = true; // Right servo sweeps toward 170° first
int  leftRadarIdx    = 9;     // Left servo index 0-9  (0°-90°)
bool leftSweepingRight = false; // Left servo sweeps toward 0° first
static bool rightServoAttached = true;
static bool leftServoAttached  = true;

// ━━━ v48.1: Shared array for radar scanner map ━━━
int radarMap[18] = {999,999,999,999,999,999,999,999,999,999,999,999,999,999,999,999,999,999};

// ━━━ v48.1: Zone distance cache (updated each sweep) ━━━
int leftZoneDist  = 999;  // Min reading from indices 10-17 (left side)
int rightZoneDist = 999;  // Min reading from indices 0-8   (right side)

// ━━━ v48.1: Side sonar ISR ━━━
volatile unsigned long sideEchoStart = 0;
volatile int  sideSonarResultISR = 999;
volatile bool sideSonarNewReading = false;
volatile bool sideRisingReceived  = false;
unsigned long sideSonarTriggerTime = 0;
int  sideDist       = 999;  // Latest processed side distance
bool sideAltToggle  = false; // Alternates front/side sonar pings

// ━━━ v48.1: Predictive avoidance — start steering BEFORE entering STATE_AVOIDING ━━━
float preemptSteerBias = 0.0f;  // Injected into PID output during caution zone

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🧠  FREERTOS DUAL-CORE ARCHITECTURE                                                 ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

TaskHandle_t TaskNetworkBrain;
TaskHandle_t TaskLizardBrain;
SemaphoreHandle_t stateMutex;
QueueHandle_t commandQueue;

// Struct for Network -> Lizard Brain communication
struct CommandPacket {
    uint8_t type; // 0=Manual, 1=Emergency Stop, 2=Soft Stop (WASD release), 3=CalibrationSpin (v44.0)
    int speedL;
    int speedR;
};

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🧠  STATE MACHINE                                                                   ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

enum RoverState {
    STATE_IDLE,         // Waiting for commands
    STATE_MANUAL,       // Manual drive from dashboard
    STATE_NAVIGATING,   // Autonomous GPS navigation
    STATE_AVOIDING,     // Obstacle avoidance maneuver
    STATE_GPS_WAIT,     // Waiting for GPS fix
    STATE_EMERGENCY,    // Emergency stopped
    STATE_RTH,          // Returning to home base
    STATE_CALIBRATING,  // Compass calibration mode
    STATE_GPS_AVERAGE,  // Stop-and-Average Mode
    STATE_PAUSED        // v50.0: Mission temporarily paused
};

RoverState currentState = STATE_IDLE;

// v46.0 Minor #2: Replace fragile stateNames[] array with switch function.
// Adding a state to the enum without updating the array silently corrupted
// all log output and dashboard status. A switch with default catches new states.
const char* getStateName(RoverState state) {
    switch (state) {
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

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 📊  TELEMETRY & SENSOR DATA                                                         ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

// GPS (filtered)
double curLat = 0.0, curLng = 0.0;
double gpsLatBuf[GPS_FILTER_SIZE] = {0};
double gpsLngBuf[GPS_FILTER_SIZE] = {0};
int gpsFilterIdx = 0;
bool gpsFilterFull = false;
bool gpsLocked = false;
int gpsSatellites = 0;
unsigned long lastGPSUpdate = 0;

// Compass (smoothed)
float curHeading = 0.0;
float headingSmoothed = 0.0;
bool headingInitialized = false;  // v32.0: Seed heading directly from first compass read
const float HEADING_ALPHA = 0.3;  // EMA smoothing factor

// PID state
float prevHeadingError = 0.0;
unsigned long prevPIDTime = 0;
float integralError = 0.0;  // v31.0: PID integral accumulator (anti-windup clamped)

// Sonar
int frontDistance = 999;

// Speed
int currentSpeedL = 0, currentSpeedR = 0;
int targetSpeedL = 0, targetSpeedR = 0;
// v50.0 Upgrade #14: Asymmetric speed ramping — braking faster than acceleration
const int RAMP_ACCEL = 6;   // Gentle acceleration (was RAMP_STEP=6)
const int RAMP_DECEL = 12;  // Aggressive braking — prevents collisions on 5kg chassis
unsigned long brakeReleaseTime = 0;  // v44.0: Non-blocking brake timer

// Cached battery voltage (updated every 5s, used by motor compensation)
float cachedBatteryVoltage = 12.0;

// Connection
bool serverConnected = false;
unsigned long lastServerMsg = 0;
bool socketIOHandshake = false;

// v44.0 Enhancement #1: Sensor Health diagnostics — live hardware status in telemetry
struct SensorHealth {
    bool compassOK;
    bool gpsOK;
    bool sonarOK;
    bool batteryOK;
    uint8_t compassErrors;  // Consecutive NaN/bad reads
    uint8_t gpsErrors;      // Consecutive stale/invalid reads
    uint8_t sonarErrors;    // Consecutive timeout/invalid reads
};
SensorHealth sensorHealth = {false, false, false, false, 0, 0, 0};

// Mission odometer
float totalDistanceTraveled = 0.0;

// RTH state tracking (preserved across GPS_WAIT and GPS_AVERAGE transitions)
bool isRTHActive = false;

// v31.0: Emergency state timeout (auto-recover after E-Stop melody completes)
unsigned long emergencyStartTime = 0;
#define EMERGENCY_TIMEOUT 10000  // 10s auto-transition to IDLE after E-Stop

// ═══ ENHANCEMENT 1: Stuck Detection ═══
unsigned long stuckCheckStart = 0;
int stuckRecoveryAttempts = 0;
// v44.0 BUG #2: Avoidance timeout — prevents infinite spin when boxed in
unsigned long avoidanceStartTime = 0;
#define AVOIDANCE_TIMEOUT   30000  // 30 seconds max in obstacle avoidance
#define STUCK_TIMEOUT       5000   // 5 seconds of zero GPS movement
#define STUCK_SPEED_THRESH  0.15   // m/s — below this = "not moving"
#define STUCK_MAX_RETRIES   3      // give up after 3 recovery attempts

// ═══ ENHANCEMENT 2: Adaptive Speed (already in computeSmartSpeed, made tighter) ═══
#define PRECISION_RADIUS    3.0    // meters — precision approach zone
#define PRECISION_SPEED     100    // PWM for precision approach

// ═══ ENHANCEMENT 3: Battery Time Prediction ═══
float battVoltageHistory[10];
unsigned long battTimeHistory[10];
int battHistIdx = 0;
bool battHistFull = false;
float estimatedMinutesLeft = -1.0;  // -1 = not enough data yet

// ═══ ENHANCEMENT 4: GPS Dead Reckoning ═══
bool drActive = false;
float lastGPSSpeedMs = 0.0;  // v31.0: Real GPS-measured speed for calibrated DR

// ═══ ENHANCEMENT 5: Obstacle Memory ═══
struct ObstacleMemory { double lat; double lng; unsigned long timestamp; };
ObstacleMemory obstacleMap[20];
int obstacleCount = 0;
int obstacleWriteIdx = 0;          // Circular buffer write pointer
#define OBS_MEMORY_RADIUS   3.0    // meters — avoid area around remembered obstacles
#define OBS_MEMORY_EXPIRY   60000  // ms — forget obstacles older than 60 seconds

// ═══ ENHANCEMENT 6: Smart Compass Auto-Cal ═══
float compassGPSBearing = 0.0;
float compassOffset = 0.0;       // Accumulated drift correction
unsigned long lastNVSWrite = 0;  // v32.0: Throttle NVS writes to protect flash
#define NVS_WRITE_INTERVAL  60000 // 60s minimum between NVS writes
#define COMPASS_OFFSET_MAX  30.0  // Max total auto-cal correction (degrees)
int straightDriveCount = 0;
#define AUTOCAL_STRAIGHT_THRESH 5  // need 5 consecutive straight readings
#define AUTOCAL_MAX_CORRECTION  5.0 // max degrees per auto-cal cycle

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🗺️  WAYPOINT & BREADCRUMB QUEUES                                                    ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

struct Waypoint { double lat; double lng; };

// Multi-waypoint mission queue
Waypoint missionQueue[20];
int totalMissionWaypoints = 0;
int currentMissionIdx = 0;
bool missionActive = false;

// Breadcrumb road-following queue
Waypoint breadcrumbQueue[50];
int totalBreadcrumbs = 0;
int currentBreadcrumbIdx = 0;
bool breadcrumbMode = false;

// Current navigation target (computed from queue)
double targetLat = 0.0, targetLng = 0.0;

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ ⏱️  TIMING GUARDS (millis-based, zero delay())                                      ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

unsigned long lastTelemetry = 0;
unsigned long lastSonarRead = 0;
unsigned long lastCompassRead = 0;
unsigned long lastSpeedRamp = 0;
unsigned long gpsWaitStart = 0;  // v41.0 BUG #1 FIX: Moved from static local → file scope so mission-start can reset it
unsigned long lastDeadReckoning = 0;  // v48.0 BUG #1: Moved here from line ~1576 — must be declared before resetNavigationState()/executeGPSAverage()

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🔔  BUZZER MELODIES (non-blocking)                                                   ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

struct BuzzerNote { int freqHz; int durationMs; };
// freqHz=0 means silence (pause between notes), durationMs=0 means end-of-melody marker

// ━━━ v50.0: FREQUENCY-BASED MELODIES — each event has a UNIQUE sound! ━━━
// Boot: Rising chord A5→C#6→E6 — cheerful ascending "powering up"
const BuzzerNote MELODY_BOOT[] = {{880,100},{0,50},{1100,100},{0,50},{1320,200},{0,0}};
// GPS Lock: Quick high chirps — "I can see satellites!"
const BuzzerNote MELODY_GPS_LOCK[] = {{1800,50},{0,50},{1800,50},{0,50},{2200,150},{0,0}};
// Mission Start: Military march — "deploying!"
const BuzzerNote MELODY_MISSION_START[] = {{660,80},{0,40},{660,80},{0,40},{660,80},{0,40},{880,200},{0,0}};
// Waypoint Reached: Two-tone success — "checkpoint!"
const BuzzerNote MELODY_WAYPOINT_REACHED[] = {{1000,100},{0,80},{1400,150},{0,0}};
// Mission Complete: Victory fanfare — triumphant ascending
const BuzzerNote MELODY_MISSION_COMPLETE[] = {{880,100},{0,60},{1100,100},{0,60},{1320,100},{0,60},{1760,300},{0,0}};
// Obstacle: Quick double-click — "I see something"
const BuzzerNote MELODY_OBSTACLE[] = {{1500,30},{0,30},{1500,30},{0,0}};
// E-Stop: Deep alarm — unmistakable DANGER
const BuzzerNote MELODY_ESTOP[] = {{400,500},{0,200},{400,500},{0,0}};
// WiFi Connected: Friendly ascending pair — "hello server!"
const BuzzerNote MELODY_CONNECTED[] = {{800,150},{0,100},{1200,200},{0,0}};
// v50.0 NEW: Low Battery — descending warning (urgent, not alarming)
const BuzzerNote MELODY_LOW_BATTERY[] = {{1200,150},{0,80},{900,150},{0,80},{600,250},{0,0}};
// v50.0 NEW: GPS Lost — stuttering beeps (confusion/searching)
const BuzzerNote MELODY_GPS_LOST[] = {{1000,60},{0,60},{1000,60},{0,60},{1000,60},{0,200},{800,100},{0,0}};
// v50.0 NEW: Stuck — grinding low tone (mechanical struggle)
const BuzzerNote MELODY_STUCK[] = {{300,200},{0,50},{350,200},{0,50},{300,200},{0,0}};
// v50.0 NEW: Geofence Breach — siren pattern (alternating pitch)
const BuzzerNote MELODY_GEOFENCE[] = {{1500,200},{600,200},{1500,200},{600,200},{0,0}};
// v50.0 NEW: Manual Override — warning chirp (attention!)
const BuzzerNote MELODY_MANUAL_OVERRIDE[] = {{2000,60},{0,40},{1500,60},{0,0}};

const BuzzerNote* currentMelody = nullptr;
int melodyIdx = 0;
int melodyLen = 0;
unsigned long melodyStepStart = 0;
bool melodyPlaying = false;

void playMelody(const BuzzerNote* melody, int len) {
    currentMelody = melody;
    melodyLen = len;
    melodyIdx = 0;
    melodyStepStart = millis();
    melodyPlaying = true;
    // v50.0: Use PWM tone instead of digital on/off
    if (melody[0].freqHz > 0) {
        ledcWriteTone(BUZZER_PWM_CH, melody[0].freqHz);
    } else {
        ledcWriteTone(BUZZER_PWM_CH, 0);  // Silence
    }
}

void updateMelody() {
    if (!melodyPlaying || currentMelody == nullptr) return;
    if (currentMelody[melodyIdx].durationMs == 0) {
        // End marker
        melodyPlaying = false;
        ledcWriteTone(BUZZER_PWM_CH, 0);
        return;
    }
    if (millis() - melodyStepStart >= (unsigned long)currentMelody[melodyIdx].durationMs) {
        melodyIdx++;
        if (melodyIdx >= melodyLen || currentMelody[melodyIdx].durationMs == 0) {
            melodyPlaying = false;
            ledcWriteTone(BUZZER_PWM_CH, 0);
            return;
        }
        melodyStepStart = millis();
        if (currentMelody[melodyIdx].freqHz > 0) {
            ledcWriteTone(BUZZER_PWM_CH, currentMelody[melodyIdx].freqHz);
        } else {
            ledcWriteTone(BUZZER_PWM_CH, 0);  // Silence between notes
        }
    }
}

#define PLAY(m) playMelody(m, sizeof(m)/sizeof(m[0]))

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🦿  MOTOR CONTROL — Smooth ramping + direction                                      ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

void setMotorTarget(int left, int right) {
    targetSpeedL = constrain(left, -MAX_SPEED, MAX_SPEED);
    targetSpeedR = constrain(right, -MAX_SPEED, MAX_SPEED);
}

void applyMotors(int left, int right) {
    // 🦇 HACK 2: Voltage-Compensated Odometry
    // Dynamic PWM multiplier: adjusted = base * (12.6V / current_voltage)
    // Uses cached voltage (updated every 5s) to avoid 400 ADC reads/sec at 50Hz ramp rate
    float voltageMultiplier = 1.0;
    if (cachedBatteryVoltage > 6.0) {
        voltageMultiplier = constrain(BATT_FULL_VOLTAGE / cachedBatteryVoltage, 1.0, 1.5);
    }
    
    // Apply multiplier to target speeds
    int scaledLeft = abs(left) * voltageMultiplier;
    int scaledRight = abs(right) * voltageMultiplier;

    // Left motor
    if (left >= 0) { 
        digitalWrite(PIN_IN1, HIGH); 
        digitalWrite(PIN_IN2, LOW); 
    } else { 
        digitalWrite(PIN_IN1, LOW); 
        digitalWrite(PIN_IN2, HIGH); 
    }
    ledcWrite(0, constrain(scaledLeft, 0, MAX_SPEED));

    // Right motor  
    if (right >= 0) { 
        digitalWrite(PIN_IN3, HIGH); 
        digitalWrite(PIN_IN4, LOW); 
    } else { 
        digitalWrite(PIN_IN3, LOW); 
        digitalWrite(PIN_IN4, HIGH); 
    }
    ledcWrite(1, constrain(scaledRight, 0, MAX_SPEED));
}

void haltMotors() {
    targetSpeedL = 0; targetSpeedR = 0;
    currentSpeedL = 0; currentSpeedR = 0;
    drActive = false;  // v41.0 BUG #2 FIX: DR display invalid when motors stop
    // v44.0 BUG #1 FIX: Non-blocking active brake — was vTaskDelay(50ms) which blocks
    // the calling core. haltMotors() is called from both NetworkBrain (Core 0) inside
    // stateMutex and LizardBrain (Core 1) — a 50ms mutex hold causes watchdog stress.
    // Apply active brake: ENA=HIGH + IN1=IN2=LOW = short-brake (stops wheels immediately)
    ledcWrite(0, 255); ledcWrite(1, 255);  // Full enable for brake torque
    digitalWrite(PIN_IN1, LOW); digitalWrite(PIN_IN2, LOW);   // Brake left
    digitalWrite(PIN_IN3, LOW); digitalWrite(PIN_IN4, LOW);   // Brake right
    // Schedule non-blocking brake release — updateSpeedRamp() will release to coast
    // after 50ms because targetSpeed=0, or LizardBrain loop (20ms tick) clears it naturally.
    // No vTaskDelay needed — the brake holds until next ramp cycle sets PWM to 0.
    brakeReleaseTime = millis() + 50;  // Flag for timed release
}

// ⏱️ ELITE DELAY (CORE-SAFE) — Keeps local subsystems alive during blocking waits
//   ⚠️ webSocket.loop() and sendTelemetry() are INTENTIONALLY EXCLUDED:
//   They run on Core 0 (NetworkBrainTask). Calling them from Core 1 causes heap corruption.
//   NetworkBrainTask keeps the dashboard alive independently at 50Hz.
void eliteDelay(unsigned long ms) {
    unsigned long start = millis();
    while (millis() - start < ms) {
        // v48.0 Enhancement #1: Check for pending E-Stop in command queue.
        // If NetworkBrain queued an E-Stop before this delay started, respond immediately.
        // Note: WebSocket E-Stop during this delay cannot be queued (mutex held),
        // but pre-queued or serial-based E-Stops are caught within 1ms.
        CommandPacket peek;
        if (xQueuePeek(commandQueue, &peek, 0) == pdTRUE && peek.type == 1) {
            haltMotors();
            Serial.println("[SAFETY] E-Stop detected during blocking maneuver \xe2\x80\x94 immediate halt");
            return;
        }
        int maxBytes = 128;
        while (Serial2.available() > 0 && maxBytes-- > 0) gps.encode(Serial2.read());
        updateCompass();      // Keep heading fresh during blocking maneuvers
        updateMelody();       // Prevents buzzer from screaming continuously
        updateSpeedRamp();    // Keeps motor acceleration smooth to prevent brownouts
        esp_task_wdt_reset(); // v32.0 BUG #10: Feed WDT during blocking recovery maneuvers
        vTaskDelay(10 / portTICK_PERIOD_MS); // Explicit 10ms yield to FreeRTOS scheduler (prevents WDT starvation)
    }
}

// Smooth acceleration ramp — called from loop()
void updateSpeedRamp() {
    if (millis() - lastSpeedRamp < 20) return;  // 50 Hz ramp rate
    lastSpeedRamp = millis();

    // v44.0 BUG #1 FIX: Non-blocking brake release — timed coast after active brake
    if (brakeReleaseTime > 0 && millis() >= brakeReleaseTime) {
        ledcWrite(0, 0); ledcWrite(1, 0);  // Release to zero-power coast
        brakeReleaseTime = 0;
    }

    // v50.0 Upgrade #14: Asymmetric ramping — brake faster than accelerating
    if (currentSpeedL < targetSpeedL) currentSpeedL = min(currentSpeedL + RAMP_ACCEL, targetSpeedL);
    else if (currentSpeedL > targetSpeedL) currentSpeedL = max(currentSpeedL - RAMP_DECEL, targetSpeedL);

    if (currentSpeedR < targetSpeedR) currentSpeedR = min(currentSpeedR + RAMP_ACCEL, targetSpeedR);
    else if (currentSpeedR > targetSpeedR) currentSpeedR = max(currentSpeedR - RAMP_DECEL, targetSpeedR);

    applyMotors(currentSpeedL, currentSpeedR);
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🦇  SONAR — v31.0 ISR-Based Non-Blocking (zero CPU blocking)                        ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

// v31.0 BUG #1 FIX: pulseIn() was blocking Core 1 for up to 25ms per call.
// New ISR-based approach: trigger ping, echo timing captured by hardware interrupt.
// LizardBrain reads the result asynchronously — true zero-blocking sonar.
volatile unsigned long sonarEchoStart = 0;
volatile int sonarResultISR = 999;
volatile bool sonarNewReading = false;
volatile bool sonarRisingReceived = false;  // v44.0 BUG #6: Phantom reading guard
unsigned long sonarTriggerTime = 0;

void IRAM_ATTR sonarEchoISR() {
    if (digitalRead(PIN_ECHO) == HIGH) {
        sonarEchoStart = micros();
        sonarRisingReceived = true;
    } else {
        // v44.0 BUG #6 FIX: Only process FALLING if we saw RISING for this ping.
        // Without this, an orphan FALLING edge (electrical glitch, missed interrupt)
        // uses sonarEchoStart from the PREVIOUS ping cycle, producing a ghost reading
        // at a random distance that passes the dur < 25000 guard.
        if (!sonarRisingReceived) return;  // Orphan falling edge — discard
        sonarRisingReceived = false;
        unsigned long dur = micros() - sonarEchoStart;
        if (dur > 0 && dur < 25000) {  // Valid echo (up to ~4m)
            // v36.0 BUG #1 FIX: Integer-only math (was float: dur*0.034/2)
            // ESP32 does NOT save FPU registers in ISRs — float here corrupts
            // Core 1's FPU state, causing random NaN in heading/PID/GPS
            int d = dur / 59;  // dur_us / 58.82 ≈ dur_us / 59 (<0.2% error)
            sonarResultISR = (d > 2 && d < 400) ? d : 999;
        } else {
            sonarResultISR = 999;  // Timeout or invalid
        }
        sonarNewReading = true;
    }
}

void triggerSonarPing() {
    // 12μs total — negligible vs 25ms pulseIn()
    digitalWrite(PIN_TRIG, LOW); delayMicroseconds(2);
    digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10);
    digitalWrite(PIN_TRIG, LOW);
    sonarTriggerTime = millis();
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// v48.1: SIDE SONAR ISR — same pattern as front sonar, zero blocking
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
void IRAM_ATTR sideEchoISR() {
    if (digitalRead(PIN_ECHO_SIDE) == HIGH) {
        sideEchoStart = micros();
        sideRisingReceived = true;
    } else {
        if (!sideRisingReceived) return;
        sideRisingReceived = false;
        unsigned long dur = micros() - sideEchoStart;
        if (dur > 0 && dur < 25000) {
            int d = dur / 59;
            sideSonarResultISR = (d > 2 && d < 400) ? d : 999;
        } else {
            sideSonarResultISR = 999;
        }
        sideSonarNewReading = true;
    }
}

void triggerSideSonarPing() {
    digitalWrite(PIN_TRIG_SIDE, LOW); delayMicroseconds(2);
    digitalWrite(PIN_TRIG_SIDE, HIGH); delayMicroseconds(10);
    digitalWrite(PIN_TRIG_SIDE, LOW);
    sideSonarTriggerTime = millis();
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// v48.1: ZONE DISTANCE UPDATE — recompute left/right min from radarMap each sweep
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
void updateZoneDistances() {
    int lMin = 999, rMin = 999;
    for (int i = 10; i <= 17; i++) if (radarMap[i] < lMin) lMin = radarMap[i];  // Left side
    for (int i = 0;  i <= 8;  i++) if (radarMap[i] < rMin) rMin = radarMap[i];  // Right side
    leftZoneDist  = lMin;
    rightZoneDist = rMin;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// v48.1: WAYPOINT-AWARE GAP STEERING
// Finds the widest open gap AND biases toward the bearing that leads to the waypoint.
// This means: if straight is blocked but waypoint is to the RIGHT and right is open →
// rover steers right WITHOUT stopping. NEVER picks a gap that goes away from waypoint
// unless all waypoint-side gaps are smaller than the opposite side.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
float getWidestGapSteering() {
    // ── Step 1: find all gaps ──
    struct Gap { int start; int size; } gaps[10];
    int gapCount = 0;
    int currentGapSize = 0;
    int currentGapStart = -1;

    for (int i = 0; i < 18; i++) {  // Full 0-170° sweep
        if (radarMap[i] > OBS_DANGER) {
            if (currentGapStart == -1) currentGapStart = i;
            currentGapSize++;
        } else {
            if (currentGapSize > 0 && gapCount < 10) {
                gaps[gapCount++] = {currentGapStart, currentGapSize};
            }
            currentGapSize = 0;
            currentGapStart = -1;
        }
    }
    if (currentGapSize > 0 && gapCount < 10) gaps[gapCount++] = {currentGapStart, currentGapSize};

    // ── Step 2: no gap at all → steer toward furthest distance cell ──
    if (gapCount == 0) {
        int bestIdx = 9;
        int bestDist = 0;
        for (int i = 0; i < 18; i++) {
            if (radarMap[i] > bestDist) { bestDist = radarMap[i]; bestIdx = i; }
        }
        int targetAngle = bestIdx * 10;
        float steer = map(targetAngle, 170, 10, -PID_STEER_MAX, PID_STEER_MAX);
        return constrain(steer, -PID_STEER_MAX, PID_STEER_MAX);
    }

    // ── Step 3: compute waypoint relative bearing (positive = right, negative = left) ──
    // bearingError: + means waypoint is to rover's right, - means to rover's left
    float bearingError = 0.0f;
    if (totalMissionWaypoints > 0 && currentMissionIdx < totalMissionWaypoints) {
        float targetBearing = calcBearing(curLat, curLng,
                                          missionQueue[currentMissionIdx].lat,
                                          missionQueue[currentMissionIdx].lng);
        bearingError = targetBearing - headingSmoothed;
        if (bearingError >  180) bearingError -= 360;
        if (bearingError < -180) bearingError += 360;
    }

    // ── Step 4: score each gap — size (×2) + waypoint alignment bonus ──
    // radarMap: index 0 (0°) = rover RIGHT, index 17 (170°) = rover LEFT
    // bearingError > 0 → waypoint is RIGHT → prefer low radar index (0° side)
    // bearingError < 0 → waypoint is LEFT  → prefer high radar index (170° side)
    int bestGapCenterIdx = 9;  // Default: straight ahead
    int bestScore = -9999;

    for (int g = 0; g < gapCount; g++) {
        int centerIdx = gaps[g].start + (gaps[g].size / 2);
        int gapAngle = centerIdx * 10;  // 0-170°

        // How well does this gap direction align with waypoint?
        // gapAngle 90° = straight, 0° = full right, 170° = full left
        // Convert to signed offset from straight: negative = right, positive = left
        float gapOffset = 90.0f - gapAngle;  // +ve = gap is right, -ve = gap is left
        float alignment = gapOffset * bearingError;  // positive = same direction as waypoint

        int score = (gaps[g].size * 200) + (int)(alignment * 3.33f); // 3.33 is approx 100/30
        if (score > bestScore) {
            bestScore = score;
            bestGapCenterIdx = centerIdx;
        }
    }

    int targetRadarAngle = bestGapCenterIdx * 10;
    float steer = map(targetRadarAngle, 170, 10, -PID_STEER_MAX, PID_STEER_MAX);
    return constrain(steer, -PID_STEER_MAX, PID_STEER_MAX);
}





double calcDistance(double lat1, double lon1, double lat2, double lon2) {
    return TinyGPSPlus::distanceBetween(lat1, lon1, lat2, lon2);
}

double calcBearing(double lat1, double lon1, double lat2, double lon2) {
    return TinyGPSPlus::courseTo(lat1, lon1, lat2, lon2);
}

// PID-based steering: returns motor differential (-255 to +255)
float computePIDSteering(float targetBearing) {
    float error = targetBearing - headingSmoothed;
    if (error > 180) error -= 360;
    if (error < -180) error += 360;

    unsigned long now = millis();
    bool firstCall = (prevPIDTime == 0);  // v32.0 BUG #13: Detect first call after reset
    float dt = firstCall ? 0.02 : (now - prevPIDTime) / 1000.0;
    if (dt <= 0 || dt > 2.0) dt = 0.02;  // v32.0: Clamp max dt (prevents stale-time spikes)
    prevPIDTime = now;

    // v32.0 BUG #13 FIX: Skip derivative on first call (prevHeadingError is stale/zero)
    float derivative = (!firstCall && dt > 0) ? (error - prevHeadingError) / dt : 0;
    prevHeadingError = error;

    // v31.0: Full PID with integral term + anti-windup clamp
    integralError = constrain(integralError + error * dt, -50.0, 50.0);
    // Reset integral on large errors to prevent windup during turns
    if (abs(error) > 45.0) integralError = 0;

    float steer = (PID_KP * error) + (PID_KI * integralError) + (PID_KD * derivative);
    return constrain(steer, -PID_STEER_MAX, PID_STEER_MAX);
}

// Compute speed based on distance to target and obstacle proximity
int computeSmartSpeed(double distToTarget) {
    int baseSpeed = CRUISE_SPEED;

    // ENHANCEMENT 2: Precision approach within 3m of waypoint
    if (distToTarget < PRECISION_RADIUS)   baseSpeed = PRECISION_SPEED;
    else if (distToTarget < CRAWL_RADIUS)  baseSpeed = CRAWL_SPEED;
    else if (distToTarget < DECEL_RADIUS)  baseSpeed = map((int)(distToTarget * 10), 
                                                           (int)(CRAWL_RADIUS*10), 
                                                           (int)(DECEL_RADIUS*10), 
                                                           CRAWL_SPEED, CRUISE_SPEED);

    // Obstacle proximity reduction
    if (frontDistance < OBS_CAUTION && frontDistance >= OBS_DANGER) {
        baseSpeed = min(baseSpeed, CRAWL_SPEED);
    }

    // ENHANCEMENT 5: Check obstacle memory — slow down near known obstacles (with expiry)
    // v46.0 BUG #5 FIX: Always scan all 20 slots, don't use obstacleCount as loop bound.
    // obstacleWriteIdx is a circular buffer that wraps independently — if obstacleCount
    // was reduced by expiry, recently-saved obstacles at higher indices were skipped.
    // Now we decouple the safety scan from the write pointer entirely.
    int activeObstacles = 0;
    for (int i = 0; i < 20; i++) {
        if (obstacleMap[i].timestamp == 0) continue;  // Empty slot
        if (millis() - obstacleMap[i].timestamp > OBS_MEMORY_EXPIRY) continue;  // Expired
        activeObstacles++;
        double obsDist = calcDistance(curLat, curLng, obstacleMap[i].lat, obstacleMap[i].lng);
        if (obsDist < OBS_MEMORY_RADIUS) {
            baseSpeed = min(baseSpeed, CRAWL_SPEED);
            // Don't break — keep counting activeObstacles
        }
    }
    obstacleCount = activeObstacles;  // Update telemetry count from actual scan

    return max(baseSpeed, MIN_SPEED);
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🛰️  GPS FILTER — Moving average + jump rejection                                    ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

// Last confirmed GPS position (for jump rejection, unaffected by dead reckoning)
double lastRealGPSLat = 0.0, lastRealGPSLng = 0.0;

void updateGPSFilter() {
    // v51.0 FIX: Protect Core 1 from infinite loop if RX line floats/noises.
    // Enforce max 256 bytes per cycle so FreeRTOS scheduler can breathe.
    int maxBytes = 256;
    while (Serial2.available() > 0 && maxBytes-- > 0) {
        gps.encode(Serial2.read());
    }

    if (!gps.location.isUpdated()) return;

    double rawLat = gps.location.lat();
    double rawLng = gps.location.lng();
    gpsSatellites = gps.satellites.value();

    // Reject zero, NaN, or Inf
    // v42.0 BUG #2 FIX: Also reject NaN/Inf — corrupted NMEA parse or memory corruption
    // could produce NaN that propagates into moving average, corrupting ALL positions permanently
    if ((rawLat == 0.0 && rawLng == 0.0) || isnan(rawLat) || isnan(rawLng) ||
        isinf(rawLat) || isinf(rawLng)) return;

    // Jump rejection — compare against last REAL GPS (not dead-reckoned position)
    if (gpsLocked) {
        double jump = calcDistance(lastRealGPSLat, lastRealGPSLng, rawLat, rawLng);
        if (jump > GPS_MAX_JUMP) {
            Serial.printf("[GPS] REJECTED jump: %.1fm (from real GPS)\n", jump);
            return;
        }
    }

    // Add to moving average buffer
    gpsLatBuf[gpsFilterIdx] = rawLat;
    gpsLngBuf[gpsFilterIdx] = rawLng;
    gpsFilterIdx = (gpsFilterIdx + 1) % GPS_FILTER_SIZE;
    if (gpsFilterIdx == 0) gpsFilterFull = true;

    // v44.0 BUG #11 FIX: Dynamic filter size — reduce lag during active navigation.
    // 5-sample avg at 1Hz GPS = 5s lag = 7.5m position error at cruise speed (1.5 m/s).
    // Use 3 samples during navigation (1.5s lag = 2.25m) and full 5 during stationary GPS_AVERAGE.
    int activeFilterSize = (currentState == STATE_GPS_AVERAGE) ? GPS_FILTER_SIZE : min(3, GPS_FILTER_SIZE);
    // v46.0 Minor #5 FIX: Use gpsFilterFull + gpsFilterIdx to compute available samples.
    // gpsFilterFull is only set true once the circular buffer wraps. Before that,
    // gpsFilterIdx IS the sample count. After wrap, all GPS_FILTER_SIZE are available.
    int available = gpsFilterFull ? GPS_FILTER_SIZE : gpsFilterIdx;
    int count = min(available, activeFilterSize);
    if (count == 0) return;

    // Average the most recent 'count' samples (not all GPS_FILTER_SIZE)
    double sumLat = 0, sumLng = 0;
    for (int i = 0; i < count; i++) {
        // Walk backward from most recent entry
        int idx = (gpsFilterIdx - 1 - i + GPS_FILTER_SIZE) % GPS_FILTER_SIZE;
        sumLat += gpsLatBuf[idx];
        sumLng += gpsLngBuf[idx];
    }
    
    double newLat = sumLat / count;
    double newLng = sumLng / count;

    // Odometer — only count when motors are actually running (prevents GPS noise inflation)
    if (gpsLocked) {
        // v30.4 FIX: >= not > (motors AT MIN_SPEED are still running)
        bool motorsActive = (abs(targetSpeedL) >= MIN_SPEED || abs(targetSpeedR) >= MIN_SPEED);
        double step = calcDistance(curLat, curLng, newLat, newLng);
        if (motorsActive && step > 0.3 && step < 10.0) totalDistanceTraveled += step;
    }

    curLat = newLat;
    curLng = newLng;
    // v31.0 ISSUE #10 FIX: Store RAW GPS for jump rejection, not averaged position
    // Averaged position slowly drifts, causing real fixes to be rejected as "jumps"
    lastRealGPSLat = rawLat;
    lastRealGPSLng = rawLng;
    lastGPSUpdate = millis();
    drActive = false;  // ENHANCEMENT 4: Reset dead reckoning on fresh GPS
    sensorHealth.gpsOK = true;   // v44.0: Mark GPS healthy
    sensorHealth.gpsErrors = 0;

    if (!gpsLocked) {
        gpsLocked = true;
        Serial.printf("[GPS] 🛰️ LOCK ACQUIRED! Sats: %d | Pos: %.6f, %.6f\n", gpsSatellites, curLat, curLng);
        PLAY(MELODY_GPS_LOCK);
    }

    // ENHANCEMENT 6: Compass auto-cal — compare GPS bearing vs compass on straight lines
    // Only during forward navigation (not during avoidance turns which give bad GPS course)
    // v41.0 BUG #3 FIX: Update DR speed from any valid GPS speed (lower threshold than auto-cal)
    // Previously, lastGPSSpeedMs only updated above 4 km/h — during slow approach,
    // DR used stale high speed from cruise phase, overpredicting displacement by 2-5x
    if (gpsLocked && gps.speed.isValid() && gps.speed.mps() > 0.2 &&
        (currentState == STATE_NAVIGATING || currentState == STATE_RTH || currentState == STATE_AVOIDING)) {
        lastGPSSpeedMs = gps.speed.mps();
    }
    // v35.0 BUG #5 FIX: Raised auto-cal threshold from 2.0 to 4.0 km/h
    // GPS course below ~4 km/h is noisy (+/-30°) — accumulates false compass offset
    if (gpsLocked && gps.speed.kmph() > 4.0 && gps.course.isValid() &&
        (currentState == STATE_NAVIGATING || currentState == STATE_RTH)) {
        compassGPSBearing = gps.course.deg();
        float bearingDiff = compassGPSBearing - headingSmoothed;
        if (bearingDiff > 180) bearingDiff -= 360;
        if (bearingDiff < -180) bearingDiff += 360;

        if (abs(bearingDiff) < 30) {  // Only auto-cal when roughly aligned
            straightDriveCount++;
            if (straightDriveCount >= AUTOCAL_STRAIGHT_THRESH) {
                float correction = constrain(bearingDiff * 0.1, -AUTOCAL_MAX_CORRECTION, AUTOCAL_MAX_CORRECTION);
                compassOffset = constrain(compassOffset + correction, -COMPASS_OFFSET_MAX, COMPASS_OFFSET_MAX);
                // v32.0 BUG #5 FIX: Throttle NVS writes (flash has ~100K write cycles per sector)
                if (millis() - lastNVSWrite > NVS_WRITE_INTERVAL) {
                    nvs.putFloat("compassOff", compassOffset);
                    lastNVSWrite = millis();
                    Serial.printf("[AUTOCAL] Drift corrected: %.1f (offset: %.1f) [NVS SAVED]\n", correction, compassOffset);
                } else {
                    Serial.printf("[AUTOCAL] Drift corrected: %.1f (offset: %.1f)\n", correction, compassOffset);
                }
                straightDriveCount = 0;
            }
        } else {
            straightDriveCount = 0;
        }
    }
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🧭  COMPASS — Calibrated + EMA smoothed heading                                     ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

void updateCompass() {
    if (millis() - lastCompassRead < COMPASS_INTERVAL) return;
    lastCompassRead = millis();

    compass.read();
    float raw = compass.getAzimuth();

    // v42.0 BUG #3 FIX: Guard against NaN/Inf from corrupted I2C read
    // Once NaN enters headingSmoothed, PID outputs NaN → erratic motor control until reboot
    if (isnan(raw) || isinf(raw)) {
        // v45.0 Minor #1 FIX: Saturating increment prevents uint8_t wrap at 255→0.
        // After 255 consecutive bad reads (4+ minutes at 60Hz), counter wraps to 0,
        // resetting sonarOK=true for one read cycle — a false-healthy glitch.
        if (sensorHealth.compassErrors < 255) sensorHealth.compassErrors++;
        if (sensorHealth.compassErrors > 10) sensorHealth.compassOK = false;
        return;
    }
    sensorHealth.compassErrors = 0;  // Reset on valid read
    sensorHealth.compassOK = true;

    // Apply magnetic declination + ENHANCEMENT 6 auto-cal offset
    raw += MAGNETIC_DECLINATION + compassOffset;
    if (raw >= 360) raw -= 360;
    if (raw < 0) raw += 360;

    // v32.0 BUG #4 FIX: Seed heading directly from first valid read (skip EMA convergence)
    // Without this, headingSmoothed=0 takes ~500ms to converge to real heading (e.g., 270°)
    if (!headingInitialized) {
        headingSmoothed = raw;
        headingInitialized = true;
        curHeading = headingSmoothed;
        return;
    }

    // Exponential moving average (handles 360→0 wraparound)
    float diff = raw - headingSmoothed;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    headingSmoothed += HEADING_ALPHA * diff;
    if (headingSmoothed >= 360) headingSmoothed -= 360;
    if (headingSmoothed < 0) headingSmoothed += 360;

    curHeading = headingSmoothed;
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🚀  AUTONOMOUS NAVIGATION ENGINE                                                    ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

float getArrivalRadius() {
    // v45.0 Minor #4: Scale arrival radius by GPS accuracy (HDOP).
    // Good GPS (HDOP<1.5) = tight radius; degraded GPS (HDOP>3) = wider radius.
    // Prevents endless circling in poor GPS conditions while maintaining precision
    // in good conditions. Only applies to intermediate waypoints.
    float hdopScale = 1.0;
    if (gps.hdop.isValid()) {
        float hdop = gps.hdop.hdop();
        if (hdop > 3.0) hdopScale = 1.5;       // Poor GPS — widen 50%
        else if (hdop > 2.0) hdopScale = 1.25;  // Moderate — widen 25%
    }
    // Use tighter radius for final destination, wider for intermediate
    if (breadcrumbMode) {
        // Breadcrumbs are close together (~10m), use tight intermediate radius
        float base = (currentBreadcrumbIdx >= totalBreadcrumbs - 1) ? ARRIVAL_RADIUS_FINAL : 3.5;
        return base * hdopScale;
    }
    if (missionActive) {
        float base = (currentMissionIdx >= totalMissionWaypoints - 1) ? ARRIVAL_RADIUS_FINAL : ARRIVAL_RADIUS_MID;
        return base * hdopScale;
    }
    return ARRIVAL_RADIUS_FINAL * hdopScale;
}

void advanceToNextTarget() {
    if (breadcrumbMode) {
        currentBreadcrumbIdx++;
        Serial.printf("[NAV] 🍞 Breadcrumb %d/%d reached!\n", currentBreadcrumbIdx, totalBreadcrumbs);
        
        // Report progress to server
        sendBreadcrumbProgress();
        PLAY(MELODY_WAYPOINT_REACHED);

        if (currentBreadcrumbIdx >= totalBreadcrumbs) {
            // Road route complete
            breadcrumbMode = false;
            missionActive = false;
            isRTHActive = false;
            currentState = STATE_IDLE;
            haltMotors();
            sendMissionComplete();
            PLAY(MELODY_MISSION_COMPLETE);
            Serial.println("[NAV] ✅ BREADCRUMB ROUTE COMPLETE!");
            return;
        }
        targetLat = breadcrumbQueue[currentBreadcrumbIdx].lat;
        targetLng = breadcrumbQueue[currentBreadcrumbIdx].lng;
        // v35.0 BUG #11: Log distance to next target for operator awareness
        if (gpsLocked) {
            double nextDist = calcDistance(curLat, curLng, targetLat, targetLng);
            Serial.printf("[NAV] 📏 Next breadcrumb distance: %.0fm\n", nextDist);
        }
        
    } else if (missionActive) {
        currentMissionIdx++;
        Serial.printf("[NAV] 🎯 Waypoint %d/%d reached!\n", currentMissionIdx, totalMissionWaypoints);
        
        sendWaypointReached(currentMissionIdx - 1);
        PLAY(MELODY_WAYPOINT_REACHED);

        if (currentMissionIdx >= totalMissionWaypoints) {
            // Mission complete
            missionActive = false;
            isRTHActive = false;
            currentState = STATE_IDLE;
            haltMotors();
            sendMissionComplete();
            PLAY(MELODY_MISSION_COMPLETE);
            Serial.println("[NAV] ✅ MISSION COMPLETE!");
            return;
        }
        targetLat = missionQueue[currentMissionIdx].lat;
        targetLng = missionQueue[currentMissionIdx].lng;
        // v35.0 BUG #11: Log distance to next target for operator awareness
        if (gpsLocked) {
            double nextDist = calcDistance(curLat, curLng, targetLat, targetLng);
            Serial.printf("[NAV] 📏 Next waypoint distance: %.0fm\n", nextDist);
        }
    }
}

void executeNavigation() {
    // Check GPS freshness
    if (millis() - lastGPSUpdate > GPS_STALE_TIMEOUT) {
        setMotorTarget(0, 0);
        drActive = false;  // v41.0 BUG #2 FIX: DR not running while GPS stale + motors ramping to 0
        // v39.0 Enhancement #8: Throttled log for GPS stale pause (was silent)
        static unsigned long lastStaleLog = 0;
        if (millis() - lastStaleLog > 3000) {
            lastStaleLog = millis();
            Serial.printf("[NAV] ⏳ GPS stale (%lus). Motors paused.\n", (millis() - lastGPSUpdate) / 1000);
        }
        return;
    }

    if (!gpsLocked) {
        setMotorTarget(0, 0);
        return;
    }

    // v31.0 ENHANCEMENT A: HDOP Quality Gate — pause navigation when GPS is unreliable
    float hdop = gps.hdop.isValid() ? gps.hdop.hdop() : 99.9;
    // v35.0 BUG #4 FIX: Also reject HDOP=0 (sentence present but value not yet computed by GPS)
    if (hdop <= 0 || hdop > GPS_HDOP_MAX) {
        setMotorTarget(0, 0);
        // v34.0 BUG #4 FIX: Throttle HDOP log to 2s (was flooding Serial at 50Hz)
        static unsigned long lastHDOPLog = 0;
        if (millis() - lastHDOPLog > 2000) {
            lastHDOPLog = millis();
            Serial.printf("[GPS] ⚠️ Poor accuracy (HDOP %.1f > %.1f). Pausing nav.\n", hdop, GPS_HDOP_MAX);
        }
        return;
    }

    double dist = calcDistance(curLat, curLng, targetLat, targetLng);
    double bearing = calcBearing(curLat, curLng, targetLat, targetLng);

    // Check arrival
    if (dist <= getArrivalRadius()) {
        // 🦇 HACK 3: GPS Drift Hack - Stop and Average instead of completing immediately
        haltMotors();
        currentState = STATE_GPS_AVERAGE;
        Serial.println("[NAV] 🛑 Waypoint reached. Initiating Stop-and-Average...");
        return;
    }

    // PID Steering
    float steer = computePIDSteering(bearing);
    int speed = computeSmartSpeed(dist);

    // ━━━ v48.1: PREEMPTIVE OBSTACLE STEERING ━━━
    // At OBS_CAUTION range (80cm), start gently curving AWAY from the obstacle
    // BEFORE entering STATE_AVOIDING. This means the rover has already begun turning
    // by the time frontDistance hits OBS_AVOID_ENTER. No sudden stop.
    if (frontDistance < OBS_CAUTION && frontDistance >= OBS_AVOID_ENTER) {
        // Urgency 0.0 (at 80cm) → 1.0 (at 50cm)
        float urgency = (float)(OBS_CAUTION - frontDistance) / (float)(OBS_CAUTION - OBS_AVOID_ENTER);
        urgency = constrain(urgency, 0.0f, 1.0f);

        // Decide preemptive turn direction:
        // 1. If one side is clearly more open → turn that way
        // 2. Tie-break: turn toward waypoint bearing
        float preemptDir = 0.0f;
        if (rightZoneDist > leftZoneDist + 20) {
            preemptDir = 1.0f;   // Right is more open → steer right (positive = right motor slower)
        } else if (leftZoneDist > rightZoneDist + 20) {
            preemptDir = -1.0f;  // Left is more open → steer left
        } else {
            // Similar openness — go toward waypoint
            float bErr = bearing - headingSmoothed;
            if (bErr > 180)  bErr -= 360;
            if (bErr < -180) bErr += 360;
            preemptDir = (bErr >= 0) ? 1.0f : -1.0f;
        }
        preemptSteerBias = preemptDir * urgency * (float)PID_STEER_MAX * 0.6f;
        steer += preemptSteerBias;
        steer = constrain(steer, -(float)PID_STEER_MAX, (float)PID_STEER_MAX);
    } else {
        preemptSteerBias = 0.0f;  // Clear when obstacle not in caution zone
    }

    int leftMotor  = speed + (int)steer;
    int rightMotor = speed - (int)steer;

    setMotorTarget(leftMotor, rightMotor);
}

// 🦇 HACK 3: GPS Drift Hack Variables
unsigned long gpsAvgStartTime = 0;
int gpsAvgCount = 0;
double gpsAvgLats[GPS_AVG_READINGS];
double gpsAvgLngs[GPS_AVG_READINGS];
int gpsAvgRetryCount = 0;  // v44.0 BUG #5: Track consecutive averaging retries at same waypoint

void executeGPSAverage() {
    // Initialize upon entering this state
    if (gpsAvgStartTime == 0) {
        gpsAvgStartTime = millis();
        gpsAvgCount = 0;
        haltMotors();
        // v33.0 BUG #9 FIX: Flush GPS moving-average buffer on GPS_AVERAGE entry
        // Old readings from when rover was moving bias the stationary average
        gpsFilterIdx = 0;
        gpsFilterFull = false;
    }

    // Wait 3 seconds to let physical momentum and GPS drift settle
    if (millis() - gpsAvgStartTime < GPS_AVG_SETTLE_MS) {
        haltMotors();
        return;
    }

    // Collect fresh readings
    if (gpsAvgCount < GPS_AVG_READINGS) {
        // v36.0 BUG #2 FIX: Timeout GPS averaging after 30s (prevents infinite hang if GPS drops)
        if (millis() - gpsAvgStartTime > GPS_AVG_TIMEOUT_MS) {
            Serial.println("[NAV] \u26A0\uFE0F GPS averaging timeout. Using best available.");
            if (gpsAvgCount >= GPS_AVG_MIN_READINGS) {
                // Use whatever readings we have (skip centroid sorting, just average)
                double sumLt = 0, sumLn = 0;
                for (int i = 0; i < gpsAvgCount; i++) { sumLt += gpsAvgLats[i]; sumLn += gpsAvgLngs[i]; }
                curLat = sumLt / gpsAvgCount;
                curLng = sumLn / gpsAvgCount;
                Serial.printf("[NAV] Partial average (%d readings): %.6f, %.6f\n", gpsAvgCount, curLat, curLng);
                advanceToNextTarget();
                if (missionActive || breadcrumbMode) currentState = isRTHActive ? STATE_RTH : STATE_NAVIGATING;
                else currentState = STATE_IDLE;
            } else {
                // Not enough readings — return to navigation with current position
                Serial.println("[NAV] Insufficient readings. Resuming navigation.");
                currentState = isRTHActive ? STATE_RTH : STATE_NAVIGATING;
            }
            // v40.0 BUG #5 FIX: Reset PID state after GPS averaging pause
            // Integral accumulated from pre-stop heading is stale for new bearing
            integralError = 0;
            prevPIDTime = 0;
            // v45.0 BUG #6 FIX: Reset gpsAvgRetryCount on averaging timeout.
            // Without this, retries from the timed-out attempt persist into the next
            // waypoint, eating into its 3-retry budget and potentially force-accepting
            // a waypoint the rover hasn't actually reached.
            gpsAvgRetryCount = 0;
            // v43.0 BUG #1 FIX: Reset stuck detection state after GPS averaging pause
            // stuckCheckStart may hold a pre-averaging timestamp — after 3-30s of averaging,
            // millis() - stuckCheckStart far exceeds STUCK_TIMEOUT (5s), causing an immediate
            // false stuck detection and unnecessary reverse+spin maneuver on the next waypoint
            stuckCheckStart = 0;
            stuckRecoveryAttempts = 0;
            lastDeadReckoning = 0;  // v43.0: Reset DR timer (prevents stale DR on new segment)
            gpsAvgStartTime = 0;
            // v43.0 BUG #4 FIX: Notify dashboard of averaging timeout
            if (gpsAvgCount < GPS_AVG_MIN_READINGS) {
                sendSocketIO("mission-update", "{\"status\":\"WARNING\",\"reason\":\"GPS averaging timeout - insufficient readings\"}");
            }
            return;
        }
        static unsigned long lastLocalUpdate = 0;
        // Reset tracker on new averaging cycle (first reading of new batch)
        if (gpsAvgCount == 0 && lastLocalUpdate != 0) lastLocalUpdate = 0;
        if (lastGPSUpdate != lastLocalUpdate) {
            lastLocalUpdate = lastGPSUpdate;
            // v44.0 BUG #4 FIX: Collect RAW GPS readings, not already-filtered curLat/curLng.
            // curLat is output of 5-sample moving average — averaging averaged values
            // reduces variance but also introduces 5-second position lag. Worse, the GPS
            // filter buffer is flushed on entry (gpsFilterIdx=0) but curLat still holds the
            // old averaged value until new readings fill the buffer — first 2-3 entries
            // in gpsAvgLats[] would be the PRE-FLUSH stale position.
            double rawLat = gps.location.lat();
            double rawLng = gps.location.lng();
            if (rawLat != 0.0 && !isnan(rawLat) && !isinf(rawLat)) {
                gpsAvgLats[gpsAvgCount] = rawLat;
                gpsAvgLngs[gpsAvgCount] = rawLng;
                gpsAvgCount++;
            }
        }
        return;
    }

    // v31.0 BUG #2 FIX: Sort by distance from centroid (keeps lat/lng pairs intact)
    // Previous method sorted lat and lng independently, creating ghost coordinates
    // that never actually existed — position error of several meters.
    
    // Step 1: Compute centroid of all readings
    double cLat = 0, cLng = 0;
    for (int i = 0; i < GPS_AVG_READINGS; i++) { cLat += gpsAvgLats[i]; cLng += gpsAvgLngs[i]; }
    cLat /= (double)GPS_AVG_READINGS; cLng /= (double)GPS_AVG_READINGS;
    
    // Step 2: Compute distance from centroid for each PAIR
    double dists[GPS_AVG_READINGS];
    int indices[GPS_AVG_READINGS];
    for (int i = 0; i < GPS_AVG_READINGS; i++) {
        double dlat = gpsAvgLats[i] - cLat;
        double dlng = gpsAvgLngs[i] - cLng;
        dists[i] = dlat * dlat + dlng * dlng;  // Squared distance (no sqrt needed for sorting)
        indices[i] = i;
    }
    
    // Step 3: Insertion sort indices by distance (v44.0: replaces bubble sort for consistency
    // with readBatteryVoltage trimmed-mean sort. O(n²) both ways for n=15, but insertion sort
    // is ~2x faster on nearly-sorted data and uses fewer swaps)
    for (int i = 1; i < GPS_AVG_READINGS; i++) {
        int key = indices[i];
        int j = i - 1;
        while (j >= 0 && dists[indices[j]] > dists[key]) {
            indices[j + 1] = indices[j];
            j--;
        }
        indices[j + 1] = key;
    }
    
    // Step 4: Average the closest pairs (reject extreme outliers)
    double sumLat = 0, sumLng = 0;
    for (int i = 0; i < GPS_AVG_KEEP; i++) {
        sumLat += gpsAvgLats[indices[i]];
        sumLng += gpsAvgLngs[indices[i]];
    }
    double avgLat = sumLat / (double)GPS_AVG_KEEP;
    double avgLng = sumLng / (double)GPS_AVG_KEEP;

    Serial.printf("[NAV] 📍 Averaged GPS: %.6f, %.6f\n", avgLat, avgLng);
    
    // Update current location securely
    curLat = avgLat;
    curLng = avgLng;

    // ✅ ELITE FIX: Flood the moving average buffer to prevent snapback
    for(int i=0; i<GPS_FILTER_SIZE; i++) {
        gpsLatBuf[i] = avgLat;
        gpsLngBuf[i] = avgLng;
    }
    gpsFilterIdx = 0;
    gpsFilterFull = true; // Buffer is instantly full of perfect data

    // Verify distance with high-precision averaged location
    double dist = calcDistance(curLat, curLng, targetLat, targetLng);
    if (dist <= getArrivalRadius() + GPS_AVG_TOLERANCE) {  // Extra tolerance after precision averaging
        advanceToNextTarget();
        if (missionActive || breadcrumbMode) currentState = isRTHActive ? STATE_RTH : STATE_NAVIGATING;
        else currentState = STATE_IDLE;
        gpsAvgRetryCount = 0;  // v44.0: Reset retry counter on successful arrival
    } else {
        // v44.0 BUG #5 FIX: GPS averaging oscillation guard — NEO-6M ±2-3m jitter can cause
        // averaged distance to exceed tolerance repeatedly, creating an infinite approach-average loop.
        // After N consecutive retries at the same waypoint, force-accept as arrived.
        gpsAvgRetryCount++;
        if (gpsAvgRetryCount >= GPS_AVG_MAX_RETRIES) {
            Serial.printf("[NAV] ⚠️ GPS avg retry limit (%d) — force-accepting waypoint at %.1fm\n", gpsAvgRetryCount, dist);
            gpsAvgRetryCount = 0;
            advanceToNextTarget();
            if (missionActive || breadcrumbMode) currentState = isRTHActive ? STATE_RTH : STATE_NAVIGATING;
            else currentState = STATE_IDLE;
        } else {
            Serial.printf("[NAV] ⚠️ Averaged dist %.1fm > tolerance, retry %d/3\n", dist, gpsAvgRetryCount);
            currentState = isRTHActive ? STATE_RTH : STATE_NAVIGATING;
        }
    }
    
    // v40.0 BUG #5 FIX: Reset PID state after GPS averaging pause
    integralError = 0;
    prevPIDTime = 0;
    // v43.0 BUG #1 FIX: Reset stuck detection + DR state after GPS averaging
    // Same rationale as timeout path — stale stuckCheckStart from pre-averaging
    // immediately triggers false stuck detection when returning to NAVIGATING
    stuckCheckStart = 0;
    stuckRecoveryAttempts = 0;
    lastDeadReckoning = 0;
    
    // Reset for next waypoint
    gpsAvgStartTime = 0;
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🛡️  v23.1 PROVEN OBSTACLE AVOIDANCE — Wide-Angle Escape Plan                        ║
// ║     TESTED ON REAL HARDWARE — Zero blind spots (30°-150° deep scan)                  ║
// ║     Uses eliteDelay() to keep WebSocket alive during maneuvers                       ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

// 🦇 HACK 1: Servo Radar Array Variables
// State to restore after obstacle avoidance
RoverState preAvoidState = STATE_NAVIGATING;

int currentRadarIdx = 0;
bool radarSweepingRight = true;

// getWidestGapSteering() is defined above (v48.1 waypoint-aware version)

void executeObstacleAvoidance() {
    // ── Avoidance timeout guard (v44.0) ──
    if (avoidanceStartTime > 0 && millis() - avoidanceStartTime > AVOIDANCE_TIMEOUT) {
        Serial.println("[NAV] ⚠️ Avoidance timeout (30s) — boxed in! Escalating.");
        haltMotors();
        currentState = preAvoidState;
        avoidanceStartTime = 0;
        stuckCheckStart = millis();
        sendSocketIO("mission-update", "{\"status\":\"AVOIDANCE_TIMEOUT\",\"reason\":\"Boxed in for 30s\"}");
        return;
    }

    if (!melodyPlaying) PLAY(MELODY_OBSTACLE);

    // ── v48.1: WAYPOINT-AWARE no-stop avoidance ──
    // 1. Get steering direction from gap analysis (already biased toward waypoint)
    float steer = getWidestGapSteering();

    // 2. NEVER stop in front of obstacle. Always maintain forward motion.
    //    Speed scales with how open the gap is: more open = more speed.
    //    frontDistance 50cm→10cm maps crawl to very slow.
    int baseSpeed = constrain(
        map(frontDistance, OBS_CRITICAL, OBS_AVOID_ENTER, CRAWL_SPEED / 2, CRAWL_SPEED),
        CRAWL_SPEED / 2, CRAWL_SPEED);

    // 3. Apply steering — hard turn proportional to steer value
    int leftMot  = baseSpeed + (int)steer;
    int rightMot = baseSpeed - (int)steer;

    // 4. ONLY spin in place if completely boxed (all sides blocked AND front critical)
    //    Even then, spin toward the waypoint side, not randomly.
    bool leftBlocked  = (leftZoneDist  < OBS_CRITICAL);
    bool rightBlocked = (rightZoneDist < OBS_CRITICAL);
    bool frontBlocked = (frontDistance < OBS_CRITICAL);

    if (frontBlocked && leftBlocked && rightBlocked) {
        // Truly boxed — spin toward waypoint
        if (steer >= 0) { leftMot = TURN_SPEED;  rightMot = -TURN_SPEED; }  // Spin right
        else             { leftMot = -TURN_SPEED; rightMot = TURN_SPEED;  }  // Spin left
    } else if (frontBlocked) {
        // Front only blocked — hard turn without stopping
        if (steer >= 0) { leftMot = CRAWL_SPEED;     rightMot = -CRAWL_SPEED / 2; }
        else             { leftMot = -CRAWL_SPEED / 2; rightMot = CRAWL_SPEED;    }
    }

    setMotorTarget(leftMot, rightMot);

    // ── Obstacle memory save ──
    if (gpsLocked && frontDistance < OBS_DANGER) {
        static unsigned long lastMemorySave = 0;
        if (millis() - lastMemorySave > 2000) {
            float obsDist = frontDistance / 100.0;
            float radarAngleDeg = currentRadarIdx * 10.0;
            float absoluteObsHeading = headingSmoothed + (radarAngleDeg - 90.0);
            if (absoluteObsHeading >= 360) absoluteObsHeading -= 360;
            if (absoluteObsHeading < 0)    absoluteObsHeading += 360;
            float obsHeadRad = absoluteObsHeading * PI / 180.0;
            double cosLatObs = cos(curLat * PI / 180.0);
            if (cosLatObs < 0.0001) cosLatObs = 0.0001;
            double obsLat = curLat + (obsDist / 111320.0) * cos(obsHeadRad);
            double obsLng = curLng + (obsDist / (111320.0 * cosLatObs)) * sin(obsHeadRad);
            if (!isnan(obsLat) && !isnan(obsLng)) {
                obstacleMap[obstacleWriteIdx] = {obsLat, obsLng, millis()};
                obstacleWriteIdx = (obstacleWriteIdx + 1) % 20;
                Serial.printf("[MEMORY] 🧠 Obstacle saved at %.6f, %.6f (slot %d)\n",
                              obsLat, obsLng, (obstacleWriteIdx - 1 + 20) % 20);
            }
            lastMemorySave = millis();
        }
    }

    // ── Exit avoidance hysteresis ──
    if (frontDistance > OBS_AVOID_EXIT) {
        currentState = preAvoidState;
        avoidanceStartTime   = 0;
        stuckCheckStart      = 0;
        stuckRecoveryAttempts = 0;
        prevPIDTime          = 0;
        integralError        = 0;
        preemptSteerBias     = 0.0f;  // v48.1: clear preemptive bias on clean exit
        Serial.println("[AVOID] GAP FOUND. RESUMING.");
    }
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🔋  BATTERY ADC — Real voltage monitoring via divider                                ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

float readBatteryVoltage() {
    // v43.0 BUG #2 FIX: Trimmed mean (reject min+max outliers from motor transient spikes)
    // ESP32 ADC ±50mV jitter + motor PWM switching creates occasional large spikes on
    // adjacent GPIO pins — simple average doesn't reject them, causing ±0.5V jumps that
    // trigger premature low-battery warnings or delay critical alerts
    int readings[10];
    for (int i = 0; i < 10; i++) {
        readings[i] = analogRead(PIN_BATTERY_ADC);
        delayMicroseconds(10);  // v47.0 Minor #2: Allow ADC pipeline to refill between reads
    }
    // Sort (insertion sort — 10 elements, negligible time)
    for (int i = 1; i < 10; i++) {
        int key = readings[i];
        int j = i - 1;
        while (j >= 0 && readings[j] > key) {
            readings[j + 1] = readings[j];
            j--;
        }
        readings[j + 1] = key;
    }
    // Average middle 6 (drop lowest 2 + highest 2)
    long total = 0;
    for (int i = 2; i < 8; i++) {
        total += readings[i];
    }
    float raw = total / 6.0;
    float voltage = (raw / 4095.0) * 3.3 * BATT_DIVIDER_RATIO;
    return voltage;
}

// Compute percent from already-known voltage (avoids extra ADC reads)
// v44.0 BUG #8 FIX: Li-ion 3S lookup table replaces linear interpolation.
// Li-ion discharge is highly non-linear — linear showed 50% at actual ~75%,
// and triggered critical alerts (10%) ~15 minutes too early.
float battPercentFromVoltage(float voltage) {
    // Li-ion 3S (11.1V nominal) discharge curve lookup table
    const float vTable[] = {12.6, 12.4, 12.2, 12.0, 11.8, 11.5, 11.2, 10.8, 10.4, 9.6};
    const float pTable[] = {100.0, 95.0, 88.0, 78.0, 65.0, 50.0, 35.0, 20.0, 10.0, 0.0};
    if (voltage >= vTable[0]) return 100.0;
    if (voltage <= vTable[9]) return 0.0;
    for (int i = 0; i < 9; i++) {
        if (voltage >= vTable[i + 1]) {
            float t = (voltage - vTable[i + 1]) / (vTable[i] - vTable[i + 1]);
            return pTable[i + 1] + t * (pTable[i] - pTable[i + 1]);
        }
    }
    return 0.0;
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ �  v47.0 ENHANCEMENT: DRY Navigation State Reset Helper                             ║
// ║     Consolidates 15+ lines of repeated state-reset boilerplate into one function.     ║
// ║     Called by: start-mission, mission-target, receive-route, return-to-home,           ║
// ║     abort-mission, manual override, E-Stop, triggerAutoRTH, stuck give-up.            ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

void resetNavigationState() {
    prevHeadingError = 0;
    prevPIDTime = 0;
    integralError = 0;
    stuckRecoveryAttempts = 0;
    stuckCheckStart = 0;
    straightDriveCount = 0;
    gpsAvgStartTime = 0;
    gpsWaitStart = 0;
    lastDeadReckoning = 0;
    lastGPSSpeedMs = 0;
    obstacleCount = 0;
    obstacleWriteIdx = 0;
    gpsAvgRetryCount = 0;
    avoidanceStartTime = 0;  // v48.0 Minor #1: Defensive clear
    drActive = false;  // v49.0 Minor #1: Clear stale DR flag for clean mission start
    // v48.0 BUG #3: Clear stale obstacle memory from previous mission.
    // Without this, old obstacles from a different location affect computeSmartSpeed()
    // for up to OBS_MEMORY_EXPIRY (60s) after a new mission starts.
    for (int i = 0; i < 20; i++) obstacleMap[i].timestamp = 0;
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ �🛡️  GEOFENCE — Safety boundary enforcement                                          ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

void setHomeBase() {
    // Only lock home base when we have high accuracy (6+ satellites + good HDOP)
    // First GPS fix is often 50m off with 4 sats — would trigger false geofence RTH
    if (gpsLocked && !homeBaseSet && gpsSatellites >= 6) {
        // v32.0 BUG #9: Also require good HDOP for accurate home base
        float hdop = gps.hdop.isValid() ? gps.hdop.hdop() : 99.9;
        if (hdop <= 0 || hdop > GPS_HDOP_MAX) return;  // v35.0 BUG #4: Also reject HDOP=0
        homeBaseLat = curLat;
        homeBaseLng = curLng;
        homeBaseSet = true;
        Serial.printf("[GEO] Home base anchored: %.6f, %.6f (Sats: %d HDOP: %.1f)\n", homeBaseLat, homeBaseLng, gpsSatellites, hdop);
        PLAY(MELODY_CONNECTED);
    }
}

bool checkGeofence() {
    if (!GEOFENCE_ENABLED || !homeBaseSet || !gpsLocked) return true;
    double dist = calcDistance(curLat, curLng, homeBaseLat, homeBaseLng);
    if (dist > GEOFENCE_RADIUS) {
        Serial.printf("[GEO] ⚠️ GEOFENCE BREACH! %.0fm from home (limit: %.0fm)\n", dist, GEOFENCE_RADIUS);
        return false;
    }
    return true;
}

void triggerAutoRTH(const char* reason) {
    // v35.0 BUG #2 FIX: Also check isRTHActive (rover may be in STATE_AVOIDING during RTH)
    // v44.0 BUG #1 FIX: Block during E-Stop + Calibration — auto-RTH must NEVER override emergency stop
    // or interrupt the 15s calibration spin. Critical battery + dead-man's switch were triggering RTH
    // during STATE_EMERGENCY, causing rover to start moving after E-Stop was activated.
    if (!homeBaseSet || currentState == STATE_RTH || isRTHActive ||
        currentState == STATE_EMERGENCY || currentState == STATE_CALIBRATING) return;
    Serial.printf("[RTH] 🏠 AUTO-RTH triggered: %s\n", reason);
    // v49.0 Enhancement #2: Log distance to home for operator context
    if (gpsLocked) {
        double homeDist = calcDistance(curLat, curLng, homeBaseLat, homeBaseLng);
        Serial.printf("[RTH] 📏 Distance to home: %.0fm\n", homeDist);
    }
    
    targetLat = homeBaseLat;
    targetLng = homeBaseLng;
    missionQueue[0] = {homeBaseLat, homeBaseLng};
    totalMissionWaypoints = 1;
    currentMissionIdx = 0;
    missionActive = true;
    breadcrumbMode = false;
    isRTHActive = true;
    currentState = STATE_RTH;

    // v30.4 FIX: Reset navigation state for clean RTH
    // v47.0: Now uses resetNavigationState() helper (also adds missing obstacle/retry resets)
    resetNavigationState();

    PLAY(MELODY_ESTOP);

    // Notify server
    StaticJsonDocument<128> doc;
    doc["reason"] = reason;
    doc["homeLat"] = homeBaseLat;
    doc["homeLng"] = homeBaseLng;
    char payload[128];
    serializeJson(doc, payload, sizeof(payload));
    sendSocketIO("auto-rth", payload);
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🧭  COMPASS LIVE CALIBRATION — Type 'CAL' in Serial Monitor                         ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

void startCompassCalibration() {
    // v39.0 BUG #7 FIX: Block calibration during active mission or emergency
    if (missionActive || currentState == STATE_EMERGENCY || currentState == STATE_AVOIDING) {
        Serial.println("[CAL] ❌ Cannot calibrate during active mission or emergency!");
        return;
    }
    // v44.0 BUG #4 FIX: Reject if already calibrating — re-entry mid-calibration restarts
    // with partially reset state, producing garbage calibration data from incomplete spin
    if (compassCalMode) {
        Serial.println("[CAL] ⚠️ Already calibrating! Wait for current cycle to finish.");
        return;
    }
    compassCalMode = true;
    calStartTime = millis();
    calXMin = 32767; calXMax = -32768;
    calYMin = 32767; calYMax = -32768;
    calZMin = 32767; calZMax = -32768;
    currentState = STATE_CALIBRATING;
    // v44.0 BUG #3 FIX: Don't call applyMotors() from Core 0 (NetworkBrain) — ledcWrite()
    // is not thread-safe. Post a calibration spin command to commandQueue, which LizardBrain
    // (Core 1) processes safely with exclusive hardware access.
    // v45.0 BUG #2 FIX: Removed direct currentSpeedL/R writes — Core 0 was racing
    // with updateSpeedRamp() on Core 1, causing torn reads. Let LizardBrain own all
    // motor state exclusively via the command queue.
    // v47.0 BUG #4 FIX: Removed setMotorTarget() call — it writes targetSpeedL/R from
    // Core 0, contradicting the v45.0 fix goal. LizardBrain exclusively owns motor state
    // via the type=3 CalibrationSpin queue packet (which calls applyMotors directly).
    CommandPacket calPacket = {3, -120, 120};  // type=3: CalibrationSpin
    xQueueSend(commandQueue, &calPacket, pdMS_TO_TICKS(50));
    Serial.println("\n╔═════════════════════════════════════════╗");
    Serial.println("║  🧭 AUTONOMOUS CALIBRATION MODE         ║");
    Serial.println("║  Rover is spinning itself to calibrate  ║");
    Serial.println("║  the X and Y axes. Takes 15 seconds.    ║");
    Serial.println("╚═════════════════════════════════════════╝\n");
}

void updateCompassCalibration() {
    if (!compassCalMode) return;
    
    compass.read();
    int x = compass.getX();
    int y = compass.getY();
    int z = compass.getZ();
    
    if (x < calXMin) calXMin = x; if (x > calXMax) calXMax = x;
    if (y < calYMin) calYMin = y; if (y > calYMax) calYMax = y;
    if (z < calZMin) calZMin = z; if (z > calZMax) calZMax = z;
    
    // Print progress every second
    static unsigned long lastPrint = 0;
    if (millis() - lastPrint > 1000) {
        lastPrint = millis();
        int elapsed = (millis() - calStartTime) / 1000;
        Serial.printf("[CAL] %ds | X:[%d,%d] Y:[%d,%d] Z:[%d,%d]\n",
            elapsed, calXMin, calXMax, calYMin, calYMax, calZMin, calZMax);
    }
    
    // Auto-finish after calibration spin
    if (millis() - calStartTime > CAL_SPIN_DURATION) {
        compassCalMode = false;
        currentState = STATE_IDLE;
        
        haltMotors(); // Stop spinning
        
        // Apply calibration immediately
        // v36.0 BUG #3 FIX: Validate calibration ranges before applying
        // If magnetometer returned garbage (loose wire, broken chip), min==max
        // causes division-by-zero in compass lib — AND gets persisted to NVS permanently
        int xRange = calXMax - calXMin;
        int yRange = calYMax - calYMin;
        if (xRange < CAL_MIN_AXIS_RANGE || yRange < CAL_MIN_AXIS_RANGE) {
            Serial.println("\n\u274C CALIBRATION FAILED! Range too small (bad sensor data).");
            Serial.printf("[CAL] X range: %d  Y range: %d  (need >= %d)\n", xRange, yRange, CAL_MIN_AXIS_RANGE);
            Serial.println("[CAL] Check magnetometer wiring and try again.");
            PLAY(MELODY_ESTOP);
            return;  // Don't save garbage to NVS
        }
        CAL_X_MIN = calXMin; CAL_X_MAX = calXMax;
        CAL_Y_MIN = calYMin; CAL_Y_MAX = calYMax;
        CAL_Z_MIN = calZMin; CAL_Z_MAX = calZMax;
        compass.setCalibration(CAL_X_MIN, CAL_X_MAX, CAL_Y_MIN, CAL_Y_MAX, CAL_Z_MIN, CAL_Z_MAX);
        headingInitialized = false;  // v38.0 BUG #6 FIX: Force heading re-seed from new calibration values
        
        // v31.0 BUG #3 FIX: Set calibration flag (allows mission launch)
        compassCalibrated = true;
        nvs.putBool("calDone", true);
        // v31.0 BUG #9: Save calibration values to NVS
        nvs.putInt("calXMin", calXMin); nvs.putInt("calXMax", calXMax);
        nvs.putInt("calYMin", calYMin); nvs.putInt("calYMax", calYMax);
        nvs.putInt("calZMin", calZMin); nvs.putInt("calZMax", calZMax);
        
        Serial.println("\n✅ CALIBRATION COMPLETE! Paste these into your code:");
        Serial.println("╔═════════════════════════════════════════════════════════════╗");
        Serial.printf("║ int CAL_X_MIN = %d, CAL_X_MAX = %d;\n", calXMin, calXMax);
        Serial.printf("║ int CAL_Y_MIN = %d, CAL_Y_MAX = %d;\n", calYMin, calYMax);
        Serial.printf("║ int CAL_Z_MIN = %d, CAL_Z_MAX = %d;\n", calZMin, calZMax);
        Serial.println("╚═════════════════════════════════════════════════════════════╝");
        PLAY(MELODY_MISSION_COMPLETE);
    }
}

void checkSerialCommands() {
    // v31.0 BUG #4 FIX: Return immediately if no serial data (zero blocking)
    if (!Serial.available()) return;
    // v33.0 BUG #8 FIX: Use fixed char buffer instead of heap-allocating String
    // Consistent with v32.0 heap-safety fix for WebSocket parsing
    char cmdBuf[32];
    int idx = 0;
    unsigned long readStart = millis();
    while (Serial.available() && idx < 31 && millis() - readStart < 10) {
        char c = Serial.read();
        if (c == '\n' || c == '\r') break;
        if (c >= 'a' && c <= 'z') c -= 32;  // toUpperCase inline
        cmdBuf[idx++] = c;
    }
    cmdBuf[idx] = '\0';
    // Trim trailing spaces
    while (idx > 0 && cmdBuf[idx - 1] == ' ') cmdBuf[--idx] = '\0';
    if (idx == 0) return;

    if (strcmp(cmdBuf, "CAL") == 0) startCompassCalibration();
    else if (strcmp(cmdBuf, "STATUS") == 0) {
        // Use cached battery voltage to avoid ADC reads inside mutex
        float battPct = battPercentFromVoltage(cachedBatteryVoltage);
        Serial.printf("[STATUS] State:%s GPS:%s Sats:%d Batt:%.1f%% Heading:%.0f°\n",
            getStateName(currentState), gpsLocked ? "YES" : "NO", gpsSatellites, battPct, headingSmoothed);
        // v31.0 ISSUE #12: Stack watermark for development diagnostics
        Serial.printf("[STATUS] Stack free: Net=%d Liz=%d\n",
            uxTaskGetStackHighWaterMark(TaskNetworkBrain),
            uxTaskGetStackHighWaterMark(TaskLizardBrain));
    }
    else if (strcmp(cmdBuf, "RESET") == 0) {
        // v31.0 BUG #8 FIX: Manual exit from STATE_EMERGENCY
        if (currentState == STATE_EMERGENCY) {
            currentState = STATE_IDLE;
            emergencyStartTime = 0;  // v33.0 BUG #11 FIX: Clear stale timer
            Serial.println("[SAFETY] E-Stop cleared. State -> IDLE");
        }
    }
}

// v48.0 BUG #1: lastDeadReckoning moved to timing guards section (declared before first use)

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🌐  SOCKET.IO v4 PROTOCOL LAYER                                                     ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

void sendSocketIO(const char* event, const char* jsonPayload) {
    // v33.0 BUG #12 FIX: Don't attempt WS send when disconnected (saves CPU)
    if (!serverConnected || !socketIOHandshake) return;
    
    // 🛡️ ELITE FIX: Match buffer size to DynamicJsonDocument capacity
    // 1536 was truncating the 2048-byte telemetry payload containing complex Radar arrays.
    // Truncated trailing ']' causes dashboard JSON parsing to crash.
    char buf[2048];
    snprintf(buf, sizeof(buf), "42[\"%s\",%s]", event, jsonPayload);
    webSocket.sendTXT(buf);
}

void sendTelemetry() {
    if (millis() - lastTelemetry < TELEMETRY_INTERVAL) return;
    if (!serverConnected || !socketIOHandshake) return;
    lastTelemetry = millis();

    // v50.0 Upgrades: Increased to 2048 to fit radar array + new fields
    // v51.0 LETHAL BUG 1 FIX: Allocate massive payloads on heap to prevent WDT overflow panic!
    DynamicJsonDocument doc(2048);
    doc["lat"] = curLat;
    doc["lng"] = curLng;
    doc["heading"] = (int)headingSmoothed;
    // v37.0 BUG #6 FIX: Only report speed when translating, not during spin turns
    // Spin: one motor positive, one negative — abs() sum was non-zero, dashboard showed false speed
    bool isTranslating = (currentSpeedL >= 0) == (currentSpeedR >= 0);  // Same sign = translating
    doc["speed"] = isTranslating ? (abs(currentSpeedL) + abs(currentSpeedR)) / 2.0 / 255.0 * MAX_ROVER_SPEED_MS : 0.0;
    // Use cached voltage (updated every 5s) — avoids 80 ADC reads/sec at 5Hz telemetry
    doc["battery"] = battPercentFromVoltage(cachedBatteryVoltage);
    doc["batteryVoltage"] = cachedBatteryVoltage;
    // v33.0 BUG #14 FIX: Don't send -1 before data available
    if (estimatedMinutesLeft >= 0) doc["batteryMinutes"] = estimatedMinutesLeft;
    doc["obstacleDist"] = frontDistance;
    doc["servoAngle"] = currentRadarIdx * 10;        // v49.1: Servo sweep angle (30-150°) for dashboard radar
    doc["obstaclesFound"] = obstacleCount;          // ENHANCEMENT 5
    doc["status"] = getStateName(currentState);
    doc["gpsLock"] = gpsLocked;
    doc["satellites"] = gpsSatellites;
    doc["gpsAccuracy"] = gps.hdop.isValid() ? gps.hdop.hdop() : 99.9;
    
    // v50.0 Upgrade #11: Signal Quality Classification
    int rssi = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : -100;
    doc["signal"] = (rssi == -100) ? 0 : rssi;
    if (rssi > -60) doc["signalQuality"] = "EXCELLENT";
    else if (rssi > -70) doc["signalQuality"] = "GOOD";
    else if (rssi > -80) doc["signalQuality"] = "FAIR";
    else if (rssi > -99) doc["signalQuality"] = "POOR";
    else doc["signalQuality"] = "DISCONNECTED";

    doc["distance"] = totalDistanceTraveled;
    doc["compassOffset"] = compassOffset;           // ENHANCEMENT 6
    doc["drActive"] = drActive;                      // v34.0 BUG #11: DR awareness for dashboard
    doc["freeHeap"] = ESP.getFreeHeap();              // v36.0 Enhancement #7: Runtime heap monitoring
    doc["uptime"] = millis() / 1000;                    // v37.0 Enhancement #7: Session duration (seconds)
    doc["gpsAge"] = gpsLocked ? (millis() - lastGPSUpdate) : -1;  // v37.0 Enhancement #8: GPS data freshness (ms)
    doc["firmwareVersion"] = "50.0";                     // v50.0 Upgrade

    // v50.0 Upgrade #10: CPU Temperature
    doc["cpuTemp"] = temperatureRead();

    // v50.0 Upgrade #6: Side Sonar Distance
    doc["sideDist"] = sideDist;

    // v50.0 Upgrade #7: Send full radar array
    JsonArray radar = doc.createNestedArray("radar");
    for (int i = 0; i < 18; i++) radar.add(radarMap[i]);

    // v34.0 BUG #10: Include target coordinates for dashboard nav line/distance display
    if (missionActive || breadcrumbMode) {
        doc["targetLat"] = targetLat;
        doc["targetLng"] = targetLng;
        // v50.0 Upgrade #13: distToWaypoint
        doc["distToWaypoint"] = calcDistance(curLat, curLng, targetLat, targetLng);
    }

    // Add mission context + v50.0 Upgrade #13: missionProgress
    if (breadcrumbMode) {
        doc["breadcrumbIdx"] = currentBreadcrumbIdx;
        doc["breadcrumbTotal"] = totalBreadcrumbs;
        doc["missionProgress"] = totalBreadcrumbs > 0 ? (int)((currentBreadcrumbIdx * 100.0) / totalBreadcrumbs) : 0;
    } else if (missionActive) {
        doc["waypointIdx"] = currentMissionIdx;
        doc["waypointTotal"] = totalMissionWaypoints;
        doc["missionProgress"] = totalMissionWaypoints > 0 ? (int)((currentMissionIdx * 100.0) / totalMissionWaypoints) : 0;
    }

    // v44.0 Enhancement #1: SensorHealth diagnostics in telemetry
    doc["compassOK"] = sensorHealth.compassOK;
    doc["gpsOK"] = sensorHealth.gpsOK;
    doc["sonarOK"] = sensorHealth.sonarOK;
    doc["batteryOK"] = sensorHealth.batteryOK;  // v48.0 Minor #2: Now properly updated

    // v44.0 Enhancement #4: Mission ETA (estimated time of arrival)
    if ((missionActive || breadcrumbMode) && gpsLocked) {
        double dist = calcDistance(curLat, curLng, targetLat, targetLng);
        float etaSeconds = (dist > 0 && lastGPSSpeedMs > 0.1) ? dist / lastGPSSpeedMs : -1.0;
        if (etaSeconds > 0) doc["missionETA"] = etaSeconds;
    }

    char payload[2048];  // 🛡️ ELITE FIX: Upgraded to 2048 to prevent truncation of radar arrays
    serializeJson(doc, payload, sizeof(payload));
    sendSocketIO("esp32-update", payload);
}

void sendMissionComplete() {
    // v46.0 Minor #3 FIX: Force-save compass offset to NVS on mission complete.
    // NVS_WRITE_INTERVAL (60s) means if mission ends at 59s, accumulated drift
    // correction is lost on power-off 5s later. Mission complete is rare (~1/mission)
    // so this single extra write is negligible for flash wear.
    if (fabs(compassOffset) > 0.001) {  // v48.0 Minor #4: Avoid exact float comparison
        nvs.putFloat("compassOff", compassOffset);
        lastNVSWrite = millis();
        Serial.printf("[NVS] Compass offset %.1f saved on mission complete\n", compassOffset);
    }
    StaticJsonDocument<128> doc;
    doc["status"] = "COMPLETED";
    doc["distance"] = totalDistanceTraveled;
    char payload[128];
    serializeJson(doc, payload, sizeof(payload));
    sendSocketIO("mission-update", payload);
}

void sendWaypointReached(int index) {
    StaticJsonDocument<128> doc;
    doc["index"] = index;
    doc["lat"] = curLat;
    doc["lng"] = curLng;
    char payload[128];
    serializeJson(doc, payload, sizeof(payload));
    sendSocketIO("waypoint-reached", payload);
}

void sendBreadcrumbProgress() {
    StaticJsonDocument<64> doc;
    doc["current"] = currentBreadcrumbIdx;
    doc["total"] = totalBreadcrumbs;
    char payload[64];
    serializeJson(doc, payload, sizeof(payload));
    sendSocketIO("breadcrumb-progress", payload);
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 📨  WEBSOCKET EVENT HANDLER — Socket.IO v4 parser                                    ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

void parseSocketIOEvent(const char* payload) {
    // Find the JSON array: ["event", {...}]
    const char* arrStart = strchr(payload, '[');
    if (!arrStart) return;

    // v51.0 LETHAL BUG 1 FIX: Switch off Static stack to avoid WDT panic inside Sockets
    DynamicJsonDocument doc(6144);  // 6KB dynamic heap alloc
    DeserializationError err = deserializeJson(doc, arrStart);
    if (err) {
        Serial.printf("[SIO] Parse error: %s\n", err.c_str());
        return;
    }

    const char* event = doc[0];
    if (!event) return;

    // Serial.printf("[SIO] Event: %s\n", event); // Commented out for max WASD responsiveness

    // ━━━ MANUAL CONTROL ━━━
    if (strcmp(event, "command") == 0) {
        JsonObject data = doc[1];
        const char* type = data["type"];
        if (!type) return;

        CommandPacket p;
        p.type = 0; // Manual
        int spd = data["speed"] | CRUISE_SPEED;

        if (strcmp(type, "FORWARD") == 0)       { p.speedL = spd; p.speedR = spd; }
        else if (strcmp(type, "BACKWARD") == 0) { p.speedL = -spd; p.speedR = -spd; }
        else if (strcmp(type, "LEFT") == 0)     { p.speedL = -TURN_SPEED; p.speedR = TURN_SPEED; }
        else if (strcmp(type, "RIGHT") == 0)    { p.speedL = TURN_SPEED; p.speedR = -TURN_SPEED; }
        else if (strcmp(type, "STOP") == 0)     { p.type = 2; p.speedL = 0; p.speedR = 0; }  // v34.0 BUG #1 FIX: Zero-init
        else if (strcmp(type, "CENTER") == 0)   { p.type = 2; p.speedL = 0; p.speedR = 0; }  // v34.0 BUG #1 FIX: Zero-init
        else if (strcmp(type, "BUZZER") == 0)   { PLAY(MELODY_OBSTACLE); return; }
        else { return; }  // Unknown command type — ignore

        // v30.4 FIX: timed wait prevents NetworkBrain deadlock if queue full
        xQueueSend(commandQueue, &p, pdMS_TO_TICKS(50));
    }

    // ━━━ START MISSION ━━━
    else if (strcmp(event, "start-mission") == 0) {
        // v31.0 BUG #3 FIX: Block mission launch without compass calibration
        if (!compassCalibrated) {
            Serial.println("[ERROR] ❌ Compass not calibrated! Run CAL first.");
            sendSocketIO("error", "{\"msg\":\"Compass uncalibrated. Run CAL command first.\"}");
            return;
        }
        JsonObject data = doc[1];
        JsonArray wps = data["waypoints"];
        totalMissionWaypoints = min((int)wps.size(), 20);
        
        for (int i = 0; i < totalMissionWaypoints; i++) {
            missionQueue[i].lat = wps[i]["lat"];
            missionQueue[i].lng = wps[i]["lng"];
        }
        currentMissionIdx = 0;
        breadcrumbMode = false;
        isRTHActive = false;
        totalDistanceTraveled = 0;
        resetNavigationState();  // v47.0: DRY helper replaces 15 lines of boilerplate
        
        // v33.0 BUG #3 FIX: Validate all waypoint coordinates
        for (int i = 0; i < totalMissionWaypoints; i++) {
            double wLat = missionQueue[i].lat;
            double wLng = missionQueue[i].lng;
            if ((wLat == 0.0 && wLng == 0.0) || isnan(wLat) || isnan(wLng) ||
                wLat < -90.0 || wLat > 90.0 || wLng < -180.0 || wLng > 180.0) {
                Serial.printf("[ERROR] \u274C Invalid waypoint #%d: %.6f, %.6f\n", i, wLat, wLng);
                sendSocketIO("error", "{\"msg\":\"Invalid waypoint coordinates\"}");
                totalMissionWaypoints = 0;
                return;
            }
        }
        
        // v30.4 FIX: Only activate mission if waypoints were actually loaded
        if (totalMissionWaypoints > 0) {
            missionActive = true;
            targetLat = missionQueue[0].lat;
            targetLng = missionQueue[0].lng;
            currentState = gpsLocked ? STATE_NAVIGATING : STATE_GPS_WAIT;
            PLAY(MELODY_MISSION_START);
            Serial.printf("[MISSION] 🚀 LAUNCHED! %d waypoints\n", totalMissionWaypoints);
            // v35.0 BUG #10: Log distance to first waypoint for operator context
            if (gpsLocked) {
                double launchDist = calcDistance(curLat, curLng, targetLat, targetLng);
                Serial.printf("[MISSION] 📏 Distance to first waypoint: %.0fm\n", launchDist);
            }
        }
    }

    // ━━━ SINGLE TARGET (set-target / mission-target) ━━━
    else if (strcmp(event, "mission-target") == 0 || strcmp(event, "set-target") == 0) {
        // v31.0 BUG #3 FIX: Block mission launch without compass calibration
        if (!compassCalibrated) {
            Serial.println("[ERROR] ❌ Compass not calibrated! Run CAL first.");
            sendSocketIO("error", "{\"msg\":\"Compass uncalibrated. Run CAL command first.\"}");
            return;
        }
        JsonObject data = doc[1];
        targetLat = data["lat"];
        targetLng = data["lng"];
        // v32.0 BUG #7 FIX: Validate target coordinates (reject 0,0 / NaN / out-of-range)
        if ((targetLat == 0.0 && targetLng == 0.0) || isnan(targetLat) || isnan(targetLng) ||
            targetLat < -90.0 || targetLat > 90.0 || targetLng < -180.0 || targetLng > 180.0) {
            Serial.println("[ERROR] \u274C Invalid target coordinates!");
            sendSocketIO("error", "{\"msg\":\"Invalid target coordinates\"}");
            return;
        }
        
        // Single target mode
        missionQueue[0].lat = targetLat;
        missionQueue[0].lng = targetLng;
        totalMissionWaypoints = 1;
        currentMissionIdx = 0;
        missionActive = true;
        breadcrumbMode = false;
        isRTHActive = false;
        totalDistanceTraveled = 0;
        resetNavigationState();  // v47.0: DRY helper
        currentState = gpsLocked ? STATE_NAVIGATING : STATE_GPS_WAIT;
        PLAY(MELODY_MISSION_START);
        Serial.printf("[MISSION] 🎯 Target: %.6f, %.6f\n", targetLat, targetLng);
    }

    // ━━━ BREADCRUMB ROUTE (from road-following system) ━━━
    else if (strcmp(event, "receive-route") == 0) {
        // v31.0 BUG #3 FIX: Block mission launch without compass calibration
        if (!compassCalibrated) {
            Serial.println("[ERROR] ❌ Compass not calibrated! Run CAL first.");
            sendSocketIO("error", "{\"msg\":\"Compass uncalibrated. Run CAL command first.\"}");
            return;
        }
        JsonObject data = doc[1];
        JsonArray crumbs = data["breadcrumbs"];
        totalBreadcrumbs = min((int)crumbs.size(), 50);

        for (int i = 0; i < totalBreadcrumbs; i++) {
            breadcrumbQueue[i].lat = crumbs[i]["lat"];
            breadcrumbQueue[i].lng = crumbs[i]["lng"];
        }
        // v33.0 BUG #4 FIX: Validate all breadcrumb coordinates
        for (int i = 0; i < totalBreadcrumbs; i++) {
            double bLat = breadcrumbQueue[i].lat;
            double bLng = breadcrumbQueue[i].lng;
            if ((bLat == 0.0 && bLng == 0.0) || isnan(bLat) || isnan(bLng) ||
                bLat < -90.0 || bLat > 90.0 || bLng < -180.0 || bLng > 180.0) {
                Serial.printf("[ERROR] \u274C Invalid breadcrumb #%d: %.6f, %.6f\n", i, bLat, bLng);
                sendSocketIO("error", "{\"msg\":\"Invalid breadcrumb coordinates\"}");
                totalBreadcrumbs = 0;
                return;
            }
        }
        currentBreadcrumbIdx = 0;
        isRTHActive = false;
        totalDistanceTraveled = 0;
        resetNavigationState();  // v47.0: DRY helper

        // v30.4 FIX: Only activate mission + set state if breadcrumbs actually loaded
        if (totalBreadcrumbs > 0) {
            breadcrumbMode = true;
            missionActive = true;
            targetLat = breadcrumbQueue[0].lat;
            targetLng = breadcrumbQueue[0].lng;
            currentState = gpsLocked ? STATE_NAVIGATING : STATE_GPS_WAIT;
            PLAY(MELODY_MISSION_START);
        }

        // Acknowledge receipt
        StaticJsonDocument<64> ack;
        ack["loaded"] = totalBreadcrumbs;
        char ackBuf[64];
        serializeJson(ack, ackBuf, sizeof(ackBuf));
        sendSocketIO("breadcrumb-ack", ackBuf);

        Serial.printf("[MISSION] 🍞 ROAD ROUTE: %d breadcrumbs loaded!\n", totalBreadcrumbs);
    }

    // ━━━ EMERGENCY STOP ━━━
    else if (strcmp(event, "emergency-stop") == 0) {
        // v34.0 BUG #1 FIX: Zero-initialize packet (prevents UB from garbage speedL/speedR in queue)
        CommandPacket p = {1, 0, 0};
        xQueueSendToFront(commandQueue, &p, pdMS_TO_TICKS(100));  // Front of queue = immediate
        Serial.println("[SAFETY] 🚨 EMERGENCY STOP INITIATED (Priority Queue)!");
    }

    // ━━━ ABORT MISSION ━━━
    else if (strcmp(event, "abort-mission") == 0 || strcmp(event, "mission-abort") == 0) {
        currentState = STATE_IDLE;
        haltMotors();  // v44.0: Safe — haltMotors() is now non-blocking (no vTaskDelay)
        missionActive = false;
        breadcrumbMode = false;
        isRTHActive = false;
        // v42.0 BUG #1 FIX: Cancel compass calibration on abort
        if (compassCalMode) {
            compassCalMode = false;
            Serial.println("[CAL] Calibration cancelled by mission abort");
        }
        resetNavigationState();  // v47.0: DRY helper (replaces manual PID/DR/obstacle resets)
        // v32.0: Acknowledge abort to dashboard
        sendSocketIO("mission-update", "{\"status\":\"ABORTED\"}");
        Serial.println("[MISSION] ABORTED");
    }

    // ━━━ PAUSE/RESUME MISSION (v50.0 Upgrade #15) ━━━
    else if (strcmp(event, "pause-mission") == 0) {
        if (missionActive && (currentState == STATE_NAVIGATING || currentState == STATE_GPS_WAIT || currentState == STATE_AVOIDING)) {
            currentState = STATE_PAUSED;
            haltMotors();
            sendSocketIO("mission-update", "{\"status\":\"PAUSED\"}");
            Serial.println("[MISSION] ⏸️ PAUSED");
        }
    }
    else if (strcmp(event, "resume-mission") == 0) {
        if (missionActive && currentState == STATE_PAUSED) {
            currentState = gpsLocked ? STATE_NAVIGATING : STATE_GPS_WAIT;
            sendSocketIO("mission-update", "{\"status\":\"RESUMED\"}");
            Serial.println("[MISSION] ▶️ RESUMED");
        }
    }

    // ━━━ RETURN TO HOME ━━━
    else if (strcmp(event, "return-to-home") == 0) {
        JsonObject data = doc[1];
        targetLat = data["lat"];
        targetLng = data["lng"];
        // v32.0: Validate RTH coordinates
        // v33.0 BUG #10 FIX: Also check lat/lng range (consistent with mission-target)
        if ((targetLat == 0.0 && targetLng == 0.0) || isnan(targetLat) || isnan(targetLng) ||
            targetLat < -90.0 || targetLat > 90.0 || targetLng < -180.0 || targetLng > 180.0) {
            Serial.println("[ERROR] \u274C Invalid RTH coordinates!");
            sendSocketIO("error", "{\"msg\":\"Invalid RTH coordinates\"}");
            return;
        }
        // v43.0 BUG #3 FIX: Warn (don't block) uncalibrated compass during RTH
        // start-mission/receive-route BLOCK on uncalibrated compass, but RTH is a safety
        // function — refusing to navigate home when battery is dying is worse than zigzag heading.
        // However, the operator should know that navigation quality will be degraded.
        if (!compassCalibrated) {
            Serial.println("[RTH] ⚠️ WARNING: Compass not calibrated — heading may be inaccurate!");
            sendSocketIO("warning", "{\"msg\":\"Compass uncalibrated — RTH navigation may be inaccurate\"}");
        }
        missionQueue[0] = {targetLat, targetLng};
        totalMissionWaypoints = 1;
        currentMissionIdx = 0;
        missionActive = true;
        breadcrumbMode = false;
        isRTHActive = true;
        totalDistanceTraveled = 0;
        resetNavigationState();  // v47.0: DRY helper
        currentState = gpsLocked ? STATE_RTH : STATE_GPS_WAIT;
        PLAY(MELODY_MISSION_START);
        Serial.println("[NAV] 🏠 RETURNING TO HOME!");
    }

    // ━━━ SKIP WAYPOINT ━━━
    else if (strcmp(event, "skip-waypoint") == 0) {
        // v33.0 BUG #5 FIX: Reset GPS averaging state + transition out of GPS_AVERAGE
        if (currentState == STATE_GPS_AVERAGE) {
            gpsAvgStartTime = 0;
            currentState = isRTHActive ? STATE_RTH : STATE_NAVIGATING;
        }
        // v40.0 BUG #3 FIX: Reset PID + stuck state for clean navigation to next waypoint
        // Stale integral/derivative from old bearing direction causes steering overshoot
        integralError = 0;
        prevHeadingError = 0;
        prevPIDTime = 0;
        stuckCheckStart = 0;
        stuckRecoveryAttempts = 0;
        gpsAvgRetryCount = 0;  // v46.0 BUG #4 FIX: Reset stale retry count on skip
        advanceToNextTarget();
        Serial.println("[NAV] ⏭ Waypoint skipped");
    }

    // ━━━ v31.0 BUG #8 FIX: EMERGENCY RESET (exit E-Stop from dashboard) ━━━
    else if (strcmp(event, "emergency-reset") == 0) {
        if (currentState == STATE_EMERGENCY) {
            currentState = STATE_IDLE;
            emergencyStartTime = 0;  // v33.0 BUG #11 FIX: Clear stale timer
            Serial.println("[SAFETY] ✅ E-Stop cleared by dashboard. State -> IDLE");
            PLAY(MELODY_CONNECTED);
        }
    }
}

void onWebSocketEvent(WStype_t type, uint8_t* payload, size_t length) {
    switch (type) {
        case WStype_DISCONNECTED:
            serverConnected = false;
            socketIOHandshake = false;
            Serial.println("[NETWORK] WebSocket Disconnected!");
            
            // 🛡️ THE CONTEXT-AWARE FAILSAFE
            if (currentState == STATE_MANUAL) {
                // If you were using the joystick/AI, STOP IMMEDIATELY. It is unsafe to continue.
                Serial.println("[SAFETY] Link lost in Manual Mode. Halting motors.");
                haltMotors();  // v44.0: Safe — haltMotors() is now non-blocking
                currentState = STATE_IDLE;
            } 
            else if (currentState == STATE_NAVIGATING || currentState == STATE_RTH ||
                     currentState == STATE_AVOIDING || currentState == STATE_GPS_AVERAGE) {
                // 🚀 FIRE AND FORGET!
                // Autonomous states: ignore Wi-Fi drop, keep running local GPS/compass/PID loop
                Serial.println("[AUTONOMY] Link lost, but mission is active. Continuing to Waypoint blind.");
            }
            break;

        case WStype_CONNECTED:
            serverConnected = true;
            lastServerMsg = millis();
            Serial.println("[WS] ✅ Connected → Sending Socket.IO handshake");
            webSocket.sendTXT("40");  // Socket.IO CONNECT packet
            break;

        case WStype_TEXT: {
            lastServerMsg = millis();
            serverConnected = true;  // Any text from server = connection alive
            // v32.0 BUG #2 FIX: Direct char* comparison (avoids String heap fragmentation)
            // String() allocates heap on every WS message — fragments over hours → OOM crash
            const char* msg = (const char*)payload;

            // Socket.IO handshake responses
            if (length >= 2 && msg[0] == '0' && msg[1] == '{') {
                // Engine.IO handshake — ignore, wait for "40"
                Serial.println("[SIO] Engine.IO handshake received");
            }
            else if (length == 2 && msg[0] == '4' && msg[1] == '0') {
                // Socket.IO CONNECT acknowledged
                socketIOHandshake = true;
                PLAY(MELODY_CONNECTED);
                Serial.println("[SIO] Socket.IO connected!");
            }
            else if (length == 1 && msg[0] == '2') {
                // Engine.IO PING — respond with PONG
                webSocket.sendTXT("3");
            }
            else if (length == 2 && msg[0] == '4' && msg[1] == '1') {
                // v43.0 BUG #5 FIX: Handle Socket.IO DISCONNECT packet
                // Server can send "41" to disconnect the namespace while keeping EIO transport alive.
                // Without this, socketIOHandshake stays true → telemetry sends go nowhere,
                // EIO pings keep lastServerMsg fresh → dead man's switch never fires → rover
                // thinks it's connected but dashboard receives nothing.
                socketIOHandshake = false;
                Serial.println("[SIO] Server disconnected namespace. Re-connecting...");
                webSocket.sendTXT("40");  // Re-CONNECT to namespace
            }
            else if (length >= 2 && msg[0] == '4' && msg[1] == '2') {
                // Socket.IO EVENT — parse it
                parseSocketIOEvent(msg + 2);
            }
            break;
        }

        default: break;
    }
}

// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🚀  SETUP — Hardware initialization + boot sequence                                  ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

void setup() {
    Serial.begin(115200);
    Serial.println();
    Serial.println("╔═══════════════════════════════════════════════════╗");
    Serial.println("║  🧠 TRAXIS FIRMWARE v49.0 — SAE LEVEL 4 UGV      ║");
    Serial.println("║  Terrain Responsive Autonomous Exploration        ║");
    Serial.println("║  & Intelligent System                            ║");
    Serial.println("║  Kinematic Nav + Dynamic Obstacle Avoidance       ║");
    Serial.println("╚═══════════════════════════════════════════════════╝");

    // ━━━ GPIO Init ━━━
    pinMode(PIN_IN1, OUTPUT); pinMode(PIN_IN2, OUTPUT);
    pinMode(PIN_IN3, OUTPUT); pinMode(PIN_IN4, OUTPUT);
    pinMode(PIN_BUZZER, OUTPUT);
    pinMode(PIN_TRIG,      OUTPUT);
    pinMode(PIN_ECHO,      INPUT);
    pinMode(PIN_TRIG_SIDE, OUTPUT);   // v48.1: side sonar
    pinMode(PIN_ECHO_SIDE, INPUT);    // v48.1: side sonar — MUST have 1kΩ+2kΩ divider!

    // v31.0 BUG #1: Attach sonar echo interrupt (replaces blocking pulseIn)
    attachInterrupt(digitalPinToInterrupt(PIN_ECHO), sonarEchoISR, CHANGE);
    // v48.1: Side sonar ISR
    attachInterrupt(digitalPinToInterrupt(PIN_ECHO_SIDE), sideEchoISR, CHANGE);

    // ━━━ PWM Channels for motors ━━━
    ledcSetup(0, 5000, 8);  ledcAttachPin(PIN_ENA, 0);
    ledcSetup(1, 5000, 8);  ledcAttachPin(PIN_ENB, 1);
    haltMotors();



    // ━━━ Servos ━━━
    radarServo.attach(PIN_SERVO);    // Right-zone servo: sweeps 90°-170°
    radarServo.write(90);
    radarServoL.attach(PIN_SERVO_L); // v48.1: Left-zone servo: sweeps 0°-90°
    radarServoL.write(90);

    // ━━━ GPS ━━━
    Serial2.begin(9600, SERIAL_8N1, PIN_GPS_RX, PIN_GPS_TX);

    // ━━━ Compass ━━━
    // 🛡️ ELITE I2C BUS RESET (Prevents Deadlocks)
    pinMode(PIN_SDA, OUTPUT);
    pinMode(PIN_SCL, OUTPUT);
    for (int i = 0; i < 9; i++) { // Clock out 9 pulses to clear stuck slaves
        digitalWrite(PIN_SCL, HIGH); delayMicroseconds(5);
        digitalWrite(PIN_SCL, LOW);  delayMicroseconds(5);
    }
    // Now initialize normally
    Wire.begin(PIN_SDA, PIN_SCL);
    // 🛡️ ELITE FIX: Native EPS32 Wire Timeout Protection.
    // Handles physically disconnected I2C sensors (MPU6050/Compass) so they NEVER hang
    // Core 1 and trigger a Watchdog Timer Panic Reboot.
    #if defined(ESP_IDF_VERSION_MAJOR) && ESP_IDF_VERSION_MAJOR >= 4
        Wire.setTimeOut(10); // Native Arduino ESP32 v2.x/v3.x API
    #else
        Wire.setTimeoutMillis(10); // Legacy wrapper
    #endif
    compass.init();
    compass.setCalibration(CAL_X_MIN, CAL_X_MAX, CAL_Y_MIN, CAL_Y_MAX, CAL_Z_MIN, CAL_Z_MAX);

    // v31.0 BUG #9: Load persistent compass offset + calibration state from NVS
    nvs.begin("rover", false);  // namespace "rover", read-write
    compassOffset = nvs.getFloat("compassOff", 0.0);
    // v40.0 BUG #4 FIX: Bound NVS-loaded offset (prior firmware/manual write could store unbounded value)
    compassOffset = constrain(compassOffset, -COMPASS_OFFSET_MAX, COMPASS_OFFSET_MAX);
    compassCalibrated = nvs.getBool("calDone", false);
    // Detect if hardcoded calibration values are non-placeholder (user already has real values)
    if (CAL_X_MIN != -1500 || CAL_X_MAX != 1500 || CAL_Y_MIN != -1500 || CAL_Y_MAX != 1500) {
        compassCalibrated = true;  // Non-default = already calibrated in source
    }
    // Load NVS-saved calibration values if available
    if (nvs.getBool("calDone", false)) {
        int nvsXMin = nvs.getInt("calXMin", CAL_X_MIN);
        int nvsXMax = nvs.getInt("calXMax", CAL_X_MAX);
        int nvsYMin = nvs.getInt("calYMin", CAL_Y_MIN);
        int nvsYMax = nvs.getInt("calYMax", CAL_Y_MAX);
        int nvsZMin = nvs.getInt("calZMin", CAL_Z_MIN);
        int nvsZMax = nvs.getInt("calZMax", CAL_Z_MAX);
        // v49.0 BUG #3: Validate NVS calibration — flash corruption or power-loss could store garbage
        if ((nvsXMax - nvsXMin) >= CAL_MIN_AXIS_RANGE && (nvsYMax - nvsYMin) >= CAL_MIN_AXIS_RANGE) {
            CAL_X_MIN = nvsXMin; CAL_X_MAX = nvsXMax;
            CAL_Y_MIN = nvsYMin; CAL_Y_MAX = nvsYMax;
            CAL_Z_MIN = nvsZMin; CAL_Z_MAX = nvsZMax;
            compass.setCalibration(CAL_X_MIN, CAL_X_MAX, CAL_Y_MIN, CAL_Y_MAX, CAL_Z_MIN, CAL_Z_MAX);
            Serial.printf("[NVS] 🧭 Loaded cal: X[%d,%d] Y[%d,%d] offset=%.1f°\n",
                CAL_X_MIN, CAL_X_MAX, CAL_Y_MIN, CAL_Y_MAX, compassOffset);
        } else {
            Serial.println("[NVS] ⚠️ Stored calibration INVALID (range too small) — using defaults");
            compassCalibrated = false;  // Force re-calibration
            nvs.putBool("calDone", false);  // Clear bad NVS flag
        }
    }
    Serial.printf("[BOOT] Compass calibrated: %s\n", compassCalibrated ? "YES" : "NO (run CAL!)");

    // v44.0 BUG #9 FIX: Power-On Self-Test (POST) — detect compass hardware failure at boot.
    // compass.init() returns void and silently fails if I2C bus is disconnected.
    // compass.read() then returns garbage → headingSmoothed stays 0° forever → rover
    // navigates thinking it's always facing North (dangerous in real-world deployment).
    compass.read();
    float testAz = compass.getAzimuth();
    if (isnan(testAz) || (compass.getX() == 0 && compass.getY() == 0 && compass.getZ() == 0)) {
        Serial.println("[BOOT] ❌ COMPASS FAILURE — check I2C wiring! All axes read zero.");
        PLAY(MELODY_ESTOP);
        // Halt boot — don't let rover navigate blind. Operator must fix wiring and reboot.
        while(true) { esp_task_wdt_reset(); vTaskDelay(1000 / portTICK_PERIOD_MS); }
    }
    Serial.printf("[BOOT] ✅ Compass POST OK: %.1f° (X=%d Y=%d)\n", testAz, compass.getX(), compass.getY());
    sensorHealth.compassOK = true;

    // v39.0 BUG #6 FIX: Read actual battery voltage at boot (was hardcoded 12.0V → false 100%)
    cachedBatteryVoltage = readBatteryVoltage();
    Serial.printf("[BOOT] 🔋 Battery: %.1fV (%.0f%%)\n", cachedBatteryVoltage, battPercentFromVoltage(cachedBatteryVoltage));

    // v40.0 Enhancement #6: Seed battery history buffer from boot reading
    // Without this, time estimate unavailable for 50s (10 entries × 5s interval)
    battVoltageHistory[0] = cachedBatteryVoltage;
    battTimeHistory[0] = millis();
    battHistIdx = 1;



    // ━━━ Boot melody ━━━
    PLAY(MELODY_BOOT);
    Serial.println("[BOOT] Hardware initialized ✅");

    // v50.0 Upgrade #8: OTA (Over-The-Air) Updates
    ArduinoOTA.setHostname("traxis-rover");
    ArduinoOTA.setPassword("admin123");  // Password-protected flashing
    ArduinoOTA.onStart([]() {
        Serial.println("[OTA] Start updating...");
        haltMotors();
        PLAY(MELODY_ESTOP);          // Alert surrounding area
    });
    ArduinoOTA.onEnd([]() {
        Serial.println("\n[OTA] Update Success!");
        PLAY(MELODY_MISSION_COMPLETE);
    });
    ArduinoOTA.onError([](ota_error_t error) {
        Serial.printf("[OTA] Error[%u]\n", error);
    });
    ArduinoOTA.begin();

    // ━━━ WiFi ━━━
    Serial.println("[WIFI] Initializing Multi-SSID Network Engine...");
    WiFi.mode(WIFI_STA);

    // 🛡️ LOAD THE CREDENTIALS
    wifiMulti.addAP(WIFI_SSID, WIFI_PASS);            // Primary network from config
    if (strlen(WIFI_SSID2) > 0) {
        wifiMulti.addAP(WIFI_SSID2, WIFI_PASS2);      // Optional secondary network
    }

    unsigned long wifiStart = millis();
    
    // The ESP32 will automatically scan the air and connect to whichever is closer!
    while (wifiMulti.run() != WL_CONNECTED && millis() - wifiStart < 15000) {
        delay(250);
        Serial.print(".");
    }

    if (WiFi.status() == WL_CONNECTED) {
        Serial.printf("\n[WIFI] ✅ Connected to: %s | IP: %s\n", 
            WiFi.SSID().c_str(), WiFi.localIP().toString().c_str());
    } else {
        Serial.println("\n[WIFI] ⚠️ Connection timeout — running in Dark Mode");
    }

    // ━━━ WebSocket (Socket.IO transport) ━━━
    // Initialize Socket.IO engine REGARDLESS of current WiFi status
    // For port 443 (standard HTTPS/WSS), use beginSSL for encrypted connection.
    // For local dev on port 3001 (plain WS), use .begin() instead.
    if (SERVER_PORT == 443) {
        webSocket.beginSSL(SERVER_IP, SERVER_PORT, "/socket.io/?EIO=4&transport=websocket");
    } else {
        webSocket.begin(SERVER_IP, SERVER_PORT, "/socket.io/?EIO=4&transport=websocket");
    }
    webSocket.onEvent(onWebSocketEvent);
    webSocket.setReconnectInterval(5000);
    
    // ━━━ FREERTOS INIT ━━━
    stateMutex = xSemaphoreCreateMutex();
    commandQueue = xQueueCreate(20, sizeof(CommandPacket));

    xTaskCreatePinnedToCore(
        NetworkBrainTask,   // Task function
        "NetworkBrain",     // Task name
        16000,              // Stack size (4KB JSON + WS callback overhead)
        NULL,               // Parameters
        1,                  // Priority
        &TaskNetworkBrain,  // Task handle
        0                   // Core 0
    );

    xTaskCreatePinnedToCore(
        LizardBrainTask,    // Task function
        "LizardBrain",      // Task name
        10000,              // Stack size
        NULL,               // Parameters
        1,                  // Priority
        &TaskLizardBrain,   // Task handle
        1                   // Core 1
    );

    // ━━━ HARDWARE WATCHDOG TIMER (30s — auto-reboot on crash) ━━━
    esp_task_wdt_init(30, true);  // 30 second timeout, auto-reboot on trigger
    esp_task_wdt_add(NULL);       // Add setup/loop task (removed in loop() before vTaskDelete)
    Serial.println("[BOOT] 🛡️ Watchdog timer armed (30s)");
    // v35.0 BUG #9: Boot-time free heap diagnostic
    Serial.printf("[BOOT] 📊 Free heap: %d bytes\n", ESP.getFreeHeap());

    Serial.println("[BOOT] TRAXIS v49.0 SAE LEVEL 4 UGV - Full PID + ISR Sonar + NVS Persist");
    Serial.println("[BOOT] +Atomic Sonar +Heap-Safe WS +PID First-Call Fix +Compass Seed");
    Serial.println("[BOOT] +NVS Throttle +Abort Cleanup +Coord Validation +Servo Power Save");
    Serial.println("[BOOT] +HDOP Home Base +WDT Elite Delay +Avoidance PID Reset");
    Serial.println("[BOOT] +E-Stop PID Fix +GPS Avg Flush +Waypoint Validation +Heap-Safe Serial");
    Serial.println("[BOOT] +RTH Range Check +Geofence RTH Guard +Integral Avoidance Reset");
    Serial.println("[BOOT] +Zero-Init Packets +Radar Flush +DR Nav Guard +HDOP Throttle");
    Serial.println("[BOOT] +Stuck Cleanup +GPS Wait Timeout +CosLat Guard +Target Telemetry");
    Serial.println("[BOOT] +No-Gap Steer +RTH Guard +HDOP Zero +AutoCal Speed +DR Reset");
    Serial.println("[BOOT] +Active Brake +Batt Hysteresis +Spin Speed Fix +Uptime +GPS Age");
    Serial.println("[BOOT] +GPS Lock Monitor +Telemetry Safety +Mission Resets +RTH DR Reset");
    Serial.println("[BOOT] +GPS Buffer Flush +Nav GPS Wait +Full State Cleanup +Boot Battery");
    Serial.println("[BOOT] +DR Motor Guard +Socket Safety +Skip Reset +NVS Bound +GPS Avg PID");
    Serial.println("[BOOT] +GPS Wait Reset +DR Display Fix +DR Speed Fix +Stuck PID +RTH Guard");
    Serial.println("[BOOT] +Cal E-Stop Guard +GPS NaN Guard +Compass NaN Guard +DR Indent");
    Serial.println("[BOOT] +Avg Stuck Fix +Trimmed ADC +RTH Cal Warn +SIO Disconnect");
    Serial.println("[BOOT] v44-45: +NonBlocking Brake +ISR Guard +JSON 1280 +Servo Timer");
    Serial.println("[BOOT] v46: +FrontDist +ObsDecouple +Credentials.h +StateNameFunc");
    Serial.println("[BOOT] v47: +ConeStartFix +RetryReset +SonarSaturate +CalMotorFix +DRY");
    Serial.println("[BOOT] v48.0: +VarOrderFix +GpsErrSaturate +ObsMemClear +EStopDelay");
    Serial.println("[BOOT] v48.0: +BatteryOK +SweepRange +MagicDefines +CompassFabs");
    Serial.println("[BOOT] v49.0: +BannerFix +SendBufSize +NVSCalValidation +DRActiveReset");
    Serial.println("[BOOT] v49.0: +ObsNaNGuard +FwVersionTelem +RTHDistLog +StaleCommentFix");
    Serial.println("[BOOT] Type 'CAL' for compass calibration, 'STATUS' for diagnostics");
}
// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🔄  MAIN LOOP — Zero delay(), all concurrent subsystems                              ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝


// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🧠  FREERTOS TASKS — Core 0 (Network) and Core 1 (Control)                            ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

void NetworkBrainTask(void * pvParameters) {
    esp_task_wdt_add(NULL);  // Register this task with watchdog
    for (;;) {
        esp_task_wdt_reset();  // Feed the watchdog (proves task is alive)
        
        // 🦇 BUG 1 FIX: BVLOS Dual Hotspot Multi-Reconnect Engine
        // v31.0 ENHANCEMENT C: Track WiFi disconnection for WebSocket re-handshake
        static bool wifiWasDisconnected = false;
        if (WiFi.status() != WL_CONNECTED) {
            static unsigned long lastWiFiCheck = 0;
            wifiWasDisconnected = true;
            if (millis() - lastWiFiCheck > 5000) {
                lastWiFiCheck = millis();
                Serial.println("[WIFI] Scanning for hotspots...");
                wifiMulti.run();
            }
        } else if (wifiWasDisconnected) {
            // WiFi reconnected! Force WebSocket re-handshake
            // Without this, WiFi reconnects but Socket.IO never re-establishes
            wifiWasDisconnected = false;
            socketIOHandshake = false;
            webSocket.disconnect();
            if (SERVER_PORT == 443) {
                webSocket.beginSSL(SERVER_IP, SERVER_PORT, "/socket.io/?EIO=4&transport=websocket");
            } else {
                webSocket.begin(SERVER_IP, SERVER_PORT, "/socket.io/?EIO=4&transport=websocket");
            }
            Serial.println("[WIFI] ✅ Reconnected! Restarting WebSocket handshake...");
        }

        if (xSemaphoreTake(stateMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
            webSocket.loop();
            sendTelemetry();
            ArduinoOTA.handle();  // v50.0 Upgrade #8: Process OTA requests
            checkSerialCommands();  // Inside mutex to prevent race condition
            xSemaphoreGive(stateMutex);
        }
        
        vTaskDelay(20 / portTICK_PERIOD_MS); // Yield to IDLE task
    }
}

unsigned long lastBatteryCheck = 0;
bool batteryWarned = false;
// v48.0: lastDeadReckoning moved to timing guards section (line ~471)
unsigned long lastManualCommandTime = 0;

void LizardBrainTask(void * pvParameters) {
    esp_task_wdt_add(NULL);  // Register this task with watchdog
    for (;;) {
        esp_task_wdt_reset();  // Feed the watchdog (proves task is alive)
        
        // Receive cross-core commands
        CommandPacket p;
        if (xQueueReceive(commandQueue, &p, 0) == pdTRUE) {
            // v50.0 FIX: Bounded mutex timeout replaces portMAX_DELAY. If Core 0
            // (NetworkBrainTask) holds the mutex during a slow webSocket.loop() cycle
            // (SSL renegotiation, TCP retransmit), portMAX_DELAY blocks Core 1
            // indefinitely — WDT fires at 30s, panic-rebooting the microcontroller.
            // 200ms timeout is 3× worst-case Core 0 hold time. On failure, the command
            // is re-queued to the FRONT so E-Stop is never lost.
            if (xSemaphoreTake(stateMutex, pdMS_TO_TICKS(200)) != pdTRUE) {
                xQueueSendToFront(commandQueue, &p, 0);  // Preserve command for next cycle
                vTaskDelay(5 / portTICK_PERIOD_MS);
                continue;
            }
            if (p.type == 0) { // Manual Drive
               // If overriding an active mission, clean up state
               if (missionActive && currentState != STATE_MANUAL) {
                   missionActive = false;
                   breadcrumbMode = false;
                   isRTHActive = false;  // v35.0 BUG #3 FIX: Clear stale RTH flag on manual override
                   resetNavigationState();  // v47.0: DRY helper (replaces manual PID/DR/obstacle resets)
                   // v31.0 ISSUE #11 FIX: Notify dashboard that mission was cancelled by manual override
                   sendSocketIO("mission-update", "{\"status\":\"CANCELLED\",\"reason\":\"Manual override\"}");
                   PLAY(MELODY_MANUAL_OVERRIDE);  // v50.0 Upgrade #4
                   Serial.println("[MANUAL] ⚠️ Mission overridden by manual control");
               }
               currentState = STATE_MANUAL;
               lastManualCommandTime = millis();
               setMotorTarget(p.speedL, p.speedR);  
            } else if (p.type == 1) { // Emergency Stop
               currentState = STATE_EMERGENCY;
               emergencyStartTime = millis();  // v31.0: Start timeout clock
               haltMotors();
               missionActive = false;
               breadcrumbMode = false;
               isRTHActive = false;
               // v42.0 BUG #1 FIX: Cancel compass calibration on E-Stop
               if (compassCalMode) {
                   compassCalMode = false;
                   Serial.println("[CAL] Calibration cancelled by E-Stop");
               }
               resetNavigationState();  // v47.0: DRY helper (replaces manual PID/DR/obstacle resets)
               PLAY(MELODY_ESTOP);
            } else if (p.type == 2) { // Soft Stop (joystick STOP/CENTER)
               if (currentState == STATE_MANUAL) {
                   setMotorTarget(0, 0);
                   lastManualCommandTime = millis();  // STOP is still user interaction
               }
            } else if (p.type == 3) { // v44.0: Calibration Spin (from Core 0 via queue)
               // Safe hardware write from Core 1 — avoids cross-core ledcWrite() race
               applyMotors(p.speedL, p.speedR);
               Serial.println("[CAL] Spin motors applied via command queue (Core 1)");
            }
            xSemaphoreGive(stateMutex);
        }

        // v50.0 FIX: Bounded mutex — same rationale as command block above.
        // This is the MAIN CONTROL LOOP (GPS, compass, sonar, navigation, motors).
        // portMAX_DELAY here meant a slow webSocket.loop() on Core 0 would starve
        // Core 1's WDT, causing a hard reboot mid-navigation. 200ms timeout skips
        // one 20ms control cycle — motors hold current speed, sensors buffer data.
        if (xSemaphoreTake(stateMutex, pdMS_TO_TICKS(200)) != pdTRUE) {
            vTaskDelay(5 / portTICK_PERIOD_MS);
            continue;
        }

        updateGPSFilter();
        updateCompass();
        updateMelody();
        updateSpeedRamp();

        // v38.0 BUG #1 FIX (HIGH): Detect GPS module loss and clear gpsLocked
        // gpsLocked was NEVER set to false after initial lock — if GPS module
        // disconnects, firmware thinks GPS works forever: DR displaces position
        // indefinitely, geofence uses dead-reckoned (wrong) position, telemetry
        // shows stale satellite count. 10s timeout allows brief signal dropouts
        // (tree canopy, tunnel) but catches real hardware disconnection.
        if (gpsLocked && millis() - lastGPSUpdate > GPS_LOCK_LOST_MS) {
            gpsLocked = false;
            gpsSatellites = 0;
            drActive = false;
            // v39.0 BUG #1 FIX: Flush GPS moving-average buffer on lock loss
            // Old readings (10s+ stale) would corrupt re-lock average,
            // placing rover at an interpolated ghost position
            gpsFilterIdx = 0;
            gpsFilterFull = false;
            // v39.0 BUG #2 FIX: Transition to GPS_WAIT for proper state tracking
            // Without this, rover sits in STATE_NAVIGATING with motors off —
            // stuck timer could trigger, no user feedback, state doesn't reflect reality
            if (currentState == STATE_NAVIGATING || currentState == STATE_RTH) {
                currentState = STATE_GPS_WAIT;
                haltMotors();
                stuckCheckStart = 0;
                stuckRecoveryAttempts = 0;
            }
            Serial.println("[GPS] \u26A0\uFE0F GPS data stale (10s). Lock LOST!");
            PLAY(MELODY_GPS_LOST);  // v50.0 Upgrade #4
            sensorHealth.gpsOK = false;   // v44.0: Mark GPS unhealthy
            // v48.0 BUG #2: Saturating increment (matching compassErrors/sonarErrors v45/v47 fixes)
            if (sensorHealth.gpsErrors < 255) sensorHealth.gpsErrors++;
        }

        // v44.0: Update sonar health from ISR readings
        // v45.0 BUG #7 FIX: Use sonarResultISR (raw hardware value) instead of frontDistance.
        // frontDistance is a processed minimum across the front cone and resets to 999
        // at sweep boundaries — causing false sonarErrors++ every cycle. sonarResultISR
        // reflects actual sensor hardware state.
        noInterrupts();
        int lastSonarRaw = sonarResultISR;
        interrupts();
        if (lastSonarRaw < 999 && lastSonarRaw > 0) {
            sensorHealth.sonarOK = true;
            sensorHealth.sonarErrors = 0;
        } else if (millis() - sonarTriggerTime > 500) {
            // No valid sonar reading for 500ms — possibly disconnected
            // v47.0 BUG #3 FIX: Saturating increment (same as compassErrors v45.0 fix).
            // Without this, uint8_t wraps 255→0, causing a false-healthy glitch.
            if (sensorHealth.sonarErrors < 255) sensorHealth.sonarErrors++;
            if (sensorHealth.sonarErrors > 5) sensorHealth.sonarOK = false;
        }

        // ━━━ Compass calibration mode — overrides everything ━━━
        if (compassCalMode) {
            updateCompassCalibration();
            xSemaphoreGive(stateMutex);
            vTaskDelay(10 / portTICK_PERIOD_MS);
            continue;
        }

        // ━━━ Sonar at 10Hz (v31.0: ISR-based non-blocking) ━━━
        if (millis() - lastSonarRead > SONAR_INTERVAL) {
            lastSonarRead = millis();
            
            // v32.0 BUG #1 FIX: Atomic snapshot from ISR (prevents torn reads)
            // ISR can fire between checking sonarNewReading and reading sonarResultISR
            noInterrupts();
            bool gotReading = sonarNewReading;
            int dist = gotReading ? sonarResultISR : frontDistance;  // Keep last good if no new
            sonarNewReading = false;
            interrupts();
            // Timeout protection: if trigger was >30ms ago with no echo, assume clear
            if (!gotReading && (millis() - sonarTriggerTime > 30)) dist = 999;
            
            radarMap[currentRadarIdx] = dist;

            // v47.0 BUG #1 FIX (CRITICAL): Correct frontDistance cone logic — FRESH start per sweep.
            // v46.0 carry-forward initialized frontDistance with prevMinFront BEFORE min()
            // accumulation at indices 6-12. Since min() can only decrease, frontDistance
            // could NEVER recover above the carry-forward value. After first obstacle,
            // frontDistance stayed permanently low → infinite STATE_AVOIDING.
            //
            // Fix: At the FIRST cone index of each sweep direction, replace (not min)
            // frontDistance with the current reading. Subsequent cone indices accumulate
            // via min() against THIS sweep's readings only — no stale carry-forward.
            // Between cone passes (indices 3-5 and 13-15), frontDistance naturally holds
            // the last completed cone's minimum, providing safe carry-forward for the
            // obstacle avoidance check without polluting the next sweep's accumulation.
            if (currentRadarIdx >= 6 && currentRadarIdx <= 12) {
                bool coneStart = (currentRadarIdx == 6 && radarSweepingRight) ||
                                 (currentRadarIdx == 12 && !radarSweepingRight);
                if (coneStart) {
                    frontDistance = dist;  // Fresh start — no carry-forward pollution
                } else {
                    frontDistance = min(frontDistance, dist);  // Accumulate this sweep's minimum
                }
            }

            // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            // v48.1: DUAL SERVO SPLIT SWEEP
            // RIGHT servo (GPIO 13): sweeps indices 9-17 (90°-170°, front-to-LEFT)
            // LEFT servo  (GPIO 15): sweeps indices 0-9  (0°-90°, RIGHT-to-front)
            // Both sweep simultaneously, filling different halves of radarMap[].
            // Side sonar alternates pings with front sonar (200ms per sensor).
            // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

            if (currentState == STATE_MANUAL || currentState == STATE_IDLE ||
                currentState == STATE_EMERGENCY || currentState == STATE_GPS_WAIT) {
                // Passive: center both servos, detach after travel time
                static unsigned long rightCenterReq = 0, leftCenterReq = 0;
                if (rightServoAttached) {
                    radarServo.write(90);  rightRadarIdx = 9;
                    rightCenterReq = millis();  rightServoAttached = false;
                }
                if (leftServoAttached) {
                    radarServoL.write(90); leftRadarIdx = 9;
                    leftCenterReq = millis();   leftServoAttached  = false;
                }
                if (!rightServoAttached && rightCenterReq > 0 && millis() - rightCenterReq > 150) {
                    radarServo.detach();  rightCenterReq = 0;
                }
                if (!leftServoAttached && leftCenterReq > 0 && millis() - leftCenterReq > 150) {
                    radarServoL.detach(); leftCenterReq = 0;
                }
                // v48.1 BUG FIX: Clear stale frontDistance in passive states
                frontDistance = 999;

            } else {
                // Active: sweep both servos in their half-arcs
                if (!rightServoAttached) { radarServo.attach(PIN_SERVO);    rightServoAttached = true; }
                if (!leftServoAttached)  { radarServoL.attach(PIN_SERVO_L); leftServoAttached  = true; }

                // RIGHT servo: bounce between indices 9 and 17 (90°-170°)
                if (rightSweepingLeft) {
                    rightRadarIdx++;
                    if (rightRadarIdx >= 17) rightSweepingLeft = false;
                } else {
                    rightRadarIdx--;
                    if (rightRadarIdx <= 9)  rightSweepingLeft = true;
                }
                radarServo.write(rightRadarIdx * 10);

                // LEFT servo: bounce between indices 0 and 9 (0°-90°)
                if (!leftSweepingRight) {
                    leftRadarIdx--;
                    if (leftRadarIdx <= 0)  leftSweepingRight = true;
                } else {
                    leftRadarIdx++;
                    if (leftRadarIdx >= 9)  leftSweepingRight = false;
                }
                radarServoL.write(leftRadarIdx * 10);

                // currentRadarIdx for telemetry = whichever servo is nearest front (90°)
                currentRadarIdx = (abs(rightRadarIdx - 9) < abs(leftRadarIdx - 9))
                                  ? rightRadarIdx : leftRadarIdx;

                // Update zone distance caches once per sweep end
                if (rightRadarIdx == 9 || leftRadarIdx == 9) updateZoneDistances();
            }

            // ━━━ v48.1: Alternate pings — front sonar one cycle, side sonar next cycle ━━━
            sideAltToggle = !sideAltToggle;
            if (sideAltToggle) {
                triggerSonarPing();      // Front sonar this cycle
                if (sideSonarNewReading) {
                    sideSonarNewReading = false;
                    sideDist = sideSonarResultISR;
                }
            } else {
                triggerSideSonarPing();  // Side sonar this cycle
            }
        }

        // ━━━ Auto-set home base on first GPS lock ━━━
        if (gpsLocked && !homeBaseSet) {
            setHomeBase();
        }

        // ━━━ ENHANCEMENT 4: GPS Dead Reckoning (between GPS updates) ━━━
        // v34.0 BUG #3 FIX: Only apply DR during active navigation (prevents stationary drift)
        // lastGPSSpeedMs persists from last movement — would displace position even while parked
        // v40.0 BUG #1 FIX: Also require motors actually running — GPS stale (3-10s) stops motors
        // via executeNavigation() but state stays NAVIGATING; DR would displace position using
        // stale lastGPSSpeedMs while rover is physically stopped, accumulating 1-10m error
        {
            bool drMotorsRunning = (abs(currentSpeedL) >= MIN_SPEED || abs(currentSpeedR) >= MIN_SPEED);
            // v42.0 BUG #4 FIX: Corrected indentation — body was at same level as 'if'
            if (gpsLocked && drMotorsRunning && (millis() - lastGPSUpdate > 1500) && (millis() - lastDeadReckoning > 500) &&
                (currentState == STATE_NAVIGATING || currentState == STATE_RTH || currentState == STATE_AVOIDING)) {
                // v45.0 BUG #8 FIX: Capture elapsed time BEFORE updating timestamp.
                // Old code set lastDeadReckoning=millis() first, then used hardcoded 0.5s.
                unsigned long drNow = millis();
                float dt = (lastDeadReckoning > 0) ? (drNow - lastDeadReckoning) / 1000.0 : 0.5;
                if (dt > 2.0) dt = 0.5;  // Clamp stale (just started DR or overflow)
                lastDeadReckoning = drNow;
                // v31.0 BUG #5 FIX: Use GPS-calibrated speed instead of linear PWM assumption
                // lastGPSSpeedMs is updated from actual GPS readings during straight navigation
                float speedMs = (lastGPSSpeedMs > 0.1) ? lastGPSSpeedMs :
                    (abs(currentSpeedL) + abs(currentSpeedR)) / 2.0 / 255.0 * MAX_ROVER_SPEED_MS;
                if (speedMs > 0.1) {
                    float headingRad = headingSmoothed * PI / 180.0;
                    // v34.0 BUG #9 FIX: Guard cos(curLat) against zero (division-by-zero at poles)
                    double cosLat = cos(curLat * PI / 180.0);
                    if (cosLat < 0.0001) cosLat = 0.0001;  // Clamp near-zero
                    double dLat = speedMs * dt * cos(headingRad) / 111320.0;
                    double dLng = speedMs * dt * sin(headingRad) / (111320.0 * cosLat);
                    curLat += dLat;
                    curLng += dLng;
                    drActive = true;
                }
            }
        }

        // ━━━ Battery monitoring (every 5 seconds) ━━━
        if (millis() - lastBatteryCheck > 5000) {
            lastBatteryCheck = millis();
            float battV = readBatteryVoltage();
            cachedBatteryVoltage = battV;  // Update cache for motor voltage compensation
            float battPct = battPercentFromVoltage(battV);  // Use cached voltage (no double-read)
            battVoltageHistory[battHistIdx] = battV;
            battTimeHistory[battHistIdx] = millis();
            battHistIdx = (battHistIdx + 1) % 10;
            if (battHistIdx == 0) battHistFull = true;

            if (battHistFull) {
                int oldest = battHistIdx;  
                float vDrop = battVoltageHistory[oldest] - battV;
                float timeDelta = (millis() - battTimeHistory[oldest]) / 60000.0; 
                if (timeDelta > 0 && vDrop > 0.05) {  // v31.0 BUG #7 FIX: require meaningful drop
                    float drainRate = vDrop / timeDelta;  
                    float vRemaining = battV - BATT_EMPTY_VOLTAGE;
                    float rawEstimate = constrain(vRemaining / drainRate, 0.0, 999.0);
                    // v36.0 Enhancement #6: EMA smoothing prevents wild swings from ADC noise
                    if (estimatedMinutesLeft < 0) estimatedMinutesLeft = rawEstimate;  // First reading
                    else estimatedMinutesLeft = estimatedMinutesLeft * 0.7 + rawEstimate * 0.3;
                } else if (vDrop <= 0) {
                    // Battery stable or charging (solar) — report max time
                    estimatedMinutesLeft = 999;
                }
            }

            // v48.0 Minor #2: Implement batteryOK (was dead field — never set after init)
            sensorHealth.batteryOK = (battV > BATT_EMPTY_VOLTAGE);

            if (battPct <= BATT_CRITICAL_THRESHOLD && currentState != STATE_RTH && currentState != STATE_IDLE) {
                triggerAutoRTH("CRITICAL BATTERY");
            } else if (battPct <= BATT_LOW_THRESHOLD && !batteryWarned) {
                batteryWarned = true;
                Serial.printf("[BATT] ⚠️ LOW: %.1f%% (~%.0f min left)\n", battPct, estimatedMinutesLeft);
                PLAY(MELODY_LOW_BATTERY);  // v50.0 Upgrade #4
            }
            // v37.0 BUG #4 FIX: Hysteresis on battery warning clear threshold
            // ADC noise causes battPct to bounce ±2% — clear only 5% above warn level
            if (battPct > BATT_LOW_THRESHOLD + 5) batteryWarned = false;
        }

        // ━━━ Geofence check ━━━
        // v33.0 BUG #6 FIX: Exclude STATE_RTH from geofence check (rover already heading home)
        // v37.0 BUG #3 FIX: Also exclude STATE_GPS_AVERAGE — rover is stationary during averaging,
        // GPS noise on individual readings could trigger false geofence breach
        if ((currentState == STATE_NAVIGATING || currentState == STATE_AVOIDING) && !checkGeofence()) {
            PLAY(MELODY_GEOFENCE);  // v50.0 Upgrade #4
            triggerAutoRTH("GEOFENCE BREACH");
        }

        // ━━━ Dead Man's Switch (FIRE-AND-FORGET AWARE) ━━━
        if (serverConnected && millis() - lastServerMsg > HEARTBEAT_TIMEOUT) {
            serverConnected = false;
            socketIOHandshake = false;
            
            if (currentState == STATE_NAVIGATING || currentState == STATE_RTH ||
                currentState == STATE_AVOIDING || currentState == STATE_GPS_AVERAGE) {
                // 🚀 FIRE-AND-FORGET: Do NOT trigger RTH — the rover has breadcrumbs loaded.
                // Let the local GPS/compass/PID loop keep driving to the target.
                Serial.println("[AUTONOMY] ⚠️ Heartbeat lost, but mission active. Continuing blind.");
                // Don't break — fall through to normal state machine
            } else if (currentState == STATE_MANUAL) {
                Serial.println("[SAFETY] 🛑 Heartbeat lost in Manual mode. Stopping.");
                haltMotors();
                currentState = STATE_IDLE;
                xSemaphoreGive(stateMutex);
                vTaskDelay(10 / portTICK_PERIOD_MS);
                continue;
            } else if (gpsLocked && homeBaseSet) {
                Serial.println("[SAFETY] ⚠️ Heartbeat lost — INITIATING DEAD-MAN'S RTH");
                triggerAutoRTH("WIFI SEVERED");
                xSemaphoreGive(stateMutex);
                vTaskDelay(10 / portTICK_PERIOD_MS);
                continue;
            } else {
                // v44.0 BUG #7 FIX: Cancel calibration if heartbeat lost while spinning.
                // Without this, compassCalMode stays true — the rover continues the 15s
                // calibration spin even after haltMotors(), because compassCalMode=true
                // overrides the state machine. The garbage data from the interrupted spin
                // would overwrite NVS calibration.
                if (compassCalMode) {
                    compassCalMode = false;
                    Serial.println("[SAFETY] Cal aborted — heartbeat lost");
                }
                Serial.println("[SAFETY] ⚠️ Heartbeat lost — No GPS. Stopping.");
                haltMotors();
                missionActive = false;
                breadcrumbMode = false;
                isRTHActive = false;  // v41.0 BUG #5 FIX: Clear stale RTH flag
                currentState = STATE_IDLE;
                xSemaphoreGive(stateMutex);
                vTaskDelay(10 / portTICK_PERIOD_MS);
                continue;
            }
        }

        // ━━━ GPS Wait state ━━━
        // v34.0 BUG #8 FIX: Timeout GPS_WAIT after 60s (prevents infinite wait if GPS never locks)
        // v41.0 BUG #1 FIX: gpsWaitStart moved to file scope (was static local — new missions couldn't reset it)
        if (currentState == STATE_GPS_WAIT) {
            if (gpsWaitStart == 0) gpsWaitStart = millis();
            if (gpsLocked) {
                gpsWaitStart = 0;
                currentState = isRTHActive ? STATE_RTH : STATE_NAVIGATING;
                Serial.printf("[NAV] GPS locked -> Starting %s!\n", isRTHActive ? "RTH" : "navigation");
            } else if (millis() - gpsWaitStart > 60000) {
                // GPS never locked after 60s — cancel mission and notify dashboard
                gpsWaitStart = 0;
                currentState = STATE_IDLE;
                missionActive = false;
                breadcrumbMode = false;
                isRTHActive = false;
                haltMotors();
                sendSocketIO("mission-update", "{\"status\":\"FAILED\",\"reason\":\"GPS timeout (60s)\"}");
                Serial.println("[NAV] ❌ GPS_WAIT timeout (60s). Mission cancelled.");
                PLAY(MELODY_ESTOP);
            }
            xSemaphoreGive(stateMutex);
            vTaskDelay(10 / portTICK_PERIOD_MS);
            continue;
        } else {
            gpsWaitStart = 0;  // Reset timer when not in GPS_WAIT
        }

        // ━━━ STATE MACHINE ━━━
        switch (currentState) {
            case STATE_IDLE:
            case STATE_CALIBRATING:
                break;

            // v31.0 BUG #8 FIX: Emergency state auto-timeout (exits to IDLE after 10s)
            case STATE_EMERGENCY:
                if (emergencyStartTime == 0) emergencyStartTime = millis();
                if (millis() - emergencyStartTime > EMERGENCY_TIMEOUT) {
                    currentState = STATE_IDLE;
                    emergencyStartTime = 0;
                    Serial.println("[SAFETY] E-Stop auto-timeout. State -> IDLE. Send 'RESET' or reconnect.");
                }
                break;

            case STATE_MANUAL:
                if (millis() - lastManualCommandTime > MANUAL_TIMEOUT) {  // v50.0 Upgrade #3
                    Serial.println("[SAFETY] 🛑 Manual control timeout! Stopping.");
                    haltMotors();
                    currentState = STATE_IDLE;
                }
                break;

            case STATE_NAVIGATING:
            case STATE_RTH:
                // v31.0 ENHANCEMENT D: Sonar hysteresis — use OBS_AVOID_ENTER instead of OBS_DANGER
                // v50.0 Upgrade #6: Include side sonar in avoidance logic
                if (frontDistance < OBS_AVOID_ENTER || sideDist < OBS_AVOID_ENTER) {
                    preAvoidState = currentState;  // Save state (RTH or NAVIGATING)
                    currentState = STATE_AVOIDING;
                    avoidanceStartTime = millis();  // v44.0 BUG #2 FIX: Start timeout clock
                    // v34.0 BUG #2 FIX: Flush stale radar map from passive state
                    // Indices 3-8, 10-15 hold old data when servo was centered — could steer into obstacles
                    for (int i = 0; i < 18; i++) radarMap[i] = frontDistance;  // Seed with current front reading
                    // v35.0 BUG #7 FIX: Reset sweep to center for predictable scan start
                    currentRadarIdx = 9;
                    radarSweepingRight = true;
                    Serial.printf("[NAV] Obstacle at F:%dcm S:%dcm - Evasion mode\n", frontDistance, sideDist);
                    
                    // v32.0 BUG #11: Removed duplicate obstacle save — executeObstacleAvoidance()
                    // handles it with 2s debounce. Double-save creates stale duplicate entries.
                    break;
                }

                // Stuck Detection
                {
                    // v36.0 BUG #5 FIX: Check GPS speed age — stale speed (30s old) could
                    // report 0 from last stationary state, triggering false stuck detection
                    float gpsSpeed = (gps.speed.isValid() && gps.speed.age() < GPS_STALE_TIMEOUT)
                                     ? gps.speed.mps() : 0.0;
                    // v30.4 FIX: >= not > (motors AT MIN_SPEED are still running)
                    bool motorsRunning = (abs(targetSpeedL) >= MIN_SPEED || abs(targetSpeedR) >= MIN_SPEED);
                    if (motorsRunning && gpsSpeed < STUCK_SPEED_THRESH && gpsLocked) {
                        if (stuckCheckStart == 0) stuckCheckStart = millis();
                        if (millis() - stuckCheckStart > STUCK_TIMEOUT) {
                            stuckRecoveryAttempts++;
                            Serial.printf("[STUCK] 🚧 STUCK DETECTED! Recovery attempt %d/%d\n", stuckRecoveryAttempts, STUCK_MAX_RETRIES);

                            if (stuckRecoveryAttempts > STUCK_MAX_RETRIES) {
                                if (currentState == STATE_RTH) {
                                    // During safety RTH, never give up — emit distress and retry
                                    stuckRecoveryAttempts = 0;
                                    PLAY(MELODY_ESTOP);
                                    Serial.println("[STUCK] \xF0\x9F\x9A\xA8 RTH stuck! Resetting retries \xe2\x80\x94 must reach home.");
                                } else {
                                    haltMotors();
                                    currentState = STATE_IDLE;
                                    missionActive = false;
                                    // v34.0 BUG #7 FIX: Full state cleanup on stuck give-up
                                    breadcrumbMode = false;
                                    isRTHActive = false;
                                    resetNavigationState();  // v47.0: DRY helper
                                    // v35.0 BUG #8 FIX: Include distance traveled in stuck report
                                    {
                                        StaticJsonDocument<128> stuckDoc;
                                        stuckDoc["status"] = "STUCK";
                                        stuckDoc["reason"] = "Max recovery attempts exceeded";
                                        stuckDoc["distance"] = totalDistanceTraveled;
                                        char stuckBuf[128];
                                        serializeJson(stuckDoc, stuckBuf, sizeof(stuckBuf));
                                        sendSocketIO("mission-update", stuckBuf);
                                    }
                                    PLAY(MELODY_ESTOP);
                                }
                            } else {
                                // v30.2 FIX: Set target+current to prevent ramp override in eliteDelay
                                setMotorTarget(-CRUISE_SPEED, -CRUISE_SPEED);
                                currentSpeedL = -CRUISE_SPEED; currentSpeedR = -CRUISE_SPEED;
                                applyMotors(-CRUISE_SPEED, -CRUISE_SPEED);
                                eliteDelay(600);
                                if (stuckRecoveryAttempts % 2 == 0) {
                                    setMotorTarget(TURN_SPEED, -TURN_SPEED);
                                    currentSpeedL = TURN_SPEED; currentSpeedR = -TURN_SPEED;
                                    applyMotors(TURN_SPEED, -TURN_SPEED);
                                } else {
                                    setMotorTarget(-TURN_SPEED, TURN_SPEED);
                                    currentSpeedL = -TURN_SPEED; currentSpeedR = TURN_SPEED;
                                    applyMotors(-TURN_SPEED, TURN_SPEED);
                                }
                                eliteDelay(500);
                                haltMotors();
                                // v41.0 BUG #4 FIX: Reset PID state after stuck recovery maneuver
                                // prevHeadingError is stale from pre-stuck heading — causes
                                // derivative spike on first PID call after 1.1s maneuver
                                prevHeadingError = 0;
                                prevPIDTime = 0;
                                PLAY(MELODY_STUCK);  // v50.0 Upgrade #4
                            }
                            stuckCheckStart = 0;  
                            break;
                        }
                    } else {
                        stuckCheckStart = 0;  
                        stuckRecoveryAttempts = 0;
                    }
                }

                executeNavigation();
                break;

            case STATE_AVOIDING:
                executeObstacleAvoidance();
                break;
            case STATE_GPS_AVERAGE:
                executeGPSAverage();
                break;
        }

        xSemaphoreGive(stateMutex);
        vTaskDelay(20 / portTICK_PERIOD_MS); // Give CPU some breathing room
    }
}

void loop() {
    esp_task_wdt_delete(NULL);  // Unsubscribe from WDT before deletion (prevents 30s panic reboot)
    vTaskDelete(NULL); // FreeRTOS replaces the Arduino loop with NetworkBrain and LizardBrain
}
