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
# Optional SDK extras Jarvis doesn't use (tracing, schemas from Java classes): referenced but not on Android
-dontwarn com.google.auto.value.**
-dontwarn io.opentelemetry.**
-dontwarn com.github.victools.**
-dontwarn java.lang.reflect.AnnotatedType
-dontwarn java.lang.reflect.AnnotatedParameterizedType
-dontwarn java.lang.reflect.AnnotatedArrayType
-dontwarn java.lang.reflect.AnnotatedWildcardType
-dontwarn java.lang.reflect.AnnotatedTypeVariable
