package aaa.corex.ai

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import org.json.JSONObject
import java.util.Locale

/**
 * Bridge between the hosted frontend and the phone.
 * Frontend calls: CorexNative.speak / startListening / openApp / scheduleReminder
 * Shell calls back: window.onNativeSpeech(text) / onNativeSpeechError()
 */
class NativeBridge(private val context: Context, private val webView: WebView) {

    private var tts: TextToSpeech? = null
    private var ttsReady = false

    init {
        tts = TextToSpeech(context) { status -> ttsReady = status == TextToSpeech.SUCCESS }
    }

    @JavascriptInterface
    fun speak(text: String, rate: Double, language: String) {
        webView.post {
            val engine = tts ?: return@post
            if (!ttsReady) return@post
            engine.language = when {
                language == "bn" || (language == "auto" && text.any { it in '\u0980'..'\u09FF' }) ->
                    Locale("bn", "BD")
                language.isNotBlank() && language != "auto" -> Locale(language)
                else -> Locale.getDefault()
            }
            engine.setSpeechRate(rate.toFloat().coerceIn(0.5f, 2.0f))
            engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "corex")
        }
    }

    @JavascriptInterface
    fun startListening(language: String) {
        webView.post {
            if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                js("window.onNativeSpeechError && window.onNativeSpeechError()")
                return@post
            }
            val recognizer = SpeechRecognizer.createSpeechRecognizer(context)
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onResults(results: Bundle?) {
                    val text = results
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull().orEmpty()
                    js("window.onNativeSpeech && window.onNativeSpeech(${JSONObject.quote(text)})")
                    recognizer.destroy()
                }
                override fun onError(error: Int) {
                    js("window.onNativeSpeechError && window.onNativeSpeechError()")
                    recognizer.destroy()
                }
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onPartialResults(partialResults: Bundle?) {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE,
                    if (language.isBlank() || language == "auto") "bn-BD" else language
                )
            }
            recognizer.startListening(intent)
        }
    }

    /** "YouTube খোলো" -> find installed app by name/label and launch it. */
    @JavascriptInterface
    fun openApp(name: String) {
        webView.post {
            val pm = context.packageManager
            val query = name.trim().lowercase()
            val launchable = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            val match = pm.queryIntentActivities(launchable, 0).firstOrNull { info ->
                val label = info.loadLabel(pm).toString().lowercase()
                label == query || label.contains(query) ||
                    info.activityInfo.packageName.lowercase().contains(query.replace(" ", ""))
            }
            if (match == null) {
                Toast.makeText(context, "$name অ্যাপটা পেলাম না / App not found: $name", Toast.LENGTH_LONG).show()
                return@post
            }
            val launch = pm.getLaunchIntentForPackage(match.activityInfo.packageName)
            if (launch != null) context.startActivity(launch)
        }
    }

    @JavascriptInterface
    fun scheduleReminder(text: String, atMillis: Long) {
        val intent = Intent(context, ReminderReceiver::class.java)
            .putExtra("text", text)
        val pending = PendingIntent.getBroadcast(
            context, (atMillis % Int.MAX_VALUE).toInt(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        // Inexact on purpose: no SCHEDULE_EXACT_ALARM permission needed on Android 15.
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pending)
    }

    @JavascriptInterface
    fun getVersion(): String = BuildConfig.VERSION_NAME

    private fun js(code: String) = webView.post { webView.evaluateJavascript(code, null) }
}
