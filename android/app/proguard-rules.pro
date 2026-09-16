# ProGuard Rules for PauseFlow Android Production Build

# Preserve all Capacitor framework and plugin classes accessed via reflection
-keep class com.getcapacitor.** { *; }
-keep interface com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod public *;
    @com.getcapacitor.annotation.Permission public *;
    @com.getcapacitor.annotation.ActivityCallback public *;
    @com.getcapacitor.annotation.PermissionCallback public *;
}

# Preserve PauseFlow Native Scheduling Engine, Receivers & Plugin
-keep class com.pauseflow.app.** { *; }
-keepclassmembers class com.pauseflow.app.** { *; }

# Preserve Android Core Components
-keep public class * extends android.app.Activity
-keep public class * extends android.app.Application
-keep public class * extends android.app.Service
-keep public class * extends android.content.BroadcastReceiver
-keep public class * extends android.content.ContentProvider

# AndroidX Core, Notification, PowerManager & Splash
-dontwarn androidx.**
-keep class androidx.core.app.** { *; }
-keep class androidx.core.content.** { *; }
-keep class androidx.core.splashscreen.** { *; }
-keep class androidx.appcompat.** { *; }

# Preserve line numbers for stack traces
-keepattributes SourceFile,LineNumberTable
-dontwarn org.apache.commons.**

