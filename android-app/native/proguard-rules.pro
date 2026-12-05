# dpsd keep rules (scripts/patch-android.mjs මගින් app/proguard-rules.pro අගට එක් කරයි)
# Capacitor: plugin පන්ති / ක්‍රම නමින් (reflection) සොයන නිසා සම්පූර්ණයෙන්ම රැකේ.
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class * extends com.getcapacitor.Plugin { *; }
-keep class com.capacitorjs.plugins.** { *; }
-keep class org.apache.cordova.** { *; }
# අපගේ කේතය (MainActivity, AppBarsPlugin)
-keep class com.yogasrama.psu.** { *; }
# WebView ⇄ JavaScript
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
-dontwarn com.getcapacitor.**
-dontwarn org.apache.cordova.**
