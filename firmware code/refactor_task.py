import re
import sys

def refactor_rover_ino():
    """
    ⚠️ OBSOLETE — This refactoring has already been applied to rover.ino.
    Running this script again will have no effect (or could corrupt the file).
    The FreeRTOS dual-core architecture is already in place.
    """
    print("⚠️  This refactoring script is OBSOLETE.")
    print("    The FreeRTOS dual-core refactor has already been applied to rover.ino.")
    print("    No changes will be made.")
    sys.exit(0)
    
    # Original code below is preserved for reference but will never execute
    with open('c:\\Users\\_YOGA_VIGNESH_\\rovor project\\firmware code\\rover\\rover.ino', 'r', encoding='utf-8') as f:
        content = f.read()

    # 1. Update setup() to create tasks
    setup_replacement = """
    // ━━━ FREERTOS INIT ━━━
    stateMutex = xSemaphoreCreateMutex();
    commandQueue = xQueueCreate(20, sizeof(CommandPacket));

    xTaskCreatePinnedToCore(
        NetworkBrainTask,   // Task function
        "NetworkBrain",     // Task name
        10000,              // Stack size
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

    Serial.println("[BOOT] 🚀 MECHPATH v29.0 LEVEL 4+ UGV — Enhanced Intelligence");
    Serial.println("[BOOT] +FreeRTOS Dual-Core +Stuck Detection +Obstacle Memory");
    Serial.println("[BOOT] Type 'CAL' for compass calibration, 'STATUS' for diagnostics");
}
"""
    content = re.sub(r'webSocket\.enableHeartbeat\(25000, 5000, 2\);\s*Serial\.println\("\[BOOT\] 🚀 MECHPATH v29\.0.*?\}\s*', setup_replacement, content, flags=re.DOTALL)


    # 2. Extract loop() contents and replace with FreeRTOS Tasks
    loop_replacement = """
// ╔═══════════════════════════════════════════════════════════════════════════════════════╗
// ║ 🧠  FREERTOS TASKS — Core 0 (Network) and Core 1 (Control)                            ║
// ╚═══════════════════════════════════════════════════════════════════════════════════════╝

void NetworkBrainTask(void * pvParameters) {
    for (;;) {
        // 🦇 BUG 1 FIX: The "Blind Runaway" Auto-Reconnect
        if (WiFi.status() != WL_CONNECTED) {
            static unsigned long lastWiFiCheck = 0;
            if (millis() - lastWiFiCheck > 5000) {
                lastWiFiCheck = millis();
                Serial.println("[WIFI] ⚠️ Connection lost! Attempting non-blocking auto-reconnect...");
                WiFi.reconnect(); // Non-blocking reconnection attempt
            }
        }

        if (xSemaphoreTake(stateMutex, pdMS_TO_TICKS(10)) == pdTRUE) {
            webSocket.loop();
            sendTelemetry();
            xSemaphoreGive(stateMutex);
        }
        
        checkSerialCommands();
        vTaskDelay(20 / portTICK_PERIOD_MS); // Yield to IDLE task
    }
}

unsigned long lastBatteryCheck = 0;
bool batteryWarned = false;
unsigned long lastDeadReckoning = 0;
unsigned long lastManualCommandTime = 0;

void LizardBrainTask(void * pvParameters) {
    for (;;) {
        // Receive cross-core commands
        CommandPacket p;
        if (xQueueReceive(commandQueue, &p, 0) == pdTRUE) {
            xSemaphoreTake(stateMutex, portMAX_DELAY);
            if (p.type == 0) { // Manual Drive
               currentState = STATE_MANUAL;
               lastManualCommandTime = millis();
               setMotorTarget(p.speed, p.speed); // Handled correctly in parseSocketIO 
            } else if (p.type == 1) { // Emergency Stop
               currentState = STATE_EMERGENCY;
               haltMotors();
               missionActive = false;
               breadcrumbMode = false;
               PLAY(MELODY_ESTOP);
            }
            xSemaphoreGive(stateMutex);
        }

        xSemaphoreTake(stateMutex, portMAX_DELAY);

        updateGPSFilter();
        updateCompass();
        updateMelody();
        updateSpeedRamp();

        // ━━━ Compass calibration mode — overrides everything ━━━
        if (compassCalMode) {
            updateCompassCalibration();
            xSemaphoreGive(stateMutex);
            vTaskDelay(10 / portTICK_PERIOD_MS);
            continue;
        }

        // ━━━ Sonar at 10Hz ━━━
        if (millis() - lastSonarRead > SONAR_INTERVAL) {
            lastSonarRead = millis();
            int dist = readSonar();
            radarMap[currentRadarIdx] = dist;

            if (currentRadarIdx >= 8 && currentRadarIdx <= 10) {
                frontDistance = dist;
            }

            if (radarSweepingRight) {
                currentRadarIdx++;
                if (currentRadarIdx >= 17) radarSweepingRight = false;
            } else {
                currentRadarIdx--;
                if (currentRadarIdx <= 0) radarSweepingRight = true;
            }
            radarServo.write(currentRadarIdx * 10);
        }

        // ━━━ Auto-set home base on first GPS lock ━━━
        if (gpsLocked && !homeBaseSet) {
            setHomeBase();
        }

        // ━━━ ENHANCEMENT 4: GPS Dead Reckoning (between GPS updates) ━━━
        if (gpsLocked && (millis() - lastGPSUpdate > 1500) && (millis() - lastDeadReckoning > 500)) {
            lastDeadReckoning = millis();
            float speedMs = (abs(currentSpeedL) + abs(currentSpeedR)) / 2.0 / 255.0 * 1.5;
            if (speedMs > 0.1) {
                float dt = 0.5;  
                float headingRad = headingSmoothed * PI / 180.0;
                double dLat = speedMs * dt * cos(headingRad) / 111320.0;
                double dLng = speedMs * dt * sin(headingRad) / (111320.0 * cos(curLat * PI / 180.0));
                curLat += dLat;
                curLng += dLng;
                drActive = true;
            }
        }

        // ━━━ Battery monitoring (every 5 seconds) ━━━
        if (millis() - lastBatteryCheck > 5000) {
            lastBatteryCheck = millis();
            float battPct = readBatteryPercent();
            float battV = readBatteryVoltage();
            battVoltageHistory[battHistIdx] = battV;
            battTimeHistory[battHistIdx] = millis();
            battHistIdx = (battHistIdx + 1) % 10;
            if (battHistIdx == 0) battHistFull = true;

            if (battHistFull) {
                int oldest = battHistIdx;  
                float vDrop = battVoltageHistory[oldest] - battV;
                float timeDelta = (millis() - battTimeHistory[oldest]) / 60000.0; 
                if (timeDelta > 0 && vDrop > 0) {
                    float drainRate = vDrop / timeDelta;  
                    float vRemaining = battV - BATT_EMPTY_VOLTAGE;
                    estimatedMinutesLeft = vRemaining / drainRate;
                    if (estimatedMinutesLeft < 0) estimatedMinutesLeft = 0;
                    if (estimatedMinutesLeft > 999) estimatedMinutesLeft = 999;
                }
            }

            if (battPct <= BATT_CRITICAL_THRESHOLD && currentState != STATE_RTH && currentState != STATE_IDLE) {
                triggerAutoRTH("CRITICAL BATTERY");
            } else if (battPct <= BATT_LOW_THRESHOLD && !batteryWarned) {
                batteryWarned = true;
                Serial.printf("[BATT] ⚠️ LOW: %.1f%% (~%.0f min left)\\n", battPct, estimatedMinutesLeft);
                PLAY(MELODY_OBSTACLE);
            }
            if (battPct > BATT_LOW_THRESHOLD) batteryWarned = false;
        }

        // ━━━ Geofence check ━━━
        if ((currentState == STATE_NAVIGATING || currentState == STATE_AVOIDING) && !checkGeofence()) {
            triggerAutoRTH("GEOFENCE BREACH");
        }

        // ━━━ Dead Man's Switch ━━━
        if (serverConnected && millis() - lastServerMsg > HEARTBEAT_TIMEOUT) {
            Serial.println("[SAFETY] ⚠️ Server heartbeat lost — INITIATING DEAD-MAN'S RTH");
            serverConnected = false;
            socketIOHandshake = false;
            
            if (gpsLocked && homeBaseSet) {
                triggerAutoRTH("WIFI SEVERED");
            } else {
                haltMotors();
                missionActive = false;
                breadcrumbMode = false;
                currentState = STATE_IDLE;
            }
            xSemaphoreGive(stateMutex);
            vTaskDelay(10 / portTICK_PERIOD_MS);
            continue;
        }

        // ━━━ GPS Wait state ━━━
        if (currentState == STATE_GPS_WAIT) {
            if (gpsLocked) {
                currentState = STATE_NAVIGATING;
                Serial.println("[NAV] GPS locked → Starting navigation!");
            }
            xSemaphoreGive(stateMutex);
            vTaskDelay(10 / portTICK_PERIOD_MS);
            continue;
        }

        // ━━━ STATE MACHINE ━━━
        switch (currentState) {
            case STATE_IDLE:
            case STATE_EMERGENCY:
            case STATE_CALIBRATING:
                break;

            case STATE_MANUAL:
                if (millis() - lastManualCommandTime > 800) {
                    Serial.println("[SAFETY] 🛑 Manual control timeout! Stopping.");
                    haltMotors();
                    currentState = STATE_IDLE;
                }
                break;

            case STATE_NAVIGATING:
            case STATE_RTH:
                if (frontDistance < OBS_DANGER) {
                    currentState = STATE_AVOIDING;
                    avoidPhase = 0;
                    Serial.printf("[NAV] 🚨 Obstacle at %dcm → Evasion mode\\n", frontDistance);
                    
                    if (gpsLocked && curLat != 0.0) {
                        double obsLat = curLat + (1.0 / 111320.0) * cos(headingSmoothed * PI / 180.0);
                        double obsLng = curLng + (1.0 / (111320.0 * cos(curLat * PI / 180.0))) * sin(headingSmoothed * PI / 180.0);
                        obstacleMap[obstacleCount % 20] = {obsLat, obsLng, millis()};
                        if (obstacleCount < 20) obstacleCount++;
                        else obstacleCount = 20; 
                    }
                    break;
                }

                // Stuck Detection
                {
                    float gpsSpeed = gps.speed.isValid() ? gps.speed.mps() : 0.0; 
                    bool motorsRunning = (abs(targetSpeedL) > MIN_SPEED || abs(targetSpeedR) > MIN_SPEED);

                    if (motorsRunning && gpsSpeed < STUCK_SPEED_THRESH && gpsLocked) {
                        if (stuckCheckStart == 0) stuckCheckStart = millis();
                        if (millis() - stuckCheckStart > STUCK_TIMEOUT) {
                            stuckRecoveryAttempts++;
                            Serial.printf("[STUCK] 🚧 STUCK DETECTED! Recovery attempt %d/%d\\n", stuckRecoveryAttempts, STUCK_MAX_RETRIES);

                            if (stuckRecoveryAttempts > STUCK_MAX_RETRIES) {
                                haltMotors();
                                currentState = STATE_IDLE;
                                missionActive = false;
                                stuckRecoveryAttempts = 0;
                                PLAY(MELODY_ESTOP);
                            } else {
                                applyMotors(-CRUISE_SPEED, -CRUISE_SPEED);
                                eliteDelay(600);
                                if (stuckRecoveryAttempts % 2 == 0) applyMotors(TURN_SPEED, -TURN_SPEED);
                                else applyMotors(-TURN_SPEED, TURN_SPEED);
                                eliteDelay(500);
                                haltMotors();
                                PLAY(MELODY_OBSTACLE);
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
    vTaskDelete(NULL); // FreeRTOS replaces the Arduino loop with NetworkBrain and LizardBrain
}
"""
    content = re.sub(r'unsigned long lastBatteryCheck = 0;\s*bool batteryWarned = false;\s*unsigned long lastDeadReckoning = 0;\s*unsigned long lastManualCommandTime = 0;\s*void loop\(\)\s*\{.*?\n\}', loop_replacement, content, flags=re.DOTALL)


    with open('c:\\Users\\_YOGA_VIGNESH_\\rovor project\\firmware code\\rover.ino', 'w', encoding='utf-8') as f:
        f.write(content)

if __name__ == "__main__":
    refactor_rover_ino()
