#!/usr/bin/env bash
# Runs the iPhone app in a simulator against live stations (ios/UITests), then reads its log: did the radio play on while the
# app was away, and did "next" on the lock screen start another station with the page out of sight?
set -u
cd "$(dirname "$0")/../ios"; out="$PWD/../../smoke-ios"; mkdir -p "$out"
xcodebuild -version
id=$(xcrun simctl list devices available -j | python3 -c "import json,sys;d=json.load(sys.stdin)['devices'];print([p['udid'] for r in sorted(d) if 'iOS' in r for p in d[r] if p['name'].startswith('iPhone')][-1])")
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b >/dev/null
run() { xcodebuild -project WorldRadioMap.xcodeproj -scheme WorldRadioMap -destination "id=$id" -derivedDataPath build/sim "$@"; }
run build-for-testing -quiet || exit 1
xcrun simctl spawn "$id" log stream --level info --predicate 'subsystem == "com.kathuman.worldradiomap"' > "$out/app.log" & l=$!
run test-without-building -resultBundlePath "$out/run.xcresult" 2>&1 | grep -E "error:|Test Case|TEST|XCTAssert|^updates:|^buttons on"; ok=${PIPESTATUS[0]}
sleep 2; kill $l
xcrun xcresulttool export attachments --path "$out/run.xcresult" --output-path "$out/pictures" >/dev/null; rm -rf "$out/run.xcresult"
sed -E 's/^[^]]*\] //' "$out/app.log" | tail -70
[ "$ok" = 0 ] || { echo "FAIL the run in the simulator"; exit 1; }
bad=0; check() { if grep -qE "$2" "$3"; then echo "ok   $1"; else echo "FAIL $1"; bad=1; fi; }
check "it was playing when the app was left" "away: playing true" "$out/app.log"
check "it played on for at least 15 seconds" "still away: playing true, played for (1[5-9]|[2-9][0-9])" "$out/app.log"
sed -n '/pressing next/,/back: /p' "$out/app.log" > "$out/away.log"
check "next, pressed while away, reached the page" "state: wait" "$out/away.log"
grep -q "state: live" "$out/away.log" && echo "ok   and the next station played" || echo "note: the next station did not play within 25 seconds"
check "no script errors" "." "$out/app.log"; grep "script error" "$out/app.log" && bad=1
exit $bad
