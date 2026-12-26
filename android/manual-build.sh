#!/usr/bin/env bash
# Manual debug-APK build without Gradle (Gradle build also works normally).
# Needs: JDK 17, Android SDK platform 35 + build-tools 35, Kotlin compiler jar.
# Env: JAVA_HOME, ANDROID_HOME, KOTLIN_COMPILER_JAR, KOTLIN_STDLIB_JAR,
#      COREX_URL (the one link; default placeholder)
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$JAVA_HOME/bin:$PATH"
COREX_URL="${COREX_URL:-https://corexai.atifahmed2789.workers.dev}"
BT="$ANDROID_HOME/build-tools/35.0.0"
ANDROID_JAR="$ANDROID_HOME/platforms/android-35/android.jar"
BUILD=app/build/manual
mkdir -p "$BUILD/gen/aaa/corex/ai" "$BUILD/dex"

cat > "$BUILD/gen/aaa/corex/ai/BuildConfig.kt" <<EOF
package aaa.corex.ai
object BuildConfig {
    const val VERSION_NAME = "0.1.0"
    const val COREX_URL = "$COREX_URL"
}
EOF

"$JAVA_HOME/bin/java" -Xmx768m -cp "$KOTLIN_COMPILER_JAR:$KOTLIN_STDLIB_JAR:${KOTLIN_COMPILER_CP:-}" \
  org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
  -classpath "$ANDROID_JAR:$KOTLIN_STDLIB_JAR" -jvm-target 17 -no-stdlib \
  -d "$BUILD/classes.jar" \
  app/src/main/java/aaa/corex/ai/*.kt "$BUILD/gen/aaa/corex/ai/BuildConfig.kt"

"$BT/d8" --lib "$ANDROID_JAR" --min-api 26 --output "$BUILD/dex" \
  "$BUILD/classes.jar" "$KOTLIN_STDLIB_JAR"

"$BT/aapt2" compile --dir app/src/main/res -o "$BUILD/res.zip"
# aapt2 wants the package in the manifest; Gradle takes it from build.gradle.
sed 's|<manifest |<manifest package="aaa.corex.ai" |' \
  app/src/main/AndroidManifest.xml > "$BUILD/AndroidManifest.xml"
"$BT/aapt2" link -o "$BUILD/unsigned.apk" -I "$ANDROID_JAR" \
  --manifest "$BUILD/AndroidManifest.xml" "$BUILD/res.zip" \
  --min-sdk-version 26 --target-sdk-version 35 \
  --version-code 1 --version-name 0.1.0

(cd "$BUILD/dex" && zip -q ../unsigned.apk classes.dex)
"$BT/zipalign" -f 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"

if [ ! -f "$BUILD/debug.keystore" ]; then
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$BUILD/debug.keystore" \
    -storepass android -keypass android -alias androiddebugkey \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Android Debug,O=Corex,C=BD" >/dev/null 2>&1
fi
"$BT/apksigner" sign --ks "$BUILD/debug.keystore" \
  --ks-pass pass:android --key-pass pass:android \
  --out app/build/outputs/apk/debug/app-debug.apk "$BUILD/aligned.apk" 2>/dev/null || {
  mkdir -p app/build/outputs/apk/debug
  "$BT/apksigner" sign --ks "$BUILD/debug.keystore" \
    --ks-pass pass:android --key-pass pass:android \
    --out app/build/outputs/apk/debug/app-debug.apk "$BUILD/aligned.apk"
}
echo "APK: app/build/outputs/apk/debug/app-debug.apk (COREX_URL=$COREX_URL)"
