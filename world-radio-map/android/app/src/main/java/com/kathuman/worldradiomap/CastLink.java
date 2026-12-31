package com.kathuman.worldradiomap;

import android.util.Log;
import androidx.mediarouter.app.MediaRouteChooserDialog;
import com.google.android.gms.cast.CastMediaControlIntent;
import com.google.android.gms.cast.CastStatusCodes;
import com.google.android.gms.cast.MediaInfo;
import com.google.android.gms.cast.MediaLoadRequestData;
import com.google.android.gms.cast.MediaMetadata;
import com.google.android.gms.cast.MediaStatus;
import com.google.android.gms.cast.framework.CastContext;
import com.google.android.gms.cast.framework.CastSession;
import com.google.android.gms.cast.framework.SessionManagerListener;
import com.google.android.gms.cast.framework.media.RemoteMediaClient;
import java.io.IOException;
import java.util.concurrent.Executors;
import androidx.mediarouter.media.MediaRouteSelector;

/** Google Cast: finds speakers and speaker groups, sends them a station, and tells the page how it goes. Main thread only. */
class CastLink implements SessionManagerListener<CastSession> {
    private final MainActivity app;
    private CastContext cast;
    private CastSession session;
    private String url = "";
    private final RemoteMediaClient.Callback status = new RemoteMediaClient.Callback() {
        @Override public void onStatusUpdated() { report(); }
    };

    CastLink(MainActivity a) {
        app = a;
        try {
            CastContext.getSharedInstance(a, Executors.newSingleThreadExecutor())
                .addOnSuccessListener(c -> {
                    if (app.isDestroyed()) return;
                    cast = c;
                    Log.i(MainActivity.TAG, "cast: ready");
                    c.getSessionManager().addSessionManagerListener(this, CastSession.class);
                    CastSession s = c.getSessionManager().getCurrentCastSession();
                    if (s != null && s.isConnected()) joined(s);
                })
                .addOnFailureListener(e -> Log.w(MainActivity.TAG, "cast: not available, " + e));
        } catch (RuntimeException e) { Log.w(MainActivity.TAG, "cast: not available, " + e); }   // no Google Play services
    }

    void choose() {
        if (cast == null) { app.call("radioCastHelp", "This phone cannot cast: Google Play services is missing or out of date."); return; }
        MediaRouteChooserDialog d = new MediaRouteChooserDialog(app);
        d.setRouteSelector(new MediaRouteSelector.Builder().addControlCategory(CastMediaControlIntent.categoryForCast(CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID)).build());
        d.show();
        Log.i(MainActivity.TAG, "cast: choosing");
    }

    void load(String address, String type, String title, String place) {
        RemoteMediaClient c = client();
        if (c == null) { app.call("radioApp.cast", "off"); return; }
        url = address;
        MediaMetadata m = new MediaMetadata(MediaMetadata.MEDIA_TYPE_MUSIC_TRACK);
        m.putString(MediaMetadata.KEY_TITLE, title);
        m.putString(MediaMetadata.KEY_ARTIST, place);
        MediaInfo i = new MediaInfo.Builder(address).setStreamType(MediaInfo.STREAM_TYPE_LIVE).setContentType(type).setMetadata(m).build();
        c.load(new MediaLoadRequestData.Builder().setMediaInfo(i).setAutoplay(true).build()).setResultCallback(r -> {
            int code = r.getStatus().getStatusCode();
            if (!r.getStatus().isSuccess() && code != CastStatusCodes.REPLACED && code != CastStatusCodes.CANCELED) app.call("radioApp.cast", "failed", address);
        });
    }

    void stop() { RemoteMediaClient c = client(); if (c != null && c.hasMediaSession()) c.stop(); }
    void end() { if (cast != null) cast.getSessionManager().endCurrentSession(true); }
    void close() { if (cast != null) cast.getSessionManager().removeSessionManagerListener(this, CastSession.class); if (client() != null) client().unregisterCallback(status); }

    /** Sets the speaker's volume, or with step moves it. False when nothing is being cast. */
    boolean volume(double v, boolean step) {
        if (session == null || !session.isConnected()) return false;
        try { session.setVolume(Math.max(0, Math.min(1, step ? session.getVolume() + v : v))); } catch (IOException | RuntimeException e) { Log.w(MainActivity.TAG, "cast: " + e); }
        return true;
    }

    /** Tells the page where things stand: after it has loaded, and whenever something changes. */
    void tell() {
        if (session == null || !session.isConnected()) return;
        String name = session.getCastDevice() == null ? "" : session.getCastDevice().getFriendlyName();
        app.call("radioApp.cast", "on", name == null ? "" : name);
        report();
    }
    private void report() {
        RemoteMediaClient c = client();
        if (c == null) return;
        int s = c.getPlayerState();
        if (s == MediaStatus.PLAYER_STATE_PLAYING) app.call("radioApp.cast", "playing");
        else if (s == MediaStatus.PLAYER_STATE_BUFFERING || s == MediaStatus.PLAYER_STATE_LOADING) app.call("radioApp.cast", "buffering");
        else if (s == MediaStatus.PLAYER_STATE_IDLE && c.getIdleReason() == MediaStatus.IDLE_REASON_ERROR) app.call("radioApp.cast", "failed", url);
    }
    private RemoteMediaClient client() { return session == null || !session.isConnected() ? null : session.getRemoteMediaClient(); }

    private void joined(CastSession s) {
        session = s;
        RemoteMediaClient c = client();
        if (c != null) { c.unregisterCallback(status); c.registerCallback(status); }
        tell();
    }
    private void left() { session = null; app.call("radioApp.cast", "off"); }

    @Override public void onSessionStarted(CastSession s, String id) { joined(s); }
    @Override public void onSessionResumed(CastSession s, boolean wasSuspended) { joined(s); }
    @Override public void onSessionEnded(CastSession s, int error) { left(); }
    @Override public void onSessionStartFailed(CastSession s, int error) { app.call("radioCastHelp", "The speaker did not answer. Is it on, and on the same Wi-Fi as this phone?"); }
    @Override public void onSessionStarting(CastSession s) { }
    @Override public void onSessionEnding(CastSession s) { }
    @Override public void onSessionResuming(CastSession s, String id) { }
    @Override public void onSessionResumeFailed(CastSession s, int error) { }
    @Override public void onSessionSuspended(CastSession s, int reason) { }
}
