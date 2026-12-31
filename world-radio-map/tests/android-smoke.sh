#!/usr/bin/env bash
# Installs the app on an emulator, waits for the live directory, plays real stations and leaves the app: is the radio still on?
set -u
PKG=com.kathuman.worldradiomap
adb install -r "$1" || exit 1
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS
adb logcat -c; adb shell am start -W -n $PKG/.MainActivity
sleep 45                                                       # the WebView's first start and the station list
size=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${size%x*}; H=${size#*x}; echo "screen ${W}x${H}"
adb exec-out screencap -p > smoke-start.png
log() { adb logcat -d -s WorldRadioMap:I AndroidRuntime:E chromium:E; }
live=no
for try in 1 2 3 4 5 6 7 8; do                                 # the random button skips to another station each time
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml . >/dev/null 2>&1
  b=$(grep -oE 'text="Play a random station"[^>]*bounds="[^"]*"|content-desc="Play a random station"[^>]*bounds="[^"]*"' u.xml | grep -oE '\[[0-9]+,[0-9]+\]' | tr -d '[]' | tr '\n' ' ')
  if [ -z "$b" ]; then echo "button not found yet"; sleep 10; continue; fi
  set -- $b; x=$(( (${1%,*} + ${2%,*}) / 2 )); y=$(( (${1#*,} + ${2#*,}) / 2 ))
  adb shell input tap $x $y; sleep 14
  if log | grep "state: " | tail -1 | grep -q "state: live"; then live=yes; break; fi
done
adb exec-out screencap -p > smoke-playing.png
echo "live: $live"
adb shell input keyevent KEYCODE_HOME; sleep 20
svc=$(adb shell dumpsys activity services $PKG | grep -c "isForeground=true")
last=$(log | grep "state: " | tail -1); echo "service in foreground: $svc, last $last"
adb shell dumpsys audio | grep -iE "state:started" | head -3
log | tail -40
log | grep -q "FATAL EXCEPTION" && { echo "crashed"; exit 1; }
[ $live = yes ] && [ "$svc" -ge 1 ] && echo "$last" | grep -q "state: live"
