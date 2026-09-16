package com.pauseflow.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * PauseFlowScheduleManager
 * Authoritative native scheduling engine for Android AlarmManager exact alarms.
 * 
 * Guarantees:
 * 1. Self-contained schedule generation in native Java — independent of React/Capacitor being alive.
 * 2. Deterministic occurrence IDs matching frontend: water:YYYY-MM-DD:HH:mm and screen:YYYY-MM-DD:HH:mm.
 * 3. Uses AlarmManager.setExactAndAllowWhileIdle() exclusively (NO setAlarmClock() to avoid status-bar icon).
 * 4. Recalculates and replenishes rolling multi-day schedule automatically on reboot, after reminder firing, and on config change.
 * 5. Strict user isolation — all configs and alarms are user-scoped with no fallback to default_user/local_user.
 */
public class PauseFlowScheduleManager {
    private static final String TAG = "PauseFlowScheduleMgr";

    public static final String KEY_USER_CONFIG = "user_schedule_config";

    public static String getUserConfigPrefsName(String userId) {
        if (userId == null || userId.trim().isEmpty() || "default_user".equals(userId) || "local_user".equals(userId)) {
            return null;
        }
        return "pauseflow_user_" + userId.trim() + "_config";
    }

    /**
     * Obtains the Device Protected Storage context for Direct Boot (before first unlock) compatibility.
     */
    public static Context getStorageContext(Context context) {
        if (context == null) return null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            return context.isDeviceProtectedStorage() ? context : context.createDeviceProtectedStorageContext();
        }
        return context;
    }

    /**
     * Reads active user ID reliably across both Direct Boot (locked) and unlocked states.
     */
    public static String getActiveUserId(Context context) {
        if (context == null) return null;
        try {
            Context storageContext = getStorageContext(context);
            SharedPreferences prefs = storageContext.getSharedPreferences(PauseFlowNativePlugin.PREFS_ACTIVE_USER, Context.MODE_PRIVATE);
            String userId = prefs.getString(PauseFlowNativePlugin.KEY_ACTIVE_USER_ID, null);
            if (userId == null && storageContext != context) {
                try {
                    userId = context.getSharedPreferences(PauseFlowNativePlugin.PREFS_ACTIVE_USER, Context.MODE_PRIVATE)
                                    .getString(PauseFlowNativePlugin.KEY_ACTIVE_USER_ID, null);
                } catch (Exception ignored) {}
            }
            if (userId != null && !userId.trim().isEmpty() && !"default_user".equals(userId) && !"local_user".equals(userId)) {
                return userId.trim();
            }
        } catch (Exception e) {
            Log.e(TAG, "[PauseFlow][Config] Failed to read active user ID", e);
        }
        return null;
    }

    /**
     * Persists the user's scheduling configuration into user-scoped SharedPreferences
     * Writes to Device Protected Storage so alarms can be restored on Direct Boot before first unlock.
     */
    public static boolean saveUserConfig(Context context, String userId, JSONObject configJson) {
        if (userId == null || userId.trim().isEmpty() || "default_user".equals(userId) || "local_user".equals(userId)) {
            Log.w(TAG, "[PauseFlow][SECURITY] Blocked saving config for unauthenticated user: " + userId);
            return false;
        }
        try {
            String prefsName = getUserConfigPrefsName(userId);
            if (prefsName == null) return false;

            Context storageContext = getStorageContext(context);
            SharedPreferences prefs = storageContext.getSharedPreferences(prefsName, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_USER_CONFIG, configJson.toString()).commit();

            // Record active user session for boot receiver restoration in Device Protected Storage
            storageContext.getSharedPreferences(PauseFlowNativePlugin.PREFS_ACTIVE_USER, Context.MODE_PRIVATE)
                   .edit()
                   .putString(PauseFlowNativePlugin.KEY_ACTIVE_USER_ID, userId.trim())
                   .commit();

            // Dual-write to standard context if distinct
            if (storageContext != context) {
                try {
                    context.getSharedPreferences(prefsName, Context.MODE_PRIVATE)
                           .edit().putString(KEY_USER_CONFIG, configJson.toString()).commit();
                    context.getSharedPreferences(PauseFlowNativePlugin.PREFS_ACTIVE_USER, Context.MODE_PRIVATE)
                           .edit().putString(PauseFlowNativePlugin.KEY_ACTIVE_USER_ID, userId.trim()).commit();
                } catch (Exception ignored) {}
            }

            Log.i(TAG, "[PauseFlow][Config] Successfully saved user schedule config for userId=" + userId);
            return true;
        } catch (Exception e) {
            Log.e(TAG, "[PauseFlow][Config] Failed to save user schedule config for userId=" + userId, e);
            return false;
        }
    }

    /**
     * Reads the user's scheduling configuration from user-scoped SharedPreferences
     */
    public static JSONObject getUserConfig(Context context, String userId) {
        if (userId == null || userId.trim().isEmpty() || "default_user".equals(userId) || "local_user".equals(userId)) {
            return null;
        }
        try {
            String prefsName = getUserConfigPrefsName(userId);
            if (prefsName == null) return null;

            Context storageContext = getStorageContext(context);
            SharedPreferences prefs = storageContext.getSharedPreferences(prefsName, Context.MODE_PRIVATE);
            String json = prefs.getString(KEY_USER_CONFIG, null);
            if (json == null && storageContext != context) {
                try {
                    json = context.getSharedPreferences(prefsName, Context.MODE_PRIVATE).getString(KEY_USER_CONFIG, null);
                } catch (Exception ignored) {}
            }
            if (json != null && !json.trim().isEmpty()) {
                return new JSONObject(json);
            }
        } catch (Exception e) {
            Log.e(TAG, "[PauseFlow][Config] Failed to read user schedule config for userId=" + userId, e);
        }
        return null;
    }

    public static class ScheduledAlarmItem {
        public String eventId;
        public String category;
        public String userId;
        public String title;
        public String body;
        public long scheduledTimestamp;
        public int durationSeconds;
        public String date;
        public String time;

        public JSONObject toJSONObject() {
            JSONObject obj = new JSONObject();
            try {
                obj.put("eventId", eventId);
                obj.put("category", category);
                obj.put("type", category);
                obj.put("userId", userId);
                obj.put("title", title);
                obj.put("body", body);
                obj.put("scheduledTimestamp", scheduledTimestamp);
                obj.put("durationSeconds", durationSeconds);
                obj.put("date", date);
                obj.put("time", time);
            } catch (Exception ignored) {}
            return obj;
        }
    }

    /**
     * Generates and schedules a rolling multi-day schedule (e.g. 3 days: today, tomorrow, day after)
     * entirely in native Java.
     */
    public static int scheduleRollingAlarms(Context context, String userId, int daysAhead) {
        if (userId == null || userId.trim().isEmpty() || "default_user".equals(userId) || "local_user".equals(userId)) {
            Log.w(TAG, "[PauseFlow][SECURITY] Blocked scheduling for unauthenticated userId: " + userId);
            return 0;
        }

        JSONObject config = getUserConfig(context, userId);
        if (config == null) {
            Log.w(TAG, "[PauseFlow][Schedule] No stored configuration found for userId=" + userId);
            return 0;
        }

        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            Log.e(TAG, "[PauseFlow][Schedule] AlarmManager unavailable");
            return 0;
        }

        // Cancel previous alarms for this user before scheduling new ones
        cancelAllAlarms(context, userId);

        List<ScheduledAlarmItem> generatedAlarms = generateAlarmsFromConfig(userId, config, daysAhead, System.currentTimeMillis());
        long now = System.currentTimeMillis();

        String userSchedPrefsName = PauseFlowNativePlugin.getScheduledPrefsName(userId);
        if (userSchedPrefsName == null) return 0;

        SharedPreferences prefs = context.getSharedPreferences(userSchedPrefsName, Context.MODE_PRIVATE);
        JSONArray storedArray = new JSONArray();
        int scheduledCount = 0;

        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss z", Locale.getDefault());

        for (ScheduledAlarmItem item : generatedAlarms) {
            if (item.scheduledTimestamp >= now) {
                int requestCode = (item.eventId.hashCode() & 0x7fffffff);
                String triggerStr = sdf.format(new Date(item.scheduledTimestamp));

                if ("daily_summary".equals(item.category)) {
                    long delay = item.scheduledTimestamp - now;
                    String userTz = config != null ? config.optString("timeZone", "") : "";
                    Log.i(TAG, "[PauseFlow Daily Summary] date: " + item.date +
                               " | scheduled local date: " + item.date +
                               " | user timezone: " + userTz +
                               " | maxEnd: " + item.time +
                               " | summary local time: " + item.time +
                               " | summary epoch: " + item.scheduledTimestamp +
                               " | current epoch: " + now +
                               " | delay: " + delay + "ms" +
                               " | PendingIntent identifier: " + item.eventId +
                               " | requestCode: " + requestCode +
                               " | AlarmManager registration result: REGISTERED_RTC_WAKEUP");
                }

                Intent intent = new Intent(context, PauseFlowNotificationReceiver.class);
                intent.setAction(PauseFlowNotificationReceiver.ACTION_REMINDER_ALARM);
                intent.putExtra(PauseFlowNotificationReceiver.EXTRA_EVENT_ID, item.eventId);
                intent.putExtra(PauseFlowNotificationReceiver.EXTRA_CATEGORY, item.category);
                intent.putExtra(PauseFlowNotificationReceiver.EXTRA_USER_ID, userId);
                intent.putExtra(PauseFlowNotificationReceiver.EXTRA_TITLE, item.title);
                intent.putExtra(PauseFlowNotificationReceiver.EXTRA_BODY, item.body);
                intent.putExtra(PauseFlowNotificationReceiver.EXTRA_SCHEDULED_TIMESTAMP, item.scheduledTimestamp);
                intent.putExtra(PauseFlowNotificationReceiver.EXTRA_DURATION_SECONDS, item.durationSeconds);

                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    flags |= PendingIntent.FLAG_IMMUTABLE;
                }
                PendingIntent pendingIntent = PendingIntent.getBroadcast(context, requestCode, intent, flags);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, item.scheduledTimestamp, pendingIntent);
                } else {
                    alarmManager.setExact(AlarmManager.RTC_WAKEUP, item.scheduledTimestamp, pendingIntent);
                }

                storedArray.put(item.toJSONObject());
                scheduledCount++;
                Log.i(TAG, "[PauseFlow][TRACE] stage=NATIVE_ALARM_REGISTERED eventId=" + item.eventId + " category=" + item.category + " trigger=" + triggerStr + " requestCode=" + requestCode);
            }
        }

        prefs.edit().putString(PauseFlowNativePlugin.KEY_SCHEDULED_LIST, storedArray.toString()).commit();
        Log.i(TAG, "[PauseFlow][Schedule] Successfully scheduled " + scheduledCount + " native exact alarms for userId=" + userId + " (window=" + daysAhead + " days)");
        return scheduledCount;
    }

    /**
     * Automatic rolling schedule replenishment:
     * Called whenever a reminder or daily summary fires to replenish future alarms so the schedule never expires.
     */
    public static void replenishSchedule(final Context context, final String userId) {
        if (userId == null || userId.trim().isEmpty() || "default_user".equals(userId) || "local_user".equals(userId)) {
            return;
        }

        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    String userSchedPrefsName = PauseFlowNativePlugin.getScheduledPrefsName(userId);
                    if (userSchedPrefsName == null) return;

                    SharedPreferences prefs = context.getSharedPreferences(userSchedPrefsName, Context.MODE_PRIVATE);
                    String json = prefs.getString(PauseFlowNativePlugin.KEY_SCHEDULED_LIST, "[]");
                    JSONArray array = new JSONArray(json);

                    long now = System.currentTimeMillis();
                    int futureCount = 0;
                    for (int i = 0; i < array.length(); i++) {
                        JSONObject obj = array.getJSONObject(i);
                        if (obj.optLong("scheduledTimestamp", 0) > now + 1000) {
                            futureCount++;
                        }
                    }

                    // If remaining future alarms fall below 30 alarms (approx 1-2 days), replenish 3-day rolling window
                    Log.i(TAG, "[PauseFlow][Replenish] Future alarm check: " + futureCount + " alarms pending for user " + userId);
                    if (futureCount < 30) {
                        Log.i(TAG, "[PauseFlow][Replenish] Replenishing 72-hour rolling schedule natively for userId=" + userId);
                        scheduleRollingAlarms(context, userId, 3);
                    }
                } catch (Exception e) {
                    Log.w(TAG, "[PauseFlow][Replenish] Replenish schedule exception: " + e.getMessage());
                }
            }
        }).start();
    }

    /**
     * Pure function to generate alarm items from user configuration for N days
     */
    public static List<ScheduledAlarmItem> generateAlarmsFromConfig(String userId, JSONObject config, int daysAhead, long baseTime) {
        List<ScheduledAlarmItem> result = new ArrayList<>();
        if (config == null) return result;

        try {
            // Pause state check
            JSONObject pauseObj = config.optJSONObject("pauseState");
            if (pauseObj != null && pauseObj.optBoolean("isPaused", false)) {
                String pauseUntilStr = pauseObj.optString("pauseUntil", "");
                if (!pauseUntilStr.isEmpty()) {
                    try {
                        SimpleDateFormat isoFormat = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
                        isoFormat.setTimeZone(TimeZone.getTimeZone("UTC"));
                        Date pauseUntil = isoFormat.parse(pauseUntilStr);
                        if (pauseUntil != null && pauseUntil.getTime() > baseTime) {
                            Log.i(TAG, "[PauseFlow][Schedule] Reminders are currently paused until " + pauseUntilStr);
                            return result;
                        }
                    } catch (Exception ignored) {}
                } else {
                    return result;
                }
            }

            JSONObject waterObj = config.optJSONObject("waterConfig");
            JSONObject screenObj = config.optJSONObject("screenBreakConfig");
            JSONObject notifObj = config.optJSONObject("notificationSettings");

            boolean notificationsEnabled = notifObj == null || notifObj.optBoolean("enabled", true);
            if (!notificationsEnabled) {
                Log.i(TAG, "[PauseFlow][Schedule] Notifications disabled in settings");
                return result;
            }

            boolean waterEnabled = waterObj != null && waterObj.optBoolean("enabled", true);
            String waterStart = waterObj != null ? waterObj.optString("startTime", "08:00") : "08:00";
            String waterEnd = waterObj != null ? waterObj.optString("endTime", "22:00") : "22:00";
            int waterInterval = waterObj != null ? waterObj.optInt("intervalMinutes", 60) : 60;
            int waterDurationSec = waterObj != null ? waterObj.optInt("durationSeconds", waterObj.optInt("durationMinutes", 2) * 60) : 120;
            Set<Integer> waterDays = parseActiveDays(waterObj != null ? waterObj.optJSONArray("activeDays") : null);

            boolean screenEnabled = screenObj != null && screenObj.optBoolean("enabled", true);
            String screenStart = screenObj != null ? screenObj.optString("startTime", "09:00") : "09:00";
            String screenEnd = screenObj != null ? screenObj.optString("endTime", "22:00") : "22:00";
            int screenInterval = screenObj != null ? screenObj.optInt("intervalMinutes", screenObj.optInt("screenIntervalMinutes", 30)) : 30;
            int screenDurationSec = screenObj != null ? screenObj.optInt("durationSeconds", screenObj.optInt("breakDurationMinutes", 5) * 60) : 300;
            Set<Integer> screenDays = parseActiveDays(screenObj != null ? screenObj.optJSONArray("activeDays") : null);

            String tzStr = config.optString("timeZone", "");
            if (tzStr == null || tzStr.trim().isEmpty()) {
                JSONObject generalObj = config.optJSONObject("generalSettings");
                if (generalObj != null) {
                    tzStr = generalObj.optString("timezone", "");
                }
            }
            TimeZone tz = (tzStr != null && !tzStr.trim().isEmpty()) ? TimeZone.getTimeZone(tzStr.trim()) : TimeZone.getDefault();

            String accountCreatedAt = config.optString("accountCreatedAt", "");

            SimpleDateFormat dateFmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            dateFmt.setTimeZone(tz);
            SimpleDateFormat timeFmt = new SimpleDateFormat("HH:mm", Locale.US);
            timeFmt.setTimeZone(tz);

            Calendar cal = Calendar.getInstance(tz);
            cal.setTimeInMillis(baseTime);
            // Reset to start of current day in user's timezone
            cal.set(Calendar.HOUR_OF_DAY, 0);
            cal.set(Calendar.MINUTE, 0);
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);

            for (int dayOffset = 0; dayOffset < daysAhead; dayOffset++) {
                Calendar dayCal = (Calendar) cal.clone();
                dayCal.add(Calendar.DAY_OF_YEAR, dayOffset);
                Date dayDate = dayCal.getTime();
                String dateStr = dateFmt.format(dayDate);
                int dayOfWeek = dayCal.get(Calendar.DAY_OF_WEEK) - 1; // 0=Sunday, 1=Monday, ..., 6=Saturday

                // 1. Water Reminders
                if (waterEnabled && waterDays.contains(dayOfWeek)) {
                    List<Long> waterTimes = generateSlotTimestamps(dayCal, waterStart, waterEnd, waterInterval);
                    for (long ts : waterTimes) {
                        String tStr = timeFmt.format(new Date(ts));
                        ScheduledAlarmItem item = new ScheduledAlarmItem();
                        item.eventId = "water:" + dateStr + ":" + tStr;
                        item.category = "water";
                        item.userId = userId;
                        item.title = "💧 Time for water";
                        item.body = "Take a short break and drink some water.";
                        item.scheduledTimestamp = ts;
                        item.durationSeconds = waterDurationSec;
                        item.date = dateStr;
                        item.time = tStr;
                        result.add(item);
                    }
                }

                // 2. Look Outside Screen Breaks
                if (screenEnabled && screenDays.contains(dayOfWeek)) {
                    List<Long> screenTimes = generateSlotTimestamps(dayCal, screenStart, screenEnd, screenInterval);
                    for (long ts : screenTimes) {
                        String tStr = timeFmt.format(new Date(ts));
                        ScheduledAlarmItem item = new ScheduledAlarmItem();
                        item.eventId = "screen:" + dateStr + ":" + tStr;
                        item.category = "look_outside";
                        item.userId = userId;
                        item.title = "👁 Look outside";
                        item.body = "Give your eyes a short break from the screen.";
                        item.scheduledTimestamp = ts;
                        item.durationSeconds = screenDurationSec;
                        item.date = dateStr;
                        item.time = tStr;
                        result.add(item);
                    }
                }

                // 3. Daily Summary Notification (Scheduled 1 minute after the active schedule window finishes)
                boolean isWaterActiveOnDay = waterEnabled && waterDays.contains(dayOfWeek);
                boolean isScreenActiveOnDay = screenEnabled && screenDays.contains(dayOfWeek);

                if (isWaterActiveOnDay || isScreenActiveOnDay) {
                    int wEndTotal = isWaterActiveOnDay ? parseMinutes(waterEnd) : 0;
                    int sEndTotal = isScreenActiveOnDay ? parseMinutes(screenEnd) : 0;
                    int maxEnd = Math.max(wEndTotal, sEndTotal);
                    if (maxEnd > 0) {
                        int finalizedMinutes = maxEnd + 1;
                        int endHour = finalizedMinutes / 60;
                        int endMin = finalizedMinutes % 60;

                        Calendar summaryCal = (Calendar) dayCal.clone();
                        summaryCal.set(Calendar.HOUR_OF_DAY, endHour);
                        summaryCal.set(Calendar.MINUTE, endMin);
                        summaryCal.set(Calendar.SECOND, 0);
                        summaryCal.set(Calendar.MILLISECOND, 0);

                        long summaryTs = summaryCal.getTimeInMillis();
                        String summaryTimeStr = timeFmt.format(new Date(summaryTs));

                        ScheduledAlarmItem summaryItem = new ScheduledAlarmItem();
                        summaryItem.eventId = "daily_summary:" + dateStr + ":" + summaryTimeStr;
                        summaryItem.category = "daily_summary";
                        summaryItem.userId = userId;
                        summaryItem.title = "Today's Progress";
                        summaryItem.body = "Today's Progress";
                        summaryItem.scheduledTimestamp = summaryTs;
                        summaryItem.durationSeconds = 0;
                        summaryItem.date = dateStr;
                        summaryItem.time = summaryTimeStr;
                        result.add(summaryItem);
                    }
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "[PauseFlow][Schedule] Alarm generation exception", e);
        }

        return result;
    }

    /**
     * Authoritative calculation of expected reminders for a given day and category.
     * Strictly matches frontend calculateAuthoritativeExpected in reminderService.ts.
     */
    public static int calculateAuthoritativeExpected(
        JSONObject cfg,
        Date targetDate,
        int defaultInterval,
        String accountCreatedAt,
        TimeZone tz
    ) {
        if (cfg == null || !cfg.optBoolean("enabled", true)) {
            return 0;
        }
        if (tz == null) {
            tz = TimeZone.getDefault();
        }

        SimpleDateFormat dateFmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        dateFmt.setTimeZone(tz);
        String targetDateStr = dateFmt.format(targetDate);

        // Account creation check: Pre-account calendar days have 0 expected reminders
        if (accountCreatedAt != null && !accountCreatedAt.trim().isEmpty()) {
            try {
                SimpleDateFormat isoFormat = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
                isoFormat.setTimeZone(TimeZone.getTimeZone("UTC"));
                Date createdDate = isoFormat.parse(accountCreatedAt.trim());
                if (createdDate != null) {
                    String createdDateStr = dateFmt.format(createdDate);
                    if (targetDateStr.compareTo(createdDateStr) < 0) {
                        return 0;
                    }
                }
            } catch (Exception ignored) {}
        }

        // Active days check
        Set<Integer> activeDays = parseActiveDays(cfg.optJSONArray("activeDays"));
        Calendar targetCal = Calendar.getInstance(tz);
        targetCal.setTime(targetDate);
        int dayOfWeek = targetCal.get(Calendar.DAY_OF_WEEK) - 1; // 0=Sunday, 1=Monday, ..., 6=Saturday
        if (!activeDays.contains(dayOfWeek)) {
            return 0;
        }

        int interval = cfg.optInt("intervalMinutes", cfg.optInt("screenIntervalMinutes", defaultInterval));
        if (interval <= 0) interval = defaultInterval;

        String startStr = cfg.optString("startTime", "09:00");
        String endStr = cfg.optString("endTime", "18:00");
        int startM = parseMinutes(startStr);
        int endM = parseMinutes(endStr);

        if (endM < startM) return 0;

        // Account creation day partial window check
        int effectiveEarliestMinute = startM;
        if (accountCreatedAt != null && !accountCreatedAt.trim().isEmpty()) {
            try {
                SimpleDateFormat isoFormat = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
                isoFormat.setTimeZone(TimeZone.getTimeZone("UTC"));
                Date createdDate = isoFormat.parse(accountCreatedAt.trim());
                if (createdDate != null) {
                    String createdDateStr = dateFmt.format(createdDate);
                    if (targetDateStr.equals(createdDateStr)) {
                        Calendar createdCal = Calendar.getInstance(tz);
                        createdCal.setTime(createdDate);
                        int createdMin = createdCal.get(Calendar.HOUR_OF_DAY) * 60 + createdCal.get(Calendar.MINUTE);
                        effectiveEarliestMinute = Math.max(startM, createdMin);
                    }
                }
            } catch (Exception ignored) {}
        }

        int quietStart = -1;
        int quietEnd = -1;
        if (cfg.optBoolean("quietHoursEnabled", false)) {
            String qs = cfg.optString("quietStartTime", "");
            String qe = cfg.optString("quietEndTime", "");
            if (!qs.isEmpty() && !qe.isEmpty()) {
                quietStart = parseMinutes(qs);
                quietEnd = parseMinutes(qe);
            }
        }

        int count = 0;
        for (int m = startM; m <= endM; m += interval) {
            if (m < effectiveEarliestMinute) continue;
            if (quietStart != -1 && quietEnd != -1) {
                if (quietStart <= quietEnd && m >= quietStart && m <= quietEnd) continue;
                if (quietStart > quietEnd && (m >= quietStart || m <= quietEnd)) continue;
            }
            count++;
        }
        return count;
    }

    private static Set<Integer> parseActiveDays(JSONArray daysArray) {
        Set<Integer> days = new HashSet<>();
        if (daysArray != null && daysArray.length() > 0) {
            for (int i = 0; i < daysArray.length(); i++) {
                days.add(daysArray.optInt(i));
            }
        } else {
            // Default: All 7 days (0..6)
            for (int i = 0; i < 7; i++) days.add(i);
        }
        return days;
    }

    private static int parseMinutes(String timeStr) {
        if (timeStr == null || !timeStr.contains(":")) return 18 * 60;
        String[] parts = timeStr.trim().split(":");
        int h = Integer.parseInt(parts[0]);
        int m = Integer.parseInt(parts[1]);
        return h * 60 + m;
    }

    private static List<Long> generateSlotTimestamps(Calendar dayCal, String startTime, String endTime, int intervalMinutes) {
        List<Long> timestamps = new ArrayList<>();
        int interval = Math.max(5, intervalMinutes);
        int startM = parseMinutes(startTime);
        int endM = parseMinutes(endTime);

        for (int m = startM; m <= endM; m += interval) {
            Calendar slotCal = (Calendar) dayCal.clone();
            slotCal.set(Calendar.HOUR_OF_DAY, m / 60);
            slotCal.set(Calendar.MINUTE, m % 60);
            slotCal.set(Calendar.SECOND, 0);
            slotCal.set(Calendar.MILLISECOND, 0);
            timestamps.add(slotCal.getTimeInMillis());
        }
        return timestamps;
    }

    /**
     * Cancels all scheduled AlarmManager alarms and clears persisted scheduled alarms for a user
     */
    public static void cancelAllAlarms(Context context, String userId) {
        if (userId == null || userId.trim().isEmpty()) return;
        try {
            AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            String prefsName = PauseFlowNativePlugin.getScheduledPrefsName(userId);
            if (prefsName == null) return;

            SharedPreferences prefs = context.getSharedPreferences(prefsName, Context.MODE_PRIVATE);
            String json = prefs.getString(PauseFlowNativePlugin.KEY_SCHEDULED_LIST, "[]");
            JSONArray array = new JSONArray(json);

            if (alarmManager != null) {
                for (int i = 0; i < array.length(); i++) {
                    JSONObject item = array.getJSONObject(i);
                    String eventId = item.optString("eventId");
                    if (!eventId.isEmpty()) {
                        Intent intent = new Intent(context, PauseFlowNotificationReceiver.class);
                        intent.setAction(PauseFlowNotificationReceiver.ACTION_REMINDER_ALARM);
                        int requestCode = (eventId.hashCode() & 0x7fffffff);
                        int flags = PendingIntent.FLAG_NO_CREATE;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            flags |= PendingIntent.FLAG_IMMUTABLE;
                        }
                        PendingIntent pendingIntent = PendingIntent.getBroadcast(context, requestCode, intent, flags);
                        if (pendingIntent != null) {
                            alarmManager.cancel(pendingIntent);
                            pendingIntent.cancel();
                            Log.i(TAG, "[PauseFlow][TRACE] stage=ALARM_CANCELLED eventId=" + eventId + " userId=" + userId);
                        }
                    }
                }
            }
            prefs.edit().remove(PauseFlowNativePlugin.KEY_SCHEDULED_LIST).commit();
        } catch (Exception e) {
            Log.e(TAG, "[PauseFlow][Delivery] Error cancelling alarms for userId=" + userId, e);
        }
    }
}
