package com.kathuman.worldradiomap;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import java.util.Locale;

/** Keeps the radio playing with the screen off, and puts its controls in the notification and on the lock screen. */
public class PlayerService extends Service {
    private static final String CHANNEL = "playing";
    private static PlayerService self;
    private static String state = "idle", name = "", place = "";
    private static String language = "";                                   // as chosen in the page; until it says so, the phone's own
    private MediaSession session;
    private PowerManager.WakeLock cpu;
    private WifiManager.WifiLock wifi;

    static void show(Context c, String s, String n, String p) {
        state = s; name = n; place = p;
        boolean on = s.equals("live") || s.equals("wait");
        if (self != null) { if (on) self.update(); else hide(c); }
        else if (on) try { c.startForegroundService(new Intent(c, PlayerService.class)); }
        catch (RuntimeException e) { Log.w(MainActivity.TAG, "no background play: " + e); }   // started from the background
    }
    static void speak(String l) { if (l.matches("en|es|da")) language = l; }
    static String text(Context c, int id) {
        if (language.isEmpty()) return c.getString(id);
        Configuration f = new Configuration(c.getResources().getConfiguration());
        f.setLocale(new Locale(language));
        return c.createConfigurationContext(f).getString(id);
    }
    static void hide(Context c) { c.stopService(new Intent(c, PlayerService.class)); }

    @Override public void onCreate() {
        super.onCreate();
        self = this;
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, text(this, R.string.now_playing), NotificationManager.IMPORTANCE_LOW));
        session = new MediaSession(this, MainActivity.TAG);
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { act("toggle"); }
            @Override public void onPause() { act("stop"); }
            @Override public void onStop() { act("stop"); }
            @Override public void onSkipToNext() { act("next"); }
            @Override public void onSkipToPrevious() { act("prev"); }
        });
        session.setActive(true);
        cpu = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "WorldRadioMap:play");
        cpu.acquire();
        wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "WorldRadioMap:play");
        wifi.acquire();
    }

    private static void act(String action) { if (MainActivity.current != null) MainActivity.current.page(action); }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        if (i != null && i.getAction() != null) act(i.getAction());
        update();
        if (state.equals("idle") || state.equals("bad")) stopSelf();        // stopped again before the service was up
        return START_NOT_STICKY;
    }

    private void update() {
        session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, name).putString(MediaMetadata.METADATA_KEY_ARTIST, place).build());
        session.setPlaybackState(new PlaybackState.Builder().setActions(PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_STOP | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
            .setState(state.equals("live") ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_BUFFERING, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f).build());
        Notification n = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_note).setContentTitle(name).setContentText(place.isEmpty() ? text(this, R.string.tuning) : place).setOngoing(true)
            .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
            .addAction(button(android.R.drawable.ic_media_previous, text(this, R.string.previous), "prev"))
            .addAction(button(android.R.drawable.ic_media_pause, text(this, R.string.stop), "stop"))
            .addAction(button(android.R.drawable.ic_media_next, text(this, R.string.next), "next"))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2)).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK); else startForeground(1, n);
    }
    private Notification.Action button(int icon, String label, String action) {
        PendingIntent p = PendingIntent.getService(this, 0, new Intent(this, PlayerService.class).setAction(action), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(Icon.createWithResource("android", icon), label, p).build();
    }

    @Override public void onTaskRemoved(Intent i) { stopSelf(); }           // swiped away: off
    @Override public void onDestroy() {
        self = null;
        cpu.release(); wifi.release();
        session.release();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent i) { return null; }
}
