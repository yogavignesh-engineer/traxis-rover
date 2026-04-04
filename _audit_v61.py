import re

print('='*70)
print('COMPREHENSIVE AUDIT - ALL THREE LAYERS')
print('='*70)

issues = []

# ==========================================
# FIRMWARE AUDIT
# ==========================================
print('\n=== FIRMWARE v60 ===')
fw_path = r'C:\project\traxis-rover\firmware code\rover\TRAXIS_v60.ino'
with open(fw_path, 'rb') as f:
    fw = f.read().decode('utf-8', errors='replace')

fw_lines = fw.split('\n')
print(f'Lines: {len(fw_lines)}')
print(f'Braces: {fw.count(chr(123))}/{fw.count(chr(125))} = {fw.count(chr(123)) - fw.count(chr(125))}')
print(f'Parens: {fw.count(chr(40))}/{fw.count(chr(41))} = {fw.count(chr(40)) - fw.count(chr(41))}')

# 1. Check boot banner version
for i, l in enumerate(fw_lines, 1):
    if 'TRAXIS FIRMWARE v59' in l and 'SAE LEVEL 4' in l:
        issues.append(f'FIRMWARE LOW: Boot banner still says v59 at line {i}')
    if 'BOOT_v59' in l:
        issues.append(f'FIRMWARE LOW: Boot log event says v59 at line {i}')
    if 'TRAXIS v59.0' in l and 'FIRE-AND-FORGET' in l:
        issues.append(f'FIRMWARE LOW: Boot printf still says v59.0 at line {i}')

# 2. Check validateCalibration called with correct vars
for i, l in enumerate(fw_lines, 1):
    if 'validateCalibration(' in l and 'xMin,xMax,yMin,yMax,zMin,zMax' in l:
        issues.append(f'FIRMWARE CRITICAL: validateCalibration called with undefined vars at line {i}')

# 3. Check simLat/simLng declared in simulateMission
for i, l in enumerate(fw_lines, 1):
    if 'simLat = wps[i].lat' in l or 'simLng = wps[i].lng' in l:
        found_decl = False
        for j in range(max(0,i-20), i):
            if 'double simLat' in fw_lines[j] or 'double simLng' in fw_lines[j]:
                found_decl = True
                break
        if not found_decl:
            issues.append(f'FIRMWARE HIGH: simulateMission uses simLat/simLng without declaration at line {i}')

# 4. Check terrainRoughness overwritten by Z variance
for i, l in enumerate(fw_lines, 1):
    if 'terrainRoughness = zVarSum' in l:
        issues.append(f'FIRMWARE MEDIUM: terrainRoughness overwritten by Z variance at line {i}')

# 5. Check getAdaptiveArrivalRadius uses gpsQualityScore
for i, l in enumerate(fw_lines, 1):
    if 'float getAdaptiveArrivalRadius()' in l:
        block = '\n'.join(fw_lines[i:i+10])
        if 'gpsQualityScore' not in block:
            issues.append(f'FIRMWARE MEDIUM: getAdaptiveArrivalRadius at line {i} does not use gpsQualityScore')

# 6. Check bufferTelemetry/flushTelemetryBuffer implemented
if 'void bufferTelemetry(const char* json) {' not in fw:
    issues.append('FIRMWARE CRITICAL: bufferTelemetry not implemented')
if 'void flushTelemetryBuffer() {' not in fw:
    issues.append('FIRMWARE CRITICAL: flushTelemetryBuffer not implemented')

# 7. Check socketPriorityQueue created
if 'socketPriorityQueue = xQueueCreate' not in fw:
    issues.append('FIRMWARE CRITICAL: socketPriorityQueue never xQueueCreated')

# 8. Check Stanley/Hybrid
if 'float computeStanleySteering(' not in fw:
    issues.append('FIRMWARE HIGH: Stanley controller missing')
if 'float computeHybridSteering(' not in fw:
    issues.append('FIRMWARE HIGH: Hybrid steering missing')

# 9. Check VFH* usage
vfh_star_uses = fw.count('computeVFHStarSteering(')
if vfh_star_uses < 2:
    issues.append(f'FIRMWARE HIGH: VFH* only used {vfh_star_uses} times')

# 10. Check E-stop bypasses rate limit
found_bypass = False
for i, l in enumerate(fw_lines):
    if 'emergency-stop' in l and 'checkCommandRateLimit' in l:
        found_bypass = True
        break
if not found_bypass:
    issues.append('FIRMWARE HIGH: E-stop does not bypass rate limiter')

# 11. Check loadObstacleMap inside printf
for i, l in enumerate(fw_lines, 1):
    if 'Serial.printf' in l and 'loadObstacleMap()' in l:
        issues.append(f'FIRMWARE CRITICAL: loadObstacleMap() inside Serial.printf at line {i}')

# 12. Check firmware version in telemetry
if 'firmwareVersion' not in fw or '60.0' not in fw:
    issues.append('FIRMWARE LOW: Firmware version mismatch')

# 13. Check for corrupted lines
corrupted = sum(1 for l in fw_lines if len(l.strip()) == 1 and l.strip().isalpha())
if corrupted > 0:
    issues.append(f'FIRMWARE CRITICAL: {corrupted} corrupted lines found')

# 14. Check for double semicolons
for i, l in enumerate(fw_lines, 1):
    if ';;' in l and not l.strip().startswith('//'):
        issues.append(f'FIRMWARE LOW: Double semicolon at line {i}')

# 15. Check for delay() in ISR
for i, l in enumerate(fw_lines, 1):
    if 'delay(' in l and 'IRAM_ATTR' in '\n'.join(fw_lines[max(0,i-30):i]):
        issues.append(f'FIRMWARE CRITICAL: delay() in ISR at line {i}')

# 16. Check for Serial.print in ISR
for i, l in enumerate(fw_lines, 1):
    if 'Serial.' in l and 'IRAM_ATTR' in '\n'.join(fw_lines[max(0,i-30):i]):
        issues.append(f'FIRMWARE CRITICAL: Serial.print in ISR at line {i}')

# ==========================================
# BACKEND AUDIT
# ==========================================
print('\n=== BACKEND ===')
be_path = r'C:\project\traxis-rover\rover-backend\server_elite.js'
with open(be_path, 'r', encoding='utf-8') as f:
    be = f.read()

be_lines = be.split('\n')
print(f'Lines: {len(be_lines)}')
print(f'Braces: {be.count(chr(123))}/{be.count(chr(125))} = {be.count(chr(123)) - be.count(chr(125))}')

# 1. Check pendingDisconnects cleanup
if 'clearInterval(pendingDisconnectCleanup)' not in be:
    issues.append('BACKEND HIGH: pendingDisconnects interval not cleared on shutdown')

# 2. Check A* in setImmediate
if 'setImmediate' not in be:
    issues.append('BACKEND HIGH: A* not in setImmediate (blocks event loop)')

# 3. Check clear-mission safety
if 'Cannot clear a running mission' not in be:
    issues.append('BACKEND HIGH: clear-mission safety guard missing')

# 4. Check for memory leaks
if 'setInterval' in be and 'clearInterval' not in be:
    issues.append('BACKEND MEDIUM: setInterval without clearInterval')

# 5. Check for unhandled promise rejections
if '.catch(' not in be:
    issues.append('BACKEND HIGH: No .catch() handlers for promises')

# ==========================================
# FRONTEND AUDIT
# ==========================================
print('\n=== FRONTEND ===')
mc_path = r'C:\project\traxis-rover\rover-mission-control\src\components\mission\MissionControl.jsx'
with open(mc_path, 'r', encoding='utf-8') as f:
    mc = f.read()

mc_lines = mc.split('\n')
print(f'Lines: {len(mc_lines)}')
print(f'Braces: {mc.count(chr(123))}/{mc.count(chr(125))} = {mc.count(chr(123)) - mc.count(chr(125))}')

# 1. Check stale closure fix
if 'missionActiveRef.current = missionActive' not in mc:
    issues.append('FRONTEND CRITICAL: Stale closure fix missing')

# 2. Check geofence breach guard
if 'geofenceBreachRef' not in mc:
    issues.append('FRONTEND HIGH: Geofence breach guard missing')

# 3. Check TTS selective cancel
if 'utterance._traxis' not in mc:
    issues.append('FRONTEND MEDIUM: TTS selective cancel missing')

# 4. Check socket cleanup
if 'socket.off(' not in mc:
    issues.append('FRONTEND HIGH: Socket cleanup on unmount missing')

# 5. Check WebGL cleanup
r3d_path = r'C:\project\traxis-rover\rover-mission-control\src\components\visuals\Rover3DElite.jsx'
with open(r3d_path, 'r', encoding='utf-8') as f:
    r3d = f.read()

if 'removeEventListener' not in r3d and 'canvas._webglCleanup' not in r3d:
    issues.append('FRONTEND CRITICAL: WebGL context listeners not cleaned up')

# ==========================================
# SUMMARY
# ==========================================
print('\n' + '='*70)
print(f'TOTAL ISSUES: {len(issues)}')
print('='*70)

critical = [i for i in issues if 'CRITICAL' in i]
high = [i for i in issues if 'HIGH' in i]
medium = [i for i in issues if 'MEDIUM' in i]
low = [i for i in issues if 'LOW' in i]

if critical:
    print(f'\nCRITICAL ({len(critical)}):')
    for i in critical: print(f'  [CRIT] {i}')
if high:
    print(f'\nHIGH ({len(high)}):')
    for i in high: print(f'  [HIGH] {i}')
if medium:
    print(f'\nMEDIUM ({len(medium)}):')
    for i in medium: print(f'  [MED] {i}')
if low:
    print(f'\nLOW ({len(low)}):')
    for i in low: print(f'  [LOW] {i}')

if not issues:
    print('\nALL CHECKS PASSED - 100% CLEAN')
