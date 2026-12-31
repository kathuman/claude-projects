package com.kathuman.worldradiomap;

import android.content.Context;
import com.google.android.gms.cast.CastMediaControlIntent;
import com.google.android.gms.cast.framework.OptionsProvider;
import com.google.android.gms.cast.framework.SessionProvider;
import com.google.android.gms.cast.framework.media.CastMediaOptions;
import java.util.List;

/** Google's standard receiver; the notification and lock screen stay PlayerService's. Named in the manifest. */
public class CastOptions implements OptionsProvider {
    @Override public com.google.android.gms.cast.framework.CastOptions getCastOptions(Context c) {
        return new com.google.android.gms.cast.framework.CastOptions.Builder()
            .setReceiverApplicationId(CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID)
            .setCastMediaOptions(new CastMediaOptions.Builder().setNotificationOptions(null).setMediaSessionEnabled(false).build())
            .build();
    }
    @Override public List<SessionProvider> getAdditionalSessionProviders(Context c) { return null; }
}
