# Friday is small; keep its own classes intact (services are bound by the system by name).
-keep class com.maillard.friday.** { *; }
-dontwarn org.jetbrains.annotations.**

# Jarvis tablet agent: the Claude SDK reads and writes JSON by reflection (Jackson + Kotlin), so keep it whole.
-keep class com.anthropic.** { *; }
-keep class com.fasterxml.jackson.** { *; }
-keep class kotlin.Metadata { *; }
-keep class kotlin.reflect.** { *; }
-keepattributes Signature,*Annotation*,InnerClasses,EnclosingMethod,RuntimeVisibleAnnotations
-dontwarn com.anthropic.**
-dontwarn com.fasterxml.jackson.**
-dontwarn kotlin.**
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.slf4j.**
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn com.google.errorprone.**
-dontwarn java.beans.**
-dontwarn javax.lang.model.**
