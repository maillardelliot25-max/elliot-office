#!/usr/bin/env bash
# Runs inside the Android emulator job (android-agent-test.yml): installs the debug Jarvis app, turns on tablet
# control, runs a task with the stand-in brain on the test machine (10.0.2.2 from the emulator), then checks it.
set -uo pipefail
cd "$(dirname "$0")"
APK="../app/build/outputs/apk/jarvis/debug/app-jarvis-debug.apk"
PKG=com.maillard.jarvis
SVC="$PKG/com.maillard.friday.agent.TabletAgentService"

adb install -r "$APK"
adb logcat -c
adb shell settings put secure enabled_accessibility_services "$SVC"
adb shell settings put secure accessibility_enabled 1
for i in $(seq 1 30); do adb logcat -d -s JarvisAgent | grep -q "tablet control connected" && break; sleep 2; done

adb shell input keyevent KEYCODE_HOME
sleep 2
adb shell am broadcast --include-stopped-packages -n "$PKG/com.maillard.friday.agent.TestHook" -a "$PKG.TEST_TASK" \
  --es base "http://10.0.2.2:8979/v1" --es task "'Open Settings, search for wifi, then go back'" --es answer yes

for i in $(seq 1 150); do adb logcat -d -s JarvisAgent | grep -q "FINISHED:" && break; sleep 2; done
adb exec-out screencap -p > final-screen.png || true
adb logcat -d -s JarvisAgent > agent-log.txt
adb logcat -d -b crash > crash-log.txt || true
echo "---- Jarvis log ----"; cat agent-log.txt
echo "---- crashes ----"; cat crash-log.txt
python3 check_agent_test.py mock-log.jsonl agent-log.txt
