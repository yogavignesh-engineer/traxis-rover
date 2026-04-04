/**
 * ═══════════════════════════════════════════════════════════════════
 * 🧭 QMC5883L COMPASS CALIBRATION TOOL — FOR TRAXIS ROVER
 * ═══════════════════════════════════════════════════════════════════
 * 
 * PURPOSE: Get accurate min/max calibration values for your compass
 *          so the rover navigates in a straight line instead of zigzagging.
 * 
 * HOW TO USE:
 *   1. Upload this sketch to your ESP32
 *   2. Open Serial Monitor at 115200 baud
 *   3. Hold the rover in the air (away from metal objects!)
 *   4. Slowly rotate it in ALL directions:
 *      - Rotate 360° flat (like a clock)
 *      - Tilt it forward/backward 360°
 *      - Tilt it left/right 360°
 *      - Make figure-8 motions
 *   5. Keep rotating for 30 seconds until values stabilize
 *   6. Type 'DONE' in Serial Monitor to finish
 *   7. Copy the output values into rover.ino lines 51-53
 * 
 * WIRING (same as rover):
 *   - SDA → GPIO 21
 *   - SCL → GPIO 22
 *   - VCC → 3.3V (NOT 5V!)
 *   - GND → GND
 * 
 * ⚠️ KEEP AWAY FROM: motors, batteries, metal screws, speakers,
 *    phone, laptop — anything magnetic will corrupt the readings!
 * 
 * ═══════════════════════════════════════════════════════════════════
 */

#include <Wire.h>
#include <QMC5883LCompass.h>

// Compass I2C Pins (same as rover)
#define PIN_SDA 21
#define PIN_SCL 22

QMC5883LCompass compass;

// Calibration tracking
int xMin = 32767, xMax = -32768;
int yMin = 32767, yMax = -32768;
int zMin = 32767, zMax = -32768;

// Sample counter
unsigned long sampleCount = 0;
unsigned long startTime = 0;

// Live heading (uses current calibration)
float liveHeading = 0.0;

// For stability detection
int prevXMin, prevXMax, prevYMin, prevYMax, prevZMin, prevZMax;
unsigned long lastStableCheck = 0;
int stableSeconds = 0;

void setup() {
    Serial.begin(115200);
    delay(500);

    Serial.println();
    Serial.println("╔═══════════════════════════════════════════════════════════════╗");
    Serial.println("║  🧭 QMC5883L COMPASS CALIBRATION TOOL                       ║");
    Serial.println("║  For TRAXIS Rover — GY-271 / QMC5883L Module                ║");
    Serial.println("╠═══════════════════════════════════════════════════════════════╣");
    Serial.println("║                                                              ║");
    Serial.println("║  STEP 1: Hold rover in the air, AWAY from metal!             ║");
    Serial.println("║  STEP 2: Slowly rotate in ALL directions for 30 seconds      ║");
    Serial.println("║  STEP 3: Watch the values — they should stop changing        ║");
    Serial.println("║  STEP 4: Type 'DONE' when values are stable                 ║");
    Serial.println("║                                                              ║");
    Serial.println("║  ⚠️  Keep AWAY from: motors, batteries, laptop, phone!      ║");
    Serial.println("╚═══════════════════════════════════════════════════════════════╝");
    Serial.println();

    // Initialize I2C and compass
    Wire.begin(PIN_SDA, PIN_SCL);
    // v2.0 FIX: I2C timeout — same as rover.ino v50.0. If SDA is stuck LOW
    // (disconnected wire during calibration), Wire.requestFrom() blocks indefinitely.
    // compass.read() never returns → loop() never runs → no "compass not detected" message.
    // 10ms timeout returns error cleanly, falling through to the detection check below.
    Wire.setTimeoutMillis(10);
    compass.init();
    
    // Reset any previous calibration so we get raw readings
    compass.setCalibration(-32768, 32767, -32768, 32767, -32768, 32767);

    // Verify compass is responding
    compass.read();
    int testX = compass.getX();
    int testY = compass.getY();
    int testZ = compass.getZ();
    
    if (testX == 0 && testY == 0 && testZ == 0) {
        Serial.println("❌ ERROR: Compass not detected! Check wiring:");
        Serial.println("   SDA → GPIO 21");
        Serial.println("   SCL → GPIO 22");
        Serial.println("   VCC → 3.3V");
        Serial.println("   GND → GND");
        Serial.println();
        Serial.println("   Also check: Is it QMC5883L or HMC5883L?");
        Serial.println("   This code is for QMC5883L (GY-271 module with chip marking 5883)");
        while(1) { delay(1000); }  // Halt
    }

    Serial.println("✅ Compass detected! Starting calibration...");
    Serial.println("🔄 START ROTATING NOW!\n");
    
    startTime = millis();
    prevXMin = xMin; prevXMax = xMax;
    prevYMin = yMin; prevYMax = yMax;
    prevZMin = zMin; prevZMax = zMax;
}

void loop() {
    // Read raw compass data
    compass.read();
    int x = compass.getX();
    int y = compass.getY();
    int z = compass.getZ();
    
    // Skip zero readings (I2C error)
    if (x == 0 && y == 0 && z == 0) return;
    
    sampleCount++;
    
    // Update min/max
    if (x < xMin) xMin = x;
    if (x > xMax) xMax = x;
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
    if (z < zMin) zMin = z;
    if (z > zMax) zMax = z;
    
    // Calculate live heading with current calibration
    float calX = (float)(x - (xMin + xMax) / 2);
    float calY = (float)(y - (yMin + yMax) / 2);
    liveHeading = atan2(calY, calX) * 180.0 / PI;
    if (liveHeading < 0) liveHeading += 360.0;
    
    // Print status every 500ms
    static unsigned long lastPrint = 0;
    if (millis() - lastPrint > 500) {
        lastPrint = millis();
        int elapsed = (millis() - startTime) / 1000;
        
        // Calculate range (bigger = better calibration)
        int xRange = xMax - xMin;
        int yRange = yMax - yMin;
        int zRange = zMax - zMin;
        
        // Quality check
        const char* quality;
        if (xRange < 200 || yRange < 200) {
            quality = "⚠️  KEEP ROTATING — not enough data";
        } else if (xRange < 500 || yRange < 500) {
            quality = "🔄 Getting better — keep rotating slowly";
        } else if (abs(xRange - yRange) > xRange / 3) {
            quality = "↩️  Try rotating in the OTHER direction too";
        } else {
            quality = "✅ GOOD — values look stable!";
        }
        
        Serial.println("─────────────────────────────────────────────────");
        Serial.printf("⏱️  Time: %ds  |  Samples: %lu  |  Heading: %.0f°\n", elapsed, sampleCount, liveHeading);
        Serial.printf("   X: [%6d → %6d] range: %d\n", xMin, xMax, xRange);
        Serial.printf("   Y: [%6d → %6d] range: %d\n", yMin, yMax, yRange);
        Serial.printf("   Z: [%6d → %6d] range: %d\n", zMin, zMax, zRange);
        Serial.printf("   Raw: X=%6d  Y=%6d  Z=%6d\n", x, y, z);
        Serial.printf("   Quality: %s\n", quality);
    }
    
    // Check stability every 3 seconds
    if (millis() - lastStableCheck > 3000) {
        lastStableCheck = millis();
        
        bool isStable = (xMin == prevXMin && xMax == prevXMax &&
                         yMin == prevYMin && yMax == prevYMax &&
                         zMin == prevZMin && zMax == prevZMax);
        
        if (isStable && sampleCount > 500) {
            stableSeconds += 3;
            if (stableSeconds >= 6) {
                Serial.println("\n🎯 Values are STABLE for 6+ seconds!");
                Serial.println("   You can type 'DONE' to finish, or keep rotating for better accuracy.\n");
            }
        } else {
            stableSeconds = 0;
        }
        
        prevXMin = xMin; prevXMax = xMax;
        prevYMin = yMin; prevYMax = yMax;
        prevZMin = zMin; prevZMax = zMax;
    }
    
    // Check for 'DONE' command
    if (Serial.available()) {
        String cmd = Serial.readStringUntil('\n');
        cmd.trim();
        cmd.toUpperCase();
        
        if (cmd == "DONE" || cmd == "D" || cmd == "FINISH" || cmd == "STOP") {
            finishCalibration();
        } else if (cmd == "RESET" || cmd == "R") {
            // Reset calibration values
            xMin = 32767; xMax = -32768;
            yMin = 32767; yMax = -32768;
            zMin = 32767; zMax = -32768;
            sampleCount = 0;
            startTime = millis();
            Serial.println("\n🔄 Calibration RESET! Start rotating again.\n");
        }
    }
    
    delay(10);  // ~100 Hz sampling
}

void finishCalibration() {
    int xRange = xMax - xMin;
    int yRange = yMax - yMin;
    int zRange = zMax - zMin;
    int elapsed = (millis() - startTime) / 1000;
    
    Serial.println("\n\n");
    Serial.println("╔═══════════════════════════════════════════════════════════════════════╗");
    Serial.println("║                 🧭 CALIBRATION COMPLETE!                             ║");
    Serial.println("╠═══════════════════════════════════════════════════════════════════════╣");
    Serial.printf( "║  Duration: %d seconds  |  Samples: %lu                       \n", elapsed, sampleCount);
    Serial.println("║                                                                      ║");
    Serial.printf( "║  X range: %d  (min: %d, max: %d)                        \n", xRange, xMin, xMax);
    Serial.printf( "║  Y range: %d  (min: %d, max: %d)                        \n", yRange, yMin, yMax);
    Serial.printf( "║  Z range: %d  (min: %d, max: %d)                        \n", zRange, zMin, zMax);
    Serial.println("╠═══════════════════════════════════════════════════════════════════════╣");
    Serial.println("║                                                                      ║");
    Serial.println("║  📋 COPY THESE 3 LINES INTO rover.ino (lines 51-53):                ║");
    Serial.println("║                                                                      ║");
    Serial.printf( "║  int CAL_X_MIN = %d, CAL_X_MAX = %d;\n", xMin, xMax);
    Serial.printf( "║  int CAL_Y_MIN = %d, CAL_Y_MAX = %d;\n", yMin, yMax);
    Serial.printf( "║  int CAL_Z_MIN = %d, CAL_Z_MAX = %d;\n", zMin, zMax);
    Serial.println("║                                                                      ║");
    Serial.println("╠═══════════════════════════════════════════════════════════════════════╣");
    
    // Quality verdict
    if (xRange < 200 || yRange < 200) {
        Serial.println("║  ❌ WARNING: Ranges too small! Try again:                           ║");
        Serial.println("║     - Were you near metal/motors?                                    ║");
        Serial.println("║     - Did you rotate in ALL directions?                              ║");
        Serial.println("║     - Is the compass module working?                                 ║");
    } else if (abs(xRange - yRange) > max(xRange, yRange) / 2) {
        Serial.println("║  ⚠️  X and Y ranges are uneven — try rotating more evenly           ║");
        Serial.println("║     The heading may be slightly off on some angles                   ║");
    } else {
        Serial.println("║  ✅ EXCELLENT calibration! Ready for navigation.                    ║");
    }
    
    Serial.println("║                                                                      ║");
    Serial.println("║  NEXT STEPS:                                                         ║");
    Serial.println("║  1. Copy the 3 lines above                                           ║");
    Serial.println("║  2. Open rover.ino in Arduino IDE                                    ║");
    Serial.println("║  3. Replace lines 51-53 with your values                             ║");
    Serial.println("║  4. Upload rover.ino to ESP32                                        ║");
    Serial.println("║  5. Done! Your rover will navigate straight.                         ║");
    Serial.println("╚═══════════════════════════════════════════════════════════════════════╝");
    
    // Verification: apply calibration and show test headings
    Serial.println("\n🧪 VERIFICATION — Testing heading accuracy with your calibration:");
    Serial.println("   Point the rover NORTH and check if heading ≈ 0°\n");
    
    compass.setCalibration(xMin, xMax, yMin, yMax, zMin, zMax);
    
    for (int i = 0; i < 20; i++) {
        compass.read();
        int azimuth = compass.getAzimuth();
        float heading = azimuth;
        heading += -1.5;  // Magnetic declination for India
        if (heading >= 360) heading -= 360;
        if (heading < 0) heading += 360;
        
        const char* direction;
        if (heading >= 337.5 || heading < 22.5) direction = "N";
        else if (heading < 67.5) direction = "NE";
        else if (heading < 112.5) direction = "E";
        else if (heading < 157.5) direction = "SE";
        else if (heading < 202.5) direction = "S";
        else if (heading < 247.5) direction = "SW";
        else if (heading < 292.5) direction = "W";
        else direction = "NW";
        
        Serial.printf("   Heading: %6.1f°  →  %s\n", heading, direction);
        delay(500);
    }
    
    Serial.println("\n✅ If headings match the direction you're pointing, calibration is PERFECT!");
    Serial.println("📋 Now upload rover.ino with the new calibration values.\n");
    
    // Stop
    while(1) { delay(1000); }
}
