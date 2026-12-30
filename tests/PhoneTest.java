package io.github.jose00735.korochat;

import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.security.*;
import java.security.spec.ECGenParameterSpec;
import org.json.JSONObject;

/** The phone app's own Link against a real agent; only the fingerprint chip is replaced.   tests/phone.sh */
public class PhoneTest {
    static String key; static int port;
    static JSONObject post(String what, JSONObject q) throws Exception {
        return new JSONObject(HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build().send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/" + what)).header("X-Korochat", key).POST(HttpRequest.BodyPublishers.ofString(q.toString())).build(), HttpResponse.BodyHandlers.ofString()).body());
    }
    static void check(String w, boolean ok) { System.out.println((ok ? "ok   " : "BAD  ") + w); if (!ok) System.exit(1); }
    static JSONObject until(Link l, String k) throws Exception { for (int i = 0; i < 20; i++) { JSONObject v = l.hear(3000); if (v != null && v.has(k)) return v; } throw new Exception("no " + k); }

    public static void main(String[] a) throws Exception {
        port = Integer.parseInt(a[1]); key = new JSONObject(Files.readString(Path.of(a[0]))).getString("window");
        String link = post("pair", new JSONObject()).getString("link");
        Link.Computer pc = Link.Computer.read(link);
        check("reads the code: " + pc.hosts.length + " address(es)", pc.name.length() > 0 && pc.secret.length() == 32);
        for (String bad : new String[] {"", "https://example.org", "korochat://pair", "korochat://pair?v=2&i=a&n=b&s=c&h=d&p=1"}) try { Link.Computer.read(bad); check("bad code refused: " + bad, false); } catch (java.io.IOException e) { }
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC"); g.initialize(new ECGenParameterSpec("secp256r1")); KeyPair k = g.generateKeyPair();
        // One right address among many wrong ones, as when it looks through the house
        String[] hosts = new String[40]; for (int i = 0; i < 40; i++) hosts[i] = "127.0.0." + (i + 2); hosts[33] = "127.0.0.1";
        try (Link l = Link.connect(pc, hosts, "phone-java", 1000)) { check("finds the computer", l != null); l.pair(Link.b64(k.getPublic().getEncoded()), "Móvil de prueba"); }
        check("paired", post("status", new JSONObject()).getJSONArray("names").getJSONObject(0).getString("name").equals("Móvil de prueba"));
        try (Link l = Link.connect(pc, new String[] {"127.0.0.1"}, "phone-java", 1000)) {
            l.login(); until(l, "idle");
            String id = post("ask", new JSONObject()).getString("id");
            JSONObject v = until(l, "ask");
            check("the question is genuine", l.genuine(v) && v.getString("who").equals("korochat"));
            check("a changed question is noticed", !l.genuine(new JSONObject(v.toString()).put("who", "WhatsApp Web")));
            Signature s = Signature.getInstance("SHA256withECDSA"); s.initSign(k.getPrivate()); s.update(l.message(v)); l.open(s.sign());
            check("opens", until(l, "opened").getBoolean("opened") && post("wait", new JSONObject().put("id", id)).getString("state").equals("open"));
            int n = post("status", new JSONObject()).getInt("locked"); l.lock(); until(l, "locked");
            check("locks", post("status", new JSONObject()).getInt("locked") == n + 1);
        }
        pc.secret = "x".repeat(32);
        try (Link l = Link.connect(pc, new String[] {"127.0.0.1"}, "phone-java", 1000)) { l.login(); check("wrong secret refused", false); } catch (Link.Refused e) { check("wrong secret refused", true); }
        System.out.println("all good");
    }
}
