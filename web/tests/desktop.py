#!/usr/bin/env python3
"""A pretend desktop for plasma.py: takes the notices and holds the tray. Writes what arrives to the file given."""
import json, sys
from gi.repository import Gio, GLib
out = open(sys.argv[1], "a", buffering=1); ids = 0; quiet = False
say = lambda **o: out.write(json.dumps(o) + "\n")
XML = """<node><interface name="org.freedesktop.Notifications"><method name="Notify"><arg type="s" direction="in"/><arg type="u" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="as" direction="in"/><arg type="a{sv}" direction="in"/><arg type="i" direction="in"/><arg type="u" direction="out"/></method>
<method name="CloseNotification"><arg type="u" direction="in"/></method><property name="Inhibited" type="b" access="read"/></interface>
<interface name="org.kde.StatusNotifierWatcher"><method name="RegisterStatusNotifierItem"><arg type="s" direction="in"/></method><method name="RegisterStatusNotifierHost"><arg type="s" direction="in"/></method><property name="IsStatusNotifierHostRegistered" type="b" access="read"/><property name="ProtocolVersion" type="i" access="read"/><property name="RegisteredStatusNotifierItems" type="as" access="read"/><signal name="StatusNotifierItemRegistered"><arg type="s"/></signal></interface></node>"""
def call(c, who, path, iface, name, args, inv):
    global ids
    if name == "Notify":
        a = args.unpack() if "image-data" not in args.get_child_value(6).print_(False) else None
        hints = args.get_child_value(6); pic = hints.lookup_value("image-data", None); ids = args.get_child_value(1).unpack() or ids + 1
        say(notice=args.get_child_value(3).unpack(), text=args.get_child_value(4).unpack(), id=ids, face=pic.get_type_string() if pic else None); return inv.return_value(GLib.Variant("(u)", (ids,)))
    say(**{name: args.unpack()[0]}); inv.return_value(None)
def get(c, who, path, iface, name): return {"Inhibited": GLib.Variant("b", __import__("os").path.exists(sys.argv[1] + ".quiet")), "IsStatusNotifierHostRegistered": GLib.Variant("b", True), "ProtocolVersion": GLib.Variant("i", 0), "RegisteredStatusNotifierItems": GLib.Variant("as", [])}[name]
bus = Gio.bus_get_sync(Gio.BusType.SESSION); node = Gio.DBusNodeInfo.new_for_xml(XML)
for path, i in (("/org/freedesktop/Notifications", 0), ("/StatusNotifierWatcher", 1)): bus.register_object(path, node.interfaces[i], call, get, None)
bus.signal_subscribe(None, "com.canonical.Unity.LauncherEntry", "Update", None, None, 0, lambda c, s, p, i, n, a: say(launcher=a.unpack()))
bus.signal_subscribe(None, "org.freedesktop.DBus.Properties", "PropertiesChanged", "/", None, 0, lambda c, s, p, i, n, a: say(State=a.unpack()[1].get("State", "{}")))
for n in ("org.freedesktop.Notifications", "org.kde.StatusNotifierWatcher"): Gio.bus_own_name_on_connection(bus, n, 0, None, None)
say(ready=1); GLib.MainLoop().run()
