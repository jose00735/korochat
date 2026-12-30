package io.github.jose00735.korochat;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONException;
import org.json.JSONObject;

/** What is said with the computer (agent/src/phone.rs). It knows nothing of Android, so that it can be tested on a computer. */
final class Link implements AutoCloseable {
    /** What the QR code says. */
    static final class Computer {
        String id, name, secret;
        String[] hosts;
        int port;

        static Computer read(String link) throws IOException {
            try {
                URI u = URI.create(link.trim().replace(" ", "%20"));
                if (!"korochat".equals(u.getScheme()) || !"pair".equals(u.getHost())) throw new IOException("link");
                Map<String, String> q = new HashMap<>();
                for (String p : u.getRawQuery().split("&")) {
                    int i = p.indexOf('=');
                    if (i > 0) q.put(p.substring(0, i), URLDecoder.decode(p.substring(i + 1), "UTF-8"));
                }
                Computer c = new Computer();
                c.id = q.get("i"); c.name = q.get("n"); c.secret = q.get("s");
                c.hosts = q.get("h").split(","); c.port = Integer.parseInt(q.get("p"));
                if (!"1".equals(q.get("v")) || c.id == null || c.name == null || c.secret == null || c.secret.length() < 20) throw new IOException("link");
                return c;
            } catch (RuntimeException e) { throw new IOException("link"); }
        }
    }
    static final class Refused extends IOException { Refused() { super("refused"); } }

    private final Socket socket;
    private final BufferedInputStream in;
    private final ByteArrayOutputStream half = new ByteArrayOutputStream();
    private final Computer pc;
    private final String phone;
    private final String hello;

    private Link(Socket s, Computer pc, String phone) throws IOException {
        socket = s; this.pc = pc; this.phone = phone;
        in = new BufferedInputStream(s.getInputStream());
        JSONObject h = hear(5000);
        if (h == null || !pc.id.equals(h.optString("pc"))) throw new IOException("another computer");
        hello = h.optString("nonce");
    }

    /** Tries each address at the same time; the first that is this computer wins. Null if none is. */
    static Link connect(Computer pc, String[] hosts, String phone, int patience) throws InterruptedException {
        AtomicReference<Link> found = new AtomicReference<>();
        ExecutorService all = Executors.newFixedThreadPool(Math.min(64, Math.max(1, hosts.length)));
        for (String host : hosts) all.execute(() -> {
            if (found.get() != null) return;
            Socket s = new Socket();
            try {
                s.connect(new InetSocketAddress(host, pc.port), patience);
                s.setTcpNoDelay(true);
                Link l = new Link(s, pc, phone);
                if (!found.compareAndSet(null, l)) l.close();
            } catch (IOException | RuntimeException e) { try { s.close(); } catch (IOException ignored) { } }
        });
        all.shutdown();
        while (found.get() == null && !all.awaitTermination(50, TimeUnit.MILLISECONDS)) { }
        return found.get();
    }

    void pair(String key, String name) throws IOException {
        greet(object("phone", phone, "key", key, "name", name, "mac", mac(pc.secret, "pair", hello, phone, key, name)));
    }
    void login() throws IOException { greet(object("phone", phone, "mac", mac(pc.secret, "hello", hello, phone))); }
    private void greet(JSONObject o) throws IOException {
        say(o);
        JSONObject r = hear(8000);
        if (r == null) throw new IOException("no answer");
        if (!r.optBoolean("ok")) throw new Refused();
        if (!same(r.optString("mac"), mac(pc.secret, "pc", hello, phone))) throw new IOException("not the computer that was paired");
    }

    /** Null: nothing yet. */
    JSONObject hear(int most) throws IOException {
        long until = System.nanoTime() + most * 1_000_000L;
        while (true) {
            int left = (int) ((until - System.nanoTime()) / 1_000_000L);
            if (left <= 0) return null;
            socket.setSoTimeout(left);
            int b;
            try { b = in.read(); } catch (SocketTimeoutException e) { return null; }
            if (b < 0) throw new IOException("closed");
            if (b == '\n') {
                String l = new String(half.toByteArray(), StandardCharsets.UTF_8);
                half.reset();
                try { return new JSONObject(l); } catch (JSONException e) { throw new IOException("not JSON"); }
            }
            half.write(b);
            if (half.size() > 8192) throw new IOException("too long");
        }
    }
    /** Is the question really from the paired computer? */
    boolean genuine(JSONObject ask) { return same(ask.optString("mac"), mac(pc.secret, "ask", ask.optString("ask"), ask.optString("who"))); }
    /** What the fingerprint allows signing: this computer, this once, this phone, and what opens. */
    byte[] message(JSONObject ask) {
        return String.join("\n", "korochat-open-1", pc.id, ask.optString("ask"), phone, ask.optString("who")).getBytes(StandardCharsets.UTF_8);
    }
    void open(byte[] signature) throws IOException { say(object("open", b64(signature))); }
    void lock() throws IOException { say(object("lock", mac(pc.secret, "lock", pc.id))); }
    String host() { return socket.getInetAddress().getHostAddress(); }

    private synchronized void say(JSONObject o) throws IOException {
        socket.getOutputStream().write((o + "\n").getBytes(StandardCharsets.UTF_8));
    }
    @Override public void close() { try { socket.close(); } catch (IOException ignored) { } }

    static JSONObject object(String... kv) {
        JSONObject o = new JSONObject();
        try { for (int i = 0; i < kv.length; i += 2) o.put(kv[i], kv[i + 1]); } catch (JSONException e) { throw new IllegalStateException(e); }
        return o;
    }
    static String b64(byte[] b) { return Base64.getUrlEncoder().withoutPadding().encodeToString(b); }
    static String mac(String secret, String... parts) {
        try {
            Mac m = Mac.getInstance("HmacSHA256");
            m.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return b64(m.doFinal(String.join("\n", parts).getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException e) { throw new IllegalStateException(e); }
    }
    private static boolean same(String a, String b) { return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8)); }
}
