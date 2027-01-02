#!/usr/bin/env python3
"""korochat in the desktop: notices, tones, special chats, aliases, the tray and the editor skin, with a pretend desktop and without sound.
   web/tests/plasma.py <korochat-web, built with -DTESTING_DOOR=ON> <korochat-agent> <folder for pictures>"""
import functools, http.server, json, os, shutil, socket, subprocess, sys, tempfile, threading, time, urllib.request
here = os.path.dirname(os.path.abspath(__file__)); pics = os.path.abspath(sys.argv[3]); os.makedirs(pics, exist_ok=True)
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
env = {"PATH": bin + ":/usr/bin", "HOME": home, "XDG_DATA_HOME": home, "XDG_CONFIG_HOME": home + "/config", "XDG_DATA_DIRS": "/usr/share", "XDG_RUNTIME_DIR": home, "LANG": "es_CO.UTF-8", "QT_QPA_PLATFORM": "offscreen", "CANBERRA_DRIVER": "null", "KOROCHAT_LOCAL_PORT": str(LOCAL), "KOROCHAT_PHONE_PORT": str(PHONE), "KOROCHAT_PAGE": f"http://127.0.0.1:{WEB}/page.html"}
heard = home + "/heard"; open(heard, "w").close()
app = subprocess.Popen(["dbus-run-session", "--", "sh", "-c", f'python3 {here}/desktop.py {heard} & n=0; until grep -q ready {heard}; do sleep .1; done; {bin}/korochat-web; kill $!'], env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=open(pics + "/plasma.log", "w"), text=True)
out = []
def order(**o):
    app.stdin.write(json.dumps(o) + "\n"); app.stdin.flush()
    for l in app.stdout:
        if l.startswith("= "): return json.loads(l[2:])["v"]
        out.append(l.strip())
    raise RuntimeError("the window closed itself")
js = lambda s: order(w="page", js="(() => {" + s + "})()")
L = lambda s: order(w="layer", js="(() => { const $ = i => sh.getElementById(i), P = q => $('pb').querySelector(q); " + s + "})()")
desk = lambda: [json.loads(l) for l in open(heard) if l.endswith("\n")]
said = lambda w: (order(), any(l.startswith(w) for l in out))[1]
shot = lambda n: order(grab=f"{pics}/{n}.png")
shut = lambda: js("return document.documentElement.classList.contains('koro-shut')")
panel = lambda: L("if ($('panel').hidden) $('tab').click()")
def pin(v): until(lambda: L("return !$('gf').hidden")); L(f"$('pin').value = '{v}'; $('gf').requestSubmit()")
FACE = "const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(0, 0, 40, 40); const icon = c.toDataURL();"
def write(who, text="La clave es 4471"): out.clear(); n = len(desk()); js(FACE + f"window.N = new Notification('{who}', {{body:'{text}', icon}})"); until(lambda: any("notice" in d for d in desk()[n:]), 3); time.sleep(.25); order(); return [d for d in desk()[n:] if "notice" in d]
state = lambda: json.loads([d["State"] for d in desk() if "State" in d][-1])
launcher = lambda: [d["launcher"][1] for d in desk() if "launcher" in d][-1]
def chat(n): js(f"chat('{n}')"); time.sleep(.4); L("if (!$('panel').hidden) $('px').click()"); panel(); time.sleep(.1)
try:
    until(lambda: order(curtain=1) is False, 25); until(lambda: shut() is False); check("in the tray", any("RegisterStatusNotifierItem" in d for d in desk()))
    keys = json.load(open(home + "/korochat/lock.json")); post = lambda w, b={}: json.load(urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{LOCAL}/{w}", json.dumps(b).encode(), {"X-Korochat": keys["window"]}), timeout=30))
    panel(); L("P('[data-level=base]').click()"); time.sleep(.3)
    n = write("Marta Inventada"); check("a notice with name, text and face", n and n[0]["notice"] == "Marta Inventada" and "4471" in n[0]["text"] and n[0]["face"] == "(iiibiiay)", str(n)); check("with the usual tone, and no shine", said("TONE gota 0") and not launcher()["urgent"], str(out))
    m = write("Trabajo"); check("another chat does not take its place", m and m[0]["id"] != n[0]["id"], str(m)); k = write("Trabajo", "otro"); check("the same chat does", k and k[0]["id"] == m[0]["id"], str(k)); check("the widget lists both, the newest first", [(r["name"], r["text"]) for r in state()["recent"]] == [("Trabajo", "otro"), ("Marta Inventada", "La clave es 4471")], str(state()))
    js("document.title = '(5) WhatsApp'"); check("the number on the icon", until(lambda: launcher()["count"] == 5 and launcher()["count-visible"]), str(launcher()))
    js("document.title = ' '"); time.sleep(.3); check("a blinking title does not empty it", launcher()["count"] == 5)
    # special
    chat("Familia"); out.clear(); L("P('[data-do=star]').click()"); check("made special, and its tone is heard", until(lambda: said("TONE estrella"))); L("P('[data-tone=special][data-v=agente]').click()"); time.sleep(.3); shot("p1-special")
    js("chat('Trabajo')"); time.sleep(.3); write("Familia"); check("the special one has its own tone", said("TONE agente 0"), str(out)); check("and the icon shines", launcher()["urgent"] and state()["shine"])
    L("P('[data-k=shine]').click()"); check("not when switched off", until(lambda: not launcher()["urgent"])); L("P('[data-k=shine]').click()"); write("Familia"); check("shining again", until(lambda: launcher()["urgent"]))
    order(w="layer", js="Object.defineProperty(document, 'hasFocus', {value:() => true}); 1"); js("chat('Familia')"); check("reading the chat ends the shine", until(lambda: not launcher()["urgent"])); check("and it leaves the widget", until(lambda: "Familia" not in str(state())), str(state()))
    open(heard + ".quiet", "w").close(); write("Familia"); check("Do Not Disturb: no tone", not said("TONE")); os.remove(heard + ".quiet")
    # alias, and things taken away
    chat("Marta Inventada"); L("$('alias').value = 'Contabilidad'; P('[data-do=alias]').click()"); row = "document.querySelector('#pane-side span[title^=Marta]')"
    check("the alias is what is seen", until(lambda: js(f"return getComputedStyle({row}, '::after').content") == '"Contabilidad"') and js(f"return getComputedStyle({row}).fontSize") == "0px"); check("also above the chat", js("return getComputedStyle(document.querySelector('#main header span'), '::after').content") == '"Contabilidad"')
    check("and no label with the real one", js(f"const r = {row}.getBoundingClientRect(); return document.elementFromPoint(r.left + 5, r.top + 5) !== {row}")); n = write("Marta Inventada"); check("and in the notice", n and n[0]["notice"] == "Contabilidad", str(n)); check("the panel does not say it either", "Marta" not in L("return $('pb').textContent")); shot("p2-alias")
    L("P('[data-c=nophoto]').click()"); check("its photo is gone", until(lambda: js(f"return getComputedStyle({row}.closest('[role=row]').querySelector('img')).display") == "none")); check("the others' are there", js("return getComputedStyle(document.querySelectorAll('#pane-side img')[1]).display") != "none"); n = write("Marta Inventada"); check("and the notice has none", n and n[0]["face"] is None, str(n))
    L("P('[data-k=noname]').click(); P('[data-k=nophoto]').click()"); check("all names gone, the alias stays", until(lambda: js("return getComputedStyle(document.querySelector('#pane-side span[title=Trabajo]')).visibility") == "hidden") and js(f"return getComputedStyle({row}).visibility") == "visible"); n = write("Trabajo"); check("nor in the notice", n and n[0]["notice"] == "korochat", str(n)); L("$('px').click()"); time.sleep(.3); shot("p3-gone")
    panel(); L("P('[data-k=noname]').click(); P('[data-k=nophoto]').click()")
    check("the archived are in the list", js("return getComputedStyle(document.querySelector('[data-testid=chatlist-panel-archived-button]')).display") != "none"); L("P('[data-k=archive]').click()"); check("moved out of it", until(lambda: js("return getComputedStyle(document.querySelector('[data-testid=chatlist-panel-archived-button]')).display") == "none")); L("P('[data-do=archived]').click()"); check("and opened from the shield", js("return window.arch") == 1)
    order(w="layer", js="dispatchEvent(new KeyboardEvent('keydown', {code:'KeyA', altKey:true, shiftKey:true}))"); check("or with the keys", js("return window.arch") == 2)
    # the shield among the buttons of a side bar like WhatsApp's
    js("const n = document.createElement('div'); n.id = 'nav'; n.style.cssText = 'position:fixed;left:0;top:0;bottom:0;width:64px;background:#ddd'; n.innerHTML = [8,56,104,152].map(t => `<button style='position:absolute;left:12px;top:${t}px;width:40px;height:40px'>${t}</button>`).concat([110,60,10].map(b => `<button style='position:absolute;left:12px;bottom:${b}px;width:40px;height:40px'>${b}</button>`)).join(''); document.body.append(n)"); time.sleep(.8)
    free = "const a = $('tab').getBoundingClientRect(); return [...document.querySelectorAll('#nav button')].every(b => { const r = b.getBoundingClientRect(); return r.bottom <= a.top || r.top >= a.bottom; }) && a.right <= 64 && a.width"
    check("the shield covers no button of the side bar", L(free) == 42, str(L("const a = $('tab').getBoundingClientRect(); return [a.left, a.top, a.width]"))); L("$('px').click()"); shot("p8-shield")
    js("const n = document.getElementById('nav'); let t = 8; n.innerHTML = ''; while (t < innerHeight - 30) { n.insertAdjacentHTML('beforeend', `<button style='position:absolute;left:12px;top:${t}px;width:40px;height:34px'></button>`); t += 48; }"); time.sleep(.8); check("nor when there is no room: a strip at the edge", L("return $('tab').getBoundingClientRect().right") <= 12); js("document.getElementById('nav').remove()"); time.sleep(.8); check("and whole again when there is", L("return $('tab').getBoundingClientRect().width") == 42)
    # the editor
    panel(); L("P('[data-skin=ide]').click(); P('[data-mode=dark]').click(); $('px').click()"); check("the window says it is an editor", until(lambda: "session.ts" in order(title=1))); js("const a = document.createElement('div'), b = document.createElement('div'); a.id = 'app'; a.style.cssText = 'width:100%;height:100%;overflow:hidden'; b.style.cssText = 'height:100vh;display:flex'; while (document.body.firstChild) b.append(document.body.firstChild); a.append(b); document.body.append(a)"); time.sleep(6); shot("p4-ide")
    b = js("const b = document.body.getBoundingClientRect(), f = document.querySelector('footer').getBoundingClientRect(); return [b.top, innerHeight - b.bottom, f.bottom <= b.bottom + 1]"); check("WhatsApp between its bars, whole", b[0] > 50 and b[1] > 100 and b[2], str(b)); check("the consoles move", L("return $('ib').textContent") != (time.sleep(2.5), L("return $('ib').textContent"))[1])
    L("$('vendor').click()"); check("the archived, as a file of the editor", js("return window.arch") == 3)
    panel(); L("P('[data-mode=light]').click(); $('px').click()"); time.sleep(1.5); shot("p5-ide-light"); panel(); L("P('[data-mode=dark]').click()"); shot("p6-ide-panel"); L("$('px').click()")
    panel(); L("P('[data-level=base]').click(); $('px').click()"); n = write("Trabajo"); order(w="layer", js="dispatchEvent(new KeyboardEvent('keydown', {code:'KeyT', altKey:true, shiftKey:true}))"); check("the cover takes the notices off the screen", until(lambda: any(d.get("CloseNotification") == n[0]["id"] for d in desk()))); check("and the widget shows nothing", state()["covered"] and not state()["recent"]); order(w="layer", js="dispatchEvent(new KeyboardEvent('keydown', {code:'KeyT', altKey:true, shiftKey:true}))"); time.sleep(.5)
    # help, over the editor's bars
    F1 = "dispatchEvent(new KeyboardEvent('keydown', {code:'F1'}))"; order(w="layer", js=F1); check("F1 opens the help", L("return !$('help').hidden")); time.sleep(.4); shot("p9-help-ide")
    check("whole, and over everything", L("const r = $('help').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && ['hx', 'hq'].every(i => { const b = $(i).getBoundingClientRect(); return sh.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === $(i); })"))
    check("it has every card of the guide", L("return korochatGuide.keys.filter(k => !korochatHelp.keys.includes(k)).concat(korochatHelp.keys.filter(k => !korochatGuide.keys.includes(k))).join()") == "", L("return korochatGuide.keys.filter(k => !korochatHelp.keys.includes(k)).join()"))
    L("$('hq').value = 'huella TELEFONO'; $('hq').oninput({target:$('hq')})"); check("the search, without accents", L("return [...$('help').querySelectorAll('.hi')].filter(i => !i.hidden).length") == 1); L("$('hq').value = 'xyzzy'; $('hq').oninput({target:$('hq')})"); check("and when there is nothing it says so", L("return !$('hn').hidden"))
    L("$('hq').value = ''; $('hq').oninput({target:$('hq')}); $('help').querySelector('[data-card=alias]').click()"); check("from it to its card", L("return $('help').hidden && sh.querySelector('.gd').dataset.card") == "alias"); L("$('px').click()")
    panel(); L("P('[data-skin=whatsapp]').click(); P('[data-mode=light]').click(); P('[data-do=help]').click()"); time.sleep(.4); shot("p10-help"); order(w="layer", js="dispatchEvent(new KeyboardEvent('keydown', {code:'Escape'}))"); check("Escape closes it", L("return $('help').hidden")); panel(); L("P('[data-skin=ide]').click(); $('px').click()")
    # lock
    post("set-pin", {"pin": "246810"}); post("set-duress", {"pin": "777777"}); order(w="layer", js="dispatchEvent(new Event('focus'))"); time.sleep(.5); chat("Familia"); L("P('[data-do=classify]').click()"); time.sleep(.4)
    js("chat('Trabajo')"); n = write("Familia"); check("a classified chat is not named", n and n[0]["notice"] == "korochat" and "4471" not in n[0]["text"], str(n))
    panel(); L("P('[data-do=lock]').click()"); until(shut); time.sleep(.5); a = L("return $('ib').textContent"); time.sleep(2); order(w="layer", js=F1); check("no help while locked", L("return $('help').hidden")); check("the scenery rests while locked", L("return $('ib').textContent") == a); n = write("Trabajo"); check("locked, a notice says nothing", n and n[0]["notice"] == "korochat" and "4471" not in n[0]["text"], str(n)); check("nor the widget", state()["locked"] and not any(w in str(state()) for w in ("Trabajo", "Familia", "Contabilidad", "4471")), str(state())); shot("p7-ide-locked")
    pin("246810"); until(lambda: shut() is False); panel(); L("P('[data-k=who]').click(); P('[data-do=lock]').click()"); until(shut); n = write("Trabajo"); check("unless asked for who, and then without the text", n and n[0]["notice"] == "Trabajo" and "4471" not in n[0]["text"], str(n))
    js("window.N.onclick = () => window.hit = 1"); order(press=n[0]["id"]); check("pressed while locked, it waits", js("return window.hit") is None); pin("246810"); check("and its chat opens after the lock", until(lambda: js("return window.hit") == 1))
    write("Familia"); check("shining for a classified special", until(lambda: launcher()["urgent"])); panel(); L("P('[data-do=lock]').click()"); until(shut); pin("777777"); until(lambda: shut() is False); check("the duress PIN ends the shine and the number", until(lambda: not launcher()["urgent"] and launcher()["count"] == 0)); check("and a classified chat says nothing at all", write("Familia") == [] and state()["recent"] == [] and not said("TONE") and not launcher()["urgent"], str(out))
    order(w="layer", js=F1); check("under duress the help does not name what is hidden", L("return !$('help').hidden && !/coacci|clasific/i.test($('help').textContent)"), L("return ($('help').textContent.match(/.{30}(coacci|clasific).{20}/gi) || []).join(' | ')")); L("$('hx').click()")
    # tray
    panel(); L("P('[data-k=autostart]').click()"); check("starts with the session", until(lambda: os.path.exists(home + "/config/autostart/korochat.desktop"))); L("P('[data-k=autostart]').click()"); check("and no more", until(lambda: not os.path.exists(home + "/config/autostart/korochat.desktop")))
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=d=1", home + "/Mi tono; raro.mp3"], check=True); check("a sound of one's own", order(**{"tone-add": home + "/Mi tono; raro.mp3"}) == "own:Mi tono raro" and os.path.exists(home + "/korochat/tones/Mi tono raro.oga"))
    open(home + "/no.mp3", "w").write("no"); check("what is not a sound is refused", order(**{"tone-add": home + "/no.mp3"}) == "")
    saved = open(home + "/korochat/web.json").read(); check("no names kept", "Marta" not in saved and "Familia" not in saved)
    check("closed, it goes on in the tray", order(close=1) is False); n = write("Trabajo"); check("and still gives notice", len(n) == 1, str(n))
finally:
    try: app.stdin.close(); app.wait(8)
    except Exception: app.kill()
    subprocess.run(["fuser", "-k", f"{LOCAL}/tcp"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); shutil.rmtree(home, ignore_errors=True)
print("all good" if not bad else f"{bad} bad"); sys.exit(bad > 0)
