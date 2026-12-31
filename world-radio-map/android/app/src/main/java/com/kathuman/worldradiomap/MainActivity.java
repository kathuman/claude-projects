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
import android.webkit.JavascriptInterface;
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
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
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
        web.addJavascriptInterface(new Bridge(), "RadioAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return packed(r.getUrl()); }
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
        try { return new WebResourceResponse(type, "utf-8", getAssets().open("web/" + p)); } catch (IOException e) { return null; }
    }

    private void open(String action, Uri u) {
        try { startActivity(new Intent(action, u)); } catch (ActivityNotFoundException e) { say("No app can open this link"); }
    }
    private void start(Intent i, int code) {
        try { startActivityForResult(i, code); } catch (ActivityNotFoundException e) {
            say("No file app found");
            if (code == PICK && picked != null) { picked.onReceiveValue(null); picked = null; }
        }
    }
    private void say(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }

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

    private class Bridge {
        @JavascriptInterface public void castReady() { runOnUiThread(() -> cast.tell()); }
        @JavascriptInterface public void castChoose() { runOnUiThread(() -> cast.choose()); }
        @JavascriptInterface public void castEnd() { runOnUiThread(() -> cast.end()); }
        @JavascriptInterface public void castStop() { runOnUiThread(() -> cast.stop()); }
        @JavascriptInterface public void castVolume(double v) { runOnUiThread(() -> cast.volume(v, false)); }
        @JavascriptInterface public void castLoad(String url, String type, String title, String place) { runOnUiThread(() -> cast.load(url, type, title, place)); }
        /** Android's own picker: this phone, Bluetooth speakers, headphones. */
        @JavascriptInterface public void output() {
            runOnUiThread(() -> {
                boolean shown = SystemOutputSwitcherDialogController.showDialog(MainActivity.this);
                Log.i(TAG, "output picker: " + shown);
                if (!shown) settings();
            });
        }
        @JavascriptInterface public void bluetooth() { runOnUiThread(MainActivity.this::settings); }
        @JavascriptInterface public void state(String state, String name, String place) {
            Log.i(TAG, "state: " + state);
            runOnUiThread(() -> PlayerService.show(MainActivity.this, state, name, place));
        }
        @JavascriptInterface public void share(String text) {
            runOnUiThread(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, "World Radio Map").putExtra(Intent.EXTRA_TEXT, text), null)));
        }
        @JavascriptInterface public void save(String name, String text) {
            runOnUiThread(() -> {
                toSave = text;
                start(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), SAVE);
            });
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        Uri u = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == PICK && picked != null) {
            picked.onReceiveValue(u == null ? null : new Uri[]{u});
            picked = null;
        } else if (code == SAVE && u != null && toSave != null) {
            try (OutputStream o = getContentResolver().openOutputStream(u)) {
                o.write(toSave.getBytes(StandardCharsets.UTF_8));
                say("Backup saved");
            } catch (IOException | RuntimeException e) { say("The backup could not be saved"); }
            toSave = null;
        }
    }

    private void settings() {
        try { startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)); } catch (ActivityNotFoundException e) { say("Open Bluetooth in your phone's settings"); }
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
