#!/bin/bash
# korochat in a Plasma of its own on an invisible screen: the tray, real notifications, the widget, and a dock if given. Without sound.
#   web/tests/session.sh <korochat-web, built with -DTESTING_DOOR=ON> <korochat-agent> <folder for pictures> [folder of a dock or taskbar widget]
set -u
here=$(cd "$(dirname "$(readlink -f "$0")")/../.." && pwd)
if [ -z "${INSIDE:-}" ]; then
  mkdir -p "$3"; out=$(readlink -f "$3"); t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
  mkdir -p "$t"/{bin,run,home,state,conf,cache,data/applications,data/dbus-1/services,data/plasma/plasmoids,data/icons/hicolor/scalable/apps}; chmod 700 "$t/run"
  cp "$1" "$t/bin/korochat"; cp "$2" "$t/bin/korochat-agent"; cp -r "$(dirname "$1")/tones" "$t/bin/"; cp "$here/packaging/korochat.desktop" "$t/data/applications/"; cp "$here/packaging/korochat.svg" "$t/data/icons/hicolor/scalable/apps/"
  cp -r "$here/widget" "$t/data/plasma/plasmoids/io.github.jose00735.korochat.widget"; dock=org.kde.plasma.icontasks
  if [ -n "${4:-}" ]; then dock=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["KPlugin"]["Id"])' "$4/metadata.json"); cp -r "$4" "$t/data/plasma/plasmoids/$dock"; fi
  printf '[KDE]\nwidgetStyle=Breeze\n' > "$t/conf/kdeglobals"; printf '[General]\nLastSeenVersion=99.0.0\n' > "$t/conf/plasma-welcomerc"; printf '[Module-kded_plasma_welcome]\nautoload=false\n' > "$t/conf/kded6rc"
  for s in org.freedesktop.portal.Desktop org.freedesktop.impl.portal.desktop.kde org.freedesktop.impl.portal.desktop.gtk org.freedesktop.impl.portal.desktop.kwallet org.korokmote.Daemon org.koroamdboost.Daemon org.koroalex.Daemon; do printf '[D-BUS Service]\nName=%s\nExec=/bin/false\n' $s > "$t/data/dbus-1/services/$s.service"; done
  ulimit -c 0
  timeout -k 3 75 bwrap --dev-bind / / --unshare-pid --unshare-net --proc /proc --die-with-parent env -i PATH="$t/bin:/usr/bin" T="$t" OUT="$out" DOCK="$dock" INSIDE=1 HOME="$t/home" XDG_DATA_HOME="$t/data" XDG_RUNTIME_DIR="$t/run" XDG_STATE_HOME="$t/state" XDG_CONFIG_HOME="$t/conf" XDG_CACHE_HOME="$t/cache" LANG=es_CO.UTF-8 \
    KDE_DEBUG=1 QT_NO_XDG_DESKTOP_PORTAL=1 KWIN_WAYLAND_NO_PERMISSION_CHECKS=1 KWIN_SCREENSHOT_NO_PERMISSION_CHECKS=1 DBUS_SYSTEM_BUS_ADDRESS="unix:path=$t/none" PULSE_SERVER="unix:$t/none" PIPEWIRE_REMOTE=none CANBERRA_DRIVER=null XDG_CURRENT_DESKTOP=KDE XDG_MENU_PREFIX=plasma- KDE_FULL_SESSION=true KDE_SESSION_VERSION=6 dbus-run-session -- bash "$0"
  exit
fi
cd "$T"; kwin_wayland --virtual --width 1440 --height 900 --no-lockscreen --socket wayland-koro 2>kwin.log & k=$!
for _ in $(seq 80); do [ -S "$T/run/wayland-koro" ] && break; sleep .1; done
export WAYLAND_DISPLAY=wayland-koro QT_QPA_PLATFORM=wayland; dbus-update-activation-environment WAYLAND_DISPLAY QT_QPA_PLATFORM PATH 2>/dev/null
shot() { timeout 8 spectacle -b -n -f -o "$OUT/$1.png" >/dev/null 2>&1; }
plasmashell --no-respawn > plasma.log 2>&1 & p=$!
for _ in $(seq 100); do busctl --user status org.kde.plasmashell >/dev/null 2>&1 && break; sleep .2; done; sleep 3
busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s "const u = panels()[0]; if ('$DOCK' !== 'org.kde.plasma.icontasks') { u.widgets().forEach(w => { if (w.type === 'org.kde.plasma.icontasks') w.remove(); }); const b = new Panel; b.location = 'bottom'; b.height = 78; b.addWidget('$DOCK'); } const d = desktops()[0]; d.addWidget('io.github.jose00735.korochat.widget', 40, 80, 340, 300);" >/dev/null
for _ in $(seq 120); do busctl --user get-property org.kde.StatusNotifierWatcher /StatusNotifierWatcher org.kde.StatusNotifierWatcher IsStatusNotifierHostRegistered 2>/dev/null | grep -q true && break; sleep .25; done; busctl --user call org.kde.plasmashell /PlasmaShell org.kde.PlasmaShell evaluateScript s "panels().forEach(p => { if (p.widgets('org.kde.plasma.systemtray').length) p.location = 'top'; });" >/dev/null; echo "tray after $SECONDS s"; sleep 1
cp "$here/overlay/tests/page.html" page.html; python3 -m http.server -b 127.0.0.1 48231 >/dev/null 2>&1 & h=$!
mkfifo in; KOROCHAT_LOCAL_PORT=48232 KOROCHAT_PHONE_PORT=48233 KOROCHAT_PAGE=http://127.0.0.1:48231/page.html korochat < in > out.log 2>korochat.log & c=$!
exec 3>in; js() { python3 -c 'import json,sys; print(json.dumps({"w":sys.argv[1],"js":"(() => {" + sys.argv[2] + "})()"}))' "$1" "$2" >&3; }
sleep 7; js layer "const \$ = i => sh.getElementById(i), P = q => \$('pb').querySelector(q); \$('tab').click(); P('[data-level=base]').click()"; js page "chat('Familia')"; sleep .6
js layer "const \$ = i => sh.getElementById(i), P = q => \$('pb').querySelector(q); \$('px').click(); \$('tab').click(); P('[data-do=star]').click()"; sleep .6; js layer "sh.getElementById('px').click()"; js page "chat('Trabajo'); document.title = '(5) WhatsApp'"; sleep .5
echo '{"close":1}' >&3; sleep 1; js page "const c = document.createElement('canvas'); c.width = c.height = 60; const g = c.getContext('2d'); g.fillStyle = '#a63'; g.fillRect(0, 0, 60, 60); new Notification('Trabajo', {body:'La reunión es a las 3'}); new Notification('Familia', {body:'Almuerzo el domingo', icon:c.toDataURL()})"
sleep 1; shot 1-in-tray; sleep .3; shot 1-in-tray-b
busctl --user call io.github.jose00735.korochat / io.github.jose00735.korochat show_again s "" > /dev/null; sleep 1.5; for i in $(seq 20); do shot $((i + 10))-window; done; echo "pictures until $SECONDS s"
busctl --user get-property io.github.jose00735.korochat / io.github.jose00735.korochat State; tail -4 out.log
busctl --user call io.github.jose00735.korochat / io.github.jose00735.korochat cover_now; sleep 1.5; shot 6-cover
exec 3>&-; sleep 1; kill -0 $c 2>/dev/null && echo "still open"
grep -iE "korochat|cupertinosurf|Dock.qml|Shiny" plasma.log | sort | uniq -c | head -12; grep -v "shared_x\|libva" korochat.log | head -5; kill $p $h; sleep .5; kill $k
