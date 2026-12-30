#!/usr/bin/env python3
"""Runs the agent with an empty folder and ports of its own, and plays the phone, the window, the overlay and a cheat.
   tests/agent.py <korochat-agent>"""
import base64, hashlib, hmac, json, os, socket, subprocess, sys, tempfile, threading, time, urllib.error, urllib.parse, urllib.request

def free():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p
PHONE, LOCAL = free(), free()
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
mac = lambda secret, *p: b64(hmac.new(secret.encode(), "\n".join(p).encode(), hashlib.sha256).digest())
def ssl(*a, given=None): return subprocess.run(["openssl", *a], input=given, capture_output=True, check=True).stdout
home = tempfile.mkdtemp()
def new_key():
    f = tempfile.mktemp(dir=home, suffix=".pem"); ssl("ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", f); return f
spki = lambda k: b64(ssl("pkey", "-in", k, "-pubout", "-outform", "DER"))
bad = 0
def check(what, ok):
    global bad
    print("ok  " if ok else "BAD ", what); bad += not ok

def post(path, key, body=None, host=None):
    r = urllib.request.Request(f"http://127.0.0.1:{LOCAL}/{path}", json.dumps(body or {}).encode(), {"X-Korochat": key})
    if host: r.add_header("Host", host)
    try: return json.load(urllib.request.urlopen(r, timeout=30))
    except urllib.error.HTTPError as e: return {"status": e.code}

class Phone:
    def __init__(self, id, key): self.id, self.key, self.secret = id, key, ""
    def connect(self):
        self.s = socket.create_connection(("127.0.0.1", PHONE), 5); self.f = self.s.makefile("r")
        self.hello = self.hear(); return self
    def hear(self, want=None):
        self.s.settimeout(6)
        while True:
            line = self.f.readline()
            if not line: return None
            v = json.loads(line)
            if want is None or want in v: return v
    def say(self, **v): self.s.sendall((json.dumps(v) + "\n").encode())
    def pair(self, secret):
        self.secret = secret; self.connect(); k = spki(self.key)
        self.say(phone=self.id, key=k, name="Test", mac=mac(secret, "pair", self.hello["nonce"], self.id, k, "Test")); return self.hear()
    def login(self):
        self.connect(); self.say(phone=self.id, mac=mac(self.secret, "hello", self.hello["nonce"], self.id)); return self.hear()
    def sign(self, ask, key=None, who=None):
        m = "\n".join(["korochat-open-1", self.hello["pc"], ask["ask"], self.id, who or ask["who"]])
        return b64(ssl("dgst", "-sha256", "-sign", key or self.key, given=m.encode()))

env = dict(os.environ, HOME=home, XDG_DATA_HOME=home, XDG_CONFIG_HOME=home, KOROCHAT_PHONE_PORT=str(PHONE), KOROCHAT_LOCAL_PORT=str(LOCAL))
agent = subprocess.Popen([sys.argv[1]], env=env)
try:
    files = []
    for _ in range(50):
        files = [os.path.join(d, f) for d, _, n in os.walk(home) for f in n if f == "lock.json"]
        try: socket.create_connection(("127.0.0.1", LOCAL), 1).close(); socket.create_connection(("127.0.0.1", PHONE), 1).close(); break
        except OSError: time.sleep(.1)
    keys = json.load(open(files[0])); W, O = keys["window"], keys["overlay"]
    check("the keys are only for the user", os.stat(files[0]).st_mode & 0o77 == 0)
    check("without the key: refused", post("status", "x")["status"] == 403)
    check("a page with a name of its own: refused", post("status", W, host="evil.example")["status"] == 403)
    check("the overlay cannot pair phones or change the PIN", post("pair", O)["status"] == 403 and post("set-pin", O, {"pin": "123456"})["status"] == 403)
    check("nothing is set at first", post("status", O)["set"] is False)

    p = Phone("phone-one", new_key())
    check("pairing without a code on the screen: refused", p.pair("guess") == {"ok": False})
    link = post("pair", W)["link"]; secret = urllib.parse.parse_qs(urllib.parse.urlsplit(link).query)["s"][0]
    check("pairing with a wrong code: refused", Phone("phone-two", new_key()).pair("guess") == {"ok": False})
    r = p.pair(secret)
    check("pairing, and the computer proves who it is", r["ok"] and r["mac"] == mac(secret, "pc", p.hello["nonce"], p.id))
    check("the code works once", Phone("phone-two", new_key()).pair(secret) == {"ok": False})
    check("the window sees the phone", post("pairing", W)["done"] == "Test" and post("status", W)["names"][0]["name"] == "Test")
    p.s.close(); check("the phone comes back", p.login()["ok"])

    def wait(id, out): out.append(post("wait", O, {"id": id}))
    id = post("ask", O)["id"]; out = []; t = threading.Thread(target=wait, args=(id, out)); t.start()
    a = p.hear("ask")
    check("the phone is told what wants to open", a["who"] == "WhatsApp Web" and a["mac"] == mac(secret, "ask", a["ask"], a["who"]))
    p.say(open=p.sign(a, new_key())); check("another key: refused", p.hear("opened") == {"opened": False})
    b = p.hear("ask"); check("a wrong try spends the number", b["ask"] != a["ask"])
    p.say(open=p.sign(a)); check("an old signature: refused", p.hear("opened") == {"opened": False})
    b = p.hear("ask"); p.say(open=p.sign(b, who="korochat")); check("a signature for something else: refused", p.hear("opened") == {"opened": False})
    check("still closed", not out)
    b = p.hear("ask"); began = time.time(); p.say(open=p.sign(b)); check("the right signature opens", p.hear("opened") == {"opened": True})
    t.join(5); check(f"and whoever asked knows at once ({time.time()-began:.2f} s)", out == [{"state": "open"}])
    check("an ask opens once", post("wait", O, {"id": id}) == {"state": "gone"})

    out = []; n = post("status", O)["locked"]; t = threading.Thread(target=lambda: out.append(post("watch", O, {"locked": n}))); t.start(); time.sleep(.2)
    p.say(lock=mac(secret, "lock", p.hello["pc"])); t.join(5); check("lock from the phone", out == [{"locked": n + 1}])

    check("a short PIN: refused", post("set-pin", W, {"pin": "123"})["status"] == 400)
    post("set-pin", W, {"pin": "246810"}); id = post("ask", W)["id"]
    check("the PIN opens", post("pin", W, {"id": id, "pin": "246810"})["open"] and post("wait", W, {"id": id}) == {"state": "open"})
    check("the duress PIN must be another one", post("set-duress", W, {"pin": "246810"})["status"] == 400)
    post("set-duress", W, {"pin": "135790"}); id = post("ask", O)["id"]; got = []; t = threading.Thread(target=wait, args=(id, got)); t.start(); time.sleep(.2)
    check("the duress PIN opens, and says which", post("pin", O, {"id": id, "pin": "135790"}) == {"open": True, "cover": True}); t.join(5); check("also to who was waiting", got == [{"state": "open", "cover": True}], ) 
    check("the overlay is not told that there is one", "duress" not in post("status", O))
    out = []; ts = [threading.Thread(target=lambda: out.append(post("pin", O, {"id": "x", "pin": "000000"}))) for _ in range(12)]
    [t.start() for t in ts]; [t.join() for t in ts]
    check("guessing the PIN soon has to wait, also the right one", post("pin", W, {"id": "x", "pin": "246810"}).get("wait", 0) > 20)
    kept = open(files[0]).read(); check("the PIN is not kept as it is", "246810" not in kept)

    post("unpair", W, {"id": p.id}); check("a removed phone is put out", p.hear("ok") == {"ok": False})
    p.s.close(); check("and does not come back", p.login() == {"ok": False})
    s = socket.create_connection(("127.0.0.1", PHONE)); s.sendall(b"x" * 9000)
    check("rubbish does not break it", post("status", W)["set"] is True)
    check("a second agent leaves", subprocess.run([sys.argv[1]], env=env, stderr=subprocess.DEVNULL, timeout=5).returncode == 3)
finally:
    agent.kill()
    import shutil; shutil.rmtree(home)
print("all good" if not bad else f"{bad} bad"); sys.exit(bool(bad))
