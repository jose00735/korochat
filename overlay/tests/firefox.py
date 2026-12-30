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
              const f = m => { b.messageManager.removeMessageListener('kr', f); done(m.data); }; b.messageManager.addMessageListener('kr', f); b.messageManager.loadFrameScript('data:,' + encodeURIComponent('(() => {' + src + '})()'), false);""")["value"]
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
    check("station skin", js("return getComputedStyle(document.querySelector('#main')).backgroundColor") == "rgb(7, 9, 13)"); shot("1-station")
    L("$('tab').click()"); shot("2-panel")
    L("$('panel').querySelector('[data-p=street]').click()")
    blur = lambda s: js(f"return getComputedStyle(document.querySelector('{s}')).filter") != "none"
    check("In public: names, photos and previews blurred", until(lambda: blur("#pane-side span[title]") and blur("#pane-side img") and blur("[data-testid=cell-frame-secondary]")) and not blur(".copyable-text"))
    check("neutral title", until(lambda: js("return document.title") == "WhatsApp", 3))
    media = "const d = arguments[0]; navigator.mediaDevices.getUserMedia({%s:true}).then(s => { s.getTracks().forEach(t => t.stop()); d('given'); }, e => d(e.name));"
    check("camera open at first", ajs(media % "video") == "given", ajs(media % "video"))
    loc = "const d = arguments[0]; navigator.geolocation.getCurrentPosition(() => d('given'), e => d('no' + e.code));"
    check("location closed", ajs(loc) == "no1")
    L("$('panel').querySelector('[data-p=vault]').click()"); time.sleep(.3)
    check("Maximum: camera and microphone closed", ajs(media % "video") == "NotAllowedError" and ajs(media % "audio") == "NotAllowedError")
    check("Maximum: calls closed", ajs("const d = arguments[0]; const p = new RTCPeerConnection(); p.createDataChannel('x'); p.createOffer().then(o => p.setLocalDescription(o)).then(() => d('given'), e => d(e.name));") == "NotAllowedError")
    check("and it says so", "cerrado" in L("return $('note').textContent"))
    check("messages and writing blurred", blur(".copyable-text") and blur("footer [contenteditable]"))
    L("$('panel').querySelector('[data-p=calm]').click()")
    js("document.getElementById('ln').click()"); q = L("return $('panel').textContent")
    check("a link asks first, without the trackers", "tienda.example/oferta?id=4" in q and "utm_" not in q and "fbclid" not in q, q); shot("3-link")
    L("$('panel').querySelector('[data-close]').click(); $('tab').click()")
    # the guide
    L("$('panel').querySelector('[data-help=rtc]').click()"); card = "return sh.querySelector('.gd').dataset.card"
    check("? opens the guide at that option", L(card) == "rtc"); L("sh.querySelector('[data-g=try]').click()"); shot("4-guide")
    check("and trying shows what happens", "llamada" in L("return sh.querySelector('.demo').textContent"))
    seen, err = [], []
    for _ in range(19):
        L("sh.querySelector('[data-g=next]').click()"); seen.append(L(card))
        for _ in range(2): L("const t = sh.querySelector('.demo [data-g=try]'); if (t) t.click(); const b = sh.querySelector('[data-g=sw]'); b.click();")
        if not L("return sh.querySelector('.demo').textContent.length > 5"): err.append(seen[-1])
    check("19 cards, all with an example", len(set(seen)) == 19 and not err, str(err))
    L("while (sh.querySelector('.gd').dataset.card !== 'names') sh.querySelector('[data-g=next]').click(); sh.querySelector('[data-g=sw]').click()")
    check("switching it in the guide changes the page", until(lambda: blur("#pane-side span[title]"), 3)); shot("5-guide-names")
    L("sh.querySelector('[data-g=close]').click()"); check("back to the panel", L("return !!$('panel').querySelector('[data-p]')"))
    # the lock
    post("set-pin", {"pin": "246810"})
    L(f"$('k').value = '{keys['overlay']}'; $('panel').querySelector('[data-key]').click()")
    check("with the key and a PIN it locks", until(lambda: js(shutc) and not L("return $('gf').hidden"))); time.sleep(.3); shot("6-locked")
    before = js("return keys"); do("WebDriver:PerformActions", actions=[{"type": "key", "id": "k", "actions": [{"type": "keyDown", "value": "a"}, {"type": "keyUp", "value": "a"}]}])
    check("nothing typed reaches WhatsApp while locked", js("return document.getElementById('wr').textContent") == "Escribiendo algo")
    L("$('pin').value = '999999'; $('gf').requestSubmit()"); check("a wrong PIN stays closed", until(lambda: "no es" in L("return $('ge').textContent")) and js(shutc))
    L("$('pin').value = '246810'; $('gf').requestSubmit()"); check("the PIN opens", until(lambda: not js(shutc)))
    do("WebDriver:Navigate", url=url); check("locked from the first moment after loading again", js(shutc))
    js("document.getElementById('korochat').remove(); document.documentElement.append(document.createElement('i'))"); check("removing the layer brings it back", until(lambda: js("return !!document.getElementById('korochat')"), 2) and js(shutc))
    until(lambda: not L("return $('gf').hidden")); L("$('pin').value = '246810'; $('gf').requestSubmit()"); until(lambda: not js(shutc))
    L("$('tab').click(); $('panel').querySelector('[data-i=\"15\"]').click(); $('panel').querySelector('[data-close]').click()"); t = time.time()
    check("still open after 10 s", not until(lambda: js(shutc), 10)); check("locks by itself at 15 s", until(lambda: js(shutc), 8), f"{time.time()-t:.0f}")
finally:
    fox.terminate(); agent.kill(); fox.wait(10); shutil.rmtree(home, ignore_errors=True)
print("all good" if not bad else f"{bad} bad"); sys.exit(bool(bad))
