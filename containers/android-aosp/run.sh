#!/bin/sh
# Boots one headless AOSP emulator and relays its adb port to 0.0.0.0:5555.
set -eu
# First thing, so an early `podman stop` is not lost: PID 1 ignores a signal that has no handler.
stopping=0 retried=0 emu=
trap 'stopping=1; [ -n "$emu" ] && kill -TERM $emu 2>/dev/null' TERM INT
export ANDROID_SDK_ROOT=/opt/sdk HOME=/home/android ANDROID_AVD_HOME=/home/android/avd
mkdir -p "$ANDROID_AVD_HOME/a.avd"
# A stopped container can leave PID locks behind; nothing else runs in here.
rm -rf "$ANDROID_AVD_HOME"/a.avd/*.lock "$HOME"/.android/avd/running 2>/dev/null || true
cat > "$ANDROID_AVD_HOME/a.ini" <<INI
path=$ANDROID_AVD_HOME/a.avd
INI
if [ -z "${CORES:-}" ]; then
  cpus=$(nproc 2>/dev/null || echo 2)
  if [ "$cpus" -ge 4 ]; then CORES=4; else CORES=2; fi
fi
cat > "$ANDROID_AVD_HOME/a.avd/config.ini" <<INI
AvdId=a
PlayStore.enabled=false
abi.type=x86_64
hw.cpu.arch=x86_64
hw.cpu.ncore=$CORES
hw.ramSize=${RAM_MB:-1536}
hw.lcd.width=${SCREEN_WIDTH:-720}
hw.lcd.height=${SCREEN_HEIGHT:-1280}
hw.lcd.density=${SCREEN_DPI:-320}
hw.keyboard=yes
hw.gpu.enabled=yes
hw.gpu.mode=${GPU:-swangle_indirect}
hw.audioInput=no
hw.audioOutput=no
hw.camera.back=none
hw.camera.front=none
hw.gps=no
hw.gsmModem=no
hw.sdCard=no
hw.sensors.proximity=no
hw.sensors.light=no
hw.sensors.pressure=no
hw.sensors.humidity=no
hw.sensors.magnetic_field=no
hw.sensors.magnetic_field_uncalibrated=no
hw.sensors.orientation=no
hw.sensors.temperature=no
hw.gyroscope=no
hw.sensors.gyroscope_uncalibrated=no
hw.accelerometer_uncalibrated=no
hw.dPad=no
hw.trackBall=no
hw.mainKeys=no
disk.cachePartition=no
disk.dataPartition.size=6442450944
image.sysdir.1=system-images/android-33/default/x86_64/
tag.id=default
INI
# First boot only (state lives in /data): disable stock apps Awrit never needs and apply guest RAM,
# background-process, and animation tuning. DEBLOAT=0 skips all of it.
debloat() {
  adb=/opt/sdk/platform-tools/adb; dev=emulator-5560
  [ -e "$ANDROID_AVD_HOME/a.avd/.debloated" ] || [ "${DEBLOAT:-1}" = 0 ] && return 0
  "$adb" -s $dev wait-for-device
  until [ "$("$adb" -s $dev shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do sleep 2; done
  case "${MAX_CACHED_PROCESSES:-4}" in ''|*[!0-9]*) max_cached=4 ;; *) max_cached="${MAX_CACHED_PROCESSES:-4}" ;; esac
  if "$adb" -s $dev shell "MAX_CACHED=$max_cached sh -s" >/dev/null 2>&1 <<'SH'
for p in com.android.calendar com.android.providers.calendar com.android.contacts com.android.dialer \
  com.android.messaging com.android.mms.service com.android.camera2 com.android.cameraextensions \
  com.android.gallery3d com.android.deskclock com.android.music com.android.musicfx com.android.egg \
  com.android.printspooler com.android.bips com.android.printservice.recommendation \
  com.android.quicksearchbox com.android.wallpaper.livepicker com.android.wallpapercropper \
  com.android.wallpaperpicker com.android.wallpaperbackup com.android.stk \
  com.android.cellbroadcastreceiver com.android.cellbroadcastreceiver.module com.android.cellbroadcastservice \
  com.android.carrierdefaultapp com.android.imsserviceentitlement com.android.traceur \
  com.android.ondevicepersonalization.services com.android.adservices.api com.android.nfc com.android.se \
  com.android.bluetoothmidiservice com.android.bluetooth com.android.dreams.basic com.android.dreams.phototable \
  com.android.htmlviewer com.android.soundpicker com.android.apps.tag com.android.companiondevicemanager \
  com.android.localtransport com.android.backupconfirm com.android.sharedstoragebackup \
  com.android.calllogbackup com.android.providers.partnerbookmarks com.android.bookmarkprovider \
  com.android.hotspot2.osulogin com.android.simappdialog com.android.ons com.android.mtp \
  com.android.storagemanager com.android.emergency com.android.managedprovisioning com.android.provision \
  com.android.onetimeinitializer com.android.emulator.multidisplay com.android.statementservice \
  com.android.remoteprovisioner com.android.dynsystem \
  com.android.providers.contacts com.android.providers.blockednumber com.android.providers.userdictionary \
  com.android.settings.intelligence com.android.carrierconfig com.android.emulator.radio.config \
  com.android.sdksandbox com.android.nearby.halfsheet com.android.captiveportallogin \
  com.android.wifi.dialog com.android.pacprocessor com.android.vpndialogs \
  com.android.cts.ctsshim com.android.cts.priv.ctsshim com.android.providers.downloads.ui; do
  pm disable-user --user 0 "$p" >/dev/null 2>&1 || true
done
for k in window_animation_scale transition_animation_scale animator_duration_scale; do
  settings put global "$k" 0 || true
done
setprop persist.traced.enable 0 || true
device_config put activity_manager max_cached_processes "$MAX_CACHED" || true
device_config put activity_manager use_compaction true || true
device_config put activity_manager max_empty_time_millis 60000 || true
device_config put activity_manager kill_bg_restricted_cached_idle true || true
device_config put activity_manager kill_bg_restricted_cached_idle_settle_time 10000 || true
device_config put activity_manager_native_boot use_freezer true || true
device_config put activity_manager_native_boot freeze_debounce_timeout 10000 || true
device_config put profcollect_native_boot enabled false || true
bmgr enable false || true
bmgr autorestore false || true
settings put global cached_apps_freezer enabled || true
settings put global bluetooth_on 0 || true
settings put global captive_portal_mode 0 || true
settings put global network_recommendations_enabled 0 || true
settings put global wifi_scan_always_enabled 0 || true
settings put global wifi_wakeup_enabled 0 || true
settings put global wifi_networks_available_notification_on 0 || true
settings put global ble_scan_always_enabled 0 || true
settings put global verifier_verify_adb_installs 0 || true
settings put global show_first_crash_dialog 0 || true
settings put global send_action_app_error 0 || true
settings put global binder_calls_stats enabled=false || true
settings put global looper_stats enabled=false || true
settings put secure anr_show_background 0 || true
settings put secure location_mode 0 || true
settings put secure spell_checker_enabled 0 || true
settings put secure autofill_service null || true
settings put secure content_capture_enabled 0 || true
settings put secure screensaver_enabled 0 || true
settings put secure screensaver_activate_on_sleep 0 || true
settings put secure screensaver_activate_on_dock 0 || true
settings put secure doze_enabled 0 || true
locksettings set-disabled true || true
wm dismiss-keyguard || true
svc power stayon true || true
settings put system screen_off_timeout 2147483647 || true
logcat -G 256K || true
pm trim-caches 999999999999 || true
setprop perf.drop_caches 3 || true
SH
  then
    touch "$ANDROID_AVD_HOME/a.avd/.debloated"
  fi
}
# Start the adb server once here: the debloat and snapshot-watcher jobs would otherwise race to start it and one fails.
/opt/sdk/platform-tools/adb start-server >/dev/null 2>&1 || true
debloat &
socat TCP-LISTEN:5555,fork,reuseaddr TCP:127.0.0.1:5561 &
# A damaged snapshot (disk full, killed mid-save) crashes the emulator while it loads. Mark the load attempt and clear the
# mark once Android has booted; if the emulator dies (or the container was killed) before that, drop the snapshot and
# cold-boot instead of crashing again on every start.
AVD="$ANDROID_AVD_HOME/a.avd"
if [ -e "$AVD/.loading" ]; then
  echo "run.sh: previous start died while loading the snapshot; discarding it" >&2
  rm -rf "$AVD/snapshots" "$AVD/.loading"
fi
while :; do
  emu=
  [ $stopping = 1 ] && exit 143
  [ -d "$AVD/snapshots" ] && touch "$AVD/.loading"
  (
    /opt/sdk/platform-tools/adb -s emulator-5560 wait-for-device
    until [ "$(/opt/sdk/platform-tools/adb -s emulator-5560 shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do sleep 1; done
    rm -f "$AVD/.loading"
  ) &
  watcher=$!
  # -lowram removes the emulator's 2048 MB RAM floor so hw.ramSize and QuickBoot ram.img honor 1536 MB (and drops
  # vm.heapSize floor 512 -> 384 MB); -qemu -m keeps guest RAM capped. -feature drops unused virtual devices.
  # swangle (ANGLE on Vulkan software) uses ~0.6 GB less host RAM than swiftshader_indirect and boots ~2 s sooner, at ~10% fewer
  # frames while the screen animates. GPU=swiftshader_indirect restores the old renderer.
  /opt/sdk/emulator/emulator -avd a -ports 5560,5561 -no-window -no-audio -no-boot-anim -lowram \
    -feature -VirtioSndCard,-VirtualScene,-MultiDisplay,-Uwb,-NetsimWebUi,-NetsimCliUi,-ScreenRecording \
    -gpu "${GPU:-swangle_indirect}" -accel on -no-metrics ${COLD:+-no-snapshot} \
    -qemu -m "${RAM_MB:-1536}" &
  emu=$!
  [ $stopping = 1 ] && kill -TERM $emu 2>/dev/null
  rc=0
  wait $emu || rc=$?
  while kill -0 $emu 2>/dev/null; do wait $emu || rc=$?; done
  kill $watcher 2>/dev/null || true
  # Retry once only: a failure that is not the snapshot (no KVM, bad GPU) must not loop forever.
  if [ $stopping = 0 ] && [ $retried = 0 ] && [ $rc -ne 0 ] && [ -e "$AVD/.loading" ]; then
    retried=1
    echo "run.sh: emulator exited ($rc) while loading the snapshot; discarding it and cold-booting" >&2
    rm -rf "$AVD/snapshots" "$AVD/.loading"
    continue
  fi
  exit $rc
done
