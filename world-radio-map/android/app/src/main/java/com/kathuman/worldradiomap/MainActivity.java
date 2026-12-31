package com.kathuman.worldradiomap;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/** Shows the website's own files, packed into the app, and connects them to Android: background play, files, links. */
public class MainActivity extends Activity {
    static final String TAG = "WorldRadioMap", SITE = "https://kathuman.github.io/claude-projects/world-radio-map/";
    private static final int PICK = 1, SAVE = 2;
    static MainActivity current;
    private WebView web;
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
        web.loadUrl(SITE);
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 0);
    }

    /** The page's files come from the app; everything else (stations, directory, fonts) from the network. */
    private WebResourceResponse packed(Uri u) {
        String url = u.toString();
        if (!url.startsWith(SITE)) return null;
        String p = u.getPath().substring(Uri.parse(SITE).getPath().length());
        if (p.equals("stream")) return stream(u.getQueryParameter("u"));
        if (p.isEmpty()) p = "index.html";
        String type = p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "application/json";
        try { return new WebResourceResponse(type, "utf-8", getAssets().open("web/" + p)); } catch (IOException e) { return null; }
    }

    /** Fetches a station for the page. Coming from the page's own address, its sound may be read, which the sound wave needs. */
    private static WebResourceResponse stream(String address) {
        HttpURLConnection c = null;
        try {
            for (int hop = 0; hop < 6; hop++) {                             // redirects by hand: Java does not follow https -> http
                URL url = new URL(address);
                if (!url.getProtocol().equals("http") && !url.getProtocol().equals("https")) break;
                c = (HttpURLConnection) url.openConnection();
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(8000);
                c.setReadTimeout(20000);
                c.setRequestProperty("User-Agent", "WorldRadioMap/" + BuildConfig.VERSION_NAME);
                c.setRequestProperty("Accept-Encoding", "identity");
                int code = c.getResponseCode();
                Log.i(TAG, "stream: " + code + " " + c.getContentType());
                if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                    address = new URL(url, c.getHeaderField("Location")).toString();
                    c.disconnect();
                    continue;
                }
                if (code != 200) break;
                String type = c.getContentType();
                type = type == null ? "audio/mpeg" : type.split(";")[0].trim();
                return new WebResourceResponse(type, null, 200, "OK", Collections.singletonMap("Cache-Control", "no-store"), new Endless(c));
            }
        } catch (IOException | RuntimeException e) { Log.i(TAG, "stream: " + e.getClass().getSimpleName()); }
        if (c != null) c.disconnect();
        return new WebResourceResponse("text/plain", "utf-8", 502, "No answer", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));   // the page then tries it directly
    }

    /** A station never ends. WebView takes available() for the length of the whole answer, so this one never names a number. */
    private static class Endless extends FilterInputStream {
        private final HttpURLConnection from;
        Endless(HttpURLConnection c) throws IOException { super(c.getInputStream()); from = c; }
        @Override public int available() { return 0; }
        @Override public long skip(long n) { return 0; }
        @Override public boolean markSupported() { return false; }
        @Override public void close() { from.disconnect(); }                 // at once, without reading the rest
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

    private class Bridge {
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

    @Override public void onBackPressed() { moveTaskToBack(true); }         // keep playing

    @Override protected void onDestroy() {
        PlayerService.hide(this);
        if (current == this) current = null;
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
