#!/usr/bin/env python3
"""The overlay in a real Firefox without a window, with an empty profile, an invented page and an agent of its own.
   overlay/tests/firefox.py <korochat-agent> <folder for pictures>"""
import base64, functools, http.server, json, os, shutil, socket, subprocess, sys, tempfile, threading, time, urllib.request
here = os.path.dirname(os.path.abspath(__file__)); pics = sys.argv[2]; os.makedirs(pics, exist_ok=True)
def free(): s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p
WEB, LOCAL, PHONE, MAR = free(), free(), free(), free(); bad = 0
def check(w, ok, more=""):
    global bad; print("ok  " if ok else "BAD ", w, "" if ok else more); bad += not ok
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
web = http.server.ThreadingHTTPServer(("127.0.0.1", WEB), functools.partial(Quiet, directory=here)); threading.Thread(target=web.serve_forever, daemon=True).start()
home = tempfile.mkdtemp(); prof = home + "/profile"; os.mkdir(prof)
env = dict(os.environ, HOME=home, XDG_DATA_HOME=home, KOROCHAT_LOCAL_PORT=str(LOCAL), KOROCHAT_PHONE_PORT=str(PHONE)); env["MOZ_REMOTE_ALLOW_SYSTEM_ACCESS"] = "1"; env.pop("DISPLAY", None); env.pop("WAYLAND_DISPLAY", None)
subprocess.run([sys.executable, here + "/../build.py", "--test", "http://127.0.0.1", str(LOCAL)], check=True, stdout=subprocess.DEVNULL)
open(prof + "/user.js", "w").write(f'user_pref("marionette.port",{MAR});user_pref("media.navigator.streams.fake",true);user_pref("media.navigator.permission.disabled",true);user_pref("browser.shell.checkDefaultBrowser",false);user_pref("datareporting.policy.dataSubmissionEnabled",false);user_pref("app.update.enabled",false);user_pref("network.dns.disabled",false);')
agent = subprocess.Popen([sys.argv[1]], env=env)
fox = subprocess.Popen(["firefox", "--marionette", "--headless", "--no-remote", "--profile", prof, "--width", "1200", "--height", "760"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(200):
        try: c = socket.create_connection(("127.0.0.1", MAR), 1); break
        except OSError: time.sleep(.1)
    c.settimeout(40); buf = b""; num = 0
    def hear():
        global buf
        while b":" not in buf: buf += c.recv(65536)
        n, rest = buf.split(b":", 1); n = int(n)
        while len(rest) < n: rest += c.recv(1 << 20)
        buf = rest[n:]; return json.loads(rest[:n])
    def do(name, **a):
        global num; num += 1; m = json.dumps([0, num, name, a]).encode(); c.sendall(str(len(m)).encode() + b":" + m); r = hear()
        if r[2]: raise RuntimeError(r[2]["message"])
        return r[3]
    js = lambda s: do("WebDriver:ExecuteScript", script=s, args=[], newSandbox=False).get("value")
    ajs = lambda s: do("WebDriver:ExecuteAsyncScript", script=s, args=[]).get("value")
    # Inside the closed layer: only the browser itself can look there.
    def layer(s):
        do("Marionette:SetContext", value="chrome")
        try:
            return do("WebDriver:ExecuteAsyncScript", args=[s], script="""const [s, done] = arguments; const b = gBrowser.selectedBrowser; const {SpecialPowers} = {}; 
              const src = 'const h = content.document.getElementById("korochat"); const sh = h && h.openOrClosedShadowRoot; const $ = i => sh.getElementById(i); let v; try { v = (function(){' + s + '})(); } catch (e) { v = "ERROR " + e; } sendAsyncMessage("kr", JSON.stringify(v === undefined ? null : v));';
              const f = m => { b.messageManager.removeMessageListener('kr', f); done(m.data); }; b.messageManager.addMessageListener('kr', f); b.messageManager.loadFrameScript('data:text/javascript;charset=utf-8,' + encodeURIComponent('(() => {' + src + '})()'), false);""")["value"]
        finally: do("Marionette:SetContext", value="content")
    L = lambda s: json.loads(layer(s))
    def until(f, most=8):
        end = time.time() + most
        while time.time() < end:
            if f(): return True
            time.sleep(.15)
        return False
    def shot(n): open(f"{pics}/{n}.png", "wb").write(base64.b64decode(do("WebDriver:TakeScreenshot", full=False)["value"]))
    hello = hear(); do("WebDriver:NewSession", capabilities={"alwaysMatch": {}}); do("WebDriver:SetWindowRect", width=1200, height=800)
    do("Addon:Install", path=os.path.abspath(here + "/../dist/test"), temporary=True)
    keys = json.load(open(home + "/korochat/lock.json"))
    def post(w, b={}): return json.load(urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{LOCAL}/{w}", json.dumps(b).encode(), {"X-Korochat": keys["window"]}), timeout=30))
    url = f"http://127.0.0.1:{WEB}/page.html"; do("WebDriver:Navigate", url=url)
    shutc = "return document.documentElement.classList.contains('koro-shut')"
    check("without a key it does not shut the user out", until(lambda: js(shutc) is False))
    check("the page cannot look inside the layer", js("return document.getElementById('korochat').shadowRoot") is None)
    css = lambda sel, prop: js(f"return getComputedStyle(document.querySelector('{sel}')).{prop}")
    blur = lambda q: css(q, "filter") != "none"
    P = lambda q: L(f"$('pb').querySelector('{q}').click()")
    panel = lambda: L("if ($('panel').hidden) $('tab').click()")
    def mode(n):
        do("Marionette:SetContext", value="chrome"); do("WebDriver:ExecuteScript", args=[], script=f"Services.prefs.setIntPref('layout.css.prefers-color-scheme.content-override', {n})"); do("Marionette:SetContext", value="content")
    def keys_(code, key):
        do("WebDriver:PerformActions", actions=[{"type": "key", "id": "k", "actions": [{"type": "keyDown", "value": "\ue00a"}, {"type": "keyDown", "value": "\ue008"}, {"type": "keyDown", "value": key}, {"type": "keyUp", "value": key}, {"type": "keyUp", "value": "\ue008"}, {"type": "keyUp", "value": "\ue00a"}]}])
    k = "return getComputedStyle(document.documentElement).getPropertyValue('--k-bg').trim()"
    # looks
    mode(1); check("light like the desktop", until(lambda: js(k) == "#ffffff")); panel(); shot("1-light")
    mode(0); check("and dark at once when the desktop changes", until(lambda: js(k) == "#161717") and js("return document.body.classList.contains('dark')")); time.sleep(.3); shot("2-dark")
    for n in ("station", "dossier", "ide"):
        P(f"[data-skin={n}]"); time.sleep(.2); shot(f"3-{n}-dark"); check(f"{n} paints WhatsApp", css("#main", "backgroundColor") != "rgba(0, 0, 0, 0)")
        mode(1); time.sleep(.7); shot(f"3-{n}-light"); mode(0); time.sleep(.6)
    P("[data-skin=whatsapp]"); P('[data-hue="#7a4fd0"]'); check("another colour", "#b299e4" in js("return document.documentElement.style.getPropertyValue('--k-accent')")); P('[data-hue=""]')
    # levels
    P("[data-level=mission]"); check("On a mission: names, photos and previews hidden", until(lambda: blur("#pane-side span[title]") and blur("#pane-side img") and blur("[data-testid=cell-frame-secondary]")) and not blur(".copyable-text"))
    check("neutral title", until(lambda: js("return document.title") == "WhatsApp", 3))
    media = "const d = arguments[0]; navigator.mediaDevices.getUserMedia({%s:true}).then(s => { s.getTracks().forEach(t => t.stop()); d('given'); }, e => d(e.name));"
    check("camera open", ajs(media % "video") == "given")
    check("location closed", ajs("const d = arguments[0]; navigator.geolocation.getCurrentPosition(() => d('given'), e => d('no' + e.code));") == "no1")
    P("[data-level=hostile]"); time.sleep(.3)
    check("Hostile: camera and microphone closed", ajs(media % "video") == "NotAllowedError" and ajs(media % "audio") == "NotAllowedError")
    check("Hostile: calls closed", ajs("const d = arguments[0]; const p = new RTCPeerConnection(); p.createDataChannel('x'); p.createOffer().then(o => p.setLocalDescription(o)).then(() => d('given'), e => d(e.name));") == "NotAllowedError")
    check("struck out in ink", css(".message-out .copyable-text", "color") == "rgba(0, 0, 0, 0)" and css(".message-out .copyable-text", "backgroundColor") != "rgba(0, 0, 0, 0)"); L("$('px').click()"); shot("4-ink")
    js("dispatchEvent(new Event('blur'))"); check("veil when the window is left", js("return document.documentElement.classList.contains('koro-veil')")); js("dispatchEvent(new Event('focus'))"); check("and back", not js("return document.documentElement.classList.contains('koro-veil')"))
    panel(); P("[data-level=base]"); L("$('px').click()")
    js("document.getElementById('ln').click()"); q = L("return $('pb').textContent"); check("a link asks first, without the trackers", "tienda.example/oferta?id=4" in q and "utm_" not in q and "fbclid" not in q, q); P("[data-close]")
    # guide
    panel(); P("[data-help=sealed]"); card = "return sh.querySelector('.gd').dataset.card"; check("the guide opens at its card", L(card) == "sealed")
    seen, err = [], []
    for _ in range(40):
        L("sh.querySelector('[data-g=next]').click()"); c0 = L(card)
        if c0 in seen: break
        seen.append(c0); L("const t = sh.querySelector('.demo [data-g=try]'); if (t) t.click();")
        if not L("return sh.querySelector('.demo').textContent.length > 5"): err.append(c0)
        if c0 in ("cover", "duress", "cipher", "ink"): time.sleep(.3); shot("5-guide-" + c0)
    check(f"{len(seen)} cards, all with an example", len(seen) == 36 and not err, str((len(seen), err))); L("sh.querySelector('[data-g=close]').click(); $('px').click()")
    # envelopes
    panel(); P("[data-do=write]"); shot("6-envelope"); L("$('secret').value = 'El maletín está en el muelle 9, ñ €'; $('pass').value = 'clave muy larga'"); P("[data-put]")
    check("only cipher text reaches WhatsApp", until(lambda: js("return document.getElementById('wr').textContent").startswith("Escribiendo") and "Hay algo" in L("return $('we').textContent"))); js("document.getElementById('wr').textContent = ''"); P("[data-put]")
    ok = until(lambda: "kc1:" in js("return document.getElementById('wr').textContent"), 10); c1 = js("return document.getElementById('wr').textContent"); check("sealed into the box", ok and "muelle" not in c1, c1[:80])
    js("document.querySelector('.message-out .copyable-text').textContent = document.getElementById('wr').textContent + '10:32'; document.getElementById('wr').textContent = ''"); check("an envelope is noticed", until(lambda: js("return !!document.querySelector('.message-out [data-koro-cipher]')")))
    js("document.querySelector('.message-out .copyable-text').click()"); L("$('pass').value = 'otra clave larga'"); P("[data-unseal]"); check("another key does not open it", until(lambda: "No abre" in L("return $('we').textContent"), 10))
    L("$('pass').value = 'clave muy larga'"); P("[data-unseal]"); check("the right key does", until(lambda: L("return $('plain') && $('plain').textContent") == "El maletín está en el muelle 9, ñ €", 10)); shot("7-opened"); P("[data-burn]"); check("burnt", L("return $('plain') === null"))
    # lock, duress and classified chats
    post("set-pin", {"pin": "246810"}); post("set-duress", {"pin": "777777"})
    panel(); L(f"$('k').value = '{keys['overlay']}'"); P("[data-do=key]")
    check("with the key and a PIN it locks", until(lambda: js(shutc) and not L("return $('gf').hidden"))); time.sleep(.3); shot("8-locked")
    js("document.getElementById('wr').focus()"); keys_("", "a"); check("nothing typed reaches WhatsApp", js("return document.getElementById('wr').textContent") == "")
    pin = lambda v: (until(lambda: not L("return $('gf').hidden")), L(f"$('pin').value = '{v}'; $('gf').requestSubmit()"))
    pin("999999"); check("a wrong PIN stays closed", until(lambda: "no es" in L("return $('ge').textContent")) and js(shutc))
    pin("246810"); check("the PIN opens", until(lambda: not js(shutc))); check("and tells of the failed try", until(lambda: "Un intento fallido" in L("return $('note').textContent")))
    js("chat('Familia')"); panel(); P("[data-do=classify]"); row = "document.querySelector('#pane-side span[title=Familia]').closest('[role=row]')"
    check("classified: struck out in the list", until(lambda: js(f"return {row}.hasAttribute('data-koro-sealed')"))); sealed = "return document.documentElement.classList.contains('koro-sealed')"
    check("and its conversation closed", until(lambda: js(sealed)) and css("#main .m", "visibility") == "hidden"); shot("9-classified")
    js("chat('Trabajo')"); check("other chats are open", until(lambda: not js(sealed))); js("chat('Familia')"); until(lambda: js(sealed)); L("$('unseal').click()"); pin("246810"); check("identity opens it", until(lambda: not js(shutc) and not js(sealed)))
    js("chat('Trabajo')"); time.sleep(.3); js("chat('Familia')"); check("leaving it classifies it again", until(lambda: js(sealed))); js("chat('Trabajo')")
    keys_("KeyT", "t"); check("the cover, with its own title", until(lambda: js("return document.title") == "Presupuesto 2027")); shot("10-cover")
    keys_("KeyT", "t"); check("behind it there is the lock", js(shutc)); pin("777777"); check("the duress PIN opens", until(lambda: not js(shutc))); check("no old notice stays on screen", L("return $('note').hidden")); time.sleep(1.2)
    check("the classified chat is not there", js(f"return getComputedStyle({row}).visibility") == "hidden" and not js(f"return {row}.hasAttribute('data-koro-sealed')"))
    gap = js("const r = [...document.querySelectorAll('#pane-side [role=row]')].filter(r => !r.hasAttribute('data-koro-gone')).map(r => r.getBoundingClientRect()); return Math.abs(r[1].top - r[0].bottom)"); check("without a gap in the list", gap < 2, str(gap)); shot("11-duress")
    panel(); check("and nothing in the panel tells", "Quitar de clasificados" not in L("return $('pb').textContent") and "intento" not in L("return $('note').hidden ? '' : $('note').textContent")); L("$('px').click()")
    do("WebDriver:Navigate", url=url); check("locked from the first moment after loading again", js(shutc))
    js("document.getElementById('korochat').remove()"); check("removing the layer brings it back", until(lambda: js("return !!document.getElementById('korochat')"), 2) and js(shutc))
    pin("246810"); until(lambda: not js(shutc)); panel(); P('[data-idle="15"]'); L("$('px').click()"); t = time.time()
    check("still open after 10 s", not until(lambda: js(shutc), 10)); check("locks by itself at 15 s", until(lambda: js(shutc), 8), f"{time.time()-t:.0f}")
finally:
    fox.terminate(); agent.kill(); fox.wait(10); shutil.rmtree(home, ignore_errors=True)
print("all good" if not bad else f"{bad} bad"); sys.exit(bool(bad))
