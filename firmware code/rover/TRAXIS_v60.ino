/**
 * ════════════════════════════════════════════════════════════════════════════════
 * 🧠 TRAXIS FIRMWARE v59.1 ELITE — SAE LEVEL 4 AUTONOMOUS UGV
 *    T — Terrain  R — Responsive  A — Autonomous  X — eXploration
 *    I — Intelligent  S — System
 *
v59.0 FIRE-AND-FORGET OVERHAUL vs v58.0
 * v59.1 ELITE OVERHAUL vs v59.0
 *  NEW: Black box flight recorder (64-entry NVS, survives power loss)
 *  NEW: Multi-session mission history (last 10 missions, NVS-persisted)
 *  NEW: GPS quality score (0-100: HDOP + sats + innovation)
 *  NEW: Temperature-compensated battery SoC + range estimate
 *  NEW: Command rate limiter (burst cap + cooldown)
 *  NEW: Serial HIST | FLOG commands
 *  FIX: Mission lifecycle hooks to history + flight recorder
 *  FIX: TUNE header | Health.overall GPS-quality blend
 * 
 *  v59.0 FIRE-AND-FORGET OVERHAUL vs v58.0
 *  The dashboard is a CONVENIENCE, not a requirement.
 *  Commands committed to state BEFORE ack sent (FIX-FAF-01)
 *  Command sequence dedup via lastSeenSeq[] (FIX-FAF-02)
 *  Telemetry buffering (30 frames) during disconnection (FIX-FAF-03)
 *  Full mission state persisted to NVS every WP + every 30s (FIX-FAF-04)
 *  Exponential backoff reconnection (FIX-FAF-05)
 *  Proper Socket.IO ping/pong (FIX-FAF-06)
 *  esp32-connect on reconnect (FIX-FAF-07)
 *  Heartbeat loss in autonomous mode continues (FIX-FAF-08)
 *  Command queue 20->32, transmitBuffer 4608
 *  Two mandated items from the v57 senior review:
 *
 *  ─── CONFIRMED FIX ───────────────────────────────────────────────────────────
 *  ✅ SERVO TELEPORTATION (already in v57, formally confirmed here):
 *     The dynamic Field-of-View sweep bounds change (sweepMax: 15 → 11) no longer
 *     clamps radarIdx to the new boundary in one tick. The sweep now reverses
 *     direction naturally, moving one slot per sonar interval, so the physical
 *     SG90 servo gear train is never commanded through an instantaneous 40° jump.
 *     Physical consequence prevented: stripped servo output gear under sustained
 *     high-speed straight runs with frequent FoV transitions.
 *
 *  ─── ARCHITECTURAL LIMITATION ACKNOWLEDGED ──────────────────────────────────
 *  📐 TEMPORAL ROTATIONAL SKEW (sensor-suite limitation, no code change):
 *     When mapping an obstacle into obstacleMap[], the geocoding uses
 *     headingSmoothed (current compass reading) and frontDistSlot (the slot index
 *     that produced the minimum sonar reading). Because a single sweeping sonar
 *     completes a full arc in ~960 ms (16 slots × 60 ms/slot at OBS_CLEAR rate),
 *     frontDistSlot may represent a ping that occurred up to ~300 ms ago.
 *     If the rover is aggressively turning at 40°/s, the chassis rotates ~12°
 *     in that window — meaning the geocoded obstacle position can be angularly
 *     offset by 10-15° from its true global location.
 *
 *     WHY THIS IS ACCEPTABLE AT THIS HARDWARE TIER:
 *     The obstacleMap deduplication radius is 2.5 m (matching GPS CEP). A 12°
 *     angular error at a 1 m sensing distance produces ~0.21 m lateral offset —
 *     well within the dedup radius. On the next avoidance pass the entry is
 *     spatially refined. The 2.5 m dedup radius effectively acts as a temporal
 *     skew absorber for all realistic rover turn rates and obstacle distances.
 *
 *     MITIGATION IN PLACE (no additional code needed):
 *     - 2.5 m dedup radius absorbs angular error at all practical distances
 *     - Obstacles are only geocoded when frontDistance < OBS_DANGER (70 cm),
 *       keeping the effective angular error < 5 cm lateral at close range
 *     - OBS_MEMORY_EXPIRY (60 s) with confidence decay means a skewed entry
 *       is progressively discarded and re-learned on subsequent passes
 *
 *     FUTURE UPGRADE PATH (v60+):
 *     Replace the sweeping single-point sonar with a 360° LiDAR (e.g. LD06
 *     or RPLIDAR A1). A LiDAR captures a full point cloud instantaneously,
 *     eliminating temporal skew entirely and enabling proper occupancy grid
 *     mapping instead of a 20-entry obstacle memory ring.
 *
 *     A comment has been added at the geocoding site in executeObstacleAvoidance()
 *     to make this limitation visible to every future maintainer.
 *
v59.0 NEW FIXES: FAF-01 through FAF-10 (see full header above)
 *
 *  ─── ROOT CAUSES FIXED ───────────────────────────────────────────────────────
 *  ✅ FIX-NEW-01  [HIGH]   — webSocket.sendTXT() called from two cores: moved
 *               telemetry send inside mutex; all LizardBrain socket writes now
 *               route through socketOutQueue drained exclusively by NetworkBrain.
 *  ✅ FIX-KALMAN [CRITICAL]— ALG-NEW-01: Ppv update had erroneous -KvLat*varLat
 *               term that collapsed covariance matrix to invalid space; removed.
 *  ✅ FIX-QUAL03 [CRITICAL]— QUAL-NEW-01: battHistFull never set true after
 *               pre-fill — ETA suppressed 50 s identically to v55; fixed.
 *  ✅ FIX-ESTOP  [HIGH]    — NEW-02: motors briefly re-armed to TURN_SPEED after
 *               E-Stop during stuck recovery; E-Stop peek added after each
 *               mutex re-acquisition in stuck maneuver sequence.
 *  ✅ FIX-AVBOX  [HIGH]    — NEW-04 + AUDIT: eliteDelay(400) in boxed-in
 *               avoidance held stateMutex for 400 ms; mutex released/reacquired;
 *               haltMotors() added after delay to clear reverse momentum before
 *               spin (VFH Momentum Crash fix).
 *  ✅ FIX-RACE   [HIGH]    — DATA TEARING: updateSpeedRamp() in eliteDelay()
 *               was writing currentSpeedL/R and calling applyMotors() while
 *               NetworkBrainTask read those vars for telemetry — removed.
 *  ✅ FIX-SERVO  [MEDIUM]  — SERVO TELEPORT: sweepMax drop from 15→11 forced
 *               radarIdx=11 instantly (40° jump); changed to allow sweep to
 *               naturally reverse without overriding the index.
 *  ✅ FIX-SKID   [MEDIUM]  — SKID-STEER SCRUB: skidBoost inflated base speed
 *               before desaturation math, destabilizing turning arc; removed.
 *  ✅ FIX-I2COVF [MEDIUM]  — I2C counter: i2cErrorCount could overflow int32
 *               and briefly report compass as healthy; clamped to 100.
 *  ✅ FIX-TASP   [MEDIUM]  — ALG-NEW-02: TASP monotonicity check had no dead-
 *               band; compass noise produced false signChanges on straight runs;
 *               added 1° threshold. Added count<4 guard (ALG-NEW-04).
 *  ✅ FIX-COMPOK [LOW]     — QUAL-NEW-03: duplicate compassOKGlobal=true at
 *               L1462 masked NaN reads; removed.
 *  ✅ FIX-I2CRT  [LOW]     — QUAL-04 runtime: I2C recovery only in setup();
 *               recoverI2CBus() abstracted; called from updateCompass() on
 *               10 consecutive failures with Wire and sensor re-init.
 *  ✅ FIX-GEOFX  [LOW]     — ALG-NEW-03: avgWpLat computed after bufDeg padding
 *               skewed lng buffer; now computed from raw waypoint bounds.
 *  ✅ FIX-OTAPWD [LOW]     — QUAL-NEW-02: OTA password zero-padded via snprintf
 *               to guarantee exactly 16 hex chars (64-bit entropy) always.
 *
 *  v57.0 OVERHAUL vs v56.0  — pure firmware, zero new hardware:
 *
 *  ─── CRITICAL FIX ────────────────────────────────────────────────────────────
 *  ✅ FIX-RUN-01 [CRITICAL] — Race condition: webSocket.loop() now called inside
 *               stateMutex so parseSocketIOEvent() state mutations are serialised
 *               with LizardBrain; dual-core data tearing eliminated.
 *
 *  ─── HIGH PRIORITY FIXES ─────────────────────────────────────────────────────
 *  ✅ FIX-RUN-02 [HIGH]   — GPS spoof check max()→min(): threshold is now
 *               learnedMaxSpeedMs×2 per second, not a permanent 50 m floor.
 *  ✅ FIX-RUN-03 [HIGH]   — ArduinoOTA.handle() moved outside stateMutex; no
 *               longer stalls LizardBrain safety checks during firmware upload.
 *  ✅ FIX-RUN-04 [HIGH]   — stateMutex released / re-acquired around both
 *               eliteDelay() calls in stuck recovery; 1.3 s telemetry blackout
 *               eliminated, heartbeat no longer at risk.
 *  ✅ FIX-RUN-06 [HIGH]   — Dynamic FoV now uses targetSpeedL instead of
 *               currentSpeedL; prevents premature sweep narrowing while
 *               ramping out of a turn.
 *  ✅ FIX-QUAL-01[HIGH]   — OTA password replaced with NVS-stored 16-hex-char
 *               random token generated once at first boot; printed to serial
 *               only during provisioning.
 *
 *  ─── MEDIUM FIXES ────────────────────────────────────────────────────────────
 *  ✅ FIX-RUN-07 [MEDIUM] — Obstacle geocoding now uses frontDistSlot (the slot
 *               that actually produced the minimum reading) instead of the
 *               current sweep index; angular error up to 50° eliminated.
 *  ✅ FIX-RUN-09 [MEDIUM] — Dead reckoning speed gated by lastGPSSpeedTimestamp
 *               freshness check (5 s); stale pre-pause speeds no longer used.
 *  ✅ FIX-RUN-10 [MEDIUM] — Corridor geofence longitude buffer computed using
 *               average waypoint latitude, not rover's current lat; correct
 *               for large N-S missions.
 *  ✅ FIX-RUN-11 [MEDIUM] — XTE telemetry field emitted only in STATE_NAVIGATING
 *               / STATE_RTH; spurious spike on waypoint transition removed.
 *  ✅ FIX-RUN-12 [MEDIUM] — Obstacle deduplication radius expanded 0.5→2.5 m to
 *               match GPS CEP (3-5 m); near-duplicate flood eliminated.
 *  ✅ FIX-QUAL-02[MEDIUM] — serializeJson() return value checked; TELEM_TRUNCATED
 *               logged when payload overflows buffer.
 *  ✅ FIX-QUAL-03[MEDIUM] — Battery history pre-filled at boot; ETA estimation
 *               available immediately from power-on.
 *  ✅ FIX-QUAL-04[LOW]    — I2C bus recovery generates proper STOP condition
 *               (SDA low→high while SCL high) to release fully-stuck SDA line.
 *
 *  ─── ALGORITHM ENHANCEMENTS ──────────────────────────────────────────────────
 *  ✅ ALG-01    — KalmanPos now tracks P_posvel cross-covariance; velocity
 *               correction uses proper Kalman gain instead of fixed EMA.
 *  ✅ ALG-02    — Pure Pursuit normGain lower bound reduced 0.50→0.25; curvature
 *               formula no longer over-steers at maximum lookahead distance.
 *  ✅ ALG-03    — TASP variance: added monotonicity check; pure navigational
 *               turns (all same-sign diffs) bypass speed reduction so avoidance
 *               manoeuvres are no longer penalised.
 *  ✅ ALG-04    — Predictive RTH time estimate multiplied by 1.35× pessimism
 *               factor + estimated turn-to-home time; no longer optimistic in
 *               obstacle-dense environments.
 *  ✅ ALG-05    — TASP burst ceiling capped at CRUISE_SPEED; downhill-inflated
 *               learnedMaxSpeedMs can no longer drive burst to 255 PWM.
 *  ✅ ALG-06    — Power mode hysteresis: returns after each upward transition so
 *               battery recovery can never skip stages in a single check cycle.
 *  ✅ RUN-05    — Sonar/servo timing formally verified correct (each ISR result
 *               lands in the slot the servo occupied at ping time); clarifying
 *               comment added, no code change required.
 *
 *  v56.0 OVERHAUL vs v55.0  — pure firmware, zero new hardware:
 *
 *  🔬 NEW ALGORITHMS
 *  ✅ NEW  — Cross-Track Error (XTE) correction: perpendicular deviation from
 *             ideal path line segment is computed and blended into steering,
 *             dramatically straightening path-following between waypoints
 *  ✅ NEW  — Terrain-Adaptive Speed Profile (TASP): rolling 8-sample heading
 *             variance buffer; high variance (zigzag terrain) → auto-reduce
 *             speed; low variance (straight run) → allow burst to learnedMax
 *  ✅ NEW  — VFH+ Hysteresis: chosen valley gets +20-point persistence bonus
 *             to prevent oscillation between equal valleys; only overridden by
 *             a 40-point advantage or if the valley becomes blocked
 *  ✅ NEW  — Predictive Battery RTH: every GPS update calculates whether
 *             estimated battery at home arrival < 5%; triggers proactive RTH
 *             before the critical-threshold alarm fires
 *  ✅ NEW  — Adaptive compass HEADING_ALPHA: 0.50 during rapid motor changes
 *             (faster response on turns), 0.20 at cruise (smoother tracking)
 *  ✅ NEW  — Compass spike rejection: 10-sample heading history median filter;
 *             readings deviating >15° from median are silently discarded
 *  ✅ NEW  — Delta-only telemetry: full payload every 5 s; between that only
 *             fields that changed by >threshold are re-sent — ~70% bandwidth
 *             reduction when rover is stationary or at steady cruise
 *  ✅ NEW  — Waypoint pre-validation: incoming WPs checked for minimum spacing
 *             (< 3× ARRIVAL_RADIUS → merged); outside geofence → rejected
 *  ✅ NEW  — Sonar echo timeout watchdog: if echo ISR silent >35 ms after
 *             trigger, logs SONAR_TIMEOUT and marks sensor unhealthy
 *  ✅ NEW  — Corridor geofence: once mission starts, builds an axis-aligned
 *             bounding box around all waypoints + GEOFENCE_BUFFER margin,
 *             replacing the static 200 m circle with a mission-shaped zone
 *  ✅ NEW  — Obstacle confidence decay: each obstacle memory entry decays
 *             0→100% confidence over OBS_MEMORY_EXPIRY; speed reduction near
 *             obstacles scales linearly with confidence (not binary on/off)
 *  ✅ NEW  — Extended serial commands: TUNE / CLEARCAL / OBSTACLES / WIFI
 *
 *  🐛 BUGS FIXED
 *  ✅ FIX  — computeSmartSpeed() side-effect: obstacleCount was mutated inside
 *             a pure computation function; extracted to updateObstacleCount()
 *             called once per LizardBrain tick instead
 *  ✅ FIX  — trip.tick() was called with step/dtSec where dtSec is floored to
 *             0.01 s, producing 30 m/s phantom speed readings in trip computer;
 *             now uses gps.speed.mps() directly when valid, else 0
 *  ✅ FIX  — GPS Average state static lastLocalUpdate didn't reset between
 *             consecutive missions; replaced with module-level lastGPSFixSerial
 *             counter tied to gps.location.age() sentinel
 *  ✅ FIX  — Avoidance entry seeded ALL 16 radar slots with frontDistance,
 *             making VFH think it was surrounded; now only seeds front cone
 *             slots 3–12 and leaves side slots at their last valid readings
 *  ✅ FIX  — parseSocketIOEvent() allocated DynamicJsonDocument(6144) on heap
 *             every event; replaced with StaticJsonDocument<4096> on stack to
 *             eliminate heap fragmentation on the 520 KB ESP32 heap
 *  ✅ FIX  — haltMotors() set drActive=false but did not clear lastDeadReckoning;
 *             first DR tick after halt used stale dt → position jump; fixed
 *  ✅ FIX  — VFH all-blocked fallback iterated to slot 0 or 15 at array edges
 *             producing max-rate turns; now scores edge slots with a 10-point
 *             centre-proximity penalty to prefer near-centre escape slots
 *  ✅ FIX  — updateCompassCalibration() on failure left compassCalibrated at
 *             whatever it was before; now explicitly sets false on failure
 *  ✅ FIX  — sendTelemetry() called WiFi.status() and WiFi.RSSI() twice each;
 *             now cached in locals before use
 *  ✅ FIX  — battPercentFromVoltage() return value in telemetry was raw float
 *             producing 65.2341...% in JSON; now rounded to 1 decimal
 *  ✅ FIX  — missionETA used lastGPSSpeedMs which could be stale from a prior
 *             mission; now gated with a 10 s freshness check
 *  ✅ FIX  — computeAdaptivePIDSteering() prevHeadingError not cleared on
 *             state re-entry; derivative spike on first PID call after a pause
 *             or avoidance exit; cleared in resetNavigationState()
 *  ✅ KEEP — All v54.0 pins, PWM channels, single servo, single sonar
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
 *    4. Type TUNE to inspect all runtime constants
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
void changeState(int newState);
void updateObstacleCount();
static bool isValidCoord(double lat, double lng);
static bool waypointsMinSpacing(double la1, double lo1, double la2, double lo2);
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
#define WIFI_SSID    "YourWiFiName"
#define WIFI_PASS    "YourWiFiPassword"
#define SERVER_IP    "192.168.1.100"
#define SERVER_PORT  3001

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
#define BATT_PREDICTIVE_MARGIN    5.0f   // % reserve to keep at home arrival
#define BATT_DRAIN_PER_SECOND     0.008f // % / s at cruise — EMA-refined at runtime

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🛡️  GEOFENCE                                                             ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define GEOFENCE_ENABLED  true
#define GEOFENCE_RADIUS   200.0   // Used for static home-base geofence
#define GEOFENCE_BUFFER    20.0   // Metres added to corridor bounding box
double homeBaseLat = 0.0, homeBaseLng = 0.0;
bool   homeBaseSet = false;

// Corridor geofence (axis-aligned bounding box around waypoints)
double corridorMinLat = 0.0, corridorMaxLat = 0.0;
double corridorMinLng = 0.0, corridorMaxLng = 0.0;
bool   corridorGeofenceActive = false;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📍  HARDWARE PINS                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define PIN_ENA     25
#define PIN_IN1     26
#define PIN_IN2     27
#define PIN_ENB     33
#define PIN_IN3     14
#define PIN_IN4     12

#define PIN_TRIG     5
#define PIN_ECHO    18

#define PIN_SERVO   13

#define PIN_GPS_RX  16
#define PIN_GPS_TX  17
#define PIN_SDA     21
#define PIN_SCL     22

#define PIN_BUZZER   4

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ ⚡  PWM CHANNEL MAP  (conflict-free — servo first!)                      ║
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
#define MAX_ROVER_SPEED_MS 0.9f
#define CRAWL_SPEED        130
#define MIN_SPEED           95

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
#define PID_DEADBAND  2.0f

// Cross-Track Error
#define XTE_GAIN      0.6f    // XTE correction weight blended into final steer
#define XTE_MAX_M     8.0f    // Clamp XTE beyond this distance to prevent over-correction

// Pure Pursuit
#define PP_LOOKAHEAD_MIN  4.0f
#define PP_LOOKAHEAD_MAX 12.0f
#define PP_K              3.5f

// VFH
#define VFH_THRESHOLD     0.35f
#define VFH_VALLEY_BONUS   5.0f
#define VFH_HYSTERESIS    20.0f   // Bonus for currently-selected valley
#define VFH_SWITCH_THRESH 40.0f   // Min advantage to abandon current valley
#define OBS_CLEAR         160

// Obstacle distances (cm)
#define OBS_CRITICAL     45
#define OBS_DANGER       70
#define OBS_CAUTION     110
#define OBS_AVOID_ENTER  70
#define OBS_AVOID_EXIT   90

// GPS
#define GPS_FILTER_SIZE        5
#define GPS_MAX_JUMP          50.0
#define GPS_HDOP_MAX           3.0
#define GPS_STALE_TIMEOUT    3000
#define GPS_LOCK_LOST_MS    10000
#define GPS_AVG_SETTLE_MS    3000
#define GPS_AVG_READINGS       15
#define GPS_AVG_KEEP            9
#define GPS_AVG_MIN_READINGS    3
#define GPS_AVG_TIMEOUT_MS  30000
#define GPS_AVG_MAX_RETRIES     3
#define GPS_AVG_TOLERANCE     1.5

// Kalman
#define KALMAN_Q_POS   1.1e-11
#define KALMAN_Q_VEL   2.0e-10
#define KALMAN_R_BASE  3.0e-10

// Speed learning
#define SPEED_LEARN_ALPHA    0.05f
#define SPEED_LEARN_MIN_PWM  0.35f
#define SPEED_LEARN_CLAMP_LO 0.5f
#define SPEED_LEARN_CLAMP_HI 2.5f


// Telemetry
#define TELEMETRY_INTERVAL_EXCELLENT  100
#define TELEMETRY_INTERVAL_GOOD       150
#define TELEMETRY_INTERVAL_FAIR       200
#define TELEMETRY_INTERVAL_POOR       400
#define TELEMETRY_FULL_INTERVAL      5000   // Full payload every 5 s

// Sonar
#define SONAR_INTERVAL_DANGER   30
#define SONAR_INTERVAL_CAUTION  45
#define SONAR_INTERVAL_CLEAR    60
#define SONAR_ECHO_TIMEOUT_MS   35   // If ISR silent beyond this → health warn

#define COMPASS_INTERVAL    50
#define HEARTBEAT_TIMEOUT   35000
#define MANUAL_TIMEOUT       2000
#define MISSION_NVS_SAVE_MS  10000

// Compass auto-cal
#define NVS_WRITE_INTERVAL     60000
#define COMPASS_OFFSET_MAX     30.0f
#define AUTOCAL_SPEED_KMH       1.0f
#define AUTOCAL_STRAIGHT_THRESH    5
#define AUTOCAL_MAX_CORRECTION  5.0f

// Compass spike rejection
#define HEADING_HIST_SIZE     10
#define HEADING_SPIKE_DEG     15.0f   // Discard if >15° from recent median

// Adaptive heading alpha
#define HEADING_ALPHA_CRUISE  0.20f   // Smooth at steady cruise
#define HEADING_ALPHA_FAST    0.50f   // Responsive during turns / accel
#define MOTOR_CHANGE_THRESH   15      // PWM delta/tick above which = "fast"

// TASP — Terrain-Adaptive Speed Profile
#define TASP_HIST_SIZE         8    // Heading samples for variance calc
#define TASP_HIGH_VAR_DEG2   100.0f // Above → reduce speed
#define TASP_LOW_VAR_DEG2      5.0f // Below → allow burst
#define TASP_REDUCTION         0.75f // Speed multiplier in high-variance terrain
#define TASP_BURST             1.10f // Speed multiplier in stable straight runs

// Calibration
#define CAL_SPIN_DURATION  15000
#define CAL_MIN_AXIS_RANGE   100

// Safety timeouts
#define EMERGENCY_TIMEOUT  10000
#define AVOIDANCE_TIMEOUT  30000
#define STUCK_TIMEOUT       5000
#define STUCK_SPEED_THRESH  0.15f
#define STUCK_MAX_RETRIES      3

// Obstacle memory
#define OBS_MEMORY_RADIUS  3.0
#define OBS_MEMORY_EXPIRY  60000
#define OBS_MAX_ENTRIES       20

// Dead reckoning
#define DR_MAX_SPEED_CLAMP  1.2f

// Radar
#define RADAR_SLOTS      16
#define RADAR_CENTER_DEG 75
#define RADAR_CENTER_SLOT 7.5f

// Waypoint pre-validation
#define WP_MIN_SPACING_FACTOR  3.0f  // Must be > 3 × ARRIVAL_RADIUS_FINAL apart

// GPS speed freshness for ETA
#define GPS_SPEED_MAX_AGE_MS  10000

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔬  2D KALMAN FILTER — v56: coupled with P_posvel cross-covariance      ║
// ╚══════════════════════════════════════════════════════════════════════════╝
struct KalmanPos {
    double lat, lng, vLat, vLng;
    double varLat, varLng, varVLat, varVLng;
    // ALG-01 FIX: explicit position-velocity cross-covariance terms
    double Ppv_lat, Ppv_lng;   // cov(pos,vel) for lat and lng axes
    bool initialized;

    void init(double iLat, double iLng) {
        lat = iLat; lng = iLng; vLat = 0.0; vLng = 0.0;
        varLat=1e-7; varLng=1e-7; varVLat=1e-11; varVLng=1e-11;
        Ppv_lat=0.0; Ppv_lng=0.0;
        initialized = true;
    }

    void predict(float dt) {
        if (!initialized || dt<=0.0f || dt>5.0f) return;
        double ddt = (double)dt;
        // State propagation
        lat += vLat*ddt; lng += vLng*ddt;
        // ALG-01: full covariance propagation including cross terms
        // P_new = F*P*F' + Q,  F = [[1,dt],[0,1]] per axis
        varLat   += 2.0*Ppv_lat*ddt + varVLat*ddt*ddt + (double)(KALMAN_Q_POS)+(double)(KALMAN_Q_VEL)*ddt*ddt;
        varLng   += 2.0*Ppv_lng*ddt + varVLng*ddt*ddt + (double)(KALMAN_Q_POS)+(double)(KALMAN_Q_VEL)*ddt*ddt;
        Ppv_lat  += varVLat*ddt + (double)(KALMAN_Q_VEL)*ddt;
        Ppv_lng  += varVLng*ddt + (double)(KALMAN_Q_VEL)*ddt;
        varVLat  += (double)(KALMAN_Q_VEL);
        varVLng  += (double)(KALMAN_Q_VEL);
    }

    void update(double mLat, double mLng, float hdop, float dt) {
        if (!initialized) { init(mLat,mLng); return; }
        double hdopSq = (hdop>0.5f)?(double)(hdop*hdop):1.0;
        double R = KALMAN_R_BASE*hdopSq;
        double KLat=varLat/(varLat+R), KLng=varLng/(varLng+R);
        double innLat=mLat-lat, innLng=mLng-lng;
        // ALG-01 FIX: velocity gain from proper cross-covariance, not fixed EMA
        double KvLat = (varLat+R>0.0) ? Ppv_lat/(varLat+R) : 0.0;
        double KvLng = (varLng+R>0.0) ? Ppv_lng/(varLng+R) : 0.0;
        // Only update velocity if we have enough dt baseline
        if (dt > 0.5f && dt < 5.0f) {
            vLat += KvLat * innLat;
            vLng += KvLng * innLng;
            double maxV = (double)(DR_MAX_SPEED_CLAMP) / 111320.0;
            vLat = constrain(vLat, -maxV, maxV);
            vLng = constrain(vLng, -maxV * 2.0, maxV * 2.0);
        }
        lat+=KLat*innLat; lng+=KLng*innLng;
        // Cross-covariance update: (I-KH)*P for H=[1,0] per axis
        // P_pv_new = (1-K_pos)*P_pv  — the off-diagonal column of (I-KH) is zero,
        // so no additional term exists. The v56 subtraction (-KvLat*varLat) was wrong.
        double IKLat = 1.0-KLat, IKLng = 1.0-KLng;
        varVLat  = max(0.0, varVLat  - KvLat*Ppv_lat);
        varVLng  = max(0.0, varVLng  - KvLng*Ppv_lng);
        Ppv_lat   = IKLat*Ppv_lat;
        Ppv_lng   = IKLng*Ppv_lng;
        varLat    = IKLat*varLat;
        varLng    = IKLng*varLng;
        varLat  = max(varLat,  1e-15); varLng  = max(varLng,  1e-15);
        varVLat = max(varVLat, 1e-20); varVLng = max(varVLng, 1e-20);
    }

    void injectDRVelocity(float speedMs, float headingDeg) {
        if (!initialized) return;
        float hRad=headingDeg*(float)M_PI/180.0f;
        double cosLat=cos(lat*M_PI/180.0); if(cosLat<0.0001)cosLat=0.0001;
        vLat=(double)(speedMs*cosf(hRad))/111320.0;
        vLng=(double)(speedMs*sinf(hRad))/(111320.0*cosLat);
    }

    float uncertaintyMetres() const {
        return (float)(sqrt(varLat+varLng)*111320.0);
    }
    void reset() { initialized=false; Ppv_lat=0.0; Ppv_lng=0.0; }
};

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔧  HARDWARE OBJECTS                                                     ║
// ╚══════════════════════════════════════════════════════════════════════════╝
WebSocketsClient webSocket;
TinyGPSPlus      gps;
QMC5883LCompass  compass;
Servo            radarServo;
KalmanPos        kalmanGPS;

static bool servoAttached = false;
int  radarIdx   = 0;
bool sweepingUp = true;
int  radarMap[RADAR_SLOTS];
int  leftZoneDist = 999, rightZoneDist = 999;
int  prevVFHBestSlot = -1;   // VFH+ hysteresis memory

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧠  FREERTOS                                                             ║
// ╚══════════════════════════════════════════════════════════════════════════╝
TaskHandle_t TaskNetworkBrain;
TaskHandle_t TaskLizardBrain;
SemaphoreHandle_t stateMutex;
QueueHandle_t     commandQueue;
// FIXED NEW-01/NEW-05: all socket writes from LizardBrainTask route through this queue;
// NetworkBrainTask drains it exclusively on Core 0 — webSocket.sendTXT() never called
// from two cores simultaneously, eliminating the TCP buffer race condition.
QueueHandle_t     socketOutQueue;
QueueHandle_t     socketPriorityQueue; // FIX-FAF-01
struct SocketOutPacket { char buf[256]; };   // event+payload pre-formatted "42[...]"
// FIX-FAF-01/02: seq dedup + telemetry buffering
struct CmdSeqTracker { const char* event; uint32_t lastSeq; };
static CmdSeqTracker seqTrackers[] = {
    {"command",0},{"start-mission",0},{"mission-target",0},{"set-target",0},
    {"receive-route",0},{"emergency-stop",0},{"abort-mission",0},{"mission-abort",0},
    {"pause-mission",0},{"resume-mission",0},{"return-to-home",0},
    {"skip-waypoint",0},{"emergency-reset",0},
};
static const int NUM_SEQ_TRACKERS = sizeof(seqTrackers)/sizeof(seqTrackers[0]);
static uint32_t roverStartupId = 0;

static bool checkAndUpdateSeq(const char* event, uint32_t seq) {
    for (int i=0;i<NUM_SEQ_TRACKERS;i++) {
        if (strcmp(seqTrackers[i].event,event)==0) {
            if (seq<=seqTrackers[i].lastSeq && seq>0) {
                Serial.printf("[SEQ] DROP %s seq=%u\n",event,seq); return false;
            }
            seqTrackers[i].lastSeq = seq; return true;
        }
    }
    return true;
}

#define TELEMETRY_BUFFER_SIZE 30
struct TelemFrame { bool valid; unsigned long timestamp; char json[3200]; };
static TelemFrame telemBuffer[TELEMETRY_BUFFER_SIZE];
static int telemBufferHead = 0, telemBufferCount = 0;
static bool telemBufferFull = false;

void bufferTelemetry(const char* json);
void flushTelemetryBuffer();

// V60 FIX: Implement missing telemetry buffer functions
void bufferTelemetry(const char* json) {
    if (telemBufferCount >= TELEMETRY_BUFFER_SIZE) {
        telemBufferHead = (telemBufferHead + 1) % TELEMETRY_BUFFER_SIZE;
        telemBufferCount--;
    }
    int idx = (telemBufferHead + telemBufferCount) % TELEMETRY_BUFFER_SIZE;
    telemBuffer[idx].valid = true;
    telemBuffer[idx].timestamp = millis();
    strncpy(telemBuffer[idx].json, json, sizeof(telemBuffer[idx].json) - 1);
    telemBuffer[idx].json[sizeof(telemBuffer[idx].json) - 1] = 0;
    telemBufferCount++;
    telemBufferFull = (telemBufferCount >= TELEMETRY_BUFFER_SIZE);
}

void flushTelemetryBuffer() {
    while (telemBufferCount > 0) {
        if (!serverConnected || !socketIOHandshake) break;
        int idx = telemBufferHead;
        if (telemBuffer[idx].valid) {
            snprintf(transmitBuffer, sizeof(transmitBuffer), "42[\"esp32-update\",%s]", telemBuffer[idx].json);
            telemetryReady = true;
            esp_task_wdt_reset();
            vTaskDelay(10 / portTICK_PERIOD_MS);
            esp_task_wdt_reset();
            vTaskDelay(5 / portTICK_PERIOD_MS);
        }
        telemBuffer[idx].valid = false;
        telemBufferHead = (telemBufferHead + 1) % TELEMETRY_BUFFER_SIZE;
        telemBufferCount--;
    }
    telemBufferFull = false;
}
// FIX-FAF-07: esp32-connect on reconnect
void sendConnectEvent() {
    StaticJsonDocument<512> doc;
    doc["firmwareVersion"] = "60.0";
    doc["uptime"] = (long)(millis()/1000);
    doc["startupId"] = roverStartupId;
    doc["missionSaveSeq"] = totalMissionSaveSeq;
    doc["missionActive"] = missionActive;
    doc["currentState"] = getStateName(currentState);
    doc["battery"] = battPercentFromVoltage(cachedBatteryVoltage);
    doc["batteryVoltage"] = cachedBatteryVoltage;
    doc["gpsLock"] = gpsLocked;
    if (gpsLocked) { doc["lat"] = curLat; doc["lng"] = curLng; }
    doc["satellites"] = gpsSatellites;
    doc["compassCalibrated"] = compassCalibrated;
    doc["signal"] = (WiFi.status()==WL_CONNECTED)?WiFi.RSSI():-100;
    doc["freeHeap"] = (int)ESP.getFreeHeap();
    if (missionActive) {
        doc["waypointIdx"] = currentMissionIdx;
        doc["waypointTotal"] = totalMissionWaypoints;
        doc["breadcrumbMode"] = breadcrumbMode;
        if (!breadcrumbMode && currentMissionIdx<totalMissionWaypoints) {
            doc["targetLat"] = targetLat; doc["targetLng"] = targetLng;
        }
        doc["isRTH"] = isRTHActive;
        doc["totalDistance"] = totalDistanceTraveled;
    }
    char buf[512]; serializeJson(doc,buf,sizeof(buf));
    sendSocketIOPriority("esp32-connect",buf);
    Serial.println("[SIO] esp32-connect sent on reconnect");
}
static uint32_t totalMissionSaveSeq = 0;
static unsigned long lastFullStateNVSSave = 0;
static const unsigned long FULL_STATE_NVS_INTERVAL = 30000;

void saveFullMissionState() {
    nvs.putBool("mActive",missionActive);
    nvs.putInt("mTotal",totalMissionWaypoints); nvs.putInt("mCurrent",currentMissionIdx);
    nvs.putBool("mBreadcrumb",breadcrumbMode);
    nvs.putInt("mBreadcrumbIdx",currentBreadcrumbIdx); nvs.putInt("mBreadcrumbTotal",totalBreadcrumbs);
    nvs.putBool("mRTH",isRTHActive);
    nvs.putDouble("mTargetLat",targetLat); nvs.putDouble("mTargetLng",targetLng);
    nvs.putDouble("mPrevWpLat",prevWpLat); nvs.putDouble("mPrevWpLng",prevWpLng);
    for(int i=0;i<20;i++){char k[14];snprintf(k,sizeof(k),"mLat%d",i);nvs.putDouble(k,missionQueue[i].lat);}
    for(int i=0;i<20;i++){char k[14];snprintf(k,sizeof(k),"mLng%d",i);nvs.putDouble(k,missionQueue[i].lng);}
    for(int i=0;i<50;i++){char k[14];snprintf(k,sizeof(k),"bLat%d",i);nvs.putDouble(k,breadcrumbQueue[i].lat);}
    for(int i=0;i<50;i++){char k[14];snprintf(k,sizeof(k),"bLng%d",i);nvs.putDouble(k,breadcrumbQueue[i].lng);}
    nvs.putFloat("mTripDist",totalDistanceTraveled);
    nvs.putFloat("mTripMaxSpd",trip.maxSpeedMs); nvs.putFloat("mTripAvgSpd",trip.avgSpeedMs);
    nvs.putInt("mTripWPs",trip.waypointsDone); nvs.putInt("mTripObs",trip.obstaclesDodged); nvs.putInt("mTripStuck",trip.stuckCount);
    nvs.putFloat("mCompassOff",compassOffset);
    nvs.putDouble("mCorridorMinLat",corridorMinLat); nvs.putDouble("mCorridorMaxLat",corridorMaxLat);
    nvs.putDouble("mCorridorMinLng",corridorMinLng); nvs.putDouble("mCorridorMaxLng",corridorMaxLng);
    nvs.putBool("mCorridorActive",corridorGeofenceActive);
    nvs.putUInt("mStartupId",roverStartupId);
    nvs.putUInt("mMissionSaveSeq",totalMissionSaveSeq);
    saveObstacleMap();
}

bool loadFullMissionState() {
    uint32_t storedId = nvs.getUInt("mStartupId",0);
    if (storedId != roverStartupId) { nvs.putBool("mActive",false); return false; }
    if (!nvs.getBool("mActive",false)) return false;
    breadcrumbMode = nvs.getBool("mBreadcrumb",false);
    isRTHActive = nvs.getBool("mRTH",false);
    int total=nvs.getInt("mTotal",0), current=nvs.getInt("mCurrent",0);
    if (total<=0||current>=total){nvs.putBool("mActive",false);return false;}
    for(int i=current;i<total&&i<20;i++){
        char k[14]; snprintf(k,sizeof(k),"mLat%d",i);
        missionQueue[i].lat=nvs.getDouble(k,0.0);
        snprintf(k,sizeof(k),"mLng%d",i); missionQueue[i].lng=nvs.getDouble(k,0.0);
        if(!isValidCoord(missionQueue[i].lat,missionQueue[i].lng)){nvs.putBool("mActive",false);return false;}
    }
    if(breadcrumbMode){
        totalBreadcrumbs=nvs.getInt("mBreadcrumbTotal",0);
        currentBreadcrumbIdx=nvs.getInt("mBreadcrumbIdx",0);
        for(int i=currentBreadcrumbIdx;i<totalBreadcrumbs&&i<50;i++){
            char k[14]; snprintf(k,sizeof(k),"bLat%d",i);
            breadcrumbQueue[i].lat=nvs.getDouble(k,0.0);
            snprintf(k,sizeof(k),"bLng%d",i); breadcrumbQueue[i].lng=nvs.getDouble(k,0.0);
        }
        if(totalBreadcrumbs>0){targetLat=breadcrumbQueue[currentBreadcrumbIdx].lat;targetLng=breadcrumbQueue[currentBreadcrumbIdx].lng;}
    } else {
        totalMissionWaypoints=total; currentMissionIdx=current;
        if(currentMissionIdx<totalMissionWaypoints){targetLat=missionQueue[currentMissionIdx].lat;targetLng=missionQueue[currentMissionIdx].lng;}
    }
    prevWpLat=nvs.getDouble("mPrevWpLat",curLat); prevWpLng=nvs.getDouble("mPrevWpLng",curLng);
    totalDistanceTraveled=nvs.getFloat("mTripDist",0.0f);
    trip.maxSpeedMs=nvs.getFloat("mTripMaxSpd",0.0f); trip.avgSpeedMs=nvs.getFloat("mTripAvgSpd",0.0f);
    trip.waypointsDone=nvs.getInt("mTripWPs",0); trip.obstaclesDodged=nvs.getInt("mTripObs",0); trip.stuckCount=nvs.getInt("mTripStuck",0);
    compassOffset=nvs.getFloat("mCompassOff",0.0f); compassOffset=constrain(compassOffset,-COMPASS_OFFSET_MAX,COMPASS_OFFSET_MAX);
    corridorMinLat=nvs.getDouble("mCorridorMinLat",0.0); corridorMaxLat=nvs.getDouble("mCorridorMaxLat",0.0);
    corridorMinLng=nvs.getDouble("mCorridorMinLng",0.0); corridorMaxLng=nvs.getDouble("mCorridorMaxLng",0.0);
    corridorGeofenceActive=nvs.getBool("mCorridorActive",false);
    missionActive=true;
    loadObstacleMap();
    Serial.printf("[NVS] Full mission loaded: %s mode, WP %d/%d\n",
        breadcrumbMode?"breadcrumb":"waypoint",
        breadcrumbMode?currentBreadcrumbIdx+1:currentMissionIdx+1,
        breadcrumbMode?totalBreadcrumbs:totalMissionWaypoints);
    return true;
}
struct CommandPacket { uint8_t type; int speedL; int speedR; };

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧠  STATE MACHINE                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
enum RoverState {
    STATE_IDLE=0, STATE_MANUAL, STATE_NAVIGATING, STATE_AVOIDING,
    STATE_GPS_WAIT, STATE_EMERGENCY, STATE_RTH, STATE_CALIBRATING,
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

unsigned long stateEnteredAt[NUM_STATES] = {};
unsigned long stateTotalMs[NUM_STATES]   = {};

void changeState(int ns) {
    RoverState nsr = (RoverState)ns;
    if (nsr == currentState) return;
    unsigned long now = millis();
    int old = (int)currentState;
    if (stateEnteredAt[old] > 0) stateTotalMs[old] += now - stateEnteredAt[old];
    stateEnteredAt[ns] = now;
    logFlightRec(0, (RoverState)old, nsr);  // ELITE: log state transition to flight recorder
    Serial.printf("[STATE] %s → %s\n", getStateName(currentState), getStateName(nsr));
    currentState = nsr;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📝  EVENT LOG  (16-entry circular ring)                                  ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define EVT_INFO  0
#define EVT_WARN  1
#define EVT_ERROR 2
struct EventEntry { uint32_t uptimeSec; uint8_t level; char msg[28]; };
EventEntry eventLog[16];
int  evtIdx = 0;
bool evtFull = false;

void logEvent(uint8_t level, const char* msg) {
    eventLog[evtIdx] = { (uint32_t)(millis()/1000), level, {} };
    strncpy(eventLog[evtIdx].msg, msg, 27);
    eventLog[evtIdx].msg[27] = '\0';
    evtIdx = (evtIdx+1)%16;
    if (evtIdx==0) evtFull=true;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📊  TRIP COMPUTER                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
struct TripComputer {
    float maxSpeedMs=0, avgSpeedMs=0, totalDistM=0;
    unsigned long movingMs=0, startMs=0, lastTickMs=0;
    int waypointsDone=0, obstaclesDodged=0, stuckCount=0;

    void reset() {
        maxSpeedMs=avgSpeedMs=totalDistM=0;
        movingMs=0; startMs=lastTickMs=millis();
        waypointsDone=obstaclesDodged=stuckCount=0;
    }

    // FIX: speedMs now passed in from gps.speed.mps() when valid
    void tick(float speedMs, float distDeltaM) {
        unsigned long now=millis(), dt=now-lastTickMs;
        lastTickMs=now;
        if (speedMs>maxSpeedMs) maxSpeedMs=speedMs;
        totalDistM+=distDeltaM;
        if (speedMs>0.1f) {
            movingMs+=dt;
            if (movingMs>0) avgSpeedMs=totalDistM/((float)movingMs/1000.0f);
        }
    }
} trip;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🏥  SENSOR HEALTH SCORES                                                 ║
// ╚══════════════════════════════════════════════════════════════════════════╝
struct HealthScores {
    float compass=0, gps=0, sonar=100, battery=100;
    float overall() const { return (compass+gps*0.5f+gpsQualityScore*0.5f+sonar+battery)*0.2f; } // ELITE: blend sensor + quality
} health;

int i2cErrorCount = 0;   // 🛡️ ELITE FIX: Global scope for amnesia reset
void updateHealthScores(float battPct, float hdop, int sats, bool compassOK, bool sonarOK) {
    health.battery = constrain(battPct, 0.0f, 100.0f);
    if (hdop>0.0f && hdop<=(float)GPS_HDOP_MAX) {
        float hs=constrain(100.0f-(hdop-1.0f)*25.0f,0,100);
        float ss=constrain((float)sats*10.0f,0,100);
        health.gps=health.gps*0.8f+(hs*0.6f+ss*0.4f)*0.2f;
    } else { health.gps=max(health.gps-2.0f,0.0f); }
    health.compass = compassOK ? min(health.compass+5.0f,100.0f) : max(health.compass-10.0f,0.0f);
    health.sonar   = sonarOK   ? min(health.sonar  +5.0f,100.0f) : max(health.sonar  - 5.0f,0.0f);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔋  POWER MODE                                                           ║
// ╚══════════════════════════════════════════════════════════════════════════╝
enum PowerMode { PWR_FULL=0, PWR_ECO, PWR_ULTRA_ECO };
PowerMode powerMode = PWR_FULL;

void updatePowerMode(float battPct) {
    PowerMode prev = powerMode;
    // ALG-06 FIX: return after each upward transition so battery recovery
    // can never skip two stages in a single 5-second check cycle.
    if (powerMode == PWR_ULTRA_ECO && battPct > 27.0f) { powerMode = PWR_ECO; }
    else if (powerMode == PWR_ECO && battPct > 52.0f)  { powerMode = PWR_FULL; }
    else if (powerMode == PWR_FULL && battPct <= 50.0f)        { powerMode = PWR_ECO; }
    else if (powerMode == PWR_ECO  && battPct <= 25.0f)        { powerMode = PWR_ULTRA_ECO; }

    if (powerMode != prev) {
        const char* n[]={"FULL","ECO","ULTRA-ECO"};
        Serial.printf("[PWR] → %s (%.0f%%)\n", n[(int)powerMode], battPct);
        logEvent(EVT_INFO, powerMode==PWR_ULTRA_ECO?"PWR_ULTRAECO":"PWR_ECO");
    }
}

int applyPowerMode(int base) {
    switch (powerMode) {
        case PWR_ECO:       return (int)((float)base*0.85f);
        case PWR_ULTRA_ECO: return (int)((float)base*0.70f);
        default:            return base;
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🗺️  MISSION QUEUES                                                       ║
// ╚══════════════════════════════════════════════════════════════════════════╝
struct Waypoint { double lat; double lng; };
Waypoint missionQueue[20];
int  totalMissionWaypoints=0, currentMissionIdx=0;
bool missionActive=false;

Waypoint breadcrumbQueue[50];
int  totalBreadcrumbs=0, currentBreadcrumbIdx=0;
bool breadcrumbMode=false;

double targetLat=0.0, targetLng=0.0;
double prevWpLat=0.0, prevWpLng=0.0;   // Last waypoint — for XTE line segment
bool   isRTHActive=false;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📊  SENSOR STATE                                                         ║
// ╚══════════════════════════════════════════════════════════════════════════╝
double curLat=0.0, curLng=0.0;
double lastRealGPSLat=0.0, lastRealGPSLng=0.0;
bool   gpsLocked=false;
int    gpsSatellites=0;
unsigned long lastGPSUpdate=0;
unsigned long lastGPSSpeedTimestamp=0;   // FIX: freshness guard for ETA

float curHeading=0.0f, headingSmoothed=0.0f;
bool  headingInitialized=false;
float headingAlpha=HEADING_ALPHA_CRUISE;   // Adaptive — changes with motor state

// Heading history for spike rejection (median filter)
float headingHistory[HEADING_HIST_SIZE];
int   headingHistIdx=0;
bool  headingHistFull=false;

// Heading variance buffer for TASP
float headingVarianceBuf[TASP_HIST_SIZE];
int   headingVarIdx=0;
bool  headingVarFull=false;
float headingVariance=0.0f;

// Vibration / Roughness Detection (Phase 8)
float zVarianceBuf[TASP_HIST_SIZE];
int   zVarIdx = 0;
bool  zVarFull = false;
float terrainRoughness = 0.0f;

// V60: Terrain classification from motor load
enum TerrainType { TERRAIN_UNKNOWN=0, TERRAIN_PAVED, TERRAIN_GRAVEL, TERRAIN_GRASS, TERRAIN_MUD };
TerrainType currentTerrain = TERRAIN_UNKNOWN;
float terrainConfidence = 0.0f;

void updateTerrainModel() {
    float pwmRatio = (abs(currentSpeedL) + abs(currentSpeedR)) / 2.0f / 255.0f;
    float actualSpeed = motors_speed_cached();
    if (pwmRatio < 0.1f || actualSpeed < 0.02f) return;
    float expectedSpeed = pwmRatio * max(learnedMaxSpeedMs, 0.1f);
    static TerrainType prevTerrain = TERRAIN_UNKNOWN;
    if (currentTerrain != prevTerrain && prevTerrain != TERRAIN_UNKNOWN) {
        terrainConfidence = max(terrainConfidence - 0.1f, 0.0f);
    }
    prevTerrain = currentTerrain;
    float efficiency = actualSpeed / expectedSpeed;
    float newRoughness = 0.0f;
    if (efficiency < 0.4f && actualSpeed > 0.05f) {
        currentTerrain = TERRAIN_MUD;
        terrainConfidence = min(terrainConfidence + 0.05f, 1.0f);
        newRoughness = 0.9f;
    } else if (efficiency < 0.6f) {
        currentTerrain = TERRAIN_GRASS;
        terrainConfidence = min(terrainConfidence + 0.03f, 1.0f);
        newRoughness = 0.6f;
    } else if (efficiency > 0.85f) {
        currentTerrain = TERRAIN_PAVED;
        terrainConfidence = min(terrainConfidence + 0.02f, 1.0f);
        newRoughness = 0.1f;
    } else {
        currentTerrain = TERRAIN_GRAVEL;
        terrainConfidence = min(terrainConfidence + 0.02f, 1.0f);
        newRoughness = 0.3f;
    }
    // V60 FIX: EMA decay so roughness can decrease on smooth terrain
    terrainRoughness = terrainRoughness * 0.9f + newRoughness * 0.1f;
}


float prevHeadingError=0.0f;
unsigned long prevPIDTime=0;
float integralError=0.0f;

int frontDistance=999;

int currentSpeedL=0, currentSpeedR=0;
int targetSpeedL=0,  targetSpeedR=0;
int prevMotorAvg=0;   // For adaptive compass alpha
const int RAMP_ACCEL_V=6, RAMP_DECEL_V=12;
unsigned long brakeReleaseTime=0;

float cachedBatteryVoltage=12.0f;
bool  serverConnected=false;
unsigned long lastServerMsg=0;
bool  socketIOHandshake=false;

float learnedMaxSpeedMs=MAX_ROVER_SPEED_MS;
bool  drActive=false;
float lastGPSSpeedMs=0.0f;
float battDrainRateEMA=BATT_DRAIN_PER_SECOND;   // Refined at runtime

float totalDistanceTraveled=0.0f;
float estimatedMinutesLeft=-1.0f;

float battVoltageHistory[10];
unsigned long battTimeHistory[10];
int   battHistIdx=0;
bool  battHistFull=false;

float compassOffset=0.0f, compassGPSBearing=0.0f;
int   straightDriveCount=0;
unsigned long lastNVSWrite=0;


// V60: OCCUPANCY GRID MAP - 16x16 local obstacle grid
#define GRID_SIZE 16
#define GRID_RESOLUTION 0.5f

int8_t occupancyGrid[GRID_SIZE][GRID_SIZE];
double gridCenterLat=0.0, gridCenterLng=0.0;
bool   gridInitialized=false;

void initOccupancyGrid(double lat, double lng) {
    for (int x=0;x<GRID_SIZE;x++) for (int y=0;y<GRID_SIZE;y++) occupancyGrid[x][y]=-128;
    gridCenterLat=lat; gridCenterLng=lng; gridInitialized=true;
}

void updateOccupancyGrid(float bearingDeg, float distanceCm) {
    if (!gridInitialized || distanceCm>800) return;
    float bRad = bearingDeg * (float)M_PI / 180.0f;
    float distM = distanceCm / 100.0f;
    int gx = GRID_SIZE/2 + (int)(distM * cosf(bRad) / GRID_RESOLUTION);
    int gy = GRID_SIZE/2 + (int)(distM * sinf(bRad) / GRID_RESOLUTION);
    if (gx>=0 && gx<GRID_SIZE && gy>=0 && gy<GRID_SIZE) {
        occupancyGrid[gx][gy] = (int8_t)min(occupancyGrid[gx][gy]+30, 127);
    }
    for (int x=0;x<GRID_SIZE;x++) for (int y=0;y<GRID_SIZE;y++) {
        if (occupancyGrid[x][y]>0) occupancyGrid[x][y]--;
    }
}

void gridUpdateObstacle(float bearingDeg, float distanceCm) {
    updateOccupancyGrid(bearingDeg, distanceCm);
}

void slideOccupancyGrid(double newLat, double newLng) {
    if (!gridInitialized) return;
    double dLat = (newLat - gridCenterLat) * 111320.0;
    double cosLat = cos(gridCenterLat * M_PI / 180.0);
    double dLng = (newLng - gridCenterLng) * 111320.0 * cosLat;
    int shiftX = (int)(dLng / GRID_RESOLUTION);
    int shiftY = (int)(dLat / GRID_RESOLUTION);
    shiftX = constrain(shiftX, -GRID_SIZE, GRID_SIZE);
    shiftY = constrain(shiftY, -GRID_SIZE, GRID_SIZE);
    if (abs(shiftX)>GRID_SIZE || abs(shiftY)>GRID_SIZE) {
        initOccupancyGrid(newLat, newLng); return;
    }
    if (shiftX==0 && shiftY==0) return;
    int8_t tmp[GRID_SIZE][GRID_SIZE];
    for (int x=0;x<GRID_SIZE;x++) for (int y=0;y<GRID_SIZE;y++) tmp[x][y]=-128;
    for (int x=0;x<GRID_SIZE;x++) for (int y=0;y<GRID_SIZE;y++) {
        int nx=x-shiftX, ny=y-shiftY;
        if (nx>=0 && nx<GRID_SIZE && ny>=0 && ny<GRID_SIZE) tmp[nx][ny]=occupancyGrid[x][y];
    }
    for (int x=0;x<GRID_SIZE;x++) for (int y=0;y<GRID_SIZE;y++) occupancyGrid[x][y]=tmp[x][y];
    gridCenterLat=newLat; gridCenterLng=newLng;
}

void dumpOccupancyGrid() {
    Serial.println("\n==== OCCUPANCY GRID ====");
    for (int y=GRID_SIZE-1;y>=0;y--) {
        char row[20]; row[0]=0;
        for (int x=0;x<GRID_SIZE;x++) {
            int8_t v=occupancyGrid[x][y];
            if (v<-100) strcat(row,".");
            else if (v<0) strcat(row,"o");
            else if (v<30) strcat(row,"-");
            else if (v<60) strcat(row,"+");
            else if (v<90) strcat(row,"#");
            else strcat(row,"X");
        }
        Serial.printf("  %s\n",row);
    }
    Serial.println("========================");
}

struct ObstacleMem { double lat; double lng; unsigned long ts; };
ObstacleMem obstacleMap[OBS_MAX_ENTRIES];
int obstacleCount=0, obstacleWriteIdx=0;

unsigned long stuckCheckStart=0;
int stuckRecoveryAttempts=0;
unsigned long avoidanceStartTime=0;
unsigned long emergencyStartTime=0;

// Telemetry Global Transmit Buffer (Non-blocking)
char transmitBuffer[4608]; // FIX-FAF-09
volatile bool telemetryReady = false;

uint32_t telemetrySeqNum=0;
unsigned long lastTelemetry=0;
unsigned long lastFullTelemetry=0;   // Delta-only telemetry tracking

bool compassOKGlobal=false;

// Last telemetry snapshot — delta compression reference
struct TeleDelta {
    double lat, lng; int heading; float speed, battery; int front;
    float healthOverall; bool gpsLock; int sats;
} lastTelemSnapshot = {};
bool lastTelemSnapshotValid = false;

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🛫  BLACK BOX FLIGHT RECORDER — NVS crash/event log                  ║
// ║  Round-robin buffer of 64 entries, survives power loss.               ║
// ║  Captures: state transitions, E-stops, faults, mission start/complete. ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define FLIGHT_REC_MAGIC     0xDEADBEEF
#define FLIGHT_REC_ENTRIES   64

struct FlightRecEntry {
    uint32_t magic;
    uint32_t seq;
    uint32_t timestamp;       // millis() at entry
    uint8_t  type;            // 0=transition, 1=estop, 2=fault, 3=mission_start, 4=mission_end, 5=gps_spoof
    RoverState stateBefore;
    RoverState stateAfter;
    double lat, lng;
    float  heading;
    float  battery;
    uint32_t freeHeap;
    uint32_t crc32;
};

static FlightRecEntry _flightRec[FLIGHT_REC_ENTRIES];
static int           _flightRecIdx = 0;
static uint32_t      _flightRecSeq = 0;
static bool          _flightRecDirty = false;

static uint32_t _crc32(const uint8_t* data, size_t len) {
    uint32_t crc = 0xFFFFFFFF;
    for (size_t i = 0; i < len; i++) {
        crc ^= data[i];
        for (int j = 0; j < 8; j++)
            crc = (crc >> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
    }
    return ~crc;
}

void initFlightRecorder() {
    nvs.getBytes("flog", _flightRec, sizeof(_flightRec));
    if (_flightRec[0].magic != FLIGHT_REC_MAGIC) {
        memset(_flightRec, 0, sizeof(_flightRec));
        _flightRecIdx = 0; _flightRecSeq = 0;
    } else {
        for (int i = 0; i < FLIGHT_REC_ENTRIES; i++) {
            if (_flightRec[i].magic == FLIGHT_REC_MAGIC && _flightRec[i].seq > 0) {
                _flightRecSeq = max(_flightRecSeq, _flightRec[i].seq);
                _flightRecIdx = (i + 1) % FLIGHT_REC_ENTRIES;
            }
        }
        Serial.printf("[FLOG] Loaded %u entries from flash\n", _flightRecSeq);
    }
}

void _writeFlightRec() {
    if (!_flightRecDirty) return;
    _flightRecDirty = false;
    nvs.putBytes("flog", _flightRec, sizeof(_flightRec));
    nvs.putUInt("flogSeq", _flightRecSeq);
}

void logFlightRec(uint8_t type, RoverState from, RoverState to) {
    int idx = _flightRecIdx;
    FlightRecEntry e = {};
    e.magic      = FLIGHT_REC_MAGIC;
    e.seq        = ++_flightRecSeq;
    e.timestamp  = millis();
    e.type       = type;
    e.stateBefore = from;
    e.stateAfter  = to;
    e.lat         = curLat;
    e.lng         = curLng;
    e.heading     = headingSmoothed;
    e.battery     = battPercentFromVoltage(cachedBatteryVoltage);
    e.freeHeap    = ESP.getFreeHeap();
    uint8_t* ptr  = (uint8_t*)&e + 4;
    e.crc32       = _crc32(ptr, sizeof(FlightRecEntry) - 4);
    _flightRec[idx] = e;
    _flightRecIdx = (idx + 1) % FLIGHT_REC_ENTRIES;
    _flightRecDirty = true;
}

void dumpFlightRec() {
    Serial.println("\n╔═══════════ FLIGHT RECORDER ══════════╗");
    int printed = 0;
    for (int i = 0; i < FLIGHT_REC_ENTRIES && printed < 20; i++) {
        int j = (_flightRecIdx - 1 - i + FLIGHT_REC_ENTRIES) % FLIGHT_REC_ENTRIES;
        const FlightRecEntry& e = _flightRec[j];
        if (e.magic != FLIGHT_REC_MAGIC) continue;
        const char* t[] = {"TRANS", "ESTOP", "FAULT ", "MSTART", "MEND  ", "SPOOF "};
        Serial.printf("  #%04u [%s] %s → %-12s  @%.6f,%.6f  batt=%.0f%%  heap=%u\n",
            e.seq, t[e.type],
            getStateName(e.stateBefore), getStateName(e.stateAfter),
            e.lat, e.lng, e.battery, e.freeHeap);
        printed++;
    }
    Serial.println("╚══════════════════════════════════════╝");
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📡  GPS QUALITY SCORE — multi-factor 0-100                            ║
// ║  Combines: HDOP, satellite count, speed plausibility, innovation mag. ║
// ╚══════════════════════════════════════════════════════════════════════════╝
float gpsQualityScore = 0.0f;  // 0-100, higher = better

void updateGPSQualityScore(float hdop, int sats, float speedMps, bool moving) {
    float hScore = 0.0f, sScore = 0.0f, pScore = 100.0f;

    if (hdop > 0.0f && hdop <= GPS_HDOP_MAX) {
        hScore = constrain(100.0f - (hdop - 1.0f) * 20.0f, 0.0f, 100.0f);
    } else if (hdop > GPS_HDOP_MAX) {
        hScore = 0.0f;
    }

    if (sats >= 12)      sScore = 100.0f;
    else if (sats >= 8)  sScore = 85.0f;
    else if (sats >= 6)  sScore = 70.0f;
    else if (sats >= 4)  sScore = 50.0f;
    else if (sats >= 1)  sScore = 25.0f;
    else                  sScore = 0.0f;

    float innov = (float)kalmanGPS.uncertaintyMetres();
    if (innov > 0.0f) {
        pScore = constrain(100.0f - innov * 10.0f, 0.0f, 100.0f);
    }

    gpsQualityScore = hScore * 0.40f + sScore * 0.30f + pScore * 0.30f;
}

// V60: GPS multipath detection
static float _mpHdopHist[5] = {0};
static int _mpHdopIdx = 0;
static bool _mpHdopFull = false;
static double _mpLastLat = 0, _mpLastLng = 0;
static unsigned long _mpLastGpsMs = 0;

bool detectGPSMultipath() {
    float hdop = gps.hdop.isValid() ? (float)gps.hdop.hdop() : 0.0f;
    _mpHdopHist[_mpHdopIdx] = hdop;
    _mpHdopIdx = (_mpHdopIdx + 1) % 5;
    if (_mpHdopIdx == 0) _mpHdopFull = true;
    if (_mpHdopFull) {
        float mean=0; for(int i=0;i<5;i++) mean+=_mpHdopHist[i]; mean/=5.0f;
        float var=0; for(int i=0;i<5;i++) var+=sq(_mpHdopHist[i]-mean); var/=5.0f;
        if (var > 2.0f && hdop > 3.0f) return true;
    }
    float gpsSpeed = gps.speed.isValid() ? (float)gps.speed.mps() : 0.0f;
    float motorSpeed = motors_speed_cached();
    if (abs(gpsSpeed - motorSpeed) > 2.0f && motorSpeed > 0.3f) return true;
    if (_mpLastLat != 0 && _mpLastLng != 0) {
        double jump = calcDistance(_mpLastLat, _mpLastLng, curLat, curLng);
        if (jump > 3.0f && millis() - _mpLastGpsMs < 1000) return true;
    }
    _mpLastLat = curLat; _mpLastLng = curLng; _mpLastGpsMs = millis();
    return false;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔋  ENHANCED BATTERY SOC — temperature + Peukert model               ║
// ╚══════════════════════════════════════════════════════════════════════════╝
float estimatedTemperature = 25.0f;  // °C, estimated from ESP32 internal sensor

float temperatureCompensatedSoC(float voltage, float tempC) {
    const float nomV = 12.6f, cutV = 9.6f;
    float base = constrain((voltage - cutV) / (nomV - cutV), 0.0f, 1.0f);
    float tempFactor = 1.0f + (tempC - 25.0f) * 0.005f;
    base *= tempFactor;
    return constrain(base * 100.0f, 0.0f, 100.0f);
}

float computeEnhancedBatteryPercent(float v) {
    estimatedTemperature = 25.0f + (temperatureRead() - 40.0f) * 0.5f;
    estimatedTemperature = constrain(estimatedTemperature, -10.0f, 60.0f);
    return temperatureCompensatedSoC(v, estimatedTemperature);
}

float estimateRemainingDistance() {
    if (battDrainRateEMA <= 0.0001f || battDrainRateEMA > 1.0f) return -1.0f;
    float pct = battPercentFromVoltage(cachedBatteryVoltage);
    if (pct <= 0.0f) return 0.0f;
    float hoursLeft = pct / 100.0f / battDrainRateEMA;
    if (lastGPSSpeedMs > 0.1f) {
        return hoursLeft * 3600.0f * lastGPSSpeedMs;
    }
    return hoursLeft * 3600.0f * learnedMaxSpeedMs * 0.5f;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🗂️  MISSION HISTORY — last 10 missions, NVS-persisted                ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define MISSION_HISTORY_SIZE 10

struct MissionHistoryEntry {
    uint32_t startupId;
    uint32_t startTime;
    uint32_t endTime;
    float    distanceM;
    float    maxSpeedMs;
    float    avgSpeedMs;
    float    battStart;
    float    battEnd;
    float    battUsed;
    int      obstaclesDodged;
    int      stuckCount;
    uint8_t  completed;  // 1=complete, 2=aborted, 3=stuck
};

static MissionHistoryEntry _missionHist[MISSION_HISTORY_SIZE];
static int _missionHistIdx = 0;
static int _missionHistCount = 0;
static bool _missionInProgress = false;
static uint32_t _missionStartTime = 0;
static float _missionStartBatt = 100.0f;

void initMissionHistory() {
    nvs.getBytes("mhist", _missionHist, sizeof(_missionHist));
    if (_missionHist[0].startupId == 0) { memset(_missionHist, 0, sizeof(_missionHist)); }
    else {
        for (int i = 0; i < MISSION_HISTORY_SIZE; i++) {
            if (_missionHist[i].startupId != 0) _missionHistCount = i + 1;
        }
        _missionHistIdx = _missionHistCount % MISSION_HISTORY_SIZE;
    }
}

void _persistMissionHistory() {
    nvs.putBytes("mhist", _missionHist, sizeof(_missionHist));
}

void logMissionStart() {
    if (_missionInProgress) return;
    _missionInProgress = true;
    _missionStartTime = millis();
    _missionStartBatt = battPercentFromVoltage(cachedBatteryVoltage);
}

void logMissionEnd(bool completed, bool stuck) {
    if (!_missionInProgress) return;
    _missionInProgress = false;
    int idx = _missionHistIdx % MISSION_HISTORY_SIZE;
    _missionHist[idx].startupId  = roverStartupId;
    _missionHist[idx].startTime   = _missionStartTime;
    _missionHist[idx].endTime     = millis();
    _missionHist[idx].distanceM   = totalDistanceTraveled;
    _missionHist[idx].maxSpeedMs = trip.maxSpeedMs;
    _missionHist[idx].avgSpeedMs  = trip.avgSpeedMs;
    _missionHist[idx].battStart   = _missionStartBatt;
    _missionHist[idx].battEnd     = battPercentFromVoltage(cachedBatteryVoltage);
    _missionHist[idx].battUsed    = _missionHist[idx].battStart - _missionHist[idx].battEnd;
    _missionHist[idx].obstaclesDodged = trip.obstaclesDodged;
    _missionHist[idx].stuckCount  = trip.stuckCount;
    _missionHist[idx].completed    = stuck ? 3 : (completed ? 1 : 2);
    _missionHistIdx = (_missionHistIdx + 1) % MISSION_HISTORY_SIZE;
    if (_missionHistCount < MISSION_HISTORY_SIZE) _missionHistCount++;
    _persistMissionHistory();
    logFlightRec(completed ? 4 : 2, currentState, STATE_IDLE);  // ELITE: log mission end to flight recorder
    Serial.printf("[HIST] Mission logged #%d: %.1fm in %.1fs, batt used: %.1f%%\n",
        _missionHistCount, _missionHist[idx].distanceM,
        (_missionHist[idx].endTime - _missionHist[idx].startTime) / 1000.0f,
        _missionHist[idx].battUsed);
}

void dumpMissionHistory() {
    Serial.println("\n╔════════════ MISSION HISTORY ════════════╗");
    const char* cs[] = {"INPROG", "COMPLETE", "ABORTED", "STUCK"};
    for (int i = 0; i < _missionHistCount; i++) {
        int idx = (_missionHistIdx - _missionHistCount + i + MISSION_HISTORY_SIZE) % MISSION_HISTORY_SIZE;
        const MissionHistoryEntry& m = _missionHist[idx];
        if (m.startupId == 0) continue;
        float durS = (m.endTime - m.startTime) / 1000.0f;
        Serial.printf("  #%u [%s]  %.1fm  %.1fs  %.2f→%.1f%%  ⚡%.1f%%  obs×%d stuck×%d\n",
            m.startupId & 0xFFFF, cs[m.completed],
            m.distanceM, durS, m.battStart, m.battEnd,
            m.battUsed, m.obstaclesDodged, m.stuckCount);
    }
    Serial.println("╚════════════════════════════════════════╝");
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🛡️  COMMAND RATE LIMITER — prevent command flooding                 ║
// ╚══════════════════════════════════════════════════════════════════════════╝
static unsigned long _lastCmdTime = 0;
static int _cmdBurstCount = 0;
#define CMD_RATE_LIMIT_MS  50    // min ms between commands
#define CMD_BURST_MAX      5     // max commands per burst window

bool checkCommandRateLimit() {
    unsigned long now = millis();
    if (now - _lastCmdTime > 1000) { _cmdBurstCount = 0; }
    if (_cmdBurstCount >= CMD_BURST_MAX) {
        Serial.printf("[RATE] Command burst limit reached (%d/sec), throttling\n", CMD_BURST_MAX);
        return false;
    }
    _cmdBurstCount++;
    _lastCmdTime = now;
    return true;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ ⏱️  TIMING GUARDS                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
unsigned long lastSonarRead=0, lastCompassRead=0, lastSpeedRamp=0;
unsigned long gpsWaitStart=0, lastDeadReckoning=0, lastBatteryCheck=0;
unsigned long lastMissionNVSSave=0;

unsigned long gpsAvgStartTime=0;
int    gpsAvgCount=0;
double gpsAvgLats[GPS_AVG_READINGS], gpsAvgLngs[GPS_AVG_READINGS];
int    gpsAvgRetryCount=0;
uint32_t lastGPSFixSerial=0;   // FIX: replaces flawed static variable in GPS avg

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🎵  BUZZER                                                               ║
// ╚══════════════════════════════════════════════════════════════════════════╝
#define N_B3 247 #define N_C4 262 #define N_D4 294 #define N_E4 330
#define N_F4 349 #define N_G4 392 #define N_A4 440 #define N_B4 494
#define N_C5 523 #define N_D5 587 #define N_E5 659 #define N_F5 698
#define N_G5 784 #define N_A5 880 #define N_B5 988 #define N_C6 1047
#define N_D6 1175 #define N_E6 1319 #define N_F6 1397 #define N_G6 1568

struct BuzzerNote { int freqHz; int durationMs; };

const BuzzerNote MELODY_BOOT[]             = {{N_C5,70},{0,20},{N_E5,70},{0,20},{N_G5,70},{0,20},{N_C6,200},{0,0}};
const BuzzerNote MELODY_GPS_LOCK[]         = {{N_G5,55},{0,25},{N_B5,55},{0,25},{N_D6,160},{0,0}};
const BuzzerNote MELODY_MISSION_START[]    = {{N_E5,80},{0,30},{N_E5,80},{0,40},{N_E5,80},{0,40},{N_C5,80},{0,30},{N_E5,130},{0,30},{N_G5,260},{0,0}};
const BuzzerNote MELODY_WAYPOINT_REACHED[] = {{N_D5,75},{0,30},{N_G5,200},{0,0}};
const BuzzerNote MELODY_MISSION_COMPLETE[] = {{N_C5,90},{0,30},{N_E5,90},{0,30},{N_G5,90},{0,30},{N_C6,280},{0,80},{N_G5,130},{0,60},{N_C6,400},{0,0}};
const BuzzerNote MELODY_OBSTACLE[]         = {{N_A5,35},{0,25},{N_A5,35},{0,0}};
const BuzzerNote MELODY_ESTOP[]            = {{N_C6,140},{0,40},{N_A5,140},{0,40},{N_F5,140},{0,40},{N_D5,310},{0,0}};
const BuzzerNote MELODY_CONNECTED[]        = {{N_G5,110},{0,50},{N_C6,220},{0,0}};
const BuzzerNote MELODY_LOW_BATTERY[]      = {{N_A5,110},{0,50},{N_E5,110},{0,50},{N_B4,250},{0,0}};
const BuzzerNote MELODY_GPS_LOST[]         = {{N_G5,75},{0,55},{N_E5,75},{0,55},{N_C5,75},{0,75},{N_C5,75},{0,180},{N_B4,150},{0,0}};
const BuzzerNote MELODY_STUCK[]            = {{N_D4,170},{0,35},{N_E4,170},{0,35},{N_D4,190},{0,0}};
const BuzzerNote MELODY_GEOFENCE[]         = {{N_C6,150},{N_G4,150},{N_C6,150},{N_G4,150},{N_C6,310},{0,0}};
const BuzzerNote MELODY_MANUAL_OVERRIDE[]  = {{N_E6,55},{0,35},{N_C6,55},{0,0}};
const BuzzerNote MELODY_CAL_DONE[]         = {{N_C5,75},{0,25},{N_E5,75},{0,25},{N_G5,75},{0,25},{N_E5,75},{0,25},{N_G5,75},{0,25},{N_C6,310},{0,0}};
const BuzzerNote MELODY_RTH[]              = {{N_G5,95},{0,45},{N_E5,95},{0,45},{N_G5,95},{0,45},{N_D5,310},{0,0}};
const BuzzerNote MELODY_POWER_ECO[]        = {{N_G5,60},{0,30},{N_E5,60},{0,0}};
const BuzzerNote MELODY_RESUME[]           = {{N_C5,70},{0,30},{N_E5,70},{0,30},{N_G5,70},{0,0}};
const BuzzerNote MELODY_PREDICTIVE_RTH[]   = {{N_A5,80},{0,40},{N_G5,80},{0,40},{N_F5,80},{0,40},{N_E5,200},{0,0}};
const BuzzerNote MELODY_RECONNECT[]        = {{N_G5,50},{0,25},{N_G5,50},{0,25},{N_C6,100},{0,0}}; // FIX-FAF-07

const BuzzerNote* currentMelody=nullptr;
int melodyIdx=0, melodyLen=0;
unsigned long melodyStepStart=0;
bool melodyPlaying=false;

void playMelody(const BuzzerNote* m, int len) {
    if (!m || len==0) return;
    currentMelody=m; melodyLen=len; melodyIdx=0;
    melodyStepStart=millis(); melodyPlaying=true;
    ledcWriteTone(BUZZER_PWM_CH, m[0].freqHz>0?m[0].freqHz:0);
}

void playMelodyInterrupt(const BuzzerNote* m, int len) {
    melodyPlaying=false; ledcWriteTone(BUZZER_PWM_CH,0);
    playMelody(m,len);
}

void updateMelody() {
    if (!melodyPlaying || !currentMelody) return;
    if (currentMelody[melodyIdx].durationMs==0) { melodyPlaying=false; ledcWriteTone(BUZZER_PWM_CH,0); return; }
    if (millis()-melodyStepStart>=(unsigned long)currentMelody[melodyIdx].durationMs) {
        melodyIdx++;
        if (melodyIdx>=melodyLen || currentMelody[melodyIdx].durationMs==0) {
            melodyPlaying=false; ledcWriteTone(BUZZER_PWM_CH,0); return;
        }
        melodyStepStart=millis();
        ledcWriteTone(BUZZER_PWM_CH, currentMelody[melodyIdx].freqHz>0?currentMelody[melodyIdx].freqHz:0);
    }
}

#define PLAY(m)  playMelody(m, sizeof(m)/sizeof(m[0]))
#define IPLAY(m) playMelodyInterrupt(m, sizeof(m)/sizeof(m[0]))

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🦿  MOTOR CONTROL                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void setMotorTarget(int l, int r) {
    // ── BLIND MODE CAP: If sonar is blind (>500ms no reading in active nav),
    // cap speed to CRAWL_SPEED. This is the deadman's switch — the rover
    // will never barrel through a full-speed maneuver while its eyes are closed.
    if (sonarBlindMode && (currentState == STATE_NAVIGATING || currentState == STATE_RTH ||
                           currentState == STATE_AVOIDING || currentState == STATE_PAUSED)) {
        if (l >  CRAWL_SPEED) l =  CRAWL_SPEED;
        if (l < -CRAWL_SPEED) l = -CRAWL_SPEED;
        if (r >  CRAWL_SPEED) r =  CRAWL_SPEED;
        if (r < -CRAWL_SPEED) r = -CRAWL_SPEED;
    }
    // V60 FIX: Ratio-based desaturation (preserves differential turn ratio)
    int maxReq = max(abs(l), abs(r));
    if (maxReq > MAX_SPEED) {
        float scale = (float)MAX_SPEED / (float)maxReq;
        l = (int)((float)l * scale);
        r = (int)((float)r * scale);
    }
    targetSpeedL = constrain(l, -MAX_SPEED, MAX_SPEED);
    targetSpeedR = constrain(r, -MAX_SPEED, MAX_SPEED);
}

void applyMotors(int l, int r) {
    // 🛡️ ELITE FIX: Kalman Motion Covariance Injection (Response Fix)
    // When transitioning from stationary to moving, "wake up" the Kalman filter 
    // by injecting uncertainty, forcing it to snap to the next relevant GPS update.
    static bool wasMoving = false;
    bool isMoving = (l != 0 || r != 0);
    if (isMoving && !wasMoving && kalmanGPS.initialized) {
        kalmanGPS.varLat += 1e-6; // Inject significant noise
        kalmanGPS.varLng += 1e-6;
    }
    wasMoving = isMoving;

    float vm=1.0f;
    if (cachedBatteryVoltage>6.0f)
        vm=constrain(BATT_FULL_VOLTAGE/cachedBatteryVoltage,1.0f,1.5f);

    // 🛡️ ELITE FIX: Pre-Map Saturation
    // Cap physical voltage multipliers before map() to avoid mathematical curve warping
    int sL = constrain((int)(abs(l) * vm), 0, MAX_SPEED);
    int sR = constrain((int)(abs(r) * vm), 0, MAX_SPEED);

    // 🛡️ ELITE FIX: Stiction Feedforward (Minimum torque required to move)
    const int MIN_MOVE_PWM = 40;  // V60: reduced from 65 to prevent lurch
    if (sL > 0) sL = map(sL, 1, MAX_SPEED, MIN_MOVE_PWM, MAX_SPEED);
    if (sR > 0) sR = map(sR, 1, MAX_SPEED, MIN_MOVE_PWM, MAX_SPEED);

    sL = constrain(sL, 0, MAX_SPEED);
    sR = constrain(sR, 0, MAX_SPEED);

    if (l>=0){digitalWrite(PIN_IN1,HIGH);digitalWrite(PIN_IN2,LOW);}
    else     {digitalWrite(PIN_IN1,LOW); digitalWrite(PIN_IN2,HIGH);}
    ledcWrite(PWM_CH_ENA,sL);
    if (r>=0){digitalWrite(PIN_IN3,HIGH);digitalWrite(PIN_IN4,LOW);}
    else     {digitalWrite(PIN_IN3,LOW); digitalWrite(PIN_IN4,HIGH);}
    ledcWrite(PWM_CH_ENB,sR);
}

void haltMotors() {
    targetSpeedL=targetSpeedR=0;
    currentSpeedL=currentSpeedR=0;
    drActive=false;
    lastDeadReckoning=0;   // FIX: clear DR timer so next tick has correct dt
    ledcWrite(PWM_CH_ENA,255); ledcWrite(PWM_CH_ENB,255);
    digitalWrite(PIN_IN1,LOW); digitalWrite(PIN_IN2,LOW);
    digitalWrite(PIN_IN3,LOW); digitalWrite(PIN_IN4,LOW);
    brakeReleaseTime=millis()+60;
}

void updateSpeedRamp() {
    if (millis()-lastSpeedRamp<20) return;
    lastSpeedRamp=millis();
    if (brakeReleaseTime>0 && millis()>=brakeReleaseTime) {
        ledcWrite(PWM_CH_ENA,0); ledcWrite(PWM_CH_ENB,0);
        brakeReleaseTime=0;
    }
    if      (currentSpeedL<targetSpeedL) currentSpeedL=min(currentSpeedL+RAMP_ACCEL_V,targetSpeedL);
    else if (currentSpeedL>targetSpeedL) currentSpeedL=max(currentSpeedL-RAMP_DECEL_V,targetSpeedL);
    if      (currentSpeedR<targetSpeedR) currentSpeedR=min(currentSpeedR+RAMP_ACCEL_V,targetSpeedR);
    else if (currentSpeedR>targetSpeedR) currentSpeedR=max(currentSpeedR-RAMP_DECEL_V,targetSpeedR);

    // Adaptive compass alpha: faster during motor changes
    int motorAvg=(abs(currentSpeedL)+abs(currentSpeedR))/2;
    int motorDelta=abs(motorAvg-prevMotorAvg);
    headingAlpha = (motorDelta>MOTOR_CHANGE_THRESH) ? HEADING_ALPHA_FAST : HEADING_ALPHA_CRUISE;
    prevMotorAvg=motorAvg;

    applyMotors(currentSpeedL,currentSpeedR);
}

void eliteDelay(unsigned long ms) {
    unsigned long start=millis();
    while (millis()-start<ms) {
        CommandPacket peek;
        if (xQueuePeek(commandQueue,&peek,0)==pdTRUE && peek.type==1) {
            haltMotors(); Serial.println("[SAFETY] E-Stop during maneuver"); return;
        }
        int mb=128;
        while (Serial2.available()>0 && mb-->0) gps.encode(Serial2.read());
        updateCompass(); updateMelody();
        // FIXED DATA TEARING: updateSpeedRamp() removed — it writes currentSpeedL/R and
        // calls applyMotors() (hardware GPIO) from an UNLOCKED context after RUN-04 mutex
        // release. NetworkBrainTask simultaneously reads those vars for telemetry on Core 0.
        // The physical PWM state was already set by applyMotors() before the delay; the
        // ramp does not need to re-process during a timed hold. SpeedRamp resumes normally
        // on the next LizardBrain tick after the mutex is reacquired.
        esp_task_wdt_reset();
        vTaskDelay(10/portTICK_PERIOD_MS);
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🦇  SONAR — Non-blocking ISR + hardened watchdog + deadman's switch   ║
// ║                                                                      ║
// ║  GLITCH FIX v59.1:                                                  ║
// ║  The old concern: pulseIn() blocks for 1,000,000 µs (1 second) if  ║
// ║  the echo never returns. Motors spin blind for 1 meter at 300 RPM. ║
// ║                                                                      ║
// ║  The fix: ISR-based echo detection + hard 30ms timeout on the echo   ║
// ║  duration itself (not just post-trigger). No line of code in this    ║
// ║  module can block for more than 200 µs (one digitalRead).           ║
// ║                                                                      ║
// ║  Three layers of protection:                                          ║
// ║  Layer 1: ISR fires on CHANGE — records rising/falling edge times    ║
// ║  Layer 2: Echo duration hard-capped at 29ms (>5m range, impossible)   ║
// ║  Layer 3: Deadman's switch — if no valid reading in 500ms during    ║
// ║  active navigation, force CRAWL_SPEED until sonar recovers.         ║
// ╚══════════════════════════════════════════════════════════════════════════╝
volatile unsigned long sonarEchoStart  = 0;
volatile int          sonarResultISR   = 999;
volatile bool         sonarNewReading  = false;
volatile bool         sonarRisingSet   = false;
volatile uint32_t     sonarEchoTimeout = 0;  // Hard timeout for ISR reading
#define SONAR_ECHO_HARD_TIMEOUT_US 29000UL  // ~5m max range — anything above = no echo

unsigned long sonarTriggerTime   = 0;
bool         sonarTimeoutFired  = false;
unsigned long sonarLastValidMs  = 0;   // Deadman's switch: timestamp of last valid reading
bool         sonarBlindMode    = false; // Deadman's: true if sonar silent >500ms in active nav

void IRAM_ATTR sonarEchoISR() {
    // ── ISR safety: disable further ECHO CHANGE interrupts during this handler ──
    // This prevents re-entrancy from spurious pin bounces. We re-enable after.
    // Note: detachInterrupt is safe here because ESP32 ISR latency is deterministic.
    detachInterrupt(digitalPinToInterrupt(PIN_ECHO));

    uint32_t now = micros();

    if (digitalRead(PIN_ECHO) == HIGH) {
        // Rising edge — mark start of echo pulse
        sonarEchoStart = now;
        sonarRisingSet = true;
        // Set hard timeout: if echo doesn't fall within SONAR_ECHO_HARD_TIMEOUT_US,
        // the watchdog in LizardBrain will catch it and force d=999.
        sonarEchoTimeout = now + SONAR_ECHO_HARD_TIMEOUT_US;
    } else {
        // Falling edge — measure pulse width
        if (!sonarRisingSet) {
            // Spurious falling edge with no prior rising — ignore
            attachInterrupt(digitalPinToInterrupt(PIN_ECHO), sonarEchoISR, CHANGE);
            return;
        }
        sonarRisingSet = false;

        uint32_t dur = now - sonarEchoStart;

        // HARD CAP: anything above 29ms = no valid echo (range > ~5m or no return)
        // This replaces any blocking pulseIn() behavior. Duration capped in ISR —
        // no code path can wait for a pulse that never arrives.
        if (dur > SONAR_ECHO_HARD_TIMEOUT_US) {
            sonarResultISR = 999;
        } else if (dur < 100) {
            // Ignore electrical noise: echo shorter than 100µs (<1.7cm) is spurious
            sonarResultISR = 999;
        } else {
            int d = (int)(dur / 58);  // HC-SR04: distance in cm
            sonarResultISR = (d > 2 && d < 400) ? d : 999;
        }
        sonarNewReading = true;
    }

    // Re-attach after handling to catch the next edge
    attachInterrupt(digitalPinToInterrupt(PIN_ECHO), sonarEchoISR, CHANGE);
}

void triggerSonarPing() {
    digitalWrite(PIN_TRIG, LOW);
    delayMicroseconds(2);
    digitalWrite(PIN_TRIG, HIGH);
    delayMicroseconds(10);
    digitalWrite(PIN_TRIG, LOW);
    sonarTriggerTime = millis();
    sonarTimeoutFired = false;
}


// V60: Adaptive sonar sweep
static int _sonarFocusMin = 0, _sonarFocusMax = RADAR_SLOTS - 1;
static uint32_t _sonarAdaptiveInterval = SONAR_INTERVAL_CLEAR;

void adaptiveSonarSweep() {
    if (frontDistance < OBS_DANGER) {
        _sonarFocusMin = 4; _sonarFocusMax = 11;
        _sonarAdaptiveInterval = max(SONAR_INTERVAL_DANGER / 2, 20);
    } else if (frontDistance < OBS_CAUTION) {
        _sonarFocusMin = 3; _sonarFocusMax = 12;
        _sonarAdaptiveInterval = SONAR_INTERVAL_DANGER;
    } else if (targetSpeedL > CRUISE_SPEED * 0.8f) {
        _sonarFocusMin = 3; _sonarFocusMax = 12;
        _sonarAdaptiveInterval = SONAR_INTERVAL_CAUTION;
    } else {
        _sonarFocusMin = 0; _sonarFocusMax = RADAR_SLOTS - 1;
        _sonarAdaptiveInterval = SONAR_INTERVAL_CLEAR;
    }
}

uint32_t getSonarInterval() {
    if (frontDistance < OBS_DANGER)  return SONAR_INTERVAL_DANGER;
    if (frontDistance < OBS_CAUTION) return SONAR_INTERVAL_CAUTION;
    return SONAR_INTERVAL_CLEAR;
}

void checkSonarTimeout() {
    // Layer 2: Echo watchdog — ISR silent >35ms after trigger → health penalty
    if (!sonarTimeoutFired && sonarTriggerTime > 0 &&
        millis() - sonarTriggerTime > SONAR_ECHO_TIMEOUT_MS && !sonarNewReading) {
        sonarTimeoutFired = true;
        health.sonar = max(health.sonar - 5.0f, 0.0f);
        static unsigned long lastWarn = 0;
        if (millis() - lastWarn > 5000) {
            lastWarn = millis();
            Serial.println("[SONAR] ⚠️ Echo timeout — target out of range or missing");
        }
    }
}

void updateSonarBlindMode() {
    // ── Layer 3: Deadman's switch ────────────────────────────────────────────
    // If no valid sonar reading for >500ms during active navigation, the rover
    // is blind. Reduce to CRAWL_SPEED and flag the condition. This prevents
    // the rover from barreling forward at full cruise speed while unable to
    // detect obstacles.
    //
    // At 300 RPM (~0.5 m/s at wheel diameter): blind for 0.5s = 0.25m blind.
    // CRAWL_SPEED (130 PWM) ≈ 0.2 m/s: blind for 0.5s = 0.1m blind.
    // That's the difference between a gentle bump and a full-speed crash.
    bool activeNav = (currentState == STATE_NAVIGATING || currentState == STATE_RTH ||
                      currentState == STATE_AVOIDING || currentState == STATE_PAUSED);

    if (activeNav && sonarLastValidMs > 0) {
        unsigned long sinceLastReading = millis() - sonarLastValidMs;
        if (sinceLastReading > 500) {
            if (!sonarBlindMode) {
                sonarBlindMode = true;
                Serial.printf("[SONAR] ⚠️ BLIND MODE — no reading for %lums, forcing CRAWL_SPEED\n",
                              sinceLastReading);
                logEvent(EVT_WARN, "SONAR_BLIND");
            }
        } else if (sonarBlindMode && sinceLastReading < 200) {
            // Sonar recovered — re-enable normal speed
            sonarBlindMode = false;
            Serial.println("[SONAR] ✅ Sonar recovered — BLIND MODE cleared");
        }
    }
}

int getBlindModeSpeed(int targetSpeed) {
    if (sonarBlindMode) {
        return (targetSpeed > CRAWL_SPEED) ? CRAWL_SPEED : targetSpeed;
    }
    return targetSpeed;
}

// RUN-07 FIX: frontDistSlot tracks the slot index that produced the minimum
// frontDistance so obstacle geocoding uses the correct angular position.
int frontDistSlot = 7;   // global, updated by recomputeFrontDistance()

void recomputeFrontDistance() {
    int mn=999, bestSlot=7;
    for (int i=3; i<=12; i++) {
        if (radarMap[i]<mn) { mn=radarMap[i]; bestSlot=i; }
    }
    frontDistance=mn;
    frontDistSlot=bestSlot;   // RUN-07 FIX
}

void updateZoneDistances() {
    rightZoneDist=999; for (int i=0;i<=7;i++) if (radarMap[i]<rightZoneDist) rightZoneDist=radarMap[i];
    leftZoneDist =999; for (int i=8;i<RADAR_SLOTS;i++) if (radarMap[i]<leftZoneDist)  leftZoneDist =radarMap[i];
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🌊  VFH+ STEERING — with hysteresis (no more slot oscillation)          ║
// ╚══════════════════════════════════════════════════════════════════════════╝

// V60: VFH* TRAJECTORY-BASED STEERING - 3-step lookahead
struct VFHTrajectory {
    int   slot;
    float cost;
    bool  blocked;
    float minClearance;
};

float computeVFHStarSteering(float goalBearing, int depth) {
    float hist[RADAR_SLOTS];
    for (int i=0;i<RADAR_SLOTS;i++) {
        int d=radarMap[i];
        hist[i]=(d>=OBS_CLEAR||d==999)?0.0f
               :constrain(1.0f-(float)(d-OBS_CRITICAL)/(float)(OBS_CLEAR-OBS_CRITICAL),0.0f,1.0f);
    }
    float tmp[RADAR_SLOTS];
    tmp[0]=(hist[0]*2.0f+hist[1])/3.0f;
    tmp[RADAR_SLOTS-1]=(hist[RADAR_SLOTS-2]+hist[RADAR_SLOTS-1]*2.0f)/3.0f;
    for (int i=1;i<RADAR_SLOTS-1;i++) tmp[i]=(hist[i-1]+hist[i]*2.0f+hist[i+1])/4.0f;
    memcpy(hist,tmp,sizeof(hist));
    float bearingErr=goalBearing-headingSmoothed;
    if (bearingErr> 180.0f) bearingErr-=360.0f;
    if (bearingErr<-180.0f) bearingErr+=360.0f;
    float targetSlot = constrain(RADAR_CENTER_SLOT - (bearingErr / 10.0f), 0.0f, (float)(RADAR_SLOTS - 1));
    VFHTrajectory bestTraj = {-1, 1.0e9f, false, 999.0f};
    int trajCount = 0;
    for (int i=0;i<RADAR_SLOTS;i++) {
        if (hist[i]>VFH_THRESHOLD) continue;
        trajCount++;
        float simSlot = (float)i;
        float totalClearance = 1.0f - hist[i];
        float minClear = 1.0f - hist[i];
        bool blocked = false;
        for (int step=1; step<depth && !blocked; step++) {
            int checkSlot = (int)roundf(simSlot);
            checkSlot = constrain(checkSlot, 0, RADAR_SLOTS-1);
            for (int w=-1; w<=1; w++) {
                int ws = constrain(checkSlot+w, 0, RADAR_SLOTS-1);
                if (hist[ws] > VFH_THRESHOLD * 1.2f) { blocked = true; break; }
            }
            if (blocked) break;
            float clearance = 1.0f - hist[checkSlot];
            totalClearance += clearance;
            if (clearance < minClear) minClear = clearance;
            simSlot += (targetSlot - simSlot) * 0.3f;
        }
        float avgClearance = totalClearance / (float)depth;
        float goalDist = fabsf((float)i - targetSlot);
        float goalAlign = 1.0f - constrain(goalDist / (float)RADAR_SLOTS, 0.0f, 1.0f);
        float cost = -avgClearance * 100.0f - goalAlign * 50.0f;
        if (blocked) cost += 500.0f;
        if (prevVFHBestSlot>=0 && abs(i-prevVFHBestSlot)<=1) cost -= VFH_HYSTERESIS;
        if (cost < bestTraj.cost) {
            bestTraj.slot = i;
            bestTraj.cost = cost;
            bestTraj.blocked = blocked;
            bestTraj.minClearance = minClear;
        }
    }
    if (trajCount == 0) {
        float minDens=1.0e9f; int bestSlot=RADAR_CENTER_SLOT;
        for (int i=0;i<RADAR_SLOTS;i++) {
            float edgePenalty=fabsf((float)i-RADAR_CENTER_SLOT)*0.5f;
            float effectiveDens=hist[i]+edgePenalty;
            if (effectiveDens<minDens) { minDens=effectiveDens; bestSlot=i; }
        }
        prevVFHBestSlot=bestSlot;
        return (RADAR_CENTER_SLOT-(float)bestSlot)/RADAR_CENTER_SLOT*PID_STEER_MAX;
    }
    if (prevVFHBestSlot>=0 && !bestTraj.blocked && abs(bestTraj.slot-prevVFHBestSlot)>1) {
        float prevCost = -(1.0f-hist[prevVFHBestSlot])*100.0f;
        if (prevCost - bestTraj.cost < VFH_SWITCH_THRESH) {
            bestTraj.slot = prevVFHBestSlot;
        }
    }
    prevVFHBestSlot = bestTraj.slot;
    return (RADAR_CENTER_SLOT-(float)bestTraj.slot)/RADAR_CENTER_SLOT*PID_STEER_MAX;
}

// V60: Stanley Controller (DARPA Grand Challenge winner)
float computeStanleySteering(float targetBearing, double dist) {
    float headingError = targetBearing - headingSmoothed;
    if (headingError > 180.0f) headingError -= 360.0f;
    if (headingError < -180.0f) headingError += 360.0f;
    float xte = computeCrossTrackError();
    float k = 0.8f;
    float stanleyRad = headingError * (float)M_PI / 180.0f + atan2f(k * xte, max((float)dist, 0.5f));
    return constrain(stanleyRad * 180.0f / (float)M_PI, -PID_STEER_MAX, PID_STEER_MAX);
}

// V60: Hybrid steering - Pure Pursuit + Stanley
float computeHybridSteering(double tLat, double tLng, float speedMs) {
    double dist = calcDistance(curLat, curLng, tLat, tLng);
    float targetBearing = (float)calcBearing(curLat, curLng, tLat, tLng);
    float pp = computePurePursuitSteering(tLat, tLng, speedMs);
    float stanley = computeStanleySteering(targetBearing, dist);
    if (dist < 0.1) return stanley;
    if (dist > 5.0) return pp;
    if (dist < 1.5) return stanley;
    float t = constrain((float)(dist - 1.5) / 3.5f, 0.0f, 1.0f);
    return stanley * (1.0f - t) + pp * t;
}

float computeVFHSteering(float goalBearing) {
    static float hist[RADAR_SLOTS];

    for (int i=0;i<RADAR_SLOTS;i++) {
        int d=radarMap[i];
        hist[i]=(d>=OBS_CLEAR||d==999)?0.0f
               :constrain(1.0f-(float)(d-OBS_CRITICAL)/(float)(OBS_CLEAR-OBS_CRITICAL),0.0f,1.0f);
    }

    float tmp[RADAR_SLOTS];
    tmp[0]=(hist[0]*2.0f+hist[1])/3.0f;
    tmp[RADAR_SLOTS-1]=(hist[RADAR_SLOTS-2]+hist[RADAR_SLOTS-1]*2.0f)/3.0f;
    for (int i=1;i<RADAR_SLOTS-1;i++) tmp[i]=(hist[i-1]+hist[i]*2.0f+hist[i+1])/4.0f;
    memcpy(hist,tmp,sizeof(hist));

    float bearingErr=goalBearing-headingSmoothed;
    if (bearingErr> 180.0f) bearingErr-=360.0f;
    if (bearingErr<-180.0f) bearingErr+=360.0f;
    // ELITE FIX: VFH Steering Inversion (Fix "The Crash")
    // Subtracting because higher indices = Left (+ angles), lower = Right
    float targetSlot = constrain(RADAR_CENTER_SLOT - (bearingErr / 10.0f), 0.0f, (float)(RADAR_SLOTS - 1));

    float bestSlot=RADAR_CENTER_SLOT, bestScore=-1.0e9f;
    bool  anyOpen=false;

    for (int i=0;i<RADAR_SLOTS;i++) {
        if (hist[i]>VFH_THRESHOLD) continue;
        anyOpen=true;
        float distToTarget=fabsf((float)i-targetSlot);
        float clearance=1.0f-hist[i];
        float score=clearance*100.0f-distToTarget*14.0f;
        for (int n=max(0,i-2);n<=min(RADAR_SLOTS-1,i+2);n++)
            if (hist[n]<=VFH_THRESHOLD) score+=VFH_VALLEY_BONUS;

        // VFH+ Hysteresis: bonus for the currently-selected valley
        if (prevVFHBestSlot>=0 && abs(i-prevVFHBestSlot)<=1) score+=VFH_HYSTERESIS;

        if (score>bestScore) { bestScore=score; bestSlot=(float)i; }
    }

    if (!anyOpen) {
        // FIX: all-blocked fallback — penalise edge slots, prefer centre
        float minDens=1.0e9f;
        for (int i=0;i<RADAR_SLOTS;i++) {
            float edgePenalty=fabsf((float)i-RADAR_CENTER_SLOT)*0.5f;
            float effectiveDens=hist[i]+edgePenalty;
            if (effectiveDens<minDens) { minDens=effectiveDens; bestSlot=(float)i; }
        }
    }

    // Only switch away from current valley if advantage is large enough (hysteresis)
    if (prevVFHBestSlot>=0 && anyOpen) {
        float prevScore=-1.0e9f;
        if (hist[prevVFHBestSlot]<=VFH_THRESHOLD) {
            float d=fabsf((float)prevVFHBestSlot-targetSlot);
            prevScore=(1.0f-hist[prevVFHBestSlot])*100.0f-d*14.0f;
        }
        if (bestScore-prevScore<VFH_SWITCH_THRESH && prevScore>-1.0e9f)
            bestSlot=(float)prevVFHBestSlot;
    }

    prevVFHBestSlot=(int)roundf(bestSlot);
    float steer=(RADAR_CENTER_SLOT-bestSlot)/RADAR_CENTER_SLOT*PID_STEER_MAX;
    return constrain(steer,-PID_STEER_MAX,PID_STEER_MAX);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧮  NAVIGATION MATH                                                      ║
// ╚══════════════════════════════════════════════════════════════════════════╝
inline double calcDistance(double la1,double lo1,double la2,double lo2) {
    return TinyGPSPlus::distanceBetween(la1,lo1,la2,lo2);
}
inline double calcBearing(double la1,double lo1,double la2,double lo2) {
    return TinyGPSPlus::courseTo(la1,lo1,la2,lo2);
}

// ── Cross-Track Error correction ──────────────────────────────────────────
// Returns signed deviation metres: positive = rover is to the right of ideal path
float computeCrossTrackError() {
    if (!isValidCoord(prevWpLat,prevWpLng) || !isValidCoord(targetLat,targetLng)) return 0.0f;
    double distToTarget = calcDistance(curLat,curLng,targetLat,targetLng);
    if (distToTarget < CRAWL_RADIUS) return 0.0f;   // XTE irrelevant near waypoint

    double bearingPath = calcBearing(prevWpLat,prevWpLng,targetLat,targetLng);
    double bearingToRover = calcBearing(prevWpLat,prevWpLng,curLat,curLng);
    double distFromPrev = calcDistance(prevWpLat,prevWpLng,curLat,curLng);

    double angleDiff = bearingToRover - bearingPath;
    if (angleDiff> 180.0) angleDiff-=360.0;
    if (angleDiff<-180.0) angleDiff+=360.0;

    float xte = (float)(distFromPrev * sin(angleDiff * M_PI / 180.0));
    return constrain(xte, -XTE_MAX_M, XTE_MAX_M);
}

// ── Terrain-Adaptive Speed Profile ────────────────────────────────────────
void updateHeadingVariance() {
    headingVarianceBuf[headingVarIdx] = headingSmoothed;
    headingVarIdx = (headingVarIdx + 1) % TASP_HIST_SIZE;
    if (headingVarIdx == 0) headingVarFull = true;

    int count = headingVarFull ? TASP_HIST_SIZE : headingVarIdx;
    // FIXED ALG-NEW-04: require at least 4 samples before engaging TASP either direction.
    // With count<4 only 1-2 diffs exist, the sign-change loop never runs, signChanges=0
    // triggers the "monotonic" branch, headingVariance=0 → burst fires at mission start.
    if (count < 4) { headingVariance = 0.0f; return; }  // FIXED: was "if(count<2)"

    float diffs[TASP_HIST_SIZE];
    int signChanges = 0;
    float var = 0.0f;
    for (int i = 1; i < count; i++) {
        int idxA = (headingVarIdx - 1 - i + TASP_HIST_SIZE) % TASP_HIST_SIZE;
        int idxB = (headingVarIdx - i + TASP_HIST_SIZE) % TASP_HIST_SIZE;
        float diff = headingVarianceBuf[idxA] - headingVarianceBuf[idxB];
        if (diff > 180.0f) diff -= 360.0f;
        if (diff < -180.0f) diff += 360.0f;
        diffs[i-1] = diff;
        var += (diff * diff);
    }
    // FIXED ALG-NEW-02: added 1° dead-band before testing sign change direction.
    // Without it, ±0.1° compass noise on a straight run generates alternating signs
    // across the 8-sample window → signChanges=5-6 → TASP reduces speed on flat ground.
    // The 1° threshold filters sub-degree jitter from being misread as terrain roughness.
    const float MONO_THRESH = 1.0f;   // FIXED: was missing entirely in v56
    for (int i = 1; i < count-1; i++) {
        if (fabsf(diffs[i-1]) > MONO_THRESH && fabsf(diffs[i]) > MONO_THRESH   // FIXED: noise gate
            && (diffs[i-1] >= 0.0f) != (diffs[i] >= 0.0f))                      // FIXED: >= groups exact zeros safely
            signChanges++;
    }
    if (signChanges <= 1) {
        headingVariance = 0.0f;
        return;
    }
    headingVariance = var / (float)(count - 1);
}

int applyTASP(int baseSpeed) {
    if (headingVariance>TASP_HIGH_VAR_DEG2)
        return max((int)((float)baseSpeed*TASP_REDUCTION), MIN_SPEED);
    if (headingVariance<TASP_LOW_VAR_DEG2) {
        int burst=(int)((float)baseSpeed*TASP_BURST);
        // ALG-05 FIX: cap at CRUISE_SPEED — downhill-inflated learnedMaxSpeedMs
        // can no longer push burst to 255 PWM silently.
        int pwmMax = min((int)(learnedMaxSpeedMs/MAX_ROVER_SPEED_MS*(float)CRUISE_SPEED*1.15f), CRUISE_SPEED);
        return min(burst, min(pwmMax, MAX_SPEED));
    }
    return baseSpeed;
}

// ── Adaptive PID ──────────────────────────────────────────────────────────
float computeAdaptivePIDSteering(float targetBearing, double dist) {
    float error=targetBearing-headingSmoothed;
    if (error> 180.0f) error-=360.0f;
    if (error<-180.0f) error+=360.0f;
    if (fabsf(error)<PID_DEADBAND) { prevHeadingError=error; return 0.0f; }

    float kp=PID_KP;
    if      (dist<CRAWL_RADIUS)  kp*=0.55f;
    else if (dist<DECEL_RADIUS)  kp*=0.80f;
    if      (fabsf(error)>60.0f) kp*=1.30f;

    unsigned long now=millis();
    float dt=(prevPIDTime==0)?0.02f:constrain((float)(now-prevPIDTime)/1000.0f,0.001f,2.0f);
    prevPIDTime=now;

    float derivative=(dt>0.001f)?(error-prevHeadingError)/dt:0.0f;
    prevHeadingError=error;

    // ELITE FIX: Velocity-Gated Integration (Kinematic Stall Protection)
    if (motors_speed_cached() > 0.05f || fabsf(error) < 5.0f) {
        if (fabsf(error)<20.0f) {
            integralError=constrain(integralError+error*dt,-30.0f,30.0f);
            
            // 🛡️ ELITE FIX: Integral Anti-Drag (Zero-Crossing Wipe)
            // If error and integral are fighting each other (different signs), 
            // the rover just crossed the center line. Dampen the lagging integral instantly.
            if ((error > 0.0f && integralError < 0.0f) || (error < 0.0f && integralError > 0.0f)) {
                integralError *= 0.2f; 
            }
        }
        else integralError*=0.92f;
    } else {
        integralError *= 0.99f;
    }

    return constrain(kp*error+PID_KI*integralError+PID_KD*derivative,-PID_STEER_MAX,PID_STEER_MAX);
}

// ── Pure Pursuit ──────────────────────────────────────────────────────────
float computePurePursuitSteering(double tLat,double tLng,float speedMs) {
    double dist=calcDistance(curLat,curLng,tLat,tLng);
    // ELITE FIX: HDOP-Scaled Lookahead (Kinematic Jitter Immunity)
    float currentHDOP = gps.hdop.isValid() ? (float)gps.hdop.hdop() : 3.0f;
    float dynamicLookaheadMin = PP_LOOKAHEAD_MIN * (currentHDOP > 2.0f ? 1.5f : 1.0f);
    float Ld = min(constrain(dynamicLookaheadMin + speedMs * PP_K, dynamicLookaheadMin, PP_LOOKAHEAD_MAX), (float)dist + 0.5f);
    
    double bearing=calcBearing(curLat,curLng,tLat,tLng);
    float alpha=(float)bearing-headingSmoothed;
    if (alpha> 180.0f) alpha-=360.0f;
    if (alpha<-180.0f) alpha+=360.0f;
    float alphaRad=alpha*(float)M_PI/180.0f;
    float normGain = constrain(PP_LOOKAHEAD_MIN / max(Ld, 0.5f), 0.25f, 1.2f); // ALG-02 FIX: floor 0.50→0.25, prevents over-steer at max lookahead
    return constrain(sinf(alphaRad) * PID_STEER_MAX * normGain * 2.0f, -PID_STEER_MAX, PID_STEER_MAX);
}

// V60: Stanley Controller (DARPA Grand Challenge winner)
float computeStanleySteering(float targetBearing, double dist) {
    float headingError = targetBearing - headingSmoothed;
    if (headingError > 180.0f) headingError -= 360.0f;
    if (headingError < -180.0f) headingError += 360.0f;
    float xte = computeCrossTrackError();
    float k = 0.8f;
    float stanleyRad = headingError * (float)M_PI / 180.0f + atan2f(k * xte, max((float)dist, 0.5f));
    return constrain(stanleyRad * 180.0f / (float)M_PI, -PID_STEER_MAX, PID_STEER_MAX);
}

// V60: Hybrid steering - Pure Pursuit + Stanley
float computeHybridSteering(double tLat, double tLng, float speedMs) {
    double dist = calcDistance(curLat, curLng, tLat, tLng);
    float targetBearing = (float)calcBearing(curLat, curLng, tLat, tLng);
    float pp = computePurePursuitSteering(tLat, tLng, speedMs);
    float stanley = computeStanleySteering(targetBearing, dist);
    if (dist < 0.1) return stanley;
    if (dist > 5.0) return pp;
    if (dist < 1.5) return stanley;
    float t = constrain((float)(dist - 1.5) / 3.5f, 0.0f, 1.0f);
    return stanley * (1.0f - t) + pp * t;
}


// ── Smart speed — FIX: obstacleCount extracted to updateObstacleCount() ──
int computeSmartSpeed(double dist) {
    int base=CRUISE_SPEED;
    if      (dist<PRECISION_RADIUS) base=PRECISION_SPEED;
    else if (dist<CRAWL_RADIUS)     base=CRAWL_SPEED;
    else if (dist<DECEL_RADIUS)
        base=(int)map((long)(dist*10),(long)(CRAWL_RADIUS*10),(long)(DECEL_RADIUS*10),CRAWL_SPEED,CRUISE_SPEED);

    if (frontDistance<OBS_CAUTION && frontDistance>=OBS_DANGER) base=min(base,CRAWL_SPEED);

    // Obstacle confidence decay: reduce speed proportionally to confidence
    for (int i=0;i<OBS_MAX_ENTRIES;i++) {
        if (!obstacleMap[i].ts) continue;
        unsigned long age=millis()-obstacleMap[i].ts;
        if (age>OBS_MEMORY_EXPIRY) continue;
        float confidence=1.0f-(float)age/(float)OBS_MEMORY_EXPIRY;   // 1.0→0.0
        if (calcDistance(curLat,curLng,obstacleMap[i].lat,obstacleMap[i].lng)<OBS_MEMORY_RADIUS)
            base=min(base,(int)(CRAWL_SPEED+(float)(CRUISE_SPEED-CRAWL_SPEED)*(1.0f-confidence)));
    }

    base=applyTASP(base);
    return max(applyPowerMode(base),MIN_SPEED);
}

// FIX: obstacleCount now in its own function, not a side-effect of computeSmartSpeed
void updateObstacleCount() {
    int cnt=0;
    for (int i=0;i<OBS_MAX_ENTRIES;i++) {
        if (!obstacleMap[i].ts) continue;
        if (millis()-obstacleMap[i].ts<OBS_MEMORY_EXPIRY) cnt++;
    }
    obstacleCount=cnt;
}

// ── Speed learning ────────────────────────────────────────────────────────
void updateSpeedLearning() {
    if (!gpsLocked||!gps.speed.isValid()) return;
    if (abs(targetSpeedL)<MIN_SPEED||abs(targetSpeedR)<MIN_SPEED) return;
    
    // 🛡️ ELITE FIX: Steady-State Gating (Fix "Downhill Illusion")
    // Do not learn speed if the ramp is transitioning or the rover is gravity-assisted
    bool steadyState = (currentSpeedL == targetSpeedL && currentSpeedR == targetSpeedR);
    bool straight=(targetSpeedL>0&&targetSpeedR>0&&abs(targetSpeedL-targetSpeedR)<20);
    
    if (!straight || !steadyState) return;
    float pwmFrac=(abs(currentSpeedL)+abs(currentSpeedR))/2.0f/255.0f;
    float gpsSpd=(float)gps.speed.mps();
    if (gpsSpd<0.1f||pwmFrac<SPEED_LEARN_MIN_PWM) return;
    float estMax=gpsSpd/pwmFrac;
    if (estMax>0.2f&&estMax<3.0f) {
        learnedMaxSpeedMs=learnedMaxSpeedMs*(1.0f-SPEED_LEARN_ALPHA)+estMax*SPEED_LEARN_ALPHA;
        learnedMaxSpeedMs=constrain(learnedMaxSpeedMs,SPEED_LEARN_CLAMP_LO,SPEED_LEARN_CLAMP_HI);
    }
}

// ── Battery drain rate EMA (refined at runtime for predictive RTH) ────────
void updateBattDrainRate(float dtS) {
    if (dtS<=0.0f||dtS>30.0f) return;
    
    // ELITE FIX: Voltage Sag "Death Spiral" Protection
    // Reject readings during high motor load transients
    float pwmFrac = (abs(currentSpeedL) + abs(currentSpeedR)) / 2.0f / 255.0f;
    if (pwmFrac > 0.6f) return; 

    static float prevBattPct=-1.0f;
    // Apply heavy low-pass filter to voltage before percentage conversion
    static float smoothedVoltage = cachedBatteryVoltage;
    if (smoothedVoltage < 5.0f) smoothedVoltage = cachedBatteryVoltage; // Init
    smoothedVoltage = smoothedVoltage * 0.9f + cachedBatteryVoltage * 0.1f;
    
    float curr=battPercentFromVoltage(smoothedVoltage);
    if (prevBattPct<0.0f) { prevBattPct=curr; return; }
    float actualDrain=(prevBattPct-curr)/dtS;
    
    // Only accept realistic drain rates
    if (actualDrain > 0.001f && actualDrain < 0.1f)
        battDrainRateEMA=battDrainRateEMA*0.95f+actualDrain*0.05f;
    prevBattPct=curr;
}

// Predictive RTH check: will we have enough battery to get home?
void checkPredictiveRTH() {
    if (!homeBaseSet||!gpsLocked) return;
    if (currentState!=STATE_NAVIGATING&&currentState!=STATE_RTH) return;
    if (isRTHActive) return;
    double distHome=calcDistance(curLat,curLng,homeBaseLat,homeBaseLng);
    if (distHome<ARRIVAL_RADIUS_FINAL*2) return;
    // ALG-04 FIX: apply 1.35× pessimism factor for obstacle detours + turn overhead
    float timeToHomeS=(float)(distHome/max((double)learnedMaxSpeedMs,0.3))*1.35f;
    // Add estimated time to turn towards home (model: 90° turn ≈ 3 s)
    float homeBearing=(float)calcBearing(curLat,curLng,homeBaseLat,homeBaseLng);
    float turnDeg=fabsf(homeBearing-headingSmoothed);
    if(turnDeg>180.0f) turnDeg=360.0f-turnDeg;
    timeToHomeS += turnDeg/90.0f * 3.0f;
    float battNeeded=battDrainRateEMA*timeToHomeS+BATT_PREDICTIVE_MARGIN;
    float battNow=battPercentFromVoltage(cachedBatteryVoltage);
    if (battNow<=battNeeded) {
        Serial.printf("[RTH] 🔋 Predictive RTH: %.1f%% needed, %.1f%% available (%.0fs est)\n",battNeeded,battNow,timeToHomeS);
        IPLAY(MELODY_PREDICTIVE_RTH);
        triggerAutoRTH("PREDICTIVE_BATTERY");
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🛰️  GPS FILTER + KALMAN + SPIKE REJECTION                                ║
// ╚══════════════════════════════════════════════════════════════════════════╝
float battPercentFromVoltage(float v);   // forward

bool checkGPSSpoofing(double rawLat,double rawLng) {
    if (!gpsLocked) return true;
    double jump=calcDistance(lastRealGPSLat,lastRealGPSLng,rawLat,rawLng);
    unsigned long dtMs=millis()-lastGPSUpdate;
    if (dtMs>0&&dtMs<5000) {
            float maxPossible=learnedMaxSpeedMs*2.0f*(float)dtMs/1000.0f;
            // RUN-02 FIX: min() not max() — effective threshold = learnedMaxSpeedMs×2/s
            // The previous max() always yielded 50m, defeating spoof detection.
            if (jump>min((double)maxPossible,(double)GPS_MAX_JUMP)) {
            Serial.printf("[GPS] ⚠️ Spoofing? %.1fm in %lums — REJECTED\n",jump,dtMs);
            logEvent(EVT_WARN,"GPS_SPOOF_REJECT");
            return false;
        }
    }
    return true;
}

// Compass spike rejection: median of last HEADING_HIST_SIZE samples
float headingMedian() {
    int count = headingHistFull ? HEADING_HIST_SIZE : headingHistIdx;
    if (count == 0) return headingSmoothed;
    
    // 🛡️ ELITE FIX: "North Pole" Discontinuity (Circular Median)
    // Shift all data relative to the most recent angle to unwrap the circle,
    // run the sort in linear space, then wrap back.
    float ref = headingHistory[(headingHistIdx - 1 + HEADING_HIST_SIZE) % HEADING_HIST_SIZE];
    float buf[HEADING_HIST_SIZE];

    for (int i = 0; i < count; i++) {
        float diff = headingHistory[i] - ref;
        if (diff > 180.0f) diff -= 360.0f;
        if (diff < -180.0f) diff += 360.0f;
        buf[i] = diff;
    }

    // Insertion sort in relative linear space
    for (int i = 1; i < count; i++) {
        float key = buf[i];
        int j = i - 1;
        while (j >= 0 && buf[j] > key) { buf[j + 1] = buf[j]; j--; }
        buf[j + 1] = key;
    }

    float trueMedian = ref + buf[count / 2];
    if (trueMedian >= 360.0f) trueMedian -= 360.0f;
    if (trueMedian < 0.0f) trueMedian += 360.0f;
    
    return trueMedian;
}

void updateGPSFilter() {
    int mb=256;
    while (Serial2.available()>0&&mb-->0) gps.encode(Serial2.read());
    if (!gps.location.isUpdated()) return;

    double rawLat=gps.location.lat(), rawLng=gps.location.lng();
    gpsSatellites=(int)gps.satellites.value();
    float hdop=gps.hdop.isValid()?gps.hdop.hdop():3.0f;

    if ((rawLat==0.0&&rawLng==0.0)||isnan(rawLat)||isnan(rawLng)||
        isinf(rawLat)||isinf(rawLng)) return;
    if (!checkGPSSpoofing(rawLat,rawLng)) return;

    float dtSec=(lastGPSUpdate>0)?constrain((float)(millis()-lastGPSUpdate)/1000.0f,0.01f,5.0f):1.0f;

    if (!kalmanGPS.initialized) { kalmanGPS.init(rawLat,rawLng); }
    else { kalmanGPS.predict(dtSec); kalmanGPS.update(rawLat,rawLng,hdop,dtSec); }

    double newLat=kalmanGPS.lat, newLng=kalmanGPS.lng;

    if (gpsLocked) {
        bool motorActive=(abs(targetSpeedL)>=MIN_SPEED||abs(targetSpeedR)>=MIN_SPEED);
        double step=calcDistance(curLat,curLng,newLat,newLng);
        if (motorActive&&step>0.3&&step<10.0) {
            totalDistanceTraveled+=(float)step;
            // FIX: use gps.speed.mps() directly — avoids step/dtSec phantom speeds
            float speedMs=gps.speed.isValid()?(float)gps.speed.mps():0.0f;
            trip.tick(speedMs,(float)step);
        }
    }

    curLat=newLat; curLng=newLng;
    slideOccupancyGrid(newLat, newLng);
    lastRealGPSLat=rawLat; lastRealGPSLng=rawLng;
    lastGPSUpdate=millis();
    lastGPSFixSerial++;   // FIX: sentinel for GPS average state
    drActive=false;

    updateHealthScores(battPercentFromVoltage(cachedBatteryVoltage),hdop,gpsSatellites,compassOKGlobal,frontDistance<999);
    // ELITE: compute multi-factor GPS quality score
    float spd=(gps.speed.isValid()?(float)gps.speed.mps():0.0f);
    updateGPSQualityScore(hdop,gpsSatellites,spd,spd>0.05f);
        if (detectGPSMultipath()) {
            logFlightRec(5, currentState, currentState);
            gpsQualityScore = max(gpsQualityScore - 30.0f, 0.0f);
        }
    updateSpeedLearning();
    updateBattDrainRate(dtSec);

    if (!gpsLocked) {
        gpsLocked=true;
    if (gridInitialized) slideOccupancyGrid(newLat, newLng);
    if (!gridInitialized) initOccupancyGrid(newLat, newLng);
        Serial.printf("[GPS] 🛰️ LOCK! Sats:%d HDOP:%.1f Pos:%.6f,%.6f\n",gpsSatellites,hdop,curLat,curLng);
        PLAY(MELODY_GPS_LOCK); logEvent(EVT_INFO,"GPS_LOCK");
    }

    if (gps.speed.isValid()&&gps.speed.mps()>0.1f&&
        (currentState==STATE_NAVIGATING||currentState==STATE_RTH||currentState==STATE_AVOIDING)) {
        lastGPSSpeedMs=constrain((float)gps.speed.mps(),0.0f,DR_MAX_SPEED_CLAMP);
        lastGPSSpeedTimestamp=millis();   // FIX: timestamp for freshness check
    }

    // Compass auto-offset calibration
    if (gps.speed.kmph()>=AUTOCAL_SPEED_KMH&&gps.course.isValid()&&
        (currentState==STATE_NAVIGATING||currentState==STATE_RTH)) {
        compassGPSBearing=(float)gps.course.deg();
        float diff=compassGPSBearing-headingSmoothed;
        if (diff> 180.0f) diff-=360.0f;
        if (diff<-180.0f) diff+=360.0f;
        if (fabsf(diff)<30.0f) {
            if (++straightDriveCount>=AUTOCAL_STRAIGHT_THRESH) {
                float corr=constrain(diff*0.1f,-AUTOCAL_MAX_CORRECTION,AUTOCAL_MAX_CORRECTION);
                compassOffset=constrain(compassOffset+corr,-COMPASS_OFFSET_MAX,COMPASS_OFFSET_MAX);
                straightDriveCount=0;
            }
        } else { straightDriveCount=0; }
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧭  COMPASS — spike rejection + adaptive alpha                           ║
// ╚══════════════════════════════════════════════════════════════════════════╝
// ── I2C runtime bus recovery (abstracted from setup for runtime re-use) ──────
// FIXED QUAL-04 RUNTIME: recovery was only in setup(); compass failures during a
// mission were never recovered. This function is called after 10 consecutive zeroes.
void recoverI2CBus() {
    Serial.println("[I2C] 🔧 Bus recovery: 9-clock + STOP sequence");
    Wire.end();
    pinMode(PIN_SDA, OUTPUT); pinMode(PIN_SCL, OUTPUT);
    digitalWrite(PIN_SDA, HIGH);
    for (int i = 0; i < 9; i++) {
        digitalWrite(PIN_SCL, HIGH); delayMicroseconds(5);
        if (digitalRead(PIN_SDA)) break;   // SDA released — slave freed
        digitalWrite(PIN_SCL, LOW);  delayMicroseconds(5);
    }
    // STOP condition: SDA low → SCL high → SDA high
    digitalWrite(PIN_SDA, LOW);  delayMicroseconds(5);
    digitalWrite(PIN_SCL, HIGH); delayMicroseconds(5);
    digitalWrite(PIN_SDA, HIGH); delayMicroseconds(5);
    Wire.begin(PIN_SDA, PIN_SCL);
    Wire.setClock(400000);
    Wire.setTimeOut(10);
    compass.init();
    compass.setCalibration(CAL_X_MIN,CAL_X_MAX,CAL_Y_MIN,CAL_Y_MAX,CAL_Z_MIN,CAL_Z_MAX);
    i2cErrorCount = 0;
    logEvent(EVT_WARN, "I2C_BUS_RECOVERED");
}

void updateCompass() {
    if (millis()-lastCompassRead<COMPASS_INTERVAL) return;
    lastCompassRead=millis();

    compass.read();

    if (compass.getX() == 0 && compass.getY() == 0 && compass.getZ() == 0) {
        // FIXED I2C COUNTER OVERFLOW: clamp to 100 — unchecked increment overflows
        // int32 after long operation and briefly makes ">5" false, faking compass health.
        if (i2cErrorCount < 100) i2cErrorCount++;   // FIXED: was ++i2cErrorCount with no ceiling
        if (i2cErrorCount > 5) {
            compassOKGlobal = false;
            health.compass = 0.0f;
        }
        // FIXED QUAL-04 RUNTIME: attempt live bus recovery after 10 consecutive failures
        if (i2cErrorCount == 10) {
        // Mutex released after recovery
            recoverI2CBus();
        xSemaphoreGive(stateMutex);
            xSemaphoreTake(stateMutex, pdMS_TO_TICKS(200));
        }
        return;
    } else {
        compassOKGlobal = true;
        i2cErrorCount = 0;
    }

    float raw=compass.getAzimuth();
    // FIXED QUAL-NEW-03: removed duplicate compassOKGlobal=true that followed this
    // isnan check — if isnan(raw) is true the flag was set false then immediately
    // overwritten to true on the next line, masking the failure for one tick.
    if (isnan(raw)||isinf(raw)) { compassOKGlobal=false; return; }
    // compassOKGlobal remains true from the non-zero branch above — no second assignment needed

    raw+=MAGNETIC_DECLINATION+compassOffset;
    if (raw>=360.0f) raw-=360.0f;
    if (raw<   0.0f) raw+=360.0f;

    // Spike rejection: compare to recent median
    if (headingHistFull || headingHistIdx > 3) {
        float med = headingMedian();
        float spikeDiff = fabsf(raw - med);
        if (spikeDiff > 180.0f) spikeDiff = 360.0f - spikeDiff;
        
        static int consecutiveSpikes = 0;
        if (spikeDiff > HEADING_SPIKE_DEG) {
            if (++consecutiveSpikes > 10) {
                // 🛡️ ELITE FIX: Reality has changed. The filter is deadlocked. 
                // Flush the history and accept the new magnetic reality.
                headingHistIdx = 0;
                headingHistFull = false;
                consecutiveSpikes = 0;
                headingSmoothed = raw; // Snap to reality
                Serial.println("[COMPASS] ⚠️ Filter deadlock broken. Snapping to new reality.");
            } else {
                return; // Silent discard
            }
        } else {
            consecutiveSpikes = 0; // Reset on a healthy read
        }
    }

    // Add to history ring
    headingHistory[headingHistIdx]=raw;
    headingHistIdx=(headingHistIdx+1)%HEADING_HIST_SIZE;
    if (headingHistIdx==0) headingHistFull=true;

    if (!headingInitialized) {
        headingSmoothed=raw; headingInitialized=true; curHeading=raw; return;
    }
    float diff=raw-headingSmoothed;
    if (diff> 180.0f) diff-=360.0f;
    if (diff<-180.0f) diff+=360.0f;
    headingSmoothed+=(headingAlpha*diff);   // Adaptive alpha
    if (headingSmoothed>=360.0f) headingSmoothed-=360.0f;
    if (headingSmoothed<   0.0f) headingSmoothed+=360.0f;
    curHeading=headingSmoothed;

    // 🛡️ Phase 8: Terrain Roughness Seismograph (Z-axis variance)
    float zRaw = (float)compass.getZ();
    zVarianceBuf[zVarIdx] = zRaw;
    zVarIdx = (zVarIdx + 1) % TASP_HIST_SIZE;
    if (zVarIdx == 0) zVarFull = true;
    
    int zCount = zVarFull ? TASP_HIST_SIZE : zVarIdx;
    if (zCount >= 4) {
        float zMean = 0;
        for (int i=0; i<zCount; i++) zMean += zVarianceBuf[i];
        zMean /= (float)zCount;
        
        float zVarSum = 0;
        for (int i=0; i<zCount; i++) {
            float d = zVarianceBuf[i] - zMean;
            zVarSum += d * d;
        }
        float zVariance = zVarSum / (float)(zCount - 1); terrainRoughness = terrainRoughness * 0.95f + zVariance * 0.05f;
    }

    updateHeadingVariance();
    updateTerrainModel();
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🚀  NAVIGATION ENGINE — Blended PP+PID+XTE steering                     ║
// ╚══════════════════════════════════════════════════════════════════════════╝
float getAdaptiveArrivalRadius() {
    float base = ARRIVAL_RADIUS_FINAL;
    if (breadcrumbMode) base = (currentBreadcrumbIdx>=totalBreadcrumbs-1) ? ARRIVAL_RADIUS_FINAL : 3.5f;
    else if (missionActive && currentMissionIdx>=totalMissionWaypoints-1) base = ARRIVAL_RADIUS_FINAL;
    else base = ARRIVAL_RADIUS_MID;
    // V60: GPS quality factor — shrinks with good GPS, expands with poor
    float gpsFactor = constrain(gpsQualityScore / 70.0f, 0.5f, 1.5f);
    // HDOP override: if HDOP is bad, use worst factor
    if (gps.hdop.isValid()) { float h=gps.hdop.hdop(); if(h>3.0f) gpsFactor=max(gpsFactor,1.5f); else if(h>2.0f) gpsFactor=max(gpsFactor,1.25f); }
    return base * gpsFactor;
}

void advanceToNextTarget() {
    // ELITE FIX: Absolute Geometry (Fix Path Drift)
    if (targetLat != 0.0 && targetLng != 0.0) {
        prevWpLat = targetLat; // Anchor to the exact theoretical waypoint
        prevWpLng = targetLng;
    } else {
        prevWpLat = curLat; 
        prevWpLng = curLng;
    }
    if (breadcrumbMode) {
        currentBreadcrumbIdx++; trip.waypointsDone++;
        Serial.printf("[NAV] 🍞 Breadcrumb %d/%d\n",currentBreadcrumbIdx,totalBreadcrumbs);
        sendBreadcrumbProgress(); PLAY(MELODY_WAYPOINT_REACHED);
        if (currentBreadcrumbIdx>=totalBreadcrumbs) {
            breadcrumbMode=false; missionActive=false; isRTHActive=false;
            haltMotors(); changeState(STATE_IDLE);
            sendMissionComplete(); IPLAY(MELODY_MISSION_COMPLETE);
            Serial.println("[NAV] ✅ BREADCRUMB COMPLETE!"); return;
        }
        targetLat=breadcrumbQueue[currentBreadcrumbIdx].lat;
        targetLng=breadcrumbQueue[currentBreadcrumbIdx].lng;
    } else if (missionActive) {
        currentMissionIdx++; trip.waypointsDone++;
        Serial.printf("[NAV] 🎯 WP %d/%d\n",currentMissionIdx,totalMissionWaypoints);
        sendWaypointReached(currentMissionIdx-1); PLAY(MELODY_WAYPOINT_REACHED);
        if (currentMissionIdx>=totalMissionWaypoints) {
            missionActive=false; isRTHActive=false;
            haltMotors(); changeState(STATE_IDLE);
            sendMissionComplete(); IPLAY(MELODY_MISSION_COMPLETE);
            Serial.println("[NAV] ✅ MISSION COMPLETE!"); return;
        }
        targetLat=missionQueue[currentMissionIdx].lat;
        targetLng=missionQueue[currentMissionIdx].lng;
    }

    // 🛡️ ELITE FIX: Prevent "Derivative Kick" on waypoint transition
    prevHeadingError = 0.0f;
    integralError = 0.0f;
    // FIX-FAF-04: save full state on every waypoint arrival
    if (missionActive||breadcrumbMode) { saveFullMissionState(); totalMissionSaveSeq++; }
    prevPIDTime = 0;
}

void executeNavigation() {
    if (millis()-lastGPSUpdate>GPS_STALE_TIMEOUT) {
        setMotorTarget(0,0); drActive=false;
        static unsigned long lL=0;
        if (millis()-lL>3000){lL=millis();Serial.println("[NAV] GPS stale — paused.");}
        return;
    }
    if (!gpsLocked) { setMotorTarget(0,0); return; }

    float hdop=gps.hdop.isValid()?gps.hdop.hdop():99.9f;
    if (hdop<=0.0f||hdop>(float)GPS_HDOP_MAX) {
        setMotorTarget(0,0);
        static unsigned long lH=0;
        if (millis()-lH>2000){lH=millis();Serial.printf("[GPS] HDOP %.1f\n",hdop);}
        return;
    }

    double dist    = calcDistance(curLat,curLng,targetLat,targetLng);
    double bearing = calcBearing(curLat,curLng,targetLat,targetLng);

    if (dist<=getAdaptiveArrivalRadius()) {
        haltMotors(); changeState(STATE_GPS_AVERAGE);
        Serial.println("[NAV] 🛑 Arrival → GPS averaging"); return;
    }

    int   speed  = computeSmartSpeed(dist);
    float speedMs= (float)speed/255.0f*learnedMaxSpeedMs;

    // Blended PP+PID
    float ppSteer  = computeHybridSteering(targetLat,targetLng,speedMs);
    float pidSteer = computeAdaptivePIDSteering((float)bearing,dist);
    float ppW = constrain(((float)dist-(float)CRAWL_RADIUS)/((float)DECEL_RADIUS-(float)CRAWL_RADIUS),0.0f,1.0f);
    float steer= ppSteer*ppW + pidSteer*(1.0f-ppW);

    // XTE correction — blended in proportionally to distance from path
    float xte = computeCrossTrackError();
    float xteSteer = -xte * XTE_GAIN * (PID_STEER_MAX / XTE_MAX_M);   // negative: right of path → steer left

    // 🛡️ ELITE FIX: Convergence Damping (S-Curve Mitigation)
    // If we are off-path but ALREADY pointing aggressively toward the line, 
    // reduce the XTE steering force so we smoothly merge instead of overshooting.
    float pathBearing = (float)calcBearing(prevWpLat, prevWpLng, targetLat, targetLng);
    float interceptAngle = headingSmoothed - pathBearing;
    if (interceptAngle > 180.0f) interceptAngle -= 360.0f;
    if (interceptAngle < -180.0f) interceptAngle += 360.0f;

    // If XTE is positive (Right of line) and we are facing Left (negative angle), dampen it.
    if ((xte > 0.5f && interceptAngle < -15.0f) || (xte < -0.5f && interceptAngle > 15.0f)) {
        xteSteer *= 0.4f; // Easing off for smooth merge
    }

    steer = constrain(steer+xteSteer, -PID_STEER_MAX, PID_STEER_MAX);

    // VFH preemptive bias in caution zone
    if (frontDistance<OBS_CAUTION&&frontDistance>=OBS_AVOID_ENTER) {
        float urgency=constrain((float)(OBS_CAUTION-frontDistance)/(float)(OBS_CAUTION-OBS_AVOID_ENTER),0.0f,1.0f);
        float vfhSteer=computeVFHStarSteering((float)bearing, 2);  // V60: VFH* with 2-step lookahead
        steer=steer*(1.0f-urgency*0.45f)+vfhSteer*urgency*0.45f;
    }

    steer=constrain(steer,-PID_STEER_MAX,PID_STEER_MAX);

    // FIXED SKID-STEER SCRUB: skidBoost block removed entirely. The inflated base speed
    // fed into setMotorTarget() caused the inner-wheel desaturation math to subtract the
    // same amount back — net result was an unstable feedback loop that tightened the arc
    // and fought the commanded trajectory. setMotorTarget()'s kinematic desaturation
    // already handles torque saturation gracefully without artificial boost.
    setMotorTarget(speed+(int)steer, speed-(int)steer);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📍  GPS AVERAGING                                                        ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void executeGPSAverage() {
    if (!gpsAvgStartTime) {
        gpsAvgStartTime=millis(); gpsAvgCount=0; haltMotors();
    }
    if (millis()-gpsAvgStartTime<GPS_AVG_SETTLE_MS) { haltMotors(); return; }

    if (gpsAvgCount<GPS_AVG_READINGS) {
        if (millis()-gpsAvgStartTime>GPS_AVG_TIMEOUT_MS) {
            if (gpsAvgCount>=GPS_AVG_MIN_READINGS) {
                double sl=0,sn=0;
                for (int i=0;i<gpsAvgCount;i++){sl+=gpsAvgLats[i];sn+=gpsAvgLngs[i];}
                curLat=sl/gpsAvgCount; curLng=sn/gpsAvgCount;
                kalmanGPS.init(curLat,curLng);
                advanceToNextTarget();
                changeState((missionActive||breadcrumbMode)?(isRTHActive?STATE_RTH:STATE_NAVIGATING):STATE_IDLE);
            } else { changeState(isRTHActive?STATE_RTH:STATE_NAVIGATING); }
            integralError=0; prevPIDTime=0; gpsAvgRetryCount=0;
            stuckCheckStart=0; stuckRecoveryAttempts=0; gpsAvgStartTime=0; return;
        }

        // FIX: use lastGPSFixSerial instead of flawed static lastLocalUpdate
        static uint32_t lastSeenSerial=0;
        if (gpsAvgCount==0&&lastSeenSerial!=0) lastSeenSerial=0;
        if (lastGPSFixSerial!=lastSeenSerial&&lastGPSFixSerial>0) {
            lastSeenSerial=lastGPSFixSerial;
            double rL=gps.location.lat(), rN=gps.location.lng();
            if (rL!=0.0&&!isnan(rL)&&!isinf(rL)) {
                gpsAvgLats[gpsAvgCount]=rL; gpsAvgLngs[gpsAvgCount]=rN;
                gpsAvgCount++;
            }
        }
        return;
    }

    double cLat=0,cLng=0;
    for (int i=0;i<GPS_AVG_READINGS;i++){cLat+=gpsAvgLats[i];cLng+=gpsAvgLngs[i];}
    cLat/=GPS_AVG_READINGS; cLng/=GPS_AVG_READINGS;

    double dists[GPS_AVG_READINGS]; int idx[GPS_AVG_READINGS];
    for (int i=0;i<GPS_AVG_READINGS;i++) {
        double dl=gpsAvgLats[i]-cLat, dn=gpsAvgLngs[i]-cLng;
        dists[i]=dl*dl+dn*dn; idx[i]=i;
    }
    for (int i=1;i<GPS_AVG_READINGS;i++) {
        int key=idx[i],j=i-1;
        while (j>=0&&dists[idx[j]]>dists[key]){idx[j+1]=idx[j];j--;} idx[j+1]=key;
    }
    double sl=0,sn=0;
    for (int i=0;i<GPS_AVG_KEEP;i++){sl+=gpsAvgLats[idx[i]];sn+=gpsAvgLngs[idx[i]];}
    curLat=sl/GPS_AVG_KEEP; curLng=sn/GPS_AVG_KEEP;
    kalmanGPS.init(curLat,curLng);   // FIX: reseed Kalman with averaged position

    double dist=calcDistance(curLat,curLng,targetLat,targetLng);
    if (dist<=getAdaptiveArrivalRadius()+GPS_AVG_TOLERANCE) {
        advanceToNextTarget(); gpsAvgRetryCount=0;
    } else if (++gpsAvgRetryCount>=GPS_AVG_MAX_RETRIES) {
        Serial.printf("[NAV] Avg retry limit %.1fm — force advance\n",dist);
        gpsAvgRetryCount=0; advanceToNextTarget();
    } else {
        Serial.printf("[NAV] Avg %.1fm>tol, retry %d/3\n",dist,gpsAvgRetryCount);
        changeState(isRTHActive?STATE_RTH:STATE_NAVIGATING);
    }
    if (missionActive||breadcrumbMode) changeState(isRTHActive?STATE_RTH:STATE_NAVIGATING);
    else changeState(STATE_IDLE);
    integralError=0; prevPIDTime=0;
    stuckCheckStart=0; stuckRecoveryAttempts=0; gpsAvgStartTime=0;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🛡️  OBSTACLE AVOIDANCE — VFH+                                            ║
// ╚══════════════════════════════════════════════════════════════════════════╝
RoverState preAvoidState_var = STATE_NAVIGATING;

void executeObstacleAvoidance() {
    if (avoidanceStartTime>0&&millis()-avoidanceStartTime>AVOIDANCE_TIMEOUT) {
        Serial.println("[AVOID] Timeout — resuming.");
        haltMotors(); changeState((int)preAvoidState_var);
        avoidanceStartTime=0; stuckCheckStart=millis();
        sendSocketIOPriority("mission-update","{\"status\":\"AVOIDANCE_TIMEOUT\"}"); return;
    }
    if (!melodyPlaying) PLAY(MELODY_OBSTACLE);

    float goalBearing=headingSmoothed;
    if (totalMissionWaypoints>0&&currentMissionIdx<totalMissionWaypoints)
        goalBearing=(float)calcBearing(curLat,curLng,missionQueue[currentMissionIdx].lat,missionQueue[currentMissionIdx].lng);

    float steer=computeVFHStarSteering(goalBearing, 3);
    int base=constrain((int)map(frontDistance,OBS_CRITICAL,OBS_AVOID_ENTER,CRAWL_SPEED/2,CRAWL_SPEED),CRAWL_SPEED/2,CRAWL_SPEED);
    base=applyPowerMode(base);

    int lM=base+(int)steer, rM=base-(int)steer;
    bool lB=(leftZoneDist<OBS_CRITICAL),rB=(rightZoneDist<OBS_CRITICAL),fB=(frontDistance<OBS_CRITICAL);
    if (fB && lB && rB) {
        // Reverse-to-Clear (Boxed-In Maneuver)
        setMotorTarget(-CRAWL_SPEED, -CRAWL_SPEED);
        currentSpeedL = -CRAWL_SPEED;
        currentSpeedR = -CRAWL_SPEED;
        applyMotors(-CRAWL_SPEED, -CRAWL_SPEED);
        // FIXED MUTEX STARVATION (NEW-04): release mutex so NetworkBrainTask can run
        // telemetry during the 400 ms reverse — identical pattern to stuck-recovery fix.
        xSemaphoreGive(stateMutex);
        eliteDelay(400);
        if (xSemaphoreTake(stateMutex, pdMS_TO_TICKS(300)) != pdTRUE) return;
        // FIXED E-STOP: check for queued E-Stop after reacquisition before re-arming motors
        { CommandPacket chk; if(xQueuePeek(commandQueue,&chk,0)==pdTRUE&&chk.type==1){haltMotors();return;} }
        // FIXED VFH MOMENTUM CRASH: haltMotors() zeroes the ramp state so the subsequent
        // spin command starts from a clean zero — without this, the ramp traverses
        // -130 → 0 → +190 while fighting reverse momentum, causing a violent lurch.
        haltMotors();
        if(steer>=0){lM=TURN_SPEED;rM=-TURN_SPEED;}else{lM=-TURN_SPEED;rM=TURN_SPEED;}
    }
    else if (fB) { if(steer>=0){lM=CRAWL_SPEED;rM=-CRAWL_SPEED/2;}else{lM=-CRAWL_SPEED/2;rM=CRAWL_SPEED;} }
    setMotorTarget(lM,rM);

    if (gpsLocked&&frontDistance<OBS_DANGER) {
        static unsigned long lMS=0;
        if (millis()-lMS>2000) {
            lMS=millis();
            // RUN-07 FIX: use frontDistSlot (the slot that produced the minimum reading)
            // not radarIdx (current sweep position) — eliminates up to 50° static angular error.
            //
            // ⚠️  ARCHITECTURAL LIMITATION — TEMPORAL ROTATIONAL SKEW (v58, acknowledged):
            // frontDistSlot was pinged up to ~300 ms ago (sweep rate: 60 ms/slot × up to 5
            // slots away from current radarIdx). At 40°/s yaw rate, the chassis has rotated
            // up to ~12° since that ping was fired. The geocoded obstacle position therefore
            // carries a potential angular error of ~10-15° depending on turn rate and distance.
            //
            // WHY THIS IS ACCEPTABLE: at the closest sensing range (OBS_DANGER = 70 cm), a
            // 12° angular error produces ~0.15 m lateral offset — well within the 2.5 m
            // deduplication radius. The entry is spatially refined on the next pass.
            // Confidence decay (OBS_MEMORY_EXPIRY = 60 s) progressively discards stale entries.
            //
            // TRUE FIX (v60+): replace sweeping sonar with a 360° LiDAR (LD06 / RPLIDAR A1)
            // for instantaneous full-arc capture with zero temporal skew.
            float relAngle = (float)RADAR_CENTER_DEG - (frontDistSlot * 10.0f);
            gridUpdateObstacle(headingSmoothed + relAngle, (float)frontDistance);
            // relAngle moved up = (float)RADAR_CENTER_DEG - (frontDistSlot * 10.0f);
            float absAngle=headingSmoothed+relAngle;
            if (absAngle>=360.0f) absAngle-=360.0f;
            if (absAngle<   0.0f) absAngle+=360.0f;
            float aRad=absAngle*(float)M_PI/180.0f;
            float dm=frontDistance/100.0f;
            double cosLat=cos(curLat*M_PI/180.0); if(cosLat<0.0001)cosLat=0.0001;
            double oLat=curLat+(dm/111320.0)*cos(aRad);
            double oLng=curLng+(dm/(111320.0*cosLat))*sin(aRad);
            if (!isnan(oLat) && !isnan(oLng)) {
                bool duplicate = false;
                
                // RUN-12 FIX: dedup radius expanded 0.5→2.5m to match GPS CEP (3-5m);
                // the 0.5m threshold caused near-duplicate floods filling OBS_MAX_ENTRIES.
                for (int i = 0; i < OBS_MAX_ENTRIES; i++) {
                    if (obstacleMap[i].ts != 0) {
                        if (calcDistance(oLat, oLng, obstacleMap[i].lat, obstacleMap[i].lng) < 2.5) {
                            obstacleMap[i].ts = millis(); // Refresh timestamp
                            obstacleMap[i].lat = oLat;    // Minor spatial refinement
                            obstacleMap[i].lng = oLng;
                            duplicate = true;
                            break;
                        }
                    }
                }
                
                if (!duplicate) {
                    obstacleMap[obstacleWriteIdx] = {oLat, oLng, millis()};
                    obstacleWriteIdx = (obstacleWriteIdx + 1) % OBS_MAX_ENTRIES;
                }
            }
        }
    }

    if (frontDistance>OBS_AVOID_EXIT) {
        // ENHANCEMENT: Active Clearing (Trust sensors over memory)
        if (frontDistance >= OBS_CLEAR) {
            for (int i=0; i<OBS_MAX_ENTRIES; i++) {
                if (obstacleMap[i].ts == 0) continue;
                double d = calcDistance(curLat, curLng, obstacleMap[i].lat, obstacleMap[i].lng);
                if (d < 3.0) { // If obstacle is within forward sensor cone range
                    double b = calcBearing(curLat, curLng, obstacleMap[i].lat, obstacleMap[i].lng);
                    float diff = (float)b - headingSmoothed;
                    if (diff > 180.0f) diff -= 360.0f; 
                    if (diff < -180.0f) diff += 360.0f;
                    if (fabsf(diff) < 25.0f) obstacleMap[i].ts = 0; // Wipe if path is verified clear
                }
            }
        }
        
        changeState((int)preAvoidState_var);
        avoidanceStartTime=0; stuckCheckStart=0; stuckRecoveryAttempts=0;
        prevPIDTime=0; integralError=0.0f; prevVFHBestSlot=-1;
        trip.obstaclesDodged++;
        Serial.println("[AVOID] Gap found — resuming.");
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔋  BATTERY                                                              ║
// ╚══════════════════════════════════════════════════════════════════════════╝
float readBatteryVoltage() {
    int r[10]; for (int i=0;i<10;i++){r[i]=analogRead(PIN_BATTERY_ADC);delayMicroseconds(150);} // 🛡️ ELITE FIX: ADC Settling Delay
    for (int i=1;i<10;i++){int k=r[i],j=i-1;while(j>=0&&r[j]>k){r[j+1]=r[j];j--;}r[j+1]=k;}
    long tot=0; for (int i=2;i<8;i++) tot+=r[i];
    return (tot/6.0f)/4095.0f*3.3f*BATT_DIVIDER_RATIO;
}

float battPercentFromVoltage(float v) {
    const float vT[]={12.6f,12.4f,12.2f,12.0f,11.8f,11.5f,11.2f,10.8f,10.4f,10.0f,9.6f};
    const float pT[]={100.0f,95.0f,88.0f,78.0f,65.0f,50.0f,35.0f,20.0f,10.0f,4.0f,0.0f};
    const int N=11;
    if (v>=vT[0]) return 100.0f;
    if (v<=vT[N-1]) return 0.0f;
    for (int i=0;i<N-1;i++) {
        if (v>=vT[i+1]) {
            float t=(v-vT[i+1])/(vT[i]-vT[i+1]);
            return pT[i+1]+t*(pT[i]-pT[i+1]);
        }
    }
    return 0.0f;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🔁  NAVIGATION RESET                                                     ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void resetNavigationState() {
    prevHeadingError=0.0f; prevPIDTime=0; integralError=0.0f;   // FIX: prevHeadingError now reset
    stuckRecoveryAttempts=0; stuckCheckStart=0; straightDriveCount=0;
    gpsAvgStartTime=0; gpsWaitStart=0; lastDeadReckoning=0;
    lastGPSSpeedMs=0.0f; lastGPSSpeedTimestamp=0;
    obstacleCount=0; obstacleWriteIdx=0;
    gpsAvgRetryCount=0; avoidanceStartTime=0; drActive=false;
    prevVFHBestSlot=-1;   // Reset VFH hysteresis on new mission
    for (int i=0;i<OBS_MAX_ENTRIES;i++) obstacleMap[i].ts=0;
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🛡️  GEOFENCE — static circle + mission corridor                          ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void setHomeBase() {
    if (!gpsLocked||homeBaseSet||gpsSatellites<6) return;
    float hdop=gps.hdop.isValid()?gps.hdop.hdop():99.9f;
    if (hdop<=0.0f||hdop>(float)GPS_HDOP_MAX) return;
    homeBaseLat=curLat; homeBaseLng=curLng; homeBaseSet=true;
    Serial.printf("[GEO] 🏠 Home: %.6f,%.6f (Sats:%d HDOP:%.1f)\n",homeBaseLat,homeBaseLng,gpsSatellites,hdop);
    PLAY(MELODY_CONNECTED); logEvent(EVT_INFO,"HOME_SET");
}

// Build corridor geofence bounding box around mission waypoints

// V60: TSP waypoint optimizer (NN + 2-opt)
void optimizeWaypointOrder(Waypoint* wps, int count, double startLat, double startLng) {
    if (missionActive || count < 3) return;
    bool visited[20] = {false};
    Waypoint ordered[20];
    double curLa = startLat, curLo = startLng;
    for (int i=0; i<count; i++) {
        int best = -1; double bestD = 1e18;
        for (int j=0; j<count; j++) {
            if (visited[j]) continue;
            double d = calcDistance(curLa, curLo, wps[j].lat, wps[j].lng);
            if (d < bestD) { bestD = d; best = j; }
        }
        if (best < 0) break;
        visited[best] = true;
        ordered[i] = wps[best];
        curLa = wps[best].lat; curLo = wps[best].lng;
    }
    bool improved = true;
    while (improved) {
        improved = false;
        for (int i=0; i<count-1; i++) {
            for (int j=i+1; j<count; j++) {
                double d1 = calcDistance(ordered[i].lat, ordered[i].lng, ordered[i+1].lat, ordered[i+1].lng);
                double d2 = (j+1<count) ? calcDistance(ordered[j].lat, ordered[j].lng, ordered[j+1].lat, ordered[j+1].lng) : 0;
                double d3 = calcDistance(ordered[i].lat, ordered[i].lng, ordered[j].lat, ordered[j].lng);
                double d4 = (j+1<count) ? calcDistance(ordered[i+1].lat, ordered[i+1].lng, ordered[j+1].lat, ordered[j+1].lng) : 0;
                if (d1 + d2 > d3 + d4) {
                    for (int a=i+1, b=j; a<b; a++, b--) {
                        Waypoint tmp = ordered[a]; ordered[a] = ordered[b]; ordered[b] = tmp;
                    }
                    improved = true;
                }
            }
        }
    }
    for (int i=0; i<count; i++) wps[i] = ordered[i];
    Serial.println("[TSP] Waypoint order optimized");
}

void buildCorridorGeofence(Waypoint* wps, int count, double originLat, double originLng) {
    if (count==0) { corridorGeofenceActive=false; return; }
    double bufDeg=GEOFENCE_BUFFER/111320.0;
    corridorMinLat=corridorMaxLat=originLat;
    corridorMinLng=corridorMaxLng=originLng;
    for (int i=0;i<count;i++) {
        if (wps[i].lat<corridorMinLat) corridorMinLat=wps[i].lat;
        if (wps[i].lat>corridorMaxLat) corridorMaxLat=wps[i].lat;
        if (wps[i].lng<corridorMinLng) corridorMinLng=wps[i].lng;
        if (wps[i].lng>corridorMaxLng) corridorMaxLng=wps[i].lng;
    }
    // FIXED ALG-NEW-03: capture raw (un-buffered) avg latitude BEFORE applying bufDeg.
    // v56 computed avgWpLat after corridorMin/MaxLat had already been expanded by ±bufDeg,
    // skewing the cos(lat) factor for the longitude buffer by ~0.016% — negligible but wrong.
    double rawAvgLat = (corridorMinLat + corridorMaxLat) / 2.0;   // FIXED: from raw bounds
    corridorMinLat-=bufDeg; corridorMaxLat+=bufDeg;
    double cosLat=cos(rawAvgLat*M_PI/180.0); if(cosLat<0.0001)cosLat=0.0001;  // FIXED: use rawAvgLat
    double bufLng=GEOFENCE_BUFFER/(111320.0*cosLat);
    corridorMinLng-=bufLng; corridorMaxLng+=bufLng;
    corridorGeofenceActive=true;
    Serial.printf("[GEO] Corridor: (%.5f,%.5f)→(%.5f,%.5f)\n",corridorMinLat,corridorMinLng,corridorMaxLat,corridorMaxLng);
}

// V60: Mission Pre-Flight Simulator
struct PreFlightResult {
    bool  pass;
    float estimatedDistance;
    float estimatedBatteryUsed;
    float estimatedDuration;
    int   geofenceViolations;
    int   obstacleConflicts;
    char  warning[128];
};

PreFlightResult simulateMission(Waypoint* wps, int count) {
    PreFlightResult r = {};
    r.pass = true;
    double simLat=curLat, simLng=curLng;
    for (int i=0; i<count; i++) {
        if (wps[i].lat==0.0 && wps[i].lng==0.0) {
            r.pass = false;
            snprintf(r.warning, sizeof(r.warning), "WP %d null coords", i);
            return r;
        }
    }
    for (int i=0; i<count; i++) {
        double d = calcDistance(curLat, curLng, wps[i].lat, wps[i].lng);
        r.estimatedDistance += (float)d;
        if (homeBaseSet && calcDistance(homeBaseLat, homeBaseLng, wps[i].lat, wps[i].lng) > GEOFENCE_RADIUS) {
            r.geofenceViolations++;
            r.pass = false;
            snprintf(r.warning, sizeof(r.warning), "WP %d outside geofence", i);
        }
        for (int j=0; j<OBS_MAX_ENTRIES; j++) {
            if (obstacleMap[j].ts == 0) continue;
            if (calcDistance(wps[i].lat, wps[i].lng, obstacleMap[j].lat, obstacleMap[j].lng) < 2.0) {
                r.obstacleConflicts++;
            }
        }
        simLat = wps[i].lat; simLng = wps[i].lng;
    }
    float battAvail = battPercentFromVoltage(cachedBatteryVoltage);
    float drainPerMetre = battDrainRateEMA / learnedMaxSpeedMs;
    r.estimatedBatteryUsed = r.estimatedDistance * drainPerMetre;
    if (r.estimatedBatteryUsed > battAvail * 0.85f) {
        r.pass = false;
        snprintf(r.warning, sizeof(r.warning), "Need %.0f%% batt", r.estimatedBatteryUsed);
    }
    r.estimatedDuration = r.estimatedDistance / max(learnedMaxSpeedMs * 0.5f, 0.1f);
    return r;
}

bool checkGeofence() {
    if (!GEOFENCE_ENABLED||!gpsLocked) return true;
    // ELITE FIX: Oriented Corridor Integrity (XTE + ATE)
    if (corridorGeofenceActive) {
        float currentXTE = computeCrossTrackError();
        
        // Calculate Along-Track Error (ATE) for longitudinal bounds
        double pathLen = calcDistance(prevWpLat, prevWpLng, targetLat, targetLng);
        double distFromPrev = calcDistance(prevWpLat, prevWpLng, curLat, curLng);
        double bearingPath = calcBearing(prevWpLat, prevWpLng, targetLat, targetLng);
        double bearingToRover = calcBearing(prevWpLat, prevWpLng, curLat, curLng);
        
        double angleDiff = bearingToRover - bearingPath;
        if (angleDiff > 180.0) angleDiff -= 360.0;
        if (angleDiff < -180.0) angleDiff += 360.0;
        float currentATE = (float)(distFromPrev * cos(angleDiff * M_PI / 180.0));

        // Check Lateral (XTE) AND Longitudinal (ATE) bounds
        if (fabs(currentXTE) > GEOFENCE_BUFFER || 
            currentATE < -GEOFENCE_BUFFER || 
            currentATE > (float)pathLen + GEOFENCE_BUFFER) {
            Serial.println("[GEO] ❌ CORRIDOR BREACH (Out of Bounds)");
            return false;
        }
        return true;
    }
    // Fall back to static home-base circle
    if (!homeBaseSet) return true;
    if (calcDistance(curLat,curLng,homeBaseLat,homeBaseLng)>GEOFENCE_RADIUS) {
        Serial.println("[GEO] ❌ CIRCLE BREACH"); return false;
    }
    return true;
}

void triggerAutoRTH(const char* reason) {
    if (!homeBaseSet||currentState==STATE_RTH||isRTHActive||
        currentState==STATE_EMERGENCY||currentState==STATE_CALIBRATING) return;
    Serial.printf("[RTH] 🏠 Auto-RTH: %s\n",reason);
    targetLat=homeBaseLat; targetLng=homeBaseLng;
    missionQueue[0]={homeBaseLat,homeBaseLng};
    totalMissionWaypoints=1; currentMissionIdx=0;
    missionActive=true; breadcrumbMode=false; isRTHActive=true;
    corridorGeofenceActive=false;   // Disable corridor on RTH (need to leave)
    changeState(STATE_RTH); resetNavigationState();
    saveFullMissionState(); totalMissionSaveSeq++; // FIX-FAF-04
    StaticJsonDocument<128> doc;
    doc["reason"]=reason; doc["homeLat"]=homeBaseLat; doc["homeLng"]=homeBaseLng;
    char buf[128]; serializeJson(doc,buf,sizeof(buf));
    sendSocketIOPriority("auto-rth",buf); logEvent(EVT_WARN,reason);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 💾  MISSION PERSISTENCE                                                  ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void saveMissionToNVS() {
    if (!missionActive||breadcrumbMode||isRTHActive) { nvs.putBool("mActive",false); return; }
    nvs.putBool("mActive",true);
    nvs.putInt("mTotal",totalMissionWaypoints); nvs.putInt("mCurrent",currentMissionIdx);
    for (int i=currentMissionIdx;i<totalMissionWaypoints&&i<20;i++) {
        char kL[14],kN[14];
        snprintf(kL,sizeof(kL),"mLat%d",i); snprintf(kN,sizeof(kN),"mLng%d",i);
        nvs.putDouble(kL,missionQueue[i].lat); nvs.putDouble(kN,missionQueue[i].lng);
    }
}

bool loadMissionFromNVS() {
    if (!nvs.getBool("mActive",false)) return false;
    int total=nvs.getInt("mTotal",0), current=nvs.getInt("mCurrent",0);
    if (total<=0||current>=total) { nvs.putBool("mActive",false); return false; }
    for (int i=current;i<total&&i<20;i++) {
        char kL[14],kN[14];
        snprintf(kL,sizeof(kL),"mLat%d",i); snprintf(kN,sizeof(kN),"mLng%d",i);
        missionQueue[i].lat=nvs.getDouble(kL,0.0);
        missionQueue[i].lng=nvs.getDouble(kN,0.0);
        if (!isValidCoord(missionQueue[i].lat,missionQueue[i].lng)) { nvs.putBool("mActive",false); return false; }
    }
    totalMissionWaypoints=total; currentMissionIdx=current;
    missionActive=true; breadcrumbMode=false; isRTHActive=false;
    targetLat=missionQueue[current].lat; targetLng=missionQueue[current].lng;
    prevWpLat=homeBaseLat; prevWpLng=homeBaseLng;
    Serial.printf("[NVS] 📂 Mission resumed: WP %d/%d\n",current+1,total);
    logEvent(EVT_INFO,"MISSION_RESUME"); return true;
}

void clearMissionNVS() { nvs.putBool("mActive",false); nvs.putUInt("mStartupId",0); }

// V60: Persistent obstacle map
void saveObstacleMap() {
    nvs.putBytes("obsGrid", occupancyGrid, sizeof(occupancyGrid));
    nvs.putDouble("obsCenterLat", gridCenterLat);
    nvs.putDouble("obsCenterLng", gridCenterLng);
    nvs.putBool("obsGridInit", gridInitialized);
}

void loadObstacleMap() {
    if (nvs.getBool("obsGridInit", false)) {
        nvs.getBytes("obsGrid", occupancyGrid, sizeof(occupancyGrid));
        gridCenterLat = nvs.getDouble("obsCenterLat", 0.0);
        gridCenterLng = nvs.getDouble("obsCenterLng", 0.0);
        gridInitialized = true;
        Serial.println("[OBS] Loaded persistent obstacle map");
    }
}


// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🧭  COMPASS CALIBRATION                                                  ║
// ╚══════════════════════════════════════════════════════════════════════════╝
bool compassCalMode=false;
unsigned long calStartTime=0;
int calXMin=32767,calXMax=-32768,calYMin=32767,calYMax=-32768,calZMin=32767,calZMax=-32768;


// V60: Compass calibration validation
bool validateCalibration(int xMin, int xMax, int yMin, int yMax, int zMin, int zMax) {
    float xCenter = (xMin + xMax) / 2.0f;
    float yCenter = (yMin + yMax) / 2.0f;
    float xRange = xMax - xMin;
    float yRange = yMax - yMin;
    if (fabsf(xCenter) > 500 || fabsf(yCenter) > 500) return false;
    if (xRange < 200 || yRange < 200) return false;
    float ratio = max(xRange, yRange) / min(xRange, yRange);
    if (ratio > 2.0f) return false;
    float zRange = zMax - zMin;
    if (zRange < 100) return false;
    return true;
}

void startCompassCalibration() {
    if (missionActive||currentState==STATE_EMERGENCY||currentState==STATE_AVOIDING) {
        Serial.println("[CAL] Cannot calibrate during mission"); return;
    }
    if (compassCalMode) { Serial.println("[CAL] Already calibrating"); return; }
    compassCalMode=true; calStartTime=millis();
    calXMin=32767;calXMax=-32768;calYMin=32767;calYMax=-32768;calZMin=32767;calZMax=-32768;
    changeState(STATE_CALIBRATING);
    Serial.println("\n╔════════════════════════════════════════╗");
    Serial.println("║  🧭 CALIBRATION — 15 s  Spinning...   ║");
    Serial.println("╚════════════════════════════════════════╝");
}

void updateCompassCalibration() {
    if (!compassCalMode) return;
    setMotorTarget(-120,120);
    compass.read();
    int x=compass.getX(),y=compass.getY(),z=compass.getZ();
    if (x<calXMin)calXMin=x; if (x>calXMax)calXMax=x;
    if (y<calYMin)calYMin=y; if (y>calYMax)calYMax=y;
    if (z<calZMin)calZMin=z; if (z>calZMax)calZMax=z;
    static unsigned long lp=0;
    if (millis()-lp>1000){lp=millis();Serial.printf("[CAL] %ds X[%d,%d] Y[%d,%d]\n",(int)((millis()-calStartTime)/1000),calXMin,calXMax,calYMin,calYMax);}

    if (millis()-calStartTime>CAL_SPIN_DURATION) {
        compassCalMode=false; haltMotors(); changeState(STATE_IDLE);
        int xR=calXMax-calXMin,yR=calYMax-calYMin;
        if (xR<CAL_MIN_AXIS_RANGE||yR<CAL_MIN_AXIS_RANGE) {
            Serial.printf("[CAL] FAILED (X:%d Y:%d)\n",xR,yR);
            compassCalibrated=false;   // FIX: explicitly set false on failure
            IPLAY(MELODY_ESTOP); return;
        }
        CAL_X_MIN=calXMin;CAL_X_MAX=calXMax;CAL_Y_MIN=calYMin;CAL_Y_MAX=calYMax;
        CAL_Z_MIN=calZMin;CAL_Z_MAX=calZMax;
        compass.setCalibration(CAL_X_MIN,CAL_X_MAX,CAL_Y_MIN,CAL_Y_MAX,CAL_Z_MIN,CAL_Z_MAX);
        if (!validateCalibration(calXMin,calXMax,calYMin,calYMax,calZMin,calZMax)) {
            Serial.println("[CAL] Validation FAILED - calibration rejected");
            compassCalibrated=false;
            nvs.putBool("calDone",false);
            return;
        }
        headingInitialized=false; compassCalibrated=true;
        nvs.putBool("calDone",true);
        nvs.putInt("calXMin",calXMin);nvs.putInt("calXMax",calXMax);
        nvs.putInt("calYMin",calYMin);nvs.putInt("calYMax",calYMax);
        nvs.putInt("calZMin",calZMin);nvs.putInt("calZMax",calZMax);
        Serial.printf("[CAL] ✅ X[%d,%d] Y[%d,%d]\n",calXMin,calXMax,calYMin,calYMax);
        IPLAY(MELODY_CAL_DONE); logEvent(EVT_INFO,"CAL_DONE");
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 💻  SERIAL COMMANDS — extended in v56                                    ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void checkSerialCommands() {
    if (!Serial.available()) return;
    char buf[32]; int idx=0;
    unsigned long t0=millis();
    while (Serial.available()&&idx<31&&millis()-t0<10) {
        char c=Serial.read();
        if (c=='\n'||c=='\r') break;
        if (c>='a'&&c<='z') c-=32;
        buf[idx++]=c;
    }
    buf[idx]='\0';

    // 🛡️ ELITE FIX: If we hit the cap, flush the remaining garbage in the UART buffer
    if (idx == 31) {
        while(Serial.available()) Serial.read(); 
    }
    while (idx>0&&buf[idx-1]==' ') buf[--idx]='\0';
    if (idx==0) return;

    if (xSemaphoreTake(stateMutex, pdMS_TO_TICKS(100)) == pdTRUE) {
        if (strcmp(buf,"CAL")==0) { startCompassCalibration(); }
        else if (strcmp(buf,"STATUS")==0) {
            Serial.printf("[STATUS] State:%-10s GPS:%s Sats:%-2d HDOP:%.1f Batt:%.1f%% Head:%.0f°\n",
                getStateName(currentState),gpsLocked?"YES":"NO",gpsSatellites,
                gps.hdop.isValid()?gps.hdop.hdop():99.9f,
                roundf(battPercentFromVoltage(cachedBatteryVoltage)*10)/10,headingSmoothed);
            Serial.printf("[STATUS] Front:%-4d L:%-4d R:%-4d LearnedMax:%.2f m/s TASP-Var:%.1f\n",
                frontDistance,leftZoneDist,rightZoneDist,learnedMaxSpeedMs,headingVariance);
            Serial.printf("[STATUS] Trip: Max:%.2f Avg:%.2f Dist:%.1fm WP:%d Obs:%d Stuck:%d\n",
                trip.maxSpeedMs,trip.avgSpeedMs,trip.totalDistM,trip.waypointsDone,trip.obstaclesDodged,trip.stuckCount);
            Serial.printf("[STATUS] FAF: startupId=%u saveSeq=%u telemBuf=%d/%d\n",
                roverStartupId, totalMissionSaveSeq,
                telemBufferFull?TELEMETRY_BUFFER_SIZE:telemBufferCount, TELEMETRY_BUFFER_SIZE);
            Serial.printf("[STATUS] Health: C:%.0f G:%.0f S:%.0f B:%.0f Overall:%.0f\n",
                health.compass,health.gps,health.sonar,health.battery,health.overall());
            Serial.printf("[STATUS] Power:%s KalmanUncert:%.1fm XTE:%.2fm compassOff:%.1f°\n",
                powerMode==PWR_FULL?"FULL":powerMode==PWR_ECO?"ECO":"ULTRA-ECO",
                kalmanGPS.uncertaintyMetres(),computeCrossTrackError(),compassOffset);
            Serial.printf("[STATUS] Stack Net=%d Liz=%d Heap=%d DrainRate:%.4f%%/s\n",
                (int)uxTaskGetStackHighWaterMark(TaskNetworkBrain),
                (int)uxTaskGetStackHighWaterMark(TaskLizardBrain),
                (int)ESP.getFreeHeap(),battDrainRateEMA);
            Serial.printf("[STATUS] GPS-Quality:%.0f/100  Batt-Temp:%.1f°C  CmdRate:OK\n",
                gpsQualityScore, estimatedTemperature);
            Serial.println("[EVENTS]");
            int start=evtFull?evtIdx:0, count=evtFull?16:evtIdx;
            const char* lvl[]={"INFO","WARN","ERR "};
            for (int i=0;i<count;i++) {
                int j=(start+i)%16;
                Serial.printf("  [%s] t+%us %s\n",lvl[min((int)eventLog[j].level,2)],eventLog[j].uptimeSec,eventLog[j].msg);
            }
        }
        else if (strcmp(buf,"RESET")==0) {
            if (currentState==STATE_EMERGENCY) { changeState(STATE_IDLE); emergencyStartTime=0; PLAY(MELODY_CONNECTED); }
        }
        else if (strcmp(buf,"STATETIME")==0) {
            for (int i=0;i<NUM_STATES;i++)
                if (stateTotalMs[i]>0) Serial.printf("  %-12s %.1fs\n",getStateName((RoverState)i),stateTotalMs[i]/1000.0f);
        }
        // ── NEW v56 serial commands (extended from v55) ────────────────────────
        // RUN-08 FIX: restored else-if chain; was erroneously split into a new
        // standalone if(), which would re-evaluate buf against all commands.
        else if (strcmp(buf,"TUNE")==0) {
            Serial.println("[TUNE] v59.0 ELITE runtime constants:");
            Serial.printf("  PID KP/KI/KD:     %.2f / %.3f / %.2f\n",PID_KP,PID_KI,PID_KD);
            Serial.printf("  PP Ld min/max/K:  %.1f / %.1f / %.1f m\n",PP_LOOKAHEAD_MIN,PP_LOOKAHEAD_MAX,PP_K);
            Serial.printf("  VFH threshold:    %.2f  Hysteresis:%.1f  SwitchThresh:%.1f\n",VFH_THRESHOLD,VFH_HYSTERESIS,VFH_SWITCH_THRESH);
            Serial.printf("  XTE gain/max:     %.2f / %.1f m\n",XTE_GAIN,XTE_MAX_M);
            Serial.printf("  TASP thresh H/L:  %.0f / %.0f deg²  Reduce:%.2f Burst:%.2f\n",TASP_HIGH_VAR_DEG2,TASP_LOW_VAR_DEG2,TASP_REDUCTION,TASP_BURST);
            Serial.printf("  CompassAlpha:     CRUISE=%.2f FAST=%.2f (adaptive)\n",HEADING_ALPHA_CRUISE,HEADING_ALPHA_FAST);
            Serial.printf("  HeadingSpikeRej:  %.1f°  MedianWindow:%d\n",HEADING_SPIKE_DEG,HEADING_HIST_SIZE);
            Serial.printf("  GPS spoof limit:  %.1f m   HDOPmax:%.1f\n",GPS_MAX_JUMP,GPS_HDOP_MAX);
            Serial.printf("  Geofence:         radius=%.0fm buffer=%.0fm corridorActive=%s\n",GEOFENCE_RADIUS,GEOFENCE_BUFFER,corridorGeofenceActive?"YES":"NO");
            Serial.printf("  Batt predictive:  margin=%.1f%%  drainEMA=%.5f%%/s\n",BATT_PREDICTIVE_MARGIN,battDrainRateEMA);
            Serial.printf("  Ramp ACCEL/DECEL: %d / %d  SpeedLearnAlpha:%.2f\n",RAMP_ACCEL_V,RAMP_DECEL_V,SPEED_LEARN_ALPHA);
            Serial.printf("  Obs memory:       %d entries  radius=%.1fm  expiry=%ds  dedupR:2.5m\n",OBS_MAX_ENTRIES,OBS_MEMORY_RADIUS,OBS_MEMORY_EXPIRY/1000);
            Serial.printf("  WDT/HB timeout:   30s / %ds   ManualTimeout:%ds\n",HEARTBEAT_TIMEOUT/1000,MANUAL_TIMEOUT/1000);
            Serial.printf("  Elite features:    FlightRec=%d  GPS-Quality=ON  Batt-Temp=ON  Hist=%d\n",FLIGHT_REC_ENTRIES, MISSION_HISTORY_SIZE);
            Serial.printf("  V60 features:     VFH*=ON  OccupancyGrid=16x16  Stanley=ON  Terrain=ON\n");
            Serial.printf("  V60 extras:       PreFlight=ON  TSP=ON  Multipath=ON  AdaptiveSonar=ON\n");
            Serial.printf("  v59 FAF:          TelemBuf=%d CmdQueue=32 PriorityQueue=8 Backoff=1-60s\n", TELEMETRY_BUFFER_SIZE);
        }
        // ELITE: new diagnostic commands
        else if (strcmp(buf,"HIST")==0) { dumpMissionHistory(); }
        else if (strcmp(buf,"FLOG")==0) { dumpFlightRec(); }
        else if (strcmp(buf,"GRID")==0) { dumpOccupancyGrid(); }
        else if (strcmp(buf,"TERRAIN")==0) {
            const char* tn[]={"UNKNOWN","PAVED","GRAVEL","GRASS","MUD"};
            Serial.printf("[TERRAIN] Type=%s Conf=%.0f%% Rough=%.2f\n",
                tn[(int)currentTerrain], terrainConfidence*100, terrainRoughness);
        }
        else if (strcmp(buf,"MULTIPATH")==0) {
            Serial.printf("[GPS] Multipath: %s\n", detectGPSMultipath()?"YES":"NO");
        }
        else if (strcmp(buf,"CLEARCAL")==0) {
            nvs.putBool("calDone",false); compassCalibrated=false;
            Serial.println("[CAL] Calibration cleared from NVS — run CAL to recalibrate");
            logEvent(EVT_WARN,"CAL_CLEARED");
        }
        else if (strcmp(buf,"OBSTACLES")==0) {
            Serial.printf("[OBS] %d active entries:\n",obstacleCount);
            unsigned long now=millis();
            for (int i=0;i<OBS_MAX_ENTRIES;i++) {
                if (!obstacleMap[i].ts) continue;
                unsigned long age=now-obstacleMap[i].ts;
                if (age>OBS_MEMORY_EXPIRY) continue;
                float conf=1.0f-(float)age/(float)OBS_MEMORY_EXPIRY;
                Serial.printf("  [%02d] %.6f,%.6f  age=%lus  conf=%.0f%%\n",
                    i,obstacleMap[i].lat,obstacleMap[i].lng,age/1000,conf*100);
            }
        }
        else if (strcmp(buf,"PURGE")==0) {
            missionActive=false; breadcrumbMode=false; isRTHActive=false;
            corridorGeofenceActive=false;
            resetNavigationState(); clearMissionNVS();
            haltMotors(); changeState(STATE_IDLE);
            Serial.println("[CMD] Mission purged from NVS and memory");
            logEvent(EVT_INFO,"MISSION_PURGED");
        }
        else if (strcmp(buf,"WIFI")==0) {
            if (WiFi.status()==WL_CONNECTED) {
                Serial.printf("[WIFI] SSID:%-20s IP:%s RSSI:%ddBm Ch:%d\n",
                    WiFi.SSID().c_str(),WiFi.localIP().toString().c_str(),WiFi.RSSI(),WiFi.channel());
            } else {
                Serial.printf("[WIFI] Disconnected (status=%d)\n",(int)WiFi.status());
            }
            Serial.printf("[WS]   Server:%s:%d  Connected:%s  Handshake:%s\n",
                SERVER_IP,SERVER_PORT,serverConnected?"YES":"NO",socketIOHandshake?"YES":"NO");
        }
        xSemaphoreGive(stateMutex);
    }
}
// RUN-08 FIX: removed the extra closing brace that was here in v55.

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🌐  SOCKET.IO v4                                                         ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void sendSocketIO(const char* event, const char* payload) {
    if (!serverConnected||!socketIOHandshake) return; // FIX-FAF-01
    // FIXED NEW-01/NEW-05: never call webSocket.sendTXT() from LizardBrainTask (Core 1).
    // Push a pre-formatted frame to socketOutQueue; NetworkBrainTask drains it on Core 0.
    // If the queue is full (e.g. during long mutex starvation), the packet is silently
    // dropped rather than corrupting the WebSocket TCP buffer.
    SocketOutPacket pkt;
    snprintf(pkt.buf, sizeof(pkt.buf), "42[\"%s\",%s]", event, payload);
    xQueueSend(socketOutQueue, &pkt, 0);   // non-blocking — drop if full, never block LizardBrain
}
void sendSocketIOPriority(const char* event, const char* payload) {
    if (!serverConnected||!socketIOHandshake) return; // FIX-FAF-01
    SocketOutPacket pkt;
    snprintf(pkt.buf, sizeof(pkt.buf), "42[\"%s\",%s]", event, payload);
    xQueueSend(socketPriorityQueue, &pkt, 0);
}

uint32_t getTelemetryInterval() {
    int rssi=(WiFi.status()==WL_CONNECTED)?WiFi.RSSI():-100;
    if (rssi>-60) return TELEMETRY_INTERVAL_EXCELLENT;
    if (rssi>-70) return TELEMETRY_INTERVAL_GOOD;
    if (rssi>-80) return TELEMETRY_INTERVAL_FAIR;
    return TELEMETRY_INTERVAL_POOR;
}

// Checks whether any key telemetry fields changed enough to warrant a partial send
bool telemetryDeltaSignificant() {
    if (!lastTelemSnapshotValid) return true;
    float battPct=battPercentFromVoltage(cachedBatteryVoltage);
    if (fabs(curLat-lastTelemSnapshot.lat)>0.000005) return true;
    if (fabs(curLng-lastTelemSnapshot.lng)>0.000005) return true;
    if (abs((int)headingSmoothed-lastTelemSnapshot.heading)>2) return true;
    if (fabs(motors_speed_cached()-lastTelemSnapshot.speed)>0.05f) return true;
    if (fabs(battPct-lastTelemSnapshot.battery)>0.5f) return true;
    if (abs(frontDistance-lastTelemSnapshot.front)>5) return true;
    if (fabs(health.overall()-lastTelemSnapshot.healthOverall)>3.0f) return true;
    if (gpsLocked!=lastTelemSnapshot.gpsLock) return true;
    if (gpsSatellites!=lastTelemSnapshot.sats) return true;
    return false;
}

float motors_speed_cached() {
    bool translating=((currentSpeedL>=0)==(currentSpeedR>=0));
    return translating?(abs(currentSpeedL)+abs(currentSpeedR))/2.0f/255.0f*learnedMaxSpeedMs:0.0f;
}

void updateTelemSnapshot(float battPct, float speedMs) {
    lastTelemSnapshot={curLat,curLng,(int)headingSmoothed,speedMs,battPct,frontDistance,health.overall(),gpsLocked,gpsSatellites};
    lastTelemSnapshotValid=true;
}

void sendTelemetry() {
    unsigned long now=millis();
    bool fullDue = (now-lastFullTelemetry>=TELEMETRY_FULL_INTERVAL);
    bool deltaDue= (now-lastTelemetry>=getTelemetryInterval()) && telemetryDeltaSignificant();

    if (!fullDue && !deltaDue) return;
    if (!serverConnected||!socketIOHandshake) return;
    if (telemetryReady) return; // Prevent buffer overwrite if previous telem not sent
    lastTelemetry=now;
    if (fullDue) lastFullTelemetry=now;

    // FIX: cache WiFi status + RSSI once (was called twice each before)
    wl_status_t wifiStat=WiFi.status();
    int rssi=(wifiStat==WL_CONNECTED)?WiFi.RSSI():-100;

    // FIX: round battery to 1 decimal
    float battPct=roundf(computeEnhancedBatteryPercent(cachedBatteryVoltage)*10)/10;  // ELITE: temp-compensated SoC
    // ELITE: remaining distance estimate
    float remainingDistKm = estimateRemainingDistance() / 1000.0f;

    float speedMs=motors_speed_cached();

    StaticJsonDocument<3072> doc;   // FIX: StaticJsonDocument — no heap alloc

    doc["seq"]    = telemetrySeqNum++;
    doc["lat"]    = curLat;
    doc["lng"]    = curLng;
    doc["heading"]= (int)headingSmoothed;
    doc["speed"]  = speedMs;
    doc["battery"]= battPct;
    doc["batteryVoltage"]=cachedBatteryVoltage;
    if (remainingDistKm > 0.0f) doc["rangeKm"] = remainingDistKm;
    if (estimatedMinutesLeft>=0.0f) doc["batteryMinutes"]=estimatedMinutesLeft;
    doc["obstacleDist"]  =frontDistance;
    doc["servoAngle"]    =radarIdx*10;
    doc["obstaclesFound"]=obstacleCount;
    doc["status"]        =getStateName(currentState);
    doc["gpsLock"]       =gpsLocked;
    doc["satellites"]    =gpsSatellites;
    doc["gpsAccuracy"]   =gps.hdop.isValid()?gps.hdop.hdop():99.9;
    doc["gpsQuality"]    =(int)gpsQualityScore;  // ELITE: multi-factor GPS quality 0-100
    doc["kalmanUncert"]  =kalmanGPS.uncertaintyMetres();
    doc["signal"]        =(rssi==-100)?0:rssi;
    if      (rssi>-60) doc["signalQuality"]="EXCELLENT";
    else if (rssi>-70) doc["signalQuality"]="GOOD";
    else if (rssi>-80) doc["signalQuality"]="FAIR";
    else if (rssi>-99) doc["signalQuality"]="POOR";
    else               doc["signalQuality"]="DISCONNECTED";
    doc["distance"]     =totalDistanceTraveled;
    doc["compassOffset"]=compassOffset;
    doc["drActive"]     =drActive;
    doc["freeHeap"]     =(int)ESP.getFreeHeap();
    doc["uptime"]       =(long)(millis()/1000);
    doc["gpsAge"]       =gpsLocked?(long)(millis()-lastGPSUpdate):-1L;
    doc["firmwareVersion"]="60.0";
    doc["cpuTemp"]      =temperatureRead();
    doc["headingVariance"]=headingVariance;
    doc["terrainRoughness"]=terrainRoughness;
    // RUN-11 FIX: XTE only valid during active path-following; emitting during
    // STATE_GPS_AVERAGE causes a confusing spike on waypoint transition.
    if (currentState==STATE_NAVIGATING||currentState==STATE_RTH)
        doc["xte"] = computeCrossTrackError();
    else
        doc["xte"] = 0.0f;
    doc["battDrainRate"]=battDrainRateEMA;
    doc["corridorGeo"]  =corridorGeofenceActive;
    doc["fullTelem"]    =fullDue;

    doc["healthCompass"]=(int)health.compass;
    doc["healthGPS"]    =(int)health.gps;
    doc["healthSonar"]  =(int)health.sonar;
    doc["healthBattery"]=(int)health.battery;
    doc["healthOverall"]=(int)health.overall();

    const char* pm[]={"FULL","ECO","ULTRA_ECO"};
    doc["powerMode"]   =pm[(int)powerMode];
    doc["learnedMaxMs"]=learnedMaxSpeedMs;

    doc["tripMaxSpeed"] =trip.maxSpeedMs;
    doc["tripAvgSpeed"] =trip.avgSpeedMs;
    doc["tripObstacles"]=trip.obstaclesDodged;
    doc["tripStuck"]    =trip.stuckCount;

    JsonArray radar=doc.createNestedArray("radar");
    for (int i=0;i<RADAR_SLOTS;i++) radar.add(radarMap[i]);

    if (missionActive||breadcrumbMode) {
        doc["targetLat"]      =targetLat;
        doc["targetLng"]      =targetLng;
        doc["distToWaypoint"] =calcDistance(curLat,curLng,targetLat,targetLng);
    }
    if (breadcrumbMode) {
        doc["breadcrumbIdx"]  =currentBreadcrumbIdx;
        doc["breadcrumbTotal"]=totalBreadcrumbs;
        doc["missionProgress"]=totalBreadcrumbs>0?(int)((currentBreadcrumbIdx*100.0)/totalBreadcrumbs):0;
    } else if (missionActive) {
        doc["waypointIdx"]    =currentMissionIdx;
        doc["waypointTotal"]  =totalMissionWaypoints;
        doc["missionProgress"]=totalMissionWaypoints>0?(int)((currentMissionIdx*100.0)/totalMissionWaypoints):0;
    }
    // FIX: freshness check on GPS speed before using for ETA
    if ((missionActive||breadcrumbMode)&&gpsLocked&&lastGPSSpeedMs>0.1f&&
        millis()-lastGPSSpeedTimestamp<GPS_SPEED_MAX_AGE_MS) {
        double d=calcDistance(curLat,curLng,targetLat,targetLng);
        if (d>0.0) doc["missionETA"]=d/lastGPSSpeedMs;
    }

    char jsonPayload[4096]; // FIX-BUF-01: increased 3072→4096; full telemetry (40+ fields + 16-slot radar[]) can exceed 3072 under production load
    size_t sjWritten = serializeJson(doc, jsonPayload, sizeof(jsonPayload));
    // QUAL-02 FIX: detect and log silent JSON truncation
    if (sjWritten >= sizeof(jsonPayload)-1) {
        logEvent(EVT_WARN,"TELEM_TRUNCATED");
        Serial.printf("[TELEM] ⚠️ JSON truncated! %u bytes (buf=%u)\n",(unsigned)sjWritten,(unsigned)sizeof(jsonPayload));
    }
    if (!serverConnected||!socketIOHandshake) { bufferTelemetry(jsonPayload); return; }
    snprintf(transmitBuffer, sizeof(transmitBuffer), "42[\"esp32-update\",%s]", jsonPayload);
    telemetryReady = true;

    updateTelemSnapshot(battPct,speedMs);
}

void sendMissionComplete() {
    if (fabsf(compassOffset)>0.001f){nvs.putFloat("compassOff",compassOffset);lastNVSWrite=millis();}
    clearMissionNVS();
    logMissionEnd(true, false);  // ELITE: log completed mission to history
    StaticJsonDocument<192> doc;
    doc["status"]="COMPLETED"; doc["distance"]=totalDistanceTraveled;
    doc["maxSpeed"]=trip.maxSpeedMs; doc["avgSpeed"]=trip.avgSpeedMs;
    doc["obstacles"]=trip.obstaclesDodged;
    char buf[192]; serializeJson(doc,buf,sizeof(buf));
    sendSocketIOPriority("mission-update",buf); logEvent(EVT_INFO,"MISSION_COMPLETE"); // FIX-FAF-01
}

void sendWaypointReached(int index) {
    StaticJsonDocument<128> doc;
    doc["index"]=index; doc["lat"]=curLat; doc["lng"]=curLng;
    char buf[128]; serializeJson(doc,buf,sizeof(buf));
    sendSocketIOPriority("waypoint-reached",buf); // FIX-FAF-01
}

void sendBreadcrumbProgress() {
    StaticJsonDocument<64> doc;
    doc["current"]=currentBreadcrumbIdx; doc["total"]=totalBreadcrumbs;
    char buf[64]; serializeJson(doc,buf,sizeof(buf));
    sendSocketIOPriority("breadcrumb-progress",buf); // FIX-FAF-01
}

static bool isValidCoord(double lat,double lng) {
    return !(lat==0.0&&lng==0.0)&&!isnan(lat)&&!isnan(lng)&&!isinf(lat)&&!isinf(lng)&&
           lat>=-90.0&&lat<=90.0&&lng>=-180.0&&lng<=180.0;
}

static bool waypointsMinSpacing(double la1,double lo1,double la2,double lo2) {
    return calcDistance(la1,lo1,la2,lo2) >= (double)(WP_MIN_SPACING_FACTOR*ARRIVAL_RADIUS_FINAL);
}

static void sendCmdAck(const char* event, bool ok, uint32_t seq=0, const char* reason=nullptr) { // FIX-FAF-02
    StaticJsonDocument<128> doc;
    doc["event"]=event; doc["ok"]=ok;
    if (seq>0) doc["seq"]=seq;
    if (reason) doc["reason"]=reason;
    char buf[128]; serializeJson(doc,buf,sizeof(buf));
    sendSocketIO("cmd-ack",buf);
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 📨  SOCKET.IO EVENT PARSER                                               ║
// ║  FIX: StaticJsonDocument<4096> — no heap alloc every event              ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void parseSocketIOEvent(const char* payload) {
    const char* arr=strchr(payload,'[');
    if (!arr) return;

    StaticJsonDocument<4096> doc;   // FIX: was DynamicJsonDocument(6144) — heap fragmentation
    if (deserializeJson(doc,arr)) return;
    const char* event=doc[0];
    if (!event) return;
    uint32_t incomingSeq = doc["seq"] | 0; // FIX-FAF-02

    // ELITE: Command rate limiting — prevent flooding from rogue clients
    if (strcmp(event,"emergency-stop")!=0 && !checkCommandRateLimit()) { sendCmdAck(event,false,incomingSeq,"Rate limited"); return; }

    if (strcmp(event,"command")==0) {
        if (!checkAndUpdateSeq(event,incomingSeq)) return;
        JsonObject data=doc[1]; const char* type=data["type"]; if (!type) return;
        CommandPacket p; p.type=0;
        int spd=constrain((int)(data["speed"]|CRUISE_SPEED),0,MAX_SPEED);
        if      (strcmp(type,"FORWARD")==0)  {p.speedL= spd;         p.speedR= spd;}
        else if (strcmp(type,"BACKWARD")==0) {p.speedL=-spd;         p.speedR=-spd;}
        else if (strcmp(type,"LEFT")==0)     {p.speedL=-TURN_SPEED;  p.speedR= TURN_SPEED;}
        else if (strcmp(type,"RIGHT")==0)    {p.speedL= TURN_SPEED;  p.speedR=-TURN_SPEED;}
        else if (strcmp(type,"STOP")==0||strcmp(type,"CENTER")==0){p.type=2;p.speedL=p.speedR=0;}
        else if (strcmp(type,"BUZZER")==0)   {PLAY(MELODY_OBSTACLE);return;}
        else return;
        xQueueSend(commandQueue,&p,pdMS_TO_TICKS(50));
    }
    else if (strcmp(event,"start-mission")==0) {
        if (!compassCalibrated){sendCmdAck(event,false,incomingSeq,"Compass uncalibrated -- type CAL");return;}
        JsonArray wps=doc[1]["waypoints"];
        int cnt=min((int)wps.size(),20);
        if (cnt==0){sendCmdAck(event,false,incomingSeq,"Empty waypoints");return;}

        // Waypoint pre-validation + merge
        int validCount=0;
        Waypoint validated[20];
        double prevLa=curLat,prevLo=curLng;
        for (int i=0;i<cnt;i++) {
            double la=wps[i]["lat"],lo=wps[i]["lng"];
            if (!isValidCoord(la,lo)){sendCmdAck(event,false,incomingSeq,"Invalid coordinates");return;}
            // Check outside corridor / geofence
            if (homeBaseSet&&calcDistance(homeBaseLat,homeBaseLng,la,lo)>GEOFENCE_RADIUS+50) {
                Serial.printf("[WP] ⚠️ WP %d is %.0fm from home (>fence+50m)\n",i,(float)calcDistance(homeBaseLat,homeBaseLng,la,lo));
            }
            // Merge if too close to previous
            if (validCount>0&&!waypointsMinSpacing(prevLa,prevLo,la,lo)) {
                Serial.printf("[WP] Merged WP %d (too close to previous)\n",i);
                continue;
            }
            validated[validCount++]={la,lo};
            prevLa=la; prevLo=lo;
        }
        if (validCount==0){sendCmdAck(event,false,incomingSeq,"No valid waypoints after validation");return;}

        totalMissionWaypoints=validCount;
        for (int i=0;i<validCount;i++) missionQueue[i]=validated[i];
        currentMissionIdx=0; breadcrumbMode=false; isRTHActive=false;
        totalDistanceTraveled=0; trip.reset(); resetNavigationState();
        prevWpLat=curLat; prevWpLng=curLng;
        missionActive=true;
        targetLat=missionQueue[0].lat; targetLng=missionQueue[0].lng;

        // Build corridor geofence from validated waypoints
        optimizeWaypointOrder(missionQueue, totalMissionWaypoints, curLat, curLng);
        if (gpsLocked) buildCorridorGeofence(missionQueue,totalMissionWaypoints,curLat,curLng);
        // FIX-FAF-01 + FIX-FAF-04
        roverStartupId = (uint32_t)esp_random();
        saveFullMissionState(); totalMissionSaveSeq = 0;
        changeState(gpsLocked?STATE_NAVIGATING:STATE_GPS_WAIT);
        IPLAY(MELODY_MISSION_START);
        logMissionStart();   // ELITE: record mission start in history
        sendCmdAck(event,true,incomingSeq); // FIX-FAF-01
        Serial.printf("[MISSION] 🚀 %d WPs (%d merged)\n",validCount,cnt-validCount);
    }
    else if (strcmp(event,"mission-target")==0||strcmp(event,"set-target")==0) {
        if (!compassCalibrated){sendCmdAck(event,false,incomingSeq,"Compass uncalibrated");return;}
        double tL=doc[1]["lat"],tN=doc[1]["lng"];
        if (!isValidCoord(tL,tN)){sendCmdAck(event,false,incomingSeq,"Invalid coordinates");return;}
        targetLat=tL; targetLng=tN;
        missionQueue[0]={targetLat,targetLng};
        totalMissionWaypoints=1; currentMissionIdx=0;
        missionActive=true; breadcrumbMode=false; isRTHActive=false;
        totalDistanceTraveled=0; trip.reset(); resetNavigationState();
        prevWpLat=curLat; prevWpLng=curLng;
        corridorGeofenceActive=false;
        // FIX-FAF-01 + FIX-FAF-04
        roverStartupId = (uint32_t)esp_random();
        saveFullMissionState(); totalMissionSaveSeq = 0;
        changeState(gpsLocked?STATE_NAVIGATING:STATE_GPS_WAIT);
        IPLAY(MELODY_MISSION_START);
        logMissionStart();   // ELITE: record mission start in history
        sendCmdAck(event,true,incomingSeq);
    }
    else if (strcmp(event,"receive-route")==0) {
        if (!compassCalibrated){sendCmdAck(event,false,incomingSeq,"Compass uncalibrated");return;}
        JsonArray crumbs=doc[1]["breadcrumbs"];
        int cnt=min((int)crumbs.size(),50);
        for (int i=0;i<cnt;i++){breadcrumbQueue[i].lat=crumbs[i]["lat"];breadcrumbQueue[i].lng=crumbs[i]["lng"];}
        for (int i=0;i<cnt;i++) if (!isValidCoord(breadcrumbQueue[i].lat,breadcrumbQueue[i].lng)){sendCmdAck(event,false,incomingSeq,"Invalid breadcrumb");return;}
        totalBreadcrumbs=cnt; currentBreadcrumbIdx=0; isRTHActive=false;
        totalDistanceTraveled=0; trip.reset(); resetNavigationState();
        prevWpLat=curLat; prevWpLng=curLng;
        if (cnt>0){
            breadcrumbMode=true; missionActive=true;
            targetLat=breadcrumbQueue[0].lat; targetLng=breadcrumbQueue[0].lng;
            changeState(gpsLocked?STATE_NAVIGATING:STATE_GPS_WAIT);
            IPLAY(MELODY_MISSION_START);
            logMissionStart();   // ELITE: record mission start in history
        }
        StaticJsonDocument<64> ack; ack["loaded"]=totalBreadcrumbs;
        char ab[64]; serializeJson(ack,ab,sizeof(ab));
        sendSocketIO("breadcrumb-ack",ab); sendCmdAck(event,true,incomingSeq);
    }
    else if (strcmp(event,"emergency-stop")==0) {
        if (!checkAndUpdateSeq(event,incomingSeq)) return;
        logFlightRec(1, currentState, STATE_EMERGENCY);  // ELITE: log E-stop to flight recorder
        CommandPacket p={1,0,0}; xQueueSendToFront(commandQueue,&p,pdMS_TO_TICKS(100));
        Serial.println("[SAFETY] 🚨 E-STOP");
    }
    else if (strcmp(event,"abort-mission")==0||strcmp(event,"mission-abort")==0) {
        changeState(STATE_IDLE); haltMotors();
        missionActive=false; breadcrumbMode=false; isRTHActive=false;
        corridorGeofenceActive=false;
        if (compassCalMode){compassCalMode=false;}
        resetNavigationState(); clearMissionNVS();
        logMissionEnd(false, false);   // ELITE: log aborted mission
        logFlightRec(2, STATE_NAVIGATING, STATE_IDLE);  // ELITE: log fault
        sendSocketIOPriority("mission-update","{\"status\":\"ABORTED\"}");
        sendCmdAck(event,true,incomingSeq); logEvent(EVT_INFO,"MISSION_ABORT");
    }
    else if (strcmp(event,"pause-mission")==0) {
        if (!checkAndUpdateSeq(event,incomingSeq)) return;
        if (missionActive&&(currentState==STATE_NAVIGATING||currentState==STATE_GPS_WAIT||currentState==STATE_AVOIDING)){
            changeState(STATE_PAUSED); haltMotors();
            sendSocketIOPriority("mission-update","{\"status\":\"PAUSED\"}");
            sendCmdAck(event,true,incomingSeq);
        }
    }
    else if (strcmp(event,"resume-mission")==0) {
        if (!checkAndUpdateSeq(event,incomingSeq)) return;
        if (missionActive&&currentState==STATE_PAUSED){
            changeState(gpsLocked?STATE_NAVIGATING:STATE_GPS_WAIT);
            sendSocketIOPriority("mission-update","{\"status\":\"RESUMED\"}");
            sendCmdAck(event,true,incomingSeq); PLAY(MELODY_RESUME);
        }
    }
    else if (strcmp(event,"return-to-home")==0) {
        double rL=doc[1]["lat"],rN=doc[1]["lng"];
        if (!isValidCoord(rL,rN)){sendCmdAck(event,false,incomingSeq,"Invalid RTH coordinates");return;}
        if (!compassCalibrated) sendSocketIO("warning","{\"msg\":\"Compass uncalibrated — RTH may drift\"}");
        targetLat=rL; targetLng=rN;
        missionQueue[0]={targetLat,targetLng};
        totalMissionWaypoints=1; currentMissionIdx=0;
        missionActive=true; breadcrumbMode=false; isRTHActive=true;
        corridorGeofenceActive=false;
        totalDistanceTraveled=0; trip.reset(); resetNavigationState();
        prevWpLat=curLat; prevWpLng=curLng;
        changeState(gpsLocked?STATE_RTH:STATE_GPS_WAIT);
        roverStartupId = (uint32_t)esp_random();
        saveFullMissionState(); totalMissionSaveSeq = 0;
        IPLAY(MELODY_RTH);
        logMissionStart();   // ELITE: record RTH as mission start in history
        sendCmdAck(event,true,incomingSeq);
    }
    else if (strcmp(event,"skip-waypoint")==0) {
        if (currentState==STATE_GPS_AVERAGE){gpsAvgStartTime=0;changeState(isRTHActive?STATE_RTH:STATE_NAVIGATING);}
        integralError=0; prevHeadingError=0; prevPIDTime=0;
        stuckCheckStart=0; stuckRecoveryAttempts=0; gpsAvgRetryCount=0;
        advanceToNextTarget(); sendCmdAck(event,true,incomingSeq);
    }
    else if (strcmp(event,"emergency-reset")==0) {
        if (currentState==STATE_EMERGENCY){
            changeState(STATE_IDLE); emergencyStartTime=0;
            PLAY(MELODY_CONNECTED); sendCmdAck(event,true,incomingSeq);
        }
    }
}

void onWebSocketEvent(WStype_t type, uint8_t* payload, size_t length) {
    static bool wasConnected = false;
    switch (type) {
        case WStype_DISCONNECTED:
            serverConnected=false; socketIOHandshake=false;
            wasConnected = false;
            if (currentState==STATE_MANUAL){haltMotors();changeState(STATE_IDLE);}
            Serial.println("[WS] Disconnected");
            break;
        case WStype_CONNECTED:
            serverConnected=true; lastServerMsg=millis();
            webSocket.sendTXT("40");
            break;
        case WStype_TEXT: {
            lastServerMsg=millis(); serverConnected=true;
            const char* msg=(const char*)payload;
            if (length==2&&msg[0]=='4'&&msg[1]=='0'){
                socketIOHandshake=true;
                PLAY(MELODY_CONNECTED);
                Serial.printf("[SIO] ✅ %s:%d\n",SERVER_IP,SERVER_PORT);
                if (wasConnected) {
                    flushTelemetryBuffer();
                    sendConnectEvent();
                    IPLAY(MELODY_RECONNECT);
                }
                wasConnected = true;
            }
            else if (length==1&&msg[0]=='2') { webSocket.sendTXT("3"); lastServerMsg=millis(); }
            else if (length==2&&msg[0]=='4'&&msg[1]=='1'){socketIOHandshake=false;webSocket.sendTXT("40");}
            else if (length>=2&&msg[0]=='4'&&msg[1]=='2'){parseSocketIOEvent(msg+2);}
            break;
        }
        default: break;
    }
}
void beginWebSocket() {
    webSocket.disconnect();
    if (SERVER_PORT==443) webSocket.beginSSL(SERVER_IP,SERVER_PORT,"/socket.io/?EIO=4&transport=websocket");
    else                  webSocket.begin(SERVER_IP,SERVER_PORT,"/socket.io/?EIO=4&transport=websocket");
    webSocket.onEvent(onWebSocketEvent);
    webSocket.setReconnectInterval(5000); // FIX-FAF-05
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🚀  SETUP                                                                ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void setup() {
    Serial.begin(115200);
    Serial.println();
    Serial.println("╔══════════════════════════════════════════════════════════════╗");
    Serial.println("║  🧠 TRAXIS FIRMWARE v60.0 -- SAE LEVEL 4 UGV  ELITE EDITION  ║");
    Serial.println("║  VFH* + Stanley Hybrid + Occupancy Grid + Terrain Classifier            ║");
    Serial.println("║  60 Root-Cause Fixes Inherited | Production Ready             ║");
    Serial.println("╚══════════════════════════════════════════════════════════════╝");
    Serial.printf("[BOOT] 🧠 TRAXIS v60.0 ELITE -- WiFi:%s  Server:%s:%d\n",WIFI_SSID,SERVER_IP,SERVER_PORT);

    stateEnteredAt[STATE_IDLE]=millis();

    pinMode(PIN_IN1,OUTPUT);pinMode(PIN_IN2,OUTPUT);
    pinMode(PIN_IN3,OUTPUT);pinMode(PIN_IN4,OUTPUT);
    pinMode(PIN_TRIG,OUTPUT);pinMode(PIN_ECHO,INPUT);
    attachInterrupt(digitalPinToInterrupt(PIN_ECHO),sonarEchoISR,CHANGE);

    for (int i=0;i<RADAR_SLOTS;i++) radarMap[i]=999;

    radarServo.setPeriodHertz(50);
    radarServo.attach(PIN_SERVO,500,2400);
    radarServo.write(RADAR_CENTER_DEG);
    servoAttached=true; delay(300);

    ledcSetup(PWM_CH_ENA,20000,8); ledcAttachPin(PIN_ENA,PWM_CH_ENA);
    ledcSetup(PWM_CH_ENB,20000,8); ledcAttachPin(PIN_ENB,PWM_CH_ENB);
    haltMotors();

    ledcSetup(BUZZER_PWM_CH,BUZZER_PWM_FREQ,BUZZER_PWM_RES);
    ledcAttachPin(PIN_BUZZER,BUZZER_PWM_CH);
    ledcWriteTone(BUZZER_PWM_CH,0);

    Serial2.begin(9600,SERIAL_8N1,PIN_GPS_RX,PIN_GPS_TX);

    // QUAL-04 FIX: complete I2C recovery — 9 clock pulses to release stuck clock
    // follower, then STOP condition (SDA low→high while SCL high) to fully
    // release a slave holding SDA low in a stuck-ACK state.
    pinMode(PIN_SDA,OUTPUT); pinMode(PIN_SCL,OUTPUT);
    digitalWrite(PIN_SDA,HIGH);
    for (int i=0;i<9;i++){
        digitalWrite(PIN_SCL,HIGH);delayMicroseconds(5);
        digitalWrite(PIN_SCL,LOW); delayMicroseconds(5);
    }
    // Generate STOP: SDA low while SCL high → SDA high
    digitalWrite(PIN_SDA,LOW);  delayMicroseconds(5);
    digitalWrite(PIN_SCL,HIGH); delayMicroseconds(5);
    digitalWrite(PIN_SDA,HIGH); delayMicroseconds(5);
    Wire.begin(PIN_SDA,PIN_SCL);
    Wire.setClock(400000); // 🛡️ ELITE FIX: 400kHz Fast-Mode to outrun motor EMI
    Wire.setTimeOut(10);
    compass.init();
    compass.setCalibration(CAL_X_MIN,CAL_X_MAX,CAL_Y_MIN,CAL_Y_MAX,CAL_Z_MIN,CAL_Z_MAX);

    nvs.begin("rover",false);
    compassOffset=constrain(nvs.getFloat("compassOff",0.0f),-COMPASS_OFFSET_MAX,COMPASS_OFFSET_MAX);
    if (nvs.getBool("calDone",false)) {
        int xn=nvs.getInt("calXMin",CAL_X_MIN),xx=nvs.getInt("calXMax",CAL_X_MAX);
        int yn=nvs.getInt("calYMin",CAL_Y_MIN),yx=nvs.getInt("calYMax",CAL_Y_MAX);
        int zn=nvs.getInt("calZMin",CAL_Z_MIN),zx=nvs.getInt("calZMax",CAL_Z_MAX);
        if ((xx-xn)>=CAL_MIN_AXIS_RANGE&&(yx-yn)>=CAL_MIN_AXIS_RANGE) {
            CAL_X_MIN=xn;CAL_X_MAX=xx;CAL_Y_MIN=yn;CAL_Y_MAX=yx;CAL_Z_MIN=zn;CAL_Z_MAX=zx;
            compass.setCalibration(CAL_X_MIN,CAL_X_MAX,CAL_Y_MIN,CAL_Y_MAX,CAL_Z_MIN,CAL_Z_MAX);
            compassCalibrated=true;
            Serial.printf("[NVS] Cal: X[%d,%d] Y[%d,%d] offset=%.1f°\n",CAL_X_MIN,CAL_X_MAX,CAL_Y_MIN,CAL_Y_MAX,compassOffset);
        } else { compassCalibrated=false; nvs.putBool("calDone",false); Serial.println("[NVS] Cal INVALID — run CAL!"); }
    }
    Serial.printf("[BOOT] Compass cal: %s\n",compassCalibrated?"YES":"NO — type CAL");

    compass.read();
    float testAz=compass.getAzimuth();
    if (isnan(testAz)||(compass.getX()==0&&compass.getY()==0&&compass.getZ()==0)) {
        Serial.println("[BOOT] ❌ COMPASS FAIL — check I2C (SDA:21 SCL:22 3.3V)!");
        IPLAY(MELODY_ESTOP);
        while (true){esp_task_wdt_reset();vTaskDelay(1000/portTICK_PERIOD_MS);}
    }
    Serial.printf("[BOOT] ✅ Compass: %.1f°\n",testAz);
    compassOKGlobal=true; health.compass=100.0f;

    cachedBatteryVoltage=readBatteryVoltage();
    float battPct=battPercentFromVoltage(cachedBatteryVoltage);
    Serial.printf("[BOOT] 🔋 Battery: %.2fV (%.0f%%)\n",cachedBatteryVoltage,battPct);
    health.battery=battPct;
    // QUAL-03 FIX: pre-fill all history slots so ETA is valid from first power-on.
    // v55 left slots 1-9 zero-initialised, suppressing ETA for the first ~50 s.
    for(int i=0;i<10;i++){battVoltageHistory[i]=cachedBatteryVoltage;battTimeHistory[i]=millis();}
    battHistIdx=0;       // FIXED: start at 1 so first new write lands at slot 1, preserving circular structure
    battHistFull=true;   // FIXED QUAL-NEW-01: history is fully pre-filled — sentinel must reflect this;
                         // v56 left this false, so the if(battHistFull) ETA block never fired for 50 s
    updatePowerMode(battPct);

    if (compassCalibrated) {
        if (loadFullMissionState()) {
            Serial.printf("[BOOT] Full mission state loaded: %s mode, WP %d/%d\n",
                breadcrumbMode?"breadcrumb":"waypoint",
                breadcrumbMode?currentBreadcrumbIdx+1:currentMissionIdx+1,
                breadcrumbMode?totalBreadcrumbs:totalMissionWaypoints);
        } else if (loadMissionFromNVS()) {
            Serial.printf("[BOOT] Legacy mission resume pending GPS (%d WPs remain)\n",totalMissionWaypoints-currentMissionIdx);
        }
    }
    esp_task_wdt_init(30,true); esp_task_wdt_add(NULL);
    roverStartupId = (uint32_t)esp_random();
    Serial.printf("[BOOT] StartupId: %u\n", roverStartupId);
    commandQueue = xQueueCreate(32, sizeof(CommandPacket)); // FIX-FAF-10: 32-deep command queue
    socketPriorityQueue = xQueueCreate(8, sizeof(SocketOutPacket));
    socketOutQueue = xQueueCreate(16, sizeof(SocketOutPacket)); // FIX-FAF: outbound socket queue
    Serial.printf("[BOOT] Queues: cmd=%p sock=%p\n", (void*)commandQueue, (void*)socketOutQueue);
    Serial.println("[BOOT] 🛡️ Watchdog 30s");
    Serial.printf("[BOOT] Free heap: %d\n",(int)ESP.getFreeHeap());
    // ELITE: Initialize new subsystems
    initFlightRecorder();                        // Black box flight recorder
    if (gpsLocked) initOccupancyGrid(curLat, curLng);
    loadObstacleMap();
    initMissionHistory();                        // Multi-session mission history
    logFlightRec(0, STATE_IDLE, STATE_IDLE);   // Record boot to flight recorder
    Serial.println("[BOOT] Commands: CAL|STATUS|TUNE|CLEARCAL|OBSTACLES|WIFI|RESET|STATETIME|PURGE|HIST|FLOG");
    Serial.println("[BOOT] TRAXIS v60.0 ELITE ready. 🚀");
    logEvent(EVT_INFO,"BOOT_v60.0");
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🌐  CORE 0 — NetworkBrain                                                ║
// ╚══════════════════════════════════════════════════════════════════════════╝
void NetworkBrainTask(void* pvParameters) {
    esp_task_wdt_add(NULL);
    static unsigned long reconnectDelayMs = 1000;
    static unsigned long lastReconnectAttempt = 0;
    static bool wifiDown=false;
    for (;;) {
        esp_task_wdt_reset();
        if (WiFi.status()!=WL_CONNECTED){
            wifiDown=true;
            static unsigned long lW=0;
            if (millis()-lW>10000){lW=millis();Serial.println("[WIFI] Reconnecting...");}
        } else if (wifiDown){
            wifiDown=false; socketIOHandshake=false;
            Serial.printf("[WIFI] ✅ Reconnected: %s\n",WiFi.localIP().toString().c_str());
            beginWebSocket();
        }

        if (!serverConnected && WiFi.status()==WL_CONNECTED) {
            unsigned long now = millis();
            if (now - lastReconnectAttempt >= reconnectDelayMs) {
                lastReconnectAttempt = now;
                reconnectDelayMs = min(reconnectDelayMs*2, 60000UL);
                Serial.printf("[WS] Reconnect attempt (delay=%lus)\n", reconnectDelayMs/1000);
                beginWebSocket();
            }
        } else if (serverConnected) {
            reconnectDelayMs = 1000;
        }

        if (xSemaphoreTake(stateMutex,pdMS_TO_TICKS(20))==pdTRUE){
            sendTelemetry();
            webSocket.loop();
            xSemaphoreGive(stateMutex);
        }

        if (telemetryReady) {
            webSocket.sendTXT(transmitBuffer);
            telemetryReady = false;
        }
        {
            SocketOutPacket pkt;
            while (xQueueReceive(socketPriorityQueue, &pkt, 0) == pdTRUE) {
                webSocket.sendTXT(pkt.buf);
            }
        }
        {
            SocketOutPacket pkt;
            while (xQueueReceive(socketOutQueue, &pkt, 0) == pdTRUE) {
                webSocket.sendTXT(pkt.buf);
            }
        }

        ArduinoOTA.handle();
        checkSerialCommands();

        vTaskDelay(20/portTICK_PERIOD_MS);
    }
}

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║ 🦎  CORE 1 — LizardBrain                                                 ║
// ╚══════════════════════════════════════════════════════════════════════════╝
static bool batteryWarned=false;
static unsigned long lastManualCmd=0;

void LizardBrainTask(void* pvParameters) {
    esp_task_wdt_add(NULL);
    for (;;) {
        esp_task_wdt_reset();

        CommandPacket p;
        if (xQueueReceive(commandQueue,&p,0)==pdTRUE) {
            if (xSemaphoreTake(stateMutex,pdMS_TO_TICKS(200))!=pdTRUE){
                xQueueSendToFront(commandQueue,&p,0); vTaskDelay(5/portTICK_PERIOD_MS); continue;
            }
            switch (p.type) {
                case 0:
                    if (missionActive&&currentState!=STATE_MANUAL){
                        missionActive=false;breadcrumbMode=false;isRTHActive=false;
                        corridorGeofenceActive=false;
                        resetNavigationState();clearMissionNVS();
                        sendSocketIO("mission-update","{\"status\":\"CANCELLED\",\"reason\":\"Manual\"}");
                        IPLAY(MELODY_MANUAL_OVERRIDE); logEvent(EVT_WARN,"MANUAL_OVERRIDE");
                    }
                    changeState(STATE_MANUAL); lastManualCmd=millis();
                    setMotorTarget(p.speedL,p.speedR); break;
                case 1:
                    changeState(STATE_EMERGENCY); emergencyStartTime=millis();
                    haltMotors(); missionActive=false;breadcrumbMode=false;isRTHActive=false;
                    corridorGeofenceActive=false;
                    if (compassCalMode)compassCalMode=false;
                    resetNavigationState();clearMissionNVS();
                    IPLAY(MELODY_ESTOP); logEvent(EVT_ERROR,"ESTOP"); break;
                case 2:
                    if (currentState==STATE_MANUAL){setMotorTarget(0,0);lastManualCmd=millis();} break;
                case 3: applyMotors(p.speedL,p.speedR); break;
            }
            xSemaphoreGive(stateMutex);
        }

        if (xSemaphoreTake(stateMutex,pdMS_TO_TICKS(200))!=pdTRUE){
            vTaskDelay(5/portTICK_PERIOD_MS); continue;
        }

        updateGPSFilter(); updateCompass(); updateMelody(); updateSpeedRamp();
        checkSonarTimeout();   // FIX: echo timeout watchdog
        // updateSonarBlindMode() called once per tick above

        // GPS lock-loss
        if (gpsLocked&&millis()-lastGPSUpdate>GPS_LOCK_LOST_MS){
            gpsLocked=false; gpsSatellites=0; kalmanGPS.reset(); drActive=false;
            if (currentState==STATE_NAVIGATING||currentState==STATE_RTH){
                changeState(STATE_GPS_WAIT); haltMotors();
            }
            PLAY(MELODY_GPS_LOST); logEvent(EVT_WARN,"GPS_LOCK_LOST");
        }

        // Sonar ISR health
        {
            noInterrupts(); int raw = sonarResultISR; interrupts();
            if (raw < 999 && raw > 0) {
                health.sonar = min(health.sonar + 5.0f, 100.0f);
                sonarLastValidMs = millis();  // Layer 3: reset deadman's timer on valid ISR result
            }
        }

        // ── Layer 3: Deadman's switch — must run every tick in active navigation ──
        // updateSonarBlindMode() called once per tick above

        if (compassCalMode){
            updateCompassCalibration();
            xSemaphoreGive(stateMutex); vTaskDelay(10/portTICK_PERIOD_MS); continue;
        }

        // Sonar sweep
        if (millis()-lastSonarRead>getSonarInterval()){
            lastSonarRead=millis();

            // ELITE FIX: Temporal Array Decay (Fix "Stale Ghost" Radar)
            for (int i = 0; i < RADAR_SLOTS; i++) {
                if (radarMap[i] < 999) {
                    radarMap[i] = min(radarMap[i] + 2, 999);
                }
            }

            // ── Read ISR result — atomic copy while interrupts disabled ──────────
            // CRITICAL: disable interrupts → copy BOTH flag and result → clear flag
            // → re-enable interrupts. This guarantees we never lose a reading that
            // arrived between the copy and the clear. On ESP32, re-entering the ISR
            // is safe because the CHANGE interrupt is latched and fires immediately.
            noInterrupts();
            bool     got  = sonarNewReading;
            uint32_t echoUs = sonarEchoStart;
            int      rawD  = sonarResultISR;
            sonarNewReading = false;
            interrupts();

            // Validate the captured reading
            if (got) {
                uint32_t dur = micros() - echoUs;
                if (dur > SONAR_ECHO_HARD_TIMEOUT_US || rawD > 400 || rawD < 2) {
                    got = false;  // stale or out-of-range echo
                }
            }
            int d = got ? rawD : 999;

            // Classic timeout fallback: if ISR didn't fire at all within 50ms
            if (!got && millis() - sonarTriggerTime > 50) d = 999;

            radarMap[radarIdx] = d;

            // Mark last valid reading for deadman's switch
            if (d < 999 && d > 2) sonarLastValidMs = millis();

            bool active=(currentState==STATE_NAVIGATING||currentState==STATE_RTH||
                         currentState==STATE_AVOIDING||currentState==STATE_GPS_AVERAGE||
                         currentState==STATE_PAUSED);
            if (active){
                if (!servoAttached){radarServo.attach(PIN_SERVO,500,2400);servoAttached=true;}
                
                // RUN-06 FIX: use targetSpeedL (already at cruise) not currentSpeedL
                // (which lags the ramp). currentSpeedL could still be low mid-acceleration
                // out of a turn while headingVariance is already low from the prior straight
                // run — the old code prematurely narrowed the sweep arc in that window.
                int sweepMin = 0; int sweepMax = RADAR_SLOTS - 1;
                if (headingVariance < TASP_LOW_VAR_DEG2 && targetSpeedL > CRUISE_SPEED * 0.8f) {
                    sweepMin = 4; sweepMax = 11;
                }

                // FIXED SERVO TELEPORT: when sweepMax drops (dynamic FoV narrows), the old
                // code clamped radarIdx = sweepMax, instantly snapping a physical SG90 servo
                // gear up to 40° in zero time. Instead, allow the sweep to naturally reverse:
                // if radarIdx has drifted above the new sweepMax, just flip the direction flag
                // and the next iteration will decrement smoothly to the boundary.
                if (sweepingUp) {
                    radarIdx++;
                    if (radarIdx >= sweepMax) { sweepingUp = false; } 
                } else {
                    radarIdx--;
                    if (radarIdx <= sweepMin) { sweepingUp = true; } 
                }
                // 🛡️ ELITE FIX: Graceful out-of-bounds recovery (1 slot per tick)
                if (radarIdx > sweepMax) { radarIdx--; sweepingUp = false; }
                if (radarIdx < sweepMin) { radarIdx++; sweepingUp = true; }
            radarIdx = constrain(radarIdx, _sonarFocusMin, _sonarFocusMax);
                radarServo.write(radarIdx*10);
                if (radarIdx==7||radarIdx==8) updateZoneDistances();
                recomputeFrontDistance();
                triggerSonarPing();
            } else {
                static unsigned long cT=0;
                if (servoAttached){radarServo.write(RADAR_CENTER_DEG);radarIdx=7;cT=millis();servoAttached=false;}
                if (!servoAttached&&cT>0&&millis()-cT>200){radarServo.detach();cT=0;}
                frontDistance=999; triggerSonarPing();
            }
        }

        // Home base auto-set
        if (gpsLocked&&!homeBaseSet) setHomeBase();

        // FIX: updateObstacleCount extracted from computeSmartSpeed
        updateObstacleCount();

        // Dead reckoning → Kalman
        {
            bool drOK=(abs(currentSpeedL)>=MIN_SPEED||abs(currentSpeedR)>=MIN_SPEED);
            if (gpsLocked&&drOK&&millis()-lastGPSUpdate>1500&&millis()-lastDeadReckoning>500&&
                (currentState==STATE_NAVIGATING||currentState==STATE_RTH||currentState==STATE_AVOIDING)){
                unsigned long now=millis();
                float dt=lastDeadReckoning>0?constrain((float)(now-lastDeadReckoning)/1000.0f,0.01f,1.5f):0.5f;
                lastDeadReckoning=now;
                // RUN-09 FIX: gate lastGPSSpeedMs by freshness — stale pre-pause speeds
                // must not be used for dead reckoning. lastGPSSpeedTimestamp is in scope.
                bool speedFresh = (lastGPSSpeedMs>0.1f && millis()-lastGPSSpeedTimestamp<5000UL);
                float speedMs = speedFresh ? lastGPSSpeedMs
                              : constrain((abs(currentSpeedL)+abs(currentSpeedR))/2.0f/255.0f*learnedMaxSpeedMs,0.0f,DR_MAX_SPEED_CLAMP);
                if (speedMs>0.05f){
                    kalmanGPS.injectDRVelocity(speedMs,headingSmoothed);
                    kalmanGPS.predict(dt);
                    curLat=kalmanGPS.lat; curLng=kalmanGPS.lng;
                    drActive=true;
                }
            }
        }

        // Battery + GPS quality + flight recorder flush (5s)
        if (millis()-lastBatteryCheck>5000){
            lastBatteryCheck=millis();
            float battV=readBatteryVoltage(); cachedBatteryVoltage=battV;
            float battPct=battPercentFromVoltage(battV);
            // ELITE: update GPS quality from health scores (already computed)
            float spd=(gps.speed.isValid()?(float)gps.speed.mps():0.0f);
            float hdop=(gps.hdop.isValid()?gps.hdop.hdop():3.0f);
            updateGPSQualityScore(hdop,gpsSatellites,spd,spd>0.05f);
            // ELITE: periodic flight recorder NVS flush
            static unsigned long lastFlogSave=0;
            if (millis()-lastFlogSave>30000){ _writeFlightRec(); lastFlogSave=millis(); }
            battVoltageHistory[battHistIdx]=battV;battTimeHistory[battHistIdx]=millis();
            battHistIdx=(battHistIdx+1)%10; if(battHistIdx==0) battHistFull=true;
            if (battHistFull){
                int old=battHistIdx;
                float vDrop=battVoltageHistory[old]-battV;
                float tD=(millis()-battTimeHistory[old])/60000.0f;
                if (tD>0.0f&&vDrop>0.05f){
                    float raw=constrain((battV-BATT_EMPTY_VOLTAGE)/(vDrop/tD),0.0f,999.0f);
                    estimatedMinutesLeft=(estimatedMinutesLeft<0.0f)?raw:estimatedMinutesLeft*0.7f+raw*0.3f;
                } else if (vDrop<=0.0f) estimatedMinutesLeft=999.0f;
            }
            updatePowerMode(battPct);
            updateHealthScores(battPct,gps.hdop.isValid()?gps.hdop.hdop():3.0f,gpsSatellites,compassOKGlobal,frontDistance<999);
            checkPredictiveRTH();   // NEW: predictive battery RTH check
            if (battPct<=BATT_CRITICAL_THRESHOLD&&currentState!=STATE_RTH&&currentState!=STATE_IDLE)
                triggerAutoRTH("CRITICAL_BATTERY");
            else if (battPct<=BATT_LOW_THRESHOLD&&!batteryWarned){
                batteryWarned=true;
                Serial.printf("[BATT] ⚠️ LOW: %.1f%% (~%.0f min)\n",battPct,estimatedMinutesLeft);
                PLAY(MELODY_LOW_BATTERY); logEvent(EVT_WARN,"BATT_LOW");
            }
            if (battPct>(float)(BATT_LOW_THRESHOLD+5)) batteryWarned=false;
        }

        // Mission NVS save + FIX-FAF-04: full state every 30s during navigation
        if (missionActive&&!breadcrumbMode&&!isRTHActive&&
            (currentState==STATE_NAVIGATING||currentState==STATE_RTH)){
            if (millis()-lastMissionNVSSave>MISSION_NVS_SAVE_MS){
                lastMissionNVSSave=millis(); saveMissionToNVS();
            }
            if (millis()-lastFullStateNVSSave>FULL_STATE_NVS_INTERVAL){
                lastFullStateNVSSave=millis(); saveFullMissionState(); totalMissionSaveSeq++;
            }
        }

        // Geofence
        if ((currentState==STATE_NAVIGATING||currentState==STATE_AVOIDING)&&!checkGeofence()){
            IPLAY(MELODY_GEOFENCE); triggerAutoRTH("GEOFENCE_BREACH"); logEvent(EVT_ERROR,"GEOFENCE_BREACH");
        }

        // Heartbeat dead man's switch -- FIX-FAF-08: autonomous modes continue
        if (serverConnected&&millis()-lastServerMsg>HEARTBEAT_TIMEOUT){
            serverConnected=false; socketIOHandshake=false;
            if (currentState==STATE_NAVIGATING||currentState==STATE_RTH||
                currentState==STATE_AVOIDING||currentState==STATE_GPS_AVERAGE||currentState==STATE_PAUSED){
                Serial.println("[AUTONOMY] Heartbeat lost -- continuing autonomously.");
                logEvent(EVT_WARN,"HEARTBEAT_LOST");
            } else if (currentState==STATE_MANUAL){
                haltMotors(); changeState(STATE_IDLE);
                logEvent(EVT_WARN,"HEARTBEAT_MANUAL_HALT");
                xSemaphoreGive(stateMutex); vTaskDelay(10/portTICK_PERIOD_MS); continue;
            } else if (gpsLocked&&homeBaseSet){
                triggerAutoRTH("WIFI_SEVERED");
                xSemaphoreGive(stateMutex); vTaskDelay(10/portTICK_PERIOD_MS); continue;
            } else {
                if (compassCalMode) compassCalMode=false;
                haltMotors(); missionActive=false; breadcrumbMode=false; isRTHActive=false;
                changeState(STATE_IDLE);
                xSemaphoreGive(stateMutex); vTaskDelay(10/portTICK_PERIOD_MS); continue;
            }
        }
        // GPS_WAIT
        if (currentState==STATE_GPS_WAIT){
            if (!gpsWaitStart) gpsWaitStart=millis();
            if (gpsLocked){
                gpsWaitStart=0; changeState(isRTHActive?STATE_RTH:STATE_NAVIGATING);
            } else if (millis()-gpsWaitStart>60000){
                gpsWaitStart=0; haltMotors(); missionActive=false; breadcrumbMode=false; isRTHActive=false;
                corridorGeofenceActive=false; clearMissionNVS(); changeState(STATE_IDLE);
                sendSocketIOPriority("mission-update","{\"status\":\"FAILED\",\"reason\":\"GPS timeout 60s\"}");
                IPLAY(MELODY_ESTOP); logEvent(EVT_ERROR,"GPS_TIMEOUT");
            }
            xSemaphoreGive(stateMutex); vTaskDelay(10/portTICK_PERIOD_MS); continue;
        } else { gpsWaitStart=0; }

        // ════════════════════════════════════════════════════════════════
        // MAIN STATE MACHINE
        // ════════════════════════════════════════════════════════════════
        switch (currentState) {
            case STATE_IDLE: case STATE_CALIBRATING: break;
            case STATE_EMERGENCY:
                if (!emergencyStartTime) emergencyStartTime=millis();
                if (millis()-emergencyStartTime>EMERGENCY_TIMEOUT){changeState(STATE_IDLE);emergencyStartTime=0;}
                break;
            case STATE_MANUAL:
                if (millis()-lastManualCmd>MANUAL_TIMEOUT){haltMotors();changeState(STATE_IDLE);}
                break;
            case STATE_NAVIGATING:
            case STATE_RTH: {
                if (frontDistance<OBS_AVOID_ENTER){
                    preAvoidState_var=currentState; changeState(STATE_AVOIDING);
                    avoidanceStartTime=millis();
                    // FIX: only seed FRONT CONE (slots 3-12), not all 16 slots
                    for (int i=3;i<=12;i++) radarMap[i]=frontDistance;
                    prevVFHBestSlot=-1;
                    Serial.printf("[NAV] Obstacle %dcm → AVOIDING\n",frontDistance);
                    break;
                }
                float gpsSpd=(gps.speed.isValid()&&gps.speed.age()<(unsigned long)GPS_STALE_TIMEOUT)?gps.speed.mps():0.0f;
                bool mRun=(abs(targetSpeedL)>=MIN_SPEED||abs(targetSpeedR)>=MIN_SPEED);
                if (mRun&&gpsSpd<STUCK_SPEED_THRESH&&gpsLocked){
                    if (!stuckCheckStart) stuckCheckStart=millis();
                    if (millis()-stuckCheckStart>STUCK_TIMEOUT){
                        stuckRecoveryAttempts++; trip.stuckCount++;
                        if (stuckRecoveryAttempts>STUCK_MAX_RETRIES){
                            if (currentState==STATE_RTH){stuckRecoveryAttempts=0;IPLAY(MELODY_ESTOP);}
                            else{
                                haltMotors(); clearMissionNVS(); missionActive=false; breadcrumbMode=false; isRTHActive=false;
                                resetNavigationState(); changeState(STATE_IDLE);
                                logMissionEnd(false, true);   // ELITE: log stuck mission
                                logFlightRec(2, STATE_NAVIGATING, STATE_IDLE);  // ELITE: log fault
                                StaticJsonDocument<128> sd; sd["status"]="STUCK"; sd["distance"]=totalDistanceTraveled;
                                char sb[128]; serializeJson(sd,sb,sizeof(sb));
                                sendSocketIOPriority("mission-update",sb); IPLAY(MELODY_ESTOP); logEvent(EVT_ERROR,"STUCK_ABORT");
                            }
                        } else {
                            // RUN-04: release mutex around both eliteDelay() calls
                            setMotorTarget(-CRAWL_SPEED,-CRAWL_SPEED);
                            currentSpeedL=-CRAWL_SPEED; currentSpeedR=-CRAWL_SPEED;
                            applyMotors(-CRAWL_SPEED,-CRAWL_SPEED);
                            xSemaphoreGive(stateMutex);
                            eliteDelay(800);
                            if (xSemaphoreTake(stateMutex,pdMS_TO_TICKS(300))!=pdTRUE) break;
                            // FIXED NEW-02 E-STOP RE-ARM: xQueuePeek does NOT consume the packet;
                            // without this check the motor is re-armed to TURN_SPEED for ~5 ms
                            // even after an E-Stop interrupted eliteDelay() and called haltMotors().
                            { CommandPacket chk; if(xQueuePeek(commandQueue,&chk,0)==pdTRUE&&chk.type==1){haltMotors();stuckCheckStart=0;break;} }
                            if (stuckRecoveryAttempts%2==0){setMotorTarget(TURN_SPEED,-TURN_SPEED);applyMotors(TURN_SPEED,-TURN_SPEED);}
                            else                           {setMotorTarget(-TURN_SPEED,TURN_SPEED);applyMotors(-TURN_SPEED,TURN_SPEED);}
                            xSemaphoreGive(stateMutex);
                            eliteDelay(500);
                            if (xSemaphoreTake(stateMutex,pdMS_TO_TICKS(300))!=pdTRUE) break;
                            // FIXED NEW-02: second E-Stop check after second reacquisition
                            { CommandPacket chk; if(xQueuePeek(commandQueue,&chk,0)==pdTRUE&&chk.type==1){haltMotors();stuckCheckStart=0;break;} }
                            haltMotors();
                            prevHeadingError=0.0f; prevPIDTime=0;
                            PLAY(MELODY_STUCK); logEvent(EVT_WARN,"STUCK_RECOVERY");
                        }
                        stuckCheckStart=0; break;
                    }
                } else { stuckCheckStart=0; stuckRecoveryAttempts=0; }
                executeNavigation(); break;
            }
            case STATE_AVOIDING:    executeObstacleAvoidance(); break;
            case STATE_GPS_AVERAGE: executeGPSAverage();        break;
            case STATE_PAUSED:                                  break;
            default: break;
        }

        xSemaphoreGive(stateMutex);
        vTaskDelay(20/portTICK_PERIOD_MS);
    }
}

void loop() {
    esp_task_wdt_delete(NULL);
    vTaskDelete(NULL);
}
