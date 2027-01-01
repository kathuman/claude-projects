#!/usr/bin/env bash
# Installs the app on an emulator, waits for the live directory and plays real stations. Is there a sound wave, does the update
# check get an answer from GitHub, does a text message open in the messages app, and is the radio still on after leaving?
set -u
PKG=com.kathuman.worldradiomap
adb install -r "$1" || exit 1
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS
adb shell settings put global hide_error_dialogs 1               # a slow emulator's "Pixel Launcher isn't responding" would cover the app
adb logcat -c; adb shell am start -W -n $PKG/.MainActivity
sleep 45                                                       # the WebView's first start and the station list
size=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${size%x*}; H=${size#*x}; echo "screen ${W}x${H}"
adb exec-out screencap -p > smoke-start.png
log() { adb logcat -d -s WorldRadioMap:I AndroidRuntime:E chromium:E; }
tap() {                                                        # presses whatever carries this label
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml . >/dev/null 2>&1
  if grep -q "isn't responding" u.xml && [ "$1" != Wait ]; then echo "a frozen system app is in the way"; tap Wait; sleep 3; adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml . >/dev/null 2>&1; fi
  local b; b=$(tr '>' '\n' < u.xml | grep -iE "(text|content-desc)=\"$1\"" | grep -oE 'bounds="[^"]*"' | head -1 | grep -oE '[0-9]+' | tr '\n' ' ')
  [ -z "$b" ] && { echo "no \"$1\" on the screen"; return 1; }
  set -- $b; adb shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 ))
}
# Android ends an app when a system part it uses is updated, as a fresh emulator does in its first minutes. That is not the app's
# doing, so start it again, but only for that reason; any other end is a failure and is printed.
why() { adb logcat -d -b all | grep -E "Killing [0-9]+:$PKG|Force stopping $PKG|Process $PKG .*died|page process gone|Force removing.*$PKG" | tail -5; }
if ! adb shell dumpsys activity activities | grep -E "topResumedActivity" | grep -q $PKG; then
  echo "the app is not in front:"; why
  adb shell dumpsys activity activities | grep -m1 topResumedActivity
  why | grep -qE "installPackage|stop com\.google|pkg removed|package.*(update|replaced)|depends on provider" || { echo "closed for no known outside reason"; adb logcat -d -b all | grep -E "ActivityTaskManager|ActivityManager|WindowManager" | grep -iE "$PKG|nexuslauncher|HOME" | tail -30; exit 1; }
  adb shell am start -W -n $PKG/.MainActivity; sleep 30
fi
live=no; wave=no
for i in 1 2 3; do tap "More player controls" && break; sleep 8; done   # the phone layout keeps the other buttons folded away
sleep 2
for try in 1 2 3 4 5 6 7 8 9 10; do                                 # the random button skips to another station each time
tap "Play a random station" || { sleep 10; continue; }
  sleep 14
  if log | grep "state: " | tail -1 | grep -q "state: live"; then live=yes; log | grep -q "wave: signal direct" && { wave=yes; break; }; fi
done
adb exec-out screencap -p > smoke-playing.png
echo "live: $live, wave: $wave"
# 10.0.2.2 is the computer the emulator runs on: an address inside the "home network". The app must not call it.
python3 -m http.server 8099 --bind 0.0.0.0 > lan.log 2>&1 & lan=$!; sleep 1
adb shell "toybox nc -w 3 10.0.2.2 8099 < /dev/null" && echo "the computer can be reached from the emulator"; curl -s -o /dev/null http://127.0.0.1:8099/control
adb shell am start -n $PKG/.MainActivity --es play "http://10.0.2.2:8099/reboot" >/dev/null; sleep 6
home=no; grep -q control lan.log && ! grep -q reboot lan.log && log | grep -q "refused: an address inside" && home=yes; echo "home network refused: $home"; kill $lan
tap "Show the globe in 3D"; sleep 6; adb exec-out screencap -p > smoke-globe.png
adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml . >/dev/null 2>&1; ball=no; grep -q "Show the flat map" u.xml && ball=yes; echo "globe: $ball"
for press in Updates "Check again" "Check again"; do            # GitHub may miss one request
  tap "$press"; sleep 10; adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml . >/dev/null 2>&1
  upd=$(grep -oE 'You have the newest version[^"]*|Version [0-9.]+ is out[^"]*|GitHub (is not|did not)[^"]*' u.xml | head -1); echo "updates: $upd"
  echo "$upd" | grep -q "did not" || break
done
adb exec-out screencap -p > smoke-updates.png; tap Close; sleep 2
tap "Choose a speaker"; sleep 2; tap "Choose a Google speaker"; sleep 5
adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml . >/dev/null 2>&1
castbox=$(grep -oiE 'text="(Cast to|Choose a device|Looking for devices|Searching)[^"]*"' u.xml | head -1); echo "speaker list: $castbox"
adb exec-out screencap -p > smoke-cast.png; adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Switch output"; sleep 5; adb exec-out screencap -p > smoke-output.png
adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml . >/dev/null 2>&1; echo "output picker shows: $(grep -oE 'package="[^"]*"' u.xml | sort | uniq -c | sort -rn | head -1) $(grep -oE 'text="[^"]+"' u.xml | head -6 | tr '\n' ' ')"
tap Done; sleep 3; tap Close; sleep 2
sms=no
for try in 1 2 3; do                                           # a press can get lost while a panel is still closing
  tap "Text message" >/dev/null || { tap Share; sleep 3; tap "Text message"; }
  sleep 8; top=$(adb shell dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity"); echo "after Text message: $top"
  echo "$top" | grep -q "$PKG" || { sms=yes; break; }
done
adb exec-out screencap -p > smoke-sms.png
adb shell input keyevent KEYCODE_HOME; sleep 20
svc=$(adb shell dumpsys activity services $PKG | grep -c "isForeground=true")
last=$(log | grep "state: " | tail -1); echo "service in foreground: $svc, last $last"
adb shell dumpsys audio | grep -iE "state:started" | head -3
log | tail -40
why; log | grep -q "Process: $PKG" && { echo "crashed"; exit 1; }
pass=no; [ $live = yes ] && [ $wave = yes ] && [ $ball = yes ] && [ $home = yes ] && [ -n "$castbox" ] && log | grep -q "output picker: " && [ $sms = yes ] && echo "$upd" | grep -qE "newest|is out|is not taking" && [ "$svc" -ge 1 ] && echo "$last" | grep -q "state: live" && pass=yes
# the same app on a Danish phone: the page, and the notification's buttons
adb shell cmd locale set-app-locales $PKG --locales da; adb shell am force-stop $PKG; adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 30
for i in 1 2 3; do tap Afspil && break; sleep 8; done; sleep 4
adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml . >/dev/null 2>&1; adb exec-out screencap -p > smoke-danish.png
page=no; grep -q "Favoritter" u.xml && page=yes; note=no; adb shell dumpsys notification --noredact | grep -q "Forrige" && note=yes; echo "danish: page $page, notification $note"
[ $pass = yes ] && [ $page = yes ] && [ $note = yes ]
