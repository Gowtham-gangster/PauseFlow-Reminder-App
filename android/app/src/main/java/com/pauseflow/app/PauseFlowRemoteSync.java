package com.pauseflow.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import org.json.JSONObject;

/**
 * Picks up schedule and pause changes made on other devices while the app is closed.
 * Runs about every 15 minutes and whenever a reminder fires. It reads the schedule with
 * a device key that can do nothing else, so the login session is never touched.
 */
public class PauseFlowRemoteSync {
    private static final String TAG = "PauseFlowRemoteSync";
    public static final String ACTION_SYNC_CHECK = "com.pauseflow.app.ACTION_SYNC_CHECK";
    private static final long CHECK_EVERY_MS = 15L * 60 * 1000;
    private static final int REQUEST_CODE = 0x50465359;

    /** Books the next check. Inexact on purpose: no status bar icon and little battery. */
    public static void scheduleNextCheck(Context context) {
        try {
            AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (alarmManager == null) return;
            Intent intent = new Intent(context, PauseFlowNotificationReceiver.class);
            intent.setAction(ACTION_SYNC_CHECK);
            PendingIntent pending = PendingIntent.getBroadcast(context, REQUEST_CODE, intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + CHECK_EVERY_MS, pending);
        } catch (Exception e) {
            Log.w(TAG, "Could not book the next check: " + e.getMessage());
        }
    }

    /** Network call: never run on the main thread. */
    public static void check(Context context) {
        String userId = PauseFlowScheduleManager.getActiveUserId(context);
        if (userId == null) return;
        JSONObject config = PauseFlowScheduleManager.getUserConfig(context, userId);
        JSONObject sync = config == null ? null : config.optJSONObject("sync");
        if (sync == null) return; // signed out, or no key yet

        // Booked before the request, so being offline or killed cannot break the chain
        scheduleNextCheck(context);

        HttpURLConnection connection = null;
        try {
            URL url = new URL(sync.getString("url") + "/rest/v1/rpc/get_schedule_for_device");
            connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(4000);
            connection.setReadTimeout(4000);
            connection.setRequestMethod("POST");
            connection.setRequestProperty("apikey", sync.getString("apiKey"));
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setDoOutput(true);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(new JSONObject().put("p_key", sync.getString("deviceKey")).toString().getBytes("UTF-8"));
            }
            if (connection.getResponseCode() != 200) return;

            StringBuilder body = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), "UTF-8"))) {
                String line;
                while ((line = reader.readLine()) != null) body.append(line);
            }
            if (body.length() == 0 || "null".equals(body.toString().trim())) return;

            JSONObject remote = new JSONObject(body.toString());
            // Re-read: the app may have saved or cleared the config while we waited
            config = PauseFlowScheduleManager.getUserConfig(context, userId);
            if (config == null) return;
            JSONObject updated = new JSONObject(config.toString());
            merge(updated, remote, "waterConfig");
            merge(updated, remote, "screenBreakConfig");
            merge(updated, remote, "pauseState");

            if (!updated.toString().equals(config.toString())) {
                PauseFlowScheduleManager.saveUserConfig(context, userId, updated);
                PauseFlowScheduleManager.scheduleRollingAlarms(context, userId, 3);
                Log.i(TAG, "Schedule updated from another device");
            }
        } catch (Exception e) {
            Log.w(TAG, "Check failed: " + e.getMessage());
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /** Overwrites only the fields the server sends; everything else in the section stays. */
    private static void merge(JSONObject target, JSONObject remote, String section) throws Exception {
        JSONObject from = remote.optJSONObject(section);
        if (from == null) return;
        JSONObject into = target.optJSONObject(section);
        if (into == null) {
            into = new JSONObject();
            target.put(section, into);
        }
        for (Iterator<String> keys = from.keys(); keys.hasNext(); ) {
            String key = keys.next();
            into.put(key, from.get(key));
        }
    }
}
