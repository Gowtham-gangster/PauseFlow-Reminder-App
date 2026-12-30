package com.pauseflow.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * PauseFlowBootReceiver
 * Restores scheduled exact alarms when device boots or package is updated.
 * Strictly restores alarms for authenticated active users only.
 */
public class PauseFlowBootReceiver extends BroadcastReceiver {
    private static final String TAG = "PauseFlowBootReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        Log.i(TAG, "Boot/Package action received: " + action);

        if (Intent.ACTION_BOOT_COMPLETED.equals(action) ||
            "android.intent.action.LOCKED_BOOT_COMPLETED".equals(action) ||
            Intent.ACTION_MY_PACKAGE_REPLACED.equals(action) ||
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(action) ||
            "android.intent.action.QUICKBOOT_POWERON".equals(action) ||
            "com.htc.intent.action.QUICKBOOT_POWERON".equals(action)) {
            
            final PendingResult pendingResult = goAsync();
            android.os.PowerManager powerManager = (android.os.PowerManager) context.getSystemService(Context.POWER_SERVICE);
            android.os.PowerManager.WakeLock wakeLock = null;
            if (powerManager != null) {
                wakeLock = powerManager.newWakeLock(android.os.PowerManager.PARTIAL_WAKE_LOCK, "PauseFlow:BootReceiverWakeLock");
                wakeLock.acquire(5000); // 5 seconds max safety fallback (released immediately in finally block)
            }

            try {
                // Wipe any legacy global un-scoped prefs
                PauseFlowNativePlugin.cleanupLegacyGlobalPrefs(context);
                restoreScheduledAlarms(context);
            } finally {
                if (wakeLock != null && wakeLock.isHeld()) {
                    try {
                        wakeLock.release();
                    } catch (Exception ignored) {}
                }
                if (pendingResult != null) {
                    pendingResult.finish();
                }
            }
        }
    }

    public static void restoreScheduledAlarms(Context context) {
        try {
            // Find active authenticated user (compatible with Direct Boot / pre-unlock)
            String activeUserId = PauseFlowScheduleManager.getActiveUserId(context);

            if (activeUserId == null || activeUserId.trim().isEmpty() || "default_user".equals(activeUserId) || "local_user".equals(activeUserId)) {
                Log.w(TAG, "[PauseFlow][SECURITY] stage=ANONYMOUS_SCHEDULER_BLOCKED reason=boot_restore_no_active_user");
                return;
            }

            Log.i(TAG, "[PauseFlow][Boot] Restoring rolling 72-hour exact reminder schedule for authenticated user: " + activeUserId);
            int restoredCount = PauseFlowScheduleManager.scheduleRollingAlarms(context, activeUserId, 3);
            PauseFlowRemoteSync.scheduleNextCheck(context);
            Log.i(TAG, "[PauseFlow][Boot] Successfully restored " + restoredCount + " alarms for user " + activeUserId);
        } catch (Exception e) {
            Log.e(TAG, "[PauseFlow][Boot] Failed to restore scheduled alarms on boot", e);
        }
    }
}

