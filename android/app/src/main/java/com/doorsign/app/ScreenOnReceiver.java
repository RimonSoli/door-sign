package com.doorsign.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;

/**
 * Fired by an alarm at the schedule's on time. Briefly holds a wake lock that
 * turns the screen on; the sign (which shows over the lock screen) then sees
 * it is inside working hours and keeps the screen on itself.
 *
 * Android 15 only lets an app wake the screen this way if it declares
 * TURN_SCREEN_ON (see the manifest). As a safety net, the first wake-up also
 * sets a second one two minutes later, in case the first didn't take.
 */
public class ScreenOnReceiver extends BroadcastReceiver {
    static final String EXTRA_RETRY = "retry";

    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent intent) {
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (pm == null) return;
        PowerManager.WakeLock wl = pm.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                "DoorSign:scheduleWake");
        wl.acquire(15_000);
        if (!intent.getBooleanExtra(EXTRA_RETRY, false)) setRetry(context);
    }

    private static void setRetry(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(context, ScreenOnReceiver.class).putExtra(EXTRA_RETRY, true);
        PendingIntent pi = PendingIntent.getBroadcast(context, 2, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        long at = System.currentTimeMillis() + 120_000;
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (Exception e) {
            try { am.set(AlarmManager.RTC_WAKEUP, at, pi); } catch (Exception ignored) { }
        }
    }
}
