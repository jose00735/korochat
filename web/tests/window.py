#!/usr/bin/env python3
"""korochat's own window, built with -DTESTING_DOOR=ON, without a screen, with an empty home and an agent of its own.
   web/tests/window.py <korochat-web> <korochat-agent> <folder for pictures> [--live]    --live: the real login page, without signing in"""
import functools, http.server, json, os, shutil, socket, subprocess, sys, tempfile, threading, time, urllib.request
here = os.path.dirname(os.path.abspath(__file__)); pics = os.path.abspath(sys.argv[3]); os.makedirs(pics, exist_ok=True); live = "--live" in sys.argv
def free(): s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p
WEB, LOCAL, PHONE = free(), free(), free(); bad = 0
def check(w, ok, more=""):
    global bad; print("ok  " if ok else "BAD ", w, "" if ok else more, flush=True); bad += not ok
def until(f, most=8):
    end = time.time() + most
    while time.time() < end:
        if f(): return True
        time.sleep(.1)
    return False
home = tempfile.mkdtemp(); bin = home + "/bin"; os.makedirs(bin); shutil.copy(sys.argv[1], bin + "/korochat-web"); shutil.copy(sys.argv[2], bin + "/korochat-agent"); shutil.copytree(os.path.dirname(os.path.abspath(sys.argv[1])) + "/tones", bin + "/tones")
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
threading.Thread(target=http.server.ThreadingHTTPServer(("127.0.0.1", WEB), functools.partial(Quiet, directory=here + "/../../overlay/tests")).serve_forever, daemon=True).start()
open(bin + "/xdg-open", "w").write(f'#!/bin/sh\necho "$*" >> {home}/opened\n'); os.chmod(bin + "/xdg-open", 0o755)
env = {"PATH": bin + ":/usr/bin", "HOME": home, "XDG_DATA_HOME": home, "XDG_RUNTIME_DIR": home, "LANG": "es_CO.UTF-8", "QT_QPA_PLATFORM": "offscreen", "CANBERRA_DRIVER": "null", "KOROCHAT_LOCAL_PORT": str(LOCAL), "KOROCHAT_PHONE_PORT": str(PHONE), "KOROCHAT_FLAGS": "--use-fake-device-for-media-stream"}
if not live: env["KOROCHAT_PAGE"] = f"http://127.0.0.1:{WEB}/page.html"
def begin():
    global app; app = subprocess.Popen(["dbus-run-session", "--", bin + "/korochat-web"], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=open(pics + "/window.log", "a"), text=True)
notices = []
def order(**o):
    app.stdin.write(json.dumps(o) + "\n"); app.stdin.flush()
    for l in app.stdout:
        if l.startswith("= "): return json.loads(l[2:])["v"]
        notices.append(l.strip())
    raise RuntimeError("the window closed itself")
js = lambda s: order(w="page", js="(() => {" + s + "})()")
L = lambda s: order(w="layer", js="(() => { const $ = i => sh.getElementById(i), P = q => $('pb').querySelector(q); " + s + "})()")
def wait(s, most=8): # a promise in the page
    js("window.__r = undefined; Promise.resolve((async () => {" + s + "})()).then(v => window.__r = v ?? 'none', e => window.__r = e.name)"); until(lambda: js("return window.__r !== undefined"), most); return js("return window.__r")
shot = lambda n: order(grab=f"{pics}/{n}.png")
shut = lambda: js("return document.documentElement.classList.contains('koro-shut')")
panel = lambda: L("if ($('panel').hidden) $('tab').click()")
def pin(v): until(lambda: L("return !$('gf').hidden")); L(f"$('pin').value = '{v}'; $('gf').requestSubmit()")
begin()
try:
    check("the curtain opens when the overlay is there", until(lambda: order(curtain=1) is False, 25)); check("without a PIN it opens", until(lambda: shut() is False))
    check("the agent was started by the window", until(lambda: os.path.exists(home + "/korochat/lock.json")))
    keys = json.load(open(home + "/korochat/lock.json"))
    post = lambda w, b={}: json.load(urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{LOCAL}/{w}", json.dumps(b).encode(), {"X-Korochat": keys["window"]}), timeout=30))
    check("the page sees neither the channel nor the layer", js("return typeof qt + typeof QWebChannel + typeof korochatIO + (document.getElementById('korochat').shadowRoot === null)") == "undefinedundefinedundefinedtrue")
    ua = js("return navigator.userAgent"); check("it calls itself Chrome", "Chrome/" in ua and "QtWebEngine" not in ua, ua)
    if live:
        check("WhatsApp shows its code to sign in", until(lambda: js("return !!document.querySelector('canvas')"), 25), js("return document.body.innerText.slice(0, 300)")); time.sleep(1); shot("live")
        post("set-pin", {"pin": "246810"}); app.stdin.close(); app.wait(10); begin()
        check("locked from the start", until(lambda: order(curtain=1) is False, 25) and shut()); until(lambda: L("return !$('gf').hidden")); shot("live-locked"); pin("246810"); check("the PIN opens", until(lambda: shut() is False))
        until(lambda: js("return !!document.querySelector('canvas')"), 25); time.sleep(4); print("memory:", order(memory=1), "MiB")
        for skin, mode in (("whatsapp", "dark"), ("whatsapp", "light")):
            panel(); L(f"P('[data-skin={skin}]').click(); P('[data-mode={mode}]').click()"); time.sleep(.4); check(f"colours, {mode}", js("return getComputedStyle(document.body).getPropertyValue('--WDS-surface-default').trim()") == {"dark": "#161717", "light": "#ffffff"}[mode]); shot("live-" + mode)
        panel(); L("P('[data-skin=ide]').click(); P('[data-mode=dark]').click(); $('px').click()"); time.sleep(3); shot("live-ide")
        check("WhatsApp's page keeps inside the editor", js("const b = document.body.getBoundingClientRect(), a = (document.querySelector('#app > *') || document.querySelector('#app')).getBoundingClientRect(); return b.top > 50 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1"), str(js("const a = document.querySelector('#app').getBoundingClientRect(); return [a.top, a.bottom, innerHeight]")))
    else:
        panel(); time.sleep(.6); shot("1-panel"); check("nothing to paste", L("return !$('k') && !!P('[data-do=setup]')"))
        media = "const s = await navigator.mediaDevices.getUserMedia({%s:true}); s.getTracks().forEach(t => t.stop()); return 'given'"
        L("P('[data-level=base]').click()"); time.sleep(.3)
        check("Base: camera and microphone are given", [wait(media % "video"), wait(media % "audio")] == ["given"] * 2, str([wait(media % "video"), wait(media % "audio")]))
        check("the location is not", wait("return await new Promise(r => navigator.geolocation.getCurrentPosition(() => r('given'), () => r('no')))") == "no")
        check("nor the screen", wait("await navigator.mediaDevices.getDisplayMedia({video:true}); return 'given'") != "given")
        # From a clean frame, whose functions the page script has also closed; and with the page's own script out of the way, the engine itself refuses.
        L("P('[data-level=hostile]').click()"); time.sleep(.3); check("Hostile: camera and microphone closed", [wait(media % "video"), wait(media % "audio")] == ["NotAllowedError"] * 2)
        order(w="page", js="document.dispatchEvent(new CustomEvent('korochat-rules', {detail:'{\"camera\":false,\"mic\":false}'}))"); check("also if the page opens its own door", [wait(media % "video"), wait(media % "audio")] == ["NotAllowedError"] * 2, str([wait(media % "video"), wait(media % "audio")]))
        panel(); L("P('[data-level=base]').click()"); time.sleep(.3)
        check("notices are allowed without being asked", js("return Notification.permission") == "granted", js("return Notification.permission"))
        js("new Notification('Marta', {body:'La clave es 4471'})"); check("a notice, with the name in Base", until(lambda: order() is None and any("Marta" in n for n in notices)), str(notices)); notices.clear()
        panel(); L("P('[data-level=mission]').click(); $('px').click()"); time.sleep(.3); js("new Notification('Marta', {body:'La clave es 4471'})"); check("without it on a mission", until(lambda: order() is None and notices) and not any("Marta" in n or "4471" in n for n in notices), str(notices))
        js("location.href = 'https://example.com/'"); time.sleep(.5); check("the window stays in WhatsApp", js("return location.hostname") == "127.0.0.1" and until(lambda: order(curtain=1) is False, 3))
        js("location.reload()"); time.sleep(.5); check("and loaded again by itself after that, the layer is there", until(lambda: order(curtain=1) is False and js("return document.documentElement.classList.contains('koro-app')")))
        post("set-pin", {"pin": "246810"}); post("set-duress", {"pin": "777777"})
        order(w="layer", js="dispatchEvent(new Event('focus'))"); time.sleep(.5); panel(); L("P('[data-do=lock]').click()"); check("a new PIN works at once", until(shut)); time.sleep(.3); shot("2-locked")
        check("locked, nothing of the page is drawn", js("return getComputedStyle(document.getElementById('main')).visibility + getComputedStyle(document.querySelector('.copyable-text')).visibility") == "hiddenhidden")
        notices.clear(); pin("999999"); check("a wrong PIN stays closed", until(lambda: "no es" in L("return $('ge').textContent")) and shut()); pin("246810"); check("the PIN opens", until(lambda: shut() is False))
        js("chat('Familia')"); panel(); L("P('[data-do=classify]').click()"); check("classified", until(lambda: js("return document.documentElement.classList.contains('koro-sealed')")))
        js("chat('Trabajo')"); panel(); L("P('[data-do=cover]').click()"); check("the cover gives the window its title", until(lambda: order(title=1) == "Presupuesto 2027")); check("and is drawn over everything", L("const r = $('cover').getBoundingClientRect(), c = getComputedStyle($('cover')); return c.display !== 'none' && r.width >= innerWidth && sh.elementFromPoint(300, 300).closest('#cover') !== null")); time.sleep(1); shot("3-cover")
        order(w="layer", js="dispatchEvent(new KeyboardEvent('keydown', {code:'KeyT', altKey:true, shiftKey:true}))"); pin("777777"); check("the duress PIN opens", until(lambda: shut() is False)); time.sleep(1.2)
        check("and the classified chat is not there", js("return getComputedStyle(document.querySelector('#pane-side span[title=Familia]').closest('[role=row]')).visibility") == "hidden"); shot("4-duress")
        js('window.__old = 1'); order(care=5000); time.sleep(1); check('with little memory it is left alone', js('return window.__old') == 1)
        order(care=1); check('too much memory and nobody there: loaded again, and locked', until(lambda: order(curtain=1) is False and js('return window.__old') is None) and shut(), 'busy: ' + str(order(care=1)))
        js('window.__old = 1'); order(care=1); time.sleep(1); check('but not again soon', js('return window.__old') == 1); pin('246810')
        saved = json.load(open(home + "/korochat/web.json")); check("settings kept, only for the user, without names", len(saved["sealed"]) == 1 and "Familia" not in json.dumps(saved) and os.stat(home + "/korochat/web.json").st_mode & 0o77 == 0 and os.stat(home + "/korochat").st_mode & 0o77 == 0)
        app.stdin.close(); app.wait(10); begin(); check("after closing it, it starts locked", until(lambda: order(curtain=1) is False, 20) and shut())
        subprocess.run(["fuser", "-k", f"{LOCAL}/tcp"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); os.remove(home + "/korochat/web.json"); app.stdin.close(); app.wait(10); os.rename(bin + "/korochat-agent", bin + "/gone"); env["KOROCHAT_LOCAL_PORT"] = str(free()); begin()
        until(lambda: order(curtain=1) is False, 20); time.sleep(5); check("without its agent it never opens", shut() is True)
finally:
    try: app.stdin.close(); app.wait(8)
    except Exception: app.kill()
    subprocess.run(["fuser", "-k", f"{LOCAL}/tcp"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); shutil.rmtree(home, ignore_errors=True)
print("all good" if not bad else f"{bad} bad"); sys.exit(bad > 0)
