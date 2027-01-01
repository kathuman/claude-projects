package com.kathuman.worldradiomap;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.view.KeyEvent;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.mediarouter.app.SystemOutputSwitcherDialogController;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows the website's own files, packed into the app, and connects them to Android: background play, files, links. */
public class MainActivity extends Activity {
    static final String TAG = "WorldRadioMap", SITE = "https://kathuman.github.io/claude-projects/world-radio-map/";
    private static final int PICK = 1, SAVE = 2;
    static MainActivity current;
    private WebView web;
    private CastLink cast;
    private ValueCallback<Uri[]> picked;
    private String toSave;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        current = this;
        web = new WebView(this);
        web.setBackgroundColor(0xff0a2f52);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);                                       // favourites and the problem record
        s.setMediaPlaybackRequiresUserGesture(false);                       // "next" on the lock screen
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);      // stations that only stream over http
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        // Only our own page, in the main frame, may give orders. WebView checks the address itself.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))
            WebViewCompat.addWebMessageListener(web, "RadioAndroid", Collections.singleton("https://kathuman.github.io"), (v, m, origin, main, reply) -> { if (main && m.getData() != null) order(m.getData()); });
        else say(R.string.webview);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                WebResourceResponse p = packed(r.getUrl());
                if (p == null && !own(r.getUrl()) && inside(r.getUrl().getHost())) { Log.w(TAG, "refused: an address inside the home network"); p = nothing(403, "Refused"); }
                return p;
            }
            /** Android may end the web page's own process, for memory or an update. Unhandled, that would close the app: start afresh instead. */
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                Log.w(TAG, "page process gone, crashed: " + d.didCrash());
                if (web != null) { web.destroy(); web = null; }
                PlayerService.hide(MainActivity.this);
                recreate();
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {   // links open in the browser, so the radio plays on
                if (!r.isForMainFrame()) return false;
                String scheme = String.valueOf(r.getUrl().getScheme());
                if (scheme.equals("http") || scheme.equals("https")) open(Intent.ACTION_VIEW, r.getUrl());
                else if (scheme.equals("mailto") || scheme.equals("sms")) open(Intent.ACTION_SENDTO, r.getUrl());   // the person still picks who, and sends
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) { Log.i(TAG, "page: " + m.message()); return true; }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picked != null) picked.onReceiveValue(null);
                picked = cb;
                start(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK);
                return true;
            }
        });
        cast = new CastLink(this);
        web.loadUrl(SITE);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 0);
    }

    /** The page's files come from the app; everything else (stations, directory, fonts) from the network. */
    private WebResourceResponse packed(Uri u) {
        String url = u.toString();
        if (!url.startsWith(SITE)) return null;
        String p = u.getPath().substring(Uri.parse(SITE).getPath().length());
        if (p.isEmpty()) p = "index.html";
        String type = p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "application/json";
        try { return new WebResourceResponse(type, "utf-8", getAssets().open("web/" + p)); } catch (IOException e) { return nothing(404, "Not found"); }   // never fetched from the site instead
    }
    private static WebResourceResponse nothing(int code, String why) { return new WebResourceResponse("text/plain", "utf-8", code, why, Collections.emptyMap(), new ByteArrayInputStream(new byte[0])); }

    /** The app's own services. Some company networks give these public names an inside address; over https the certificate still proves who answers. */
    private static boolean own(Uri u) {
        return "https".equals(u.getScheme()) && u.getHost() != null && u.getHost().matches("api\\.github\\.com|[a-z0-9]+\\.api\\.radio-browser\\.info|fonts\\.(googleapis|gstatic)\\.com");
    }

    /** Does this name lead to the phone itself or into the home network? The page checks addresses; this also catches names that point there. */
    private static boolean inside(String host) {
        if (host == null || host.isEmpty()) return false;
        try {
            for (InetAddress a : InetAddress.getAllByName(host)) {
                byte[] b = a.getAddress();
                if (a.isLoopbackAddress() || a.isAnyLocalAddress() || a.isLinkLocalAddress() || a.isSiteLocalAddress() || a.isMulticastAddress()
                    || (b.length == 4 && (b[0] & 255) == 100 && (b[1] & 192) == 64) || (b.length == 16 && (b[0] & 254) == 252)) return true;
            }
        } catch (UnknownHostException | RuntimeException e) { return false; }   // it will not load anyway
        return false;
    }

    private void open(String action, Uri u) {
        try { startActivity(new Intent(action, u)); } catch (ActivityNotFoundException e) { say(R.string.no_link_app); }
    }
    private void start(Intent i, int code) {
        try { startActivityForResult(i, code); } catch (ActivityNotFoundException e) {
            say(R.string.no_file_app);
            if (code == PICK && picked != null) { picked.onReceiveValue(null); picked = null; }
        }
    }
    private void say(int id) { Toast.makeText(this, PlayerService.text(this, id), Toast.LENGTH_LONG).show(); }

    /** Runs one of the page's own actions: toggle, stop, next or prev. */
    void page(String action) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.radioApp&&radioApp." + action + "()", null); }); }

    /** Calls a function of the page with these texts. */
    void call(String function, String... values) {
        StringBuilder js = new StringBuilder("window.radioApp&&" + (function.contains(".") ? "" : "window.") + function + "(");
        for (int i = 0; i < values.length; i++) js.append(i > 0 ? "," : "").append(JSONObject.quote(values[i]));
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js.append(")").toString(), null); });
    }

    /** The volume keys work the speaker while casting. */
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if ((k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN) && cast != null
            && cast.volume(e.getAction() == KeyEvent.ACTION_DOWN ? (k == KeyEvent.KEYCODE_VOLUME_UP ? .05 : -.05) : 0, true)) return true;
        return super.dispatchKeyEvent(e);
    }

    /** An order from the page: ["name", values...]. Anything unknown or malformed is ignored. */
    private void order(String text) {
        try {
            JSONArray a = new JSONArray(text);
            switch (a.getString(0)) {
                case "state": PlayerService.show(this, a.getString(1), a.getString(2), a.getString(3)); Log.i(TAG, "state: " + a.getString(1)); break;
                case "lang": PlayerService.speak(a.getString(1)); break;
                case "share":
                    startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, "World Radio Map").putExtra(Intent.EXTRA_TEXT, a.getString(1)), null));
                    break;
                case "save":
                    toSave = a.getString(2);
                    start(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, "world-radio-backup.json"), SAVE);
                    break;
                case "output": {                                            // Android's own picker: this phone, Bluetooth speakers, headphones
                    boolean shown = SystemOutputSwitcherDialogController.showDialog(this);
                    Log.i(TAG, "output picker: " + shown);
                    if (!shown) settings();
                    break;
                }
                case "bluetooth": settings(); break;
                case "castReady": cast.tell(); break;
                case "castChoose": cast.choose(); break;
                case "castEnd": cast.end(); break;
                case "castStop": cast.stop(); break;
                case "castVolume": cast.volume(a.getDouble(1), false); break;
                case "castLoad": if (a.getString(1).matches("(?i)https?://.+")) cast.load(a.getString(1), a.getString(2), a.getString(3), a.getString(4)); break;
                default: Log.w(TAG, "unknown order");
            }
        } catch (JSONException | ActivityNotFoundException e) { Log.w(TAG, "order ignored: " + e.getClass().getSimpleName()); }
    }

    /** Test builds only: plays an address past the page's own check, to see that the app refuses it too. */
    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        String u = BuildConfig.DEBUG ? i.getStringExtra("play") : null;
        if (u != null) web.evaluateJavascript("window.testAudio=new Audio(" + JSONObject.quote(u) + ");testAudio.play().catch(()=>{});fetch(" + JSONObject.quote(u) + ").catch(()=>{})", null);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        Uri u = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == PICK && picked != null) {
            picked.onReceiveValue(u == null ? null : new Uri[]{u});
            picked = null;
        } else if (code == SAVE && u != null && toSave != null) {
            try (OutputStream o = getContentResolver().openOutputStream(u)) {
                o.write(toSave.getBytes(StandardCharsets.UTF_8));
                say(R.string.saved);
            } catch (IOException | RuntimeException e) { say(R.string.not_saved); }
            toSave = null;
        }
    }

    private void settings() {
        try { startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)); } catch (ActivityNotFoundException e) { say(R.string.open_bluetooth); }
    }

    @Override public void onBackPressed() { moveTaskToBack(true); }         // keep playing

    @Override protected void onDestroy() {
        PlayerService.hide(this);
        cast.close();
        if (current == this) current = null;
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
