#!/usr/bin/env python3
"""The userscript in Violentmonkey, and on the real login page of WhatsApp Web, without signing in.
   overlay/tests/live.py <korochat-agent> <folder for pictures> <violentmonkey.xpi>"""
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
    import re
    keys = json.load(open(home + "/korochat/lock.json"))
    root = here + "/.."
    subprocess.run([sys.executable, root + "/build.py"], check=True, stdout=subprocess.DEVNULL)
    us = open(root + "/dist/korochat.user.js").read().replace("127.0.0.1:47322", f"127.0.0.1:{LOCAL}").replace("// @match       https://web.whatsapp.com/*", "// @match       https://web.whatsapp.com/*\n// @match       http://127.0.0.1/*")
    os.makedirs(home + "/www"); open(home + "/www/k.user.js", "w").write(us); shutil.copy(here + "/page.html", home + "/www/")
    w2 = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=home + "/www")); threading.Thread(target=w2.serve_forever, daemon=True).start(); P2 = w2.server_address[1]
    do("Addon:Install", path=sys.argv[3], temporary=True); time.sleep(3)
    first = do("WebDriver:GetWindowHandle")["value"]
    try: do("WebDriver:Navigate", url=f"http://127.0.0.1:{P2}/k.user.js")
    except Exception as e: print("nav", str(e)[:100])
    time.sleep(3)
    for h in do("WebDriver:GetWindowHandles"):
        do("WebDriver:SwitchToWindow", handle=h); u = do("WebDriver:GetCurrentURL")["value"]; print("tab", re.sub("moz-extension://[^/]*", "ext:", u)[:80])
        if "confirm" in u:
            print("buttons", js("return [...document.querySelectorAll('button')].map(b => b.textContent.trim()).join(' | ')")); js("[...document.querySelectorAll('button')].find(b => /install/i.test(b.textContent)).click()"); time.sleep(1.5); shot("vm-confirm")
    do("WebDriver:SwitchToWindow", handle=do("WebDriver:NewWindow", type="tab")["handle"])
    do("WebDriver:Navigate", url=f"http://127.0.0.1:{P2}/page.html"); time.sleep(2)
    check("violentmonkey: the overlay is there", js("return !!document.getElementById('korochat')")); shot("vm-page")
    ajs2 = "const d = arguments[0]; navigator.geolocation.getCurrentPosition(() => d('given'), e => d('no' + e.code));"
    media = "const d = arguments[0]; navigator.mediaDevices.getUserMedia({%s:true}).then(s => { s.getTracks().forEach(t => t.stop()); d('given'); }, e => d(e.name));"
    loc = "const d = arguments[0]; navigator.geolocation.getCurrentPosition(() => d('given'), e => d('no' + e.code)); setTimeout(() => d('asked'), 1500)"
    rtc = "const d = arguments[0]; const p = new RTCPeerConnection(); p.createDataChannel('x'); p.createOffer().then(o => p.setLocalDescription(o)).then(() => d('given'), e => d(e.name));"
    check("vm: location closed", ajs(loc) == "no1"); check("vm: camera open", ajs(media % "video") == "given", ajs(media % "video")); check("vm: calls open", ajs(rtc) == "given", ajs(rtc))
    L("$('tab').click(); $('pb').querySelector('[data-level=hostile]').click()"); time.sleep(.4)
    check("vm: Hostile closes camera, microphone and calls", [ajs(media % "video"), ajs(media % "audio"), ajs(rtc)] == ["NotAllowedError"] * 3, str([ajs(media % "video"), ajs(media % "audio"), ajs(rtc)]))
    L("$('pb').querySelector('[data-level=base]').click(); $('px').click()")
    js("document.getElementById('wr').textContent = ''"); L("$('tab').click(); $('pb').querySelector('[data-do=write]').click(); $('secret').value = 'hola ñ'; $('pass').value = 'clave muy larga'; $('pb').querySelector('[data-put]').click()")
    check("vm: envelope", until(lambda: "kc1:" in js("return document.getElementById('wr').textContent"), 8))
    js("document.querySelector('.message-out .copyable-text').textContent = document.getElementById('wr').textContent"); until(lambda: js("return !!document.querySelector('.message-out [data-koro-cipher]')"))
    js("document.querySelector('.message-out .copyable-text').click()"); L("$('pass').value = 'clave muy larga'; $('pb').querySelector('[data-unseal]').click()"); check("vm: opens it", until(lambda: L("return $('plain') && $('plain').textContent") == "hola ñ", 8))
    post = lambda w, b={}: json.load(urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{LOCAL}/{w}", json.dumps(b).encode(), {"X-Korochat": keys["window"]}), timeout=30))
    post("set-pin", {"pin": "246810"}); L(f"$('px').click(); $('tab').click(); $('k').value = '{keys['overlay']}'; $('pb').querySelector('[data-do=key]').click()"); shutc = "return document.documentElement.classList.contains('koro-shut')"
    check("vm: locks", until(lambda: js(shutc) and not L("return $('gf').hidden"))); L("$('pin').value = '246810'; $('gf').requestSubmit()"); check("vm: opens", until(lambda: not js(shutc)))
    do("WebDriver:Navigate", url="https://web.whatsapp.com/"); time.sleep(9)
    check("real WhatsApp Web: the overlay is there", js("return !!document.getElementById('korochat')")); shot("vm-real")
    check("real page: locked from the start", js(shutc)); until(lambda: not L("return $('gf').hidden")); shot("vm-real-locked"); L("$('pin').value = '246810'; $('gf').requestSubmit()"); check("real page: opens", until(lambda: not js(shutc))); time.sleep(1)
    val = lambda n: js(f"return getComputedStyle(document.body).getPropertyValue('--WDS-{n}').trim()")
    for skin, mode, want in (("whatsapp", "light", "#ffffff"), ("whatsapp", "dark", "#161717"), ("station", "dark", None), ("dossier", "light", None)):
        L(f"if ($('panel').hidden) $('tab').click(); $('pb').querySelector('[data-skin={skin}]').click(); $('pb').querySelector('[data-mode={mode}]').click()"); time.sleep(.5)
        got = val("surface-default"); check(f"real page: {skin}, {mode}", got == js("return document.documentElement.style.getPropertyValue('--k-bg')") and (not want or got == want), got); shot(f"real-{skin}-{mode}")
finally:
    fox.terminate(); agent.kill(); fox.wait(10); shutil.rmtree(home, ignore_errors=True)
print("all good" if not bad else f"{bad} bad"); sys.exit(bool(bad))
