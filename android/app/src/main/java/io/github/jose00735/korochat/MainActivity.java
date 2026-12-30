package io.github.jose00735.korochat;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;
import java.io.IOException;
import java.net.Inet4Address;
import java.security.GeneralSecurityException;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import org.json.JSONObject;

/** While it is on the screen it is connected to the computer, and a fingerprint opens what asks for it. */
public final class MainActivity extends Activity {
    private static final String KEY = "open";
    private SharedPreferences kept;
    private TextView title, text;
    private Button main, second, lock;
    private volatile boolean here;
    private Thread worker;
    private volatile Link link;
    private JSONObject asked;          // only on the screen's thread
    private CancellationSignal prompt; // the fingerprint question that is showing

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        kept = getSharedPreferences("korochat", MODE_PRIVATE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        LinearLayout v = new LinearLayout(this);
        v.setOrientation(LinearLayout.VERTICAL); v.setGravity(Gravity.CENTER); v.setPadding(dp(28), dp(40), dp(28), dp(28));
        v.setFitsSystemWindows(true);
        ImageView icon = new ImageView(this); icon.setImageResource(R.mipmap.icon); v.addView(icon, dp(112), dp(112));
        title = words(26, Color.WHITE); text = words(16, 0xFFA9B4C6);
        v.addView(title); v.addView(text);
        main = button(0xFF3DDC84, 0xFF07130B); second = button(0xFF1F2937, Color.WHITE); lock = button(0xFF1F2937, Color.WHITE);
        lock.setText("Bloquear el computador ahora"); lock.setOnClickListener(x -> later(() -> { Link l = link; if (l != null) l.lock(); }));
        for (Button x : new Button[] {main, lock, second}) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, dp(54)); p.topMargin = dp(12); v.addView(x, p); }
        setContentView(v);
        fromLink(getIntent());
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); fromLink(i); }
    @Override protected void onResume() { super.onResume(); start(); }
    /** The fingerprint question itself does not stop the activity; leaving does. */
    @Override protected void onStop() { super.onStop(); stop(); }

    private void start() {
        if (worker != null) return;
        if (!kept.contains("pc")) { unpaired(); return; }
        here = true;
        worker = new Thread(this::work, "korochat"); worker.start();
    }
    private void stop() {
        here = false;
        if (worker != null) worker.interrupt();
        worker = null;
        Link l = link; link = null;
        if (l != null) later(l::close);
        dismiss();
    }

    /* ---------- pairing ---------- */
    private void unpaired() {
        int can = getSystemService(BiometricManager.class).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        boolean ok = can == BiometricManager.BIOMETRIC_SUCCESS;
        show("Vincula tu computador", ok ? "En korochat, en el computador, abre «Bloqueo» y pulsa «Vincular un teléfono». Luego lee el código. Los dos deben estar en el mismo Wi-Fi."
            : "Este teléfono no tiene una huella guardada. Agrégala en los ajustes del sistema y vuelve.", ok ? "Leer el código" : null, "Pegar el enlace", false);
        main.setOnClickListener(x -> new IntentIntegrator(this).setDesiredBarcodeFormats(IntentIntegrator.QR_CODE).setPrompt("Apunta al código de korochat").setBeepEnabled(false).setOrientationLocked(false).initiateScan());
        second.setOnClickListener(x -> {
            ClipData c = getSystemService(ClipboardManager.class).getPrimaryClip();
            pair(c == null || c.getItemCount() == 0 ? "" : String.valueOf(c.getItemAt(0).coerceToText(this)));
        });
        if (!ok) second.setVisibility(Button.GONE);
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        IntentResult r = IntentIntegrator.parseActivityResult(request, result, data);
        if (r != null && r.getContents() != null) pair(r.getContents()); else super.onActivityResult(request, result, data);
    }
    private void fromLink(Intent i) {
        if (i == null || i.getData() == null) return;
        String s = i.getDataString(); i.setData(null);
        // Any page may hold such a link: a person has to agree.
        new AlertDialog.Builder(this).setTitle("¿Vincular este teléfono?").setMessage("Hazlo solo si acabas de abrir el código en tu propio computador.")
            .setPositiveButton("Vincular", (d, w) -> pair(s)).setNegativeButton("Cancelar", null).show();
    }
    private void pair(String s) {
        final Link.Computer pc;
        try { pc = Link.Computer.read(s); } catch (IOException e) { say("Ese no es un código de korochat."); return; }
        stop();
        show("Vinculando…", "Buscando a " + pc.name + " en el Wi-Fi.", null, null, false);
        later(() -> {
            String phone = kept.getString("phone", null);
            if (phone == null) { byte[] b = new byte[12]; new SecureRandom().nextBytes(b); phone = Link.b64(b); }
            String problem = null;
            try (Link l = Link.connect(pc, pc.hosts, phone, 4000)) {
                if (l == null) problem = "No encuentro el computador. Revisa que los dos estén en el mismo Wi-Fi y que el cortafuegos deje pasar el puerto " + pc.port + ".";
                else {
                    l.pair(Link.b64(newKey()), Build.MANUFACTURER + " " + Build.MODEL);
                    kept.edit().putString("phone", phone).putString("pc", pc.id).putString("name", pc.name).putString("secret", pc.secret).putString("hosts", l.host()).putInt("port", pc.port).commit();
                }
            } catch (Link.Refused e) { problem = "El código ya se usó o venció. Pide uno nuevo en el computador.";
            } catch (GeneralSecurityException e) { problem = "El teléfono no pudo crear la llave: " + e.getMessage();
            } catch (IOException | InterruptedException e) { problem = "Se cortó la conexión. Inténtalo otra vez."; }
            final String p = problem;
            runOnUiThread(() -> { if (p != null) { unpaired(); say(p); } else start(); });
        });
    }
    /** It never leaves the phone's security chip, and each use needs a fingerprint. */
    private byte[] newKey() throws GeneralSecurityException {
        for (boolean chip : new boolean[] {true, false}) try {
            KeyPairGenerator g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
            g.initialize(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_SIGN).setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1")).setDigests(KeyProperties.DIGEST_SHA256)
                .setUserAuthenticationRequired(true).setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG).setInvalidatedByBiometricEnrollment(true)
                .setIsStrongBoxBacked(chip).build());
            return g.generateKeyPair().getPublic().getEncoded();
        } catch (GeneralSecurityException | RuntimeException e) { if (!chip) throw e instanceof GeneralSecurityException ? (GeneralSecurityException) e : new GeneralSecurityException(e); }
        throw new GeneralSecurityException("no key");
    }

    /* ---------- connected ---------- */
    private void work() {
        Link.Computer pc = new Link.Computer();
        pc.id = kept.getString("pc", ""); pc.name = kept.getString("name", ""); pc.secret = kept.getString("secret", ""); pc.port = kept.getInt("port", 0);
        String phone = kept.getString("phone", "");
        Thread me = Thread.currentThread();
        boolean wide = false;
        while (here && worker == me) {
            runOnUiThread(() -> { if (worker == me) waiting("Buscando a " + pc.name + "…", "Deja el computador encendido y en este mismo Wi-Fi.", false); });
            Link l = null;
            try {
                l = Link.connect(pc, wide ? neighbours() : kept.getString("hosts", "").split(","), phone, wide ? 900 : 1500);
                // The house's router may have given it another address: then the whole house is asked.
                wide = l == null && !wide;
                if (l == null) { if (!wide) Thread.sleep(2500); continue; }
                l.login();
                kept.edit().putString("hosts", l.host()).apply();
                link = l;
                while (here && worker == me) {
                    JSONObject v = l.hear(45000);
                    if (v == null) break; // the computer speaks every 20 seconds
                    Link now = l;
                    if (v.has("ask")) { if (l.genuine(v)) runOnUiThread(() -> { if (worker == me) ask(now, v); }); }
                    else if (v.optBoolean("idle")) runOnUiThread(() -> { if (worker == me) { asked = null; dismiss(); waiting("Conectado a " + pc.name, "Cuando korochat o WhatsApp Web se bloqueen, aquí te pediré la huella.", true); } });
                    else if (v.has("ok") && !v.optBoolean("ok")) throw new Link.Refused();
                }
            } catch (Link.Refused e) {
                runOnUiThread(() -> { if (worker == me) { stop(); kept.edit().remove("pc").remove("secret").apply(); unpaired(); say("El computador ya no reconoce este teléfono. Vincúlalo otra vez."); } });
                return;
            } catch (InterruptedException e) { return;
            } catch (IOException ignored) {
            } finally { if (link == l) link = null; if (l != null) l.close(); }
            runOnUiThread(() -> { if (worker == me) { asked = null; dismiss(); } });
        }
    }
    private void waiting(String t, String s, boolean on) {
        show(t, s, null, "Desvincular", on);
        second.setOnClickListener(x -> new AlertDialog.Builder(this).setTitle("¿Desvincular?").setMessage("Este teléfono ya no podrá abrir korochat. Quítalo también en el computador, en «Bloqueo».")
            .setPositiveButton("Desvincular", (d, w) -> { stop(); kept.edit().remove("pc").remove("secret").apply(); try { KeyStore k = KeyStore.getInstance("AndroidKeyStore"); k.load(null); k.deleteEntry(KEY); } catch (Exception ignored) { } unpaired(); }).setNegativeButton("Cancelar", null).show());
    }
    private void ask(Link l, JSONObject v) {
        dismiss(); asked = v;
        show("¿Abrir " + v.optString("who") + "?", "En " + kept.getString("name", ""), "Usar la huella", null, false);
        main.setOnClickListener(x -> finger(l, v));
        finger(l, v);
    }
    private void finger(Link l, JSONObject v) {
        if (asked != v || prompt != null) return;
        final Signature s;
        try {
            KeyStore k = KeyStore.getInstance("AndroidKeyStore"); k.load(null);
            s = Signature.getInstance("SHA256withECDSA"); s.initSign((PrivateKey) k.getKey(KEY, null));
        } catch (KeyPermanentlyInvalidatedException e) { say("Cambiaron las huellas de este teléfono, y por seguridad la llave se borró. Entra con el PIN de respaldo y vincula el teléfono otra vez."); return;
        } catch (GeneralSecurityException | IOException e) { say("No pude usar la llave: " + e.getMessage()); return; }
        CancellationSignal c = prompt = new CancellationSignal();
        new BiometricPrompt.Builder(this).setTitle("Abrir " + v.optString("who")).setSubtitle("En " + kept.getString("name", "")).setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .setNegativeButton("Cancelar", getMainExecutor(), (d, w) -> { if (prompt == c) prompt = null; }).build()
            .authenticate(new BiometricPrompt.CryptoObject(s), c, getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) {
                    if (prompt == c) prompt = null;
                    if (asked != v) return;
                    asked = null;
                    later(() -> { try { Signature done = r.getCryptoObject().getSignature(); done.update(l.message(v)); l.open(done.sign()); } catch (GeneralSecurityException e) { runOnUiThread(() -> say("No pude firmar: " + e.getMessage())); } });
                }
                @Override public void onAuthenticationError(int code, CharSequence why) { if (prompt == c) prompt = null; if (code != BiometricPrompt.BIOMETRIC_ERROR_CANCELED && code != BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED) text.setText(why); }
            });
    }
    private void dismiss() { CancellationSignal c = prompt; prompt = null; if (c != null) c.cancel(); }

    /** The addresses of this Wi-Fi, at most 254. */
    private String[] neighbours() {
        ConnectivityManager m = getSystemService(ConnectivityManager.class);
        for (Network n : m.getAllNetworks()) {
            NetworkCapabilities c = m.getNetworkCapabilities(n); LinkProperties p = m.getLinkProperties(n);
            if (c == null || p == null || !(c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))) continue;
            for (LinkAddress a : p.getLinkAddresses()) if (a.getAddress() instanceof Inet4Address) {
                String me = a.getAddress().getHostAddress(), base = me.substring(0, me.lastIndexOf('.') + 1);
                String[] all = new String[254];
                for (int i = 0; i < 254; i++) all[i] = base + (i + 1);
                return all;
            }
        }
        return new String[0];
    }

    /* ---------- small things ---------- */
    private interface Work { void run() throws IOException; }
    private void later(Work w) { new Thread(() -> { try { w.run(); } catch (IOException ignored) { } }).start(); }
    private void say(String s) { if (!isFinishing()) new AlertDialog.Builder(this).setMessage(s).setPositiveButton("Entendido", null).show(); }
    private void show(String t, String s, String a, String b, boolean canLock) {
        title.setText(t); text.setText(s);
        main.setVisibility(a == null ? Button.GONE : Button.VISIBLE); main.setText(a);
        second.setVisibility(b == null ? Button.GONE : Button.VISIBLE); second.setText(b);
        lock.setVisibility(canLock ? Button.VISIBLE : Button.GONE);
    }
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private TextView words(int size, int color) {
        TextView v = new TextView(this); v.setTextSize(size); v.setTextColor(color); v.setGravity(Gravity.CENTER); v.setPadding(0, dp(16), 0, 0); return v;
    }
    private Button button(int back, int front) {
        Button b = new Button(this); b.setAllCaps(false); b.setTextSize(16); b.setTextColor(front);
        GradientDrawable g = new GradientDrawable(); g.setColor(back); g.setCornerRadius(dp(8)); b.setBackground(g); return b;
    }
}
