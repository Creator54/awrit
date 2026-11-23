#!/bin/sh
# Boots one headless AOSP emulator and relays its adb port to 0.0.0.0:5555.
set -eu
export ANDROID_SDK_ROOT=/opt/sdk HOME=/home/android ANDROID_AVD_HOME=/home/android/avd
mkdir -p "$ANDROID_AVD_HOME/a.avd"
# A stopped container can leave PID locks behind; nothing else runs in here.
rm -rf "$ANDROID_AVD_HOME"/a.avd/*.lock "$HOME"/.android/avd/running 2>/dev/null || true
cat > "$ANDROID_AVD_HOME/a.ini" <<INI
path=$ANDROID_AVD_HOME/a.avd
INI
cat > "$ANDROID_AVD_HOME/a.avd/config.ini" <<INI
AvdId=a
PlayStore.enabled=false
abi.type=x86_64
hw.cpu.arch=x86_64
hw.cpu.ncore=${CORES:-2}
hw.ramSize=${RAM_MB:-2048}
hw.lcd.width=${SCREEN_WIDTH:-1080}
hw.lcd.height=${SCREEN_HEIGHT:-1920}
hw.lcd.density=${SCREEN_DPI:-420}
hw.keyboard=yes
hw.gpu.enabled=yes
hw.gpu.mode=swiftshader_indirect
disk.dataPartition.size=6442450944
image.sysdir.1=system-images/android-33/default/x86_64/
tag.id=default
INI
# First boot only (state lives in /data): disable stock apps Awrit never needs (~220 MB less guest RAM) and turn off
# window animations (app launch 165 ms -> 38 ms, and screenshots settle sooner). DEBLOAT=0 skips both.
debloat() {
  adb=/opt/sdk/platform-tools/adb; dev=emulator-5560
  [ -e "$ANDROID_AVD_HOME/a.avd/.debloated" ] || [ "${DEBLOAT:-1}" = 0 ] && return 0
  "$adb" -s $dev wait-for-device
  until [ "$("$adb" -s $dev shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do sleep 2; done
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
    org.chromium.webview_shell com.android.remoteprovisioner com.android.dynsystem; do
    "$adb" -s $dev shell pm disable-user --user 0 "$p" >/dev/null 2>&1 || true
  done
  for k in window_animation_scale transition_animation_scale animator_duration_scale; do
    "$adb" -s $dev shell settings put global $k 0 || true
  done
  touch "$ANDROID_AVD_HOME/a.avd/.debloated"
}
debloat &
socat TCP-LISTEN:5555,fork,reuseaddr TCP:127.0.0.1:5561 &
# The emulator raises hw.ramSize and -memory to 4096 MB; -m after -qemu is the only way to keep 2 GB.
# swangle (ANGLE on Vulkan software) uses ~0.6 GB less host RAM than swiftshader_indirect and boots ~2 s sooner, at ~10% fewer
# frames while the screen animates. GPU=swiftshader_indirect restores the old renderer.
exec /opt/sdk/emulator/emulator -avd a -ports 5560,5561 -no-window -no-audio -no-boot-anim -gpu "${GPU:-swangle_indirect}" -accel on -no-metrics \
  -qemu -m "${RAM_MB:-2048}"
