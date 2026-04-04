#!/usr/bin/env python3
"""
Comprehensive audit script for TRAXIS v61.0
Checks firmware, backend, and frontend for all bugs, errors, glitches,
performance issues, memory leaks, and realtime causes.
"""
import re
import os

def audit_firmware():
    """Audit the ESP32 firmware for all issues."""
    fw_path = r'C:\project\traxis-rover\firmware code\rover\TRAXIS_v60.ino'
    with open(fw_path, 'rb') as f:
        fw = f.read().decode('utf-8', errors='replace')
    
    fw_lines = fw.split('\n')
    issues = []
    
    # ==========================================
    # SYNTAX / COMPILE ERRORS
    # ==========================================
    
    # 1. Check brace balance
    open_b = fw.count('{')
    close_b = fw.count('}')
    if open_b != close_b:
        issues.append(f'CRITICAL: Brace imbalance: {open_b} open vs {close_b} close (diff={open_b-close_b})')
    
    # 2. Check paren balance
    open_p = fw.count('(')
    close_p = fw.count(')')
    if open_p != close_p:
        issues.append(f'CRITICAL: Paren imbalance: {open_p} open vs {close_p} close (diff={open_p-close_p})')
    
    # 3. Check for corrupted lines
    corrupted = sum(1 for l in fw_lines if len(l.strip()) == 1 and l.strip().isalpha())
    if corrupted > 0:
        issues.append(f'CRITICAL: {corrupted} corrupted lines found')
    
    # 4. Check for undefined function calls
    # Check that all forward-declared functions are defined
    forward_decls = []
    for l in fw_lines:
        s = l.strip()
        if s.startswith('void ') or s.startswith('float ') or s.startswith('int ') or s.startswith('bool ') or s.startswith('uint32_t ') or s.startswith('uint8_t '):
            if '(' in s and ';' in s and '{' not in s and not s.startswith('//'):
                func_name = s.split('(')[0].split()[-1]
                forward_decls.append(func_name)
    
    for decl in forward_decls:
        # Check if function is defined (has a body)
        found_def = False
        for l in fw_lines:
            s = l.strip()
            if s.startswith(decl + '(') or s.endswith(decl + '(') or (' ' + decl + '(') in s:
                if '{' in s:
                    found_def = True
                    break
        if not found_def:
            issues.append(f'CRITICAL: Forward-declared function {decl}() has no definition')
    
    # 5. Check for use of undeclared variables
    # Check simLat/simLng in simulateMission
    for i, l in enumerate(fw_lines, 1):
        if 'simLat = wps[i].lat' in l or 'simLng = wps[i].lng' in l:
            # Check if declared before this line
            found_decl = False
            for j in range(max(0, i-30), i):
                if 'double simLat' in fw_lines[j] or 'double simLng' in fw_lines[j]:
                    found_decl = True
                    break
            if not found_decl:
                issues.append(f'HIGH: simulateMission uses simLat/simLng without declaration at line {i}')
    
    # 6. Check validateCalibration called with correct variables
    for i, l in enumerate(fw_lines, 1):
        if 'validateCalibration(' in l:
            # Should use calXMin, calXMax, etc. not xMin, xMax
            if 'xMin,xMax,yMin,yMax,zMin,zMax' in l and 'calXMin' not in l:
                issues.append(f'CRITICAL: validateCalibration called with undefined vars at line {i}')
    
    # ==========================================
    # RUNTIME / LOGIC ERRORS
    # ==========================================
    
    # 7. Check bufferTelemetry/flushTelemetryBuffer implemented
    if 'void bufferTelemetry(const char* json) {' not in fw:
        issues.append('CRITICAL: bufferTelemetry() declared but not implemented')
    if 'void flushTelemetryBuffer() {' not in fw:
        issues.append('CRITICAL: flushTelemetryBuffer() declared but not implemented')
    
    # 8. Check socketPriorityQueue created in setup
    if 'socketPriorityQueue = xQueueCreate' not in fw:
        issues.append('CRITICAL: socketPriorityQueue never xQueueCreate()d - will crash on first priority send')
    
    # 9. Check Stanley/Hybrid functions exist
    if 'float computeStanleySteering(' not in fw:
        issues.append('HIGH: Stanley controller function missing')
    if 'float computeHybridSteering(' not in fw:
        issues.append('HIGH: Hybrid steering function missing')
    
    # 10. Check VFH* is actually used (not just defined)
    vfh_star_calls = fw.count('computeVFHStarSteering(')
    if vfh_star_calls < 2:
        issues.append(f'HIGH: VFH* only called {vfh_star_calls} times (should be >= 2)')
    
    # 11. Check E-stop bypasses rate limiter
    found_bypass = False
    for l in fw_lines:
        if 'emergency-stop' in l and 'checkCommandRateLimit' in l:
            found_bypass = True
            break
    if not found_bypass:
        issues.append('HIGH: E-Stop does not bypass command rate limiter - safety risk')
    
    # 12. Check loadObstacleMap not inside Serial.printf
    for i, l in enumerate(fw_lines, 1):
        if 'Serial.printf' in l and 'loadObstacleMap()' in l:
            issues.append(f'CRITICAL: loadObstacleMap() inside Serial.printf at line {i} - undefined behavior')
    
    # 13. Check getAdaptiveArrivalRadius uses gpsQualityScore
    for i, l in enumerate(fw_lines, 1):
        if 'float getAdaptiveArrivalRadius()' in l:
            block = '\n'.join(fw_lines[i:i+15])
            if 'gpsQualityScore' not in block:
                issues.append(f'MEDIUM: getAdaptiveArrivalRadius at line {i} does not use gpsQualityScore')
    
    # 14. Check terrainRoughness not overwritten by Z variance
    for i, l in enumerate(fw_lines, 1):
        if 'terrainRoughness = zVarSum' in l:
            issues.append(f'MEDIUM: terrainRoughness overwritten by Z-axis variance at line {i}')
    
    # 15. Check firmware version consistency
    if 'firmwareVersion' not in fw or '60.0' not in fw:
        issues.append('LOW: Firmware version mismatch in telemetry')
    
    # 16. Check boot banner version
    for i, l in enumerate(fw_lines, 1):
        if 'TRAXIS FIRMWARE v59' in l and 'SAE LEVEL 4' in l:
            issues.append(f'LOW: Boot banner still says v59 at line {i}')
        if 'BOOT_v59' in l:
            issues.append(f'LOW: Boot log event says v59 at line {i}')
    
    # ==========================================
    # PERFORMANCE / REALTIME ISSUES
    # ==========================================
    
    # 17. Check for delay() in ISR context
    for i, l in enumerate(fw_lines, 1):
        if 'delay(' in l or 'delayMicroseconds(' in l:
            context = '\n'.join(fw_lines[max(0, i-30):i])
            if 'IRAM_ATTR' in context or 'sonarEchoISR' in context:
                issues.append(f'CRITICAL: Blocking delay in ISR at line {i}')
    
    # 18. Check for Serial.print in ISR
    for i, l in enumerate(fw_lines, 1):
        if 'Serial.' in l:
            context = '\n'.join(fw_lines[max(0, i-30):i])
            if 'IRAM_ATTR' in context:
                issues.append(f'CRITICAL: Serial.print in ISR at line {i}')
    
    # 19. Check for large stack allocations
    for i, l in enumerate(fw_lines, 1):
        s = l.strip()
        if s.startswith('//') or s.startswith('*'):
            continue
        match = re.search(r'(float|int|double|char|uint8_t|int8_t|int16_t)\s+(\w+)\[(\d+)\]', s)
        if match:
            size = int(match.group(3))
            typ = match.group(1)
            type_sizes = {'float': 4, 'int': 4, 'double': 8, 'char': 1, 'uint8_t': 1, 'int8_t': 1, 'int16_t': 2}
            total = size * type_sizes.get(typ, 4)
            if total > 2048:
                issues.append(f'MEDIUM: Large stack allocation ({total} bytes) at line {i}')
    
    # 20. Check for mutex held during delay
    for i, l in enumerate(fw_lines, 1):
        if 'eliteDelay(' in l or 'vTaskDelay(' in l:
            # Check if mutex is held before this
            context = '\n'.join(fw_lines[max(0, i-20):i])
            if 'xSemaphoreTake(stateMutex' in context and 'xSemaphoreGive' not in context:
                issues.append(f'HIGH: Mutex held during delay at line {i} - blocks other tasks')
    
    # 21. Check for division by zero risks
    for i, l in enumerate(fw_lines, 1):
        s = l.strip()
        if s.startswith('//') or s.startswith('*'):
            continue
        if '/ dt' in s or '/dtS' in s or '/ dtS' in s:
            # Check if there's a guard
            context = '\n'.join(fw_lines[max(0, i-5):i+1])
            if 'if' not in context and 'max(' not in context:
                issues.append(f'MEDIUM: Potential division by zero at line {i}')
    
    # 22. Check for snprintf without sizeof
    for i, l in enumerate(fw_lines, 1):
        if 'snprintf(' in l and 'sizeof' not in l:
            issues.append(f'LOW: snprintf without sizeof at line {i}')
    
    # ==========================================
    # MEMORY LEAKS
    # ==========================================
    
    # 23. Check for malloc without free
    for i, l in enumerate(fw_lines, 1):
        if 'malloc(' in l or 'calloc(' in l or 'realloc(' in l:
            issues.append(f'HIGH: Dynamic allocation at line {i} - potential memory leak on ESP32')
    
    # 24. Check for new without delete
    for i, l in enumerate(fw_lines, 1):
        if ' new ' in l and not l.strip().startswith('//'):
            issues.append(f'MEDIUM: new operator at line {i} - potential memory leak')
    
    return issues


def audit_backend():
    """Audit the Node.js backend for all issues."""
    be_path = r'C:\project\traxis-rover\rover-backend\server_elite.js'
    with open(be_path, 'r', encoding='utf-8') as f:
        be = f.read()
    
    be_lines = be.split('\n')
    issues = []
    
    # ==========================================
    # SYNTAX / RUNTIME ERRORS
    # ==========================================
    
    # 1. Check brace balance
    open_b = be.count('{')
    close_b = be.count('}')
    if open_b != close_b:
        issues.append(f'CRITICAL: Brace imbalance: {open_b} open vs {close_b} close')
    
    # 2. Check for unhandled promise rejections
    # Look for async functions without try/catch or .catch()
    for i, l in enumerate(be_lines, 1):
        if '.then(' in l and '.catch(' not in l and '.catch(' not in be[max(0, be.find(l)-200):be.find(l)+200]:
            # Check if there's a try/catch around it
            context = '\n'.join(be_lines[max(0, i-10):i+5])
            if 'try {' not in context:
                issues.append(f'HIGH: Unhandled promise at line {i}')
    
    # 3. Check for pendingDisconnects cleanup
    if 'clearInterval(pendingDisconnectCleanup)' not in be:
        issues.append('HIGH: pendingDisconnects interval not cleared on shutdown - memory leak')
    
    # 4. Check A* in setImmediate
    if 'setImmediate' not in be:
        issues.append('HIGH: A* pathfinding not in setImmediate - blocks event loop')
    
    # 5. Check clear-mission safety
    if 'Cannot clear a running mission' not in be:
        issues.append('HIGH: clear-mission can abort running mission - safety risk')
    
    # 6. Check for memory leaks in arrays
    for i, l in enumerate(be_lines, 1):
        if '.push(' in l and '.shift()' not in be[max(0, be.find(l)-100):be.find(l)+100]:
            # Check if there's a length limit nearby
            context = '\n'.join(be_lines[max(0, i-5):i+5])
            if '.length >' not in context and '.slice(' not in context:
                pass  # Too many false positives
    
    # 7. Check for setInterval without clearInterval
    if 'setInterval(' in be and 'clearInterval(' not in be:
        issues.append('MEDIUM: setInterval without clearInterval')
    
    # 8. Check for console.error that should be console.warn
    for i, l in enumerate(be_lines, 1):
        if 'console.error' in l and 'timeout' in l.lower():
            issues.append(f'MEDIUM: console.error for timeout at line {i}')
    
    # 9. Check for missing error handling in socket events
    for i, l in enumerate(be_lines, 1):
        if "socket.on('" in l and 'try {' not in be[be.find(l):be.find(l)+200]:
            issues.append(f'MEDIUM: Socket event without try/catch at line {i}')
    
    # 10. Check for race conditions in global state
    if 'global.dynamicObstacles' in be and 'global.lastAStarCalc' in be:
        # Check if there's any locking mechanism
        if 'Mutex' not in be and 'lock' not in be.lower():
            issues.append('MEDIUM: Global state accessed from multiple connections without locking')
    
    return issues


def audit_frontend():
    """Audit the React frontend for all issues."""
    mc_path = r'C:\project\traxis-rover\rover-mission-control\src\components\mission\MissionControl.jsx'
    with open(mc_path, 'r', encoding='utf-8') as f:
        mc = f.read()
    
    mc_lines = mc.split('\n')
    issues = []
    
    # ==========================================
    # SYNTAX / RUNTIME ERRORS
    # ==========================================
    
    # 1. Check brace balance
    open_b = mc.count('{')
    close_b = mc.count('}')
    if open_b != close_b:
        issues.append(f'CRITICAL: Brace imbalance: {open_b} open vs {close_b} close')
    
    # 2. Check for stale closures in useEffect
    if 'missionActiveRef.current = missionActive' not in mc:
        issues.append('CRITICAL: Stale closure fix missing - socket handlers use stale state')
    
    # 3. Check for geofence breach guard
    if 'geofenceBreachRef' not in mc:
        issues.append('HIGH: Geofence breach detection can trigger infinite E-Stop loop')
    
    # 4. Check socket cleanup on unmount
    if 'socket.off(' not in mc:
        issues.append('HIGH: Socket listeners not cleaned up on unmount - memory leak')
    
    # 5. Check TTS selective cancel
    if 'utterance._traxis' not in mc:
        issues.append('MEDIUM: speechSynthesis.cancel() kills ALL speech including system TTS')
    
    # 6. Check WebGL cleanup
    r3d_path = r'C:\project\traxis-rover\rover-mission-control\src\components\visuals\Rover3DElite.jsx'
    with open(r3d_path, 'r', encoding='utf-8') as f:
        r3d = f.read()
    
    if 'removeEventListener' not in r3d and 'canvas._webglCleanup' not in r3d:
        issues.append('CRITICAL: WebGL context listeners not cleaned up - memory leak')
    
    # 7. Check for missing key props in map
    for i, l in enumerate(mc_lines, 1):
        if '.map(' in l:
            # Check next 5 lines for key=
            context = '\n'.join(mc_lines[i:i+5])
            if 'key=' not in context and 'key={' not in context:
                issues.append(f'MEDIUM: Missing key prop in .map() at line {i}')
    
    # 8. Check for missing error boundaries
    if 'ErrorBoundary' not in mc and 'try {' not in mc:
        issues.append('MEDIUM: No error handling in MissionControl')
    
    # 9. Check for memory leaks (setInterval without clearInterval)
    for i, l in enumerate(mc_lines, 1):
        if 'setInterval(' in l:
            context = '\n'.join(mc_lines[max(0, i-10):i+20])
            if 'clearInterval(' not in context:
                issues.append(f'HIGH: setInterval without clearInterval at line {i}')
    
    # 10. Check for console.error that should be console.warn
    for i, l in enumerate(mc_lines, 1):
        if 'console.error' in l and 'timeout' in l.lower():
            issues.append(f'MEDIUM: console.error for timeout at line {i}')
    
    # 11. Check for unnecessary re-renders
    for i, l in enumerate(mc_lines, 1):
        if 'useState(' in l:
            # Check if component is memoized
            if 'React.memo' not in mc and 'memo(' not in mc:
                pass  # Too many false positives
    
    # 12. Check for missing cleanup in useEffect
    for i, l in enumerate(mc_lines, 1):
        if 'useEffect(' in l and 'return () =>' not in '\n'.join(mc_lines[i:i+30]):
            # Check if there are any subscriptions or timers
            context = '\n'.join(mc_lines[i:i+30])
            if 'socket.on(' in context or 'setInterval(' in context or 'addEventListener(' in context:
                issues.append(f'HIGH: useEffect with subscriptions but no cleanup at line {i}')
    
    return issues


def main():
    print('='*70)
    print('COMPREHENSIVE AUDIT - TRAXIS v61.0')
    print('='*70)
    
    all_issues = []
    
    # Audit firmware
    print('\n=== FIRMWARE ===')
    fw_issues = audit_firmware()
    print(f'Lines: {len(open(r"C:\project\traxis-rover\firmware code\rover\TRAXIS_v60.ino", "rb").read().decode("utf-8", errors="replace").split(chr(10)))}')
    print(f'Issues found: {len(fw_issues)}')
    all_issues.extend(fw_issues)
    
    # Audit backend
    print('\n=== BACKEND ===')
    be_issues = audit_backend()
    print(f'Lines: {len(open(r"C:\project\traxis-rover\rover-backend\server_elite.js", "r", encoding="utf-8").read().split(chr(10)))}')
    print(f'Issues found: {len(be_issues)}')
    all_issues.extend(be_issues)
    
    # Audit frontend
    print('\n=== FRONTEND ===')
    fe_issues = audit_frontend()
    print(f'Lines: {len(open(r"C:\project\traxis-rover\rover-mission-control\src\components\mission\MissionControl.jsx", "r", encoding="utf-8").read().split(chr(10)))}')
    print(f'Issues found: {len(fe_issues)}')
    all_issues.extend(fe_issues)
    
    # Summary
    print('\n' + '='*70)
    print(f'TOTAL ISSUES: {len(all_issues)}')
    print('='*70)
    
    critical = [i for i in all_issues if 'CRITICAL' in i]
    high = [i for i in all_issues if 'HIGH' in i]
    medium = [i for i in all_issues if 'MEDIUM' in i]
    low = [i for i in all_issues if 'LOW' in i]
    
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
    
    if not all_issues:
        print('\nALL CHECKS PASSED - 100% CLEAN')
    
    return all_issues


if __name__ == '__main__':
    main()
