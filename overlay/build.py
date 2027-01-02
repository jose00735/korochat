#!/usr/bin/env python3
"""Puts the overlay together in overlay/dist: an extension (folder and .zip) and a userscript.
   overlay/build.py [--test ADDRESS PORT]    --test: for the invented page, with an agent of its own"""
import json, os, shutil, subprocess, sys, zipfile, re
os.chdir(os.path.dirname(os.path.abspath(__file__)))
test = sys.argv[2:4] if sys.argv[1:2] == ["--test"] else None
version = re.search(r'^version = "(.+)"', open("../Cargo.toml").read(), re.M)[1]
read = lambda f: open("src/" + f).read()
site = test[0] + "/*" if test else "https://web.whatsapp.com/*"
skins = [json.loads(read("skins/" + f)) for f in sorted(os.listdir("src/skins"))]
css = f"globalThis.korochatCSS = {json.dumps({'panel': read('panel.css') + read('ide.css')})};\nglobalThis.korochatSkins = {json.dumps(skins, ensure_ascii=False)};\n"
port = lambda s: s.replace("47322", test[1]) if test else s
out = "dist/test" if test else "dist/extension"
shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
manifest = {
    "manifest_version": 3, "name": "korochat para WhatsApp Web", "version": version, "description": "Bloqueo con la huella del teléfono, privacidad y aspectos para WhatsApp Web",
    "permissions": ["storage"], "host_permissions": ["http://127.0.0.1/*", site], "icons": {"48": "icon48.png", "128": "icon128.png"},
    "background": {"service_worker": "background.js", "scripts": ["background.js"]},
    "content_scripts": [
        {"matches": [site], "js": ["page.js"], "run_at": "document_start", "world": "MAIN"},
        {"matches": [site], "js": ["css.js", "io-extension.js", "guide.js", "ide.js", "help.js", "cipher.js", "overlay.js"], "css": ["hide.css", "paint.css"], "run_at": "document_start"}],
    "content_security_policy": {"extension_pages": "default-src 'self'; connect-src http://127.0.0.1:*"},
    "browser_specific_settings": {"gecko": {"id": "korochat@jose00735.github.io", "strict_min_version": "128.0", "data_collection_permissions": {"required": ["none"]}}},
}
files = {"manifest.json": json.dumps(manifest, indent=1, ensure_ascii=False), "css.js": css, "paint.css": read("paint.css"), "cipher.js": read("cipher.js"), "hide.css": read("hide.css"), "background.js": port(read("background.js")),
         "page.js": read("page.js"), "io-extension.js": read("io-extension.js"), "overlay.js": read("overlay.js"), "guide.js": read("guide.js"), "ide.js": read("ide.js"), "help.js": read("help.js")}
for n, t in files.items(): open(f"{out}/{n}", "w").write(t)
for s in (48, 128): subprocess.run(["rsvg-convert", "-w", str(s), "../packaging/korochat.svg", "-o", f"{out}/icon{s}.png"], check=True)
if not test:
    with zipfile.ZipFile(f"dist/korochat-overlay-{version}.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for n in sorted(os.listdir(out)): z.write(f"{out}/{n}", n)
    head = f"""// ==UserScript==
// @name        korochat para WhatsApp Web
// @namespace   https://github.com/jose00735/korochat
// @version     {version}
// @match       https://web.whatsapp.com/*
// @run-at      document-start
// @inject-into content
// @grant       GM_getValue
// @grant       GM_setValue
// @grant       GM_addStyle
// @grant       GM_xmlhttpRequest
// @grant       unsafeWindow
// @connect     127.0.0.1
// ==/UserScript==
"""
    open("dist/korochat.user.js", "w").write(head + f"GM_addStyle({json.dumps(read('hide.css') + read('paint.css'))});\n" + css + read("page.js") + read("io-script.js") + read("guide.js") + read("ide.js") + read("help.js") + read("cipher.js") + read("overlay.js"))
# For korochat's own window: one script for the page's world, one for the layer's.
app = "dist/app"; os.makedirs(app, exist_ok=True)
sheet = "{ const c = new CSSStyleSheet(); c.replaceSync(" + json.dumps(read("hide.css") + read("paint.css")) + "); document.adoptedStyleSheets = [...document.adoptedStyleSheets, c]; }\n"
layer = read("overlay.js") if not test else read("overlay.js").replace("host.attachShadow({mode:'closed'});", "host.attachShadow({mode:'closed'}); globalThis.sh = sh;")
open(f"{app}/page{'-test' if test else ''}.js", "w").write(read("page.js").replace("PASS = ''", "PASS = 'KOROCHAT-PASS'"))
open(f"{app}/layer{'-test' if test else ''}.js", "w").write("(function start() {\nif (!document.documentElement) { new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); start(); } }).observe(document, {childList:true}); return; }\n"
    + sheet + css + read("io-app.js") + read("guide.js") + read("ide.js") + read("help.js") + read("cipher.js") + layer + "\n})();\n")
print("overlay/" + out)
