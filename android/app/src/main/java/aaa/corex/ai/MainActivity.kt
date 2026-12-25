package aaa.corex.ai

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.content.ContentValues
import android.provider.MediaStore
import android.webkit.CookieManager
import android.webkit.ServiceWorkerController
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient


/**
 * Thin shell: almost nothing lives in the app. It loads the hosted
 * frontend from the one link (BuildConfig.COREX_URL); the frontend caches
 * itself on the phone via its service worker + WebView cache, while the
 * backend (AI key, auth, history) never leaves the server.
 * Native code exists only for what the web cannot do: voice, reminders,
 * opening other apps (see NativeBridge). Phase 2/3 hooks are in Hooks.kt.
 */
class MainActivity : Activity() {

    private lateinit var webView: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var cameraUri: Uri? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val permissions = mutableListOf(Manifest.permission.RECORD_AUDIO)
        if (Build.VERSION.SDK_INT >= 33) permissions += Manifest.permission.POST_NOTIFICATIONS
        val missing = permissions.filter {
            checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) requestPermissions(missing.toTypedArray(), 1)

        // Allow the frontend's service worker (frontend download/cache)
        ServiceWorkerController.getInstance().serviceWorkerWebSettings.apply {
            allowContentAccess = true
            cacheMode = WebSettings.LOAD_DEFAULT
        }

        webView = WebView(this)
        setContentView(webView)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)
        webView.addJavascriptInterface(NativeBridge(this, webView), "CorexNative")
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url.toString()
                // Keep the app on its own link; external links open in browser
                return if (url.startsWith(BuildConfig.COREX_URL)) false else {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url)); true
                }
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            // Photo upload / camera for "ফটো দেখতে পাবে"
            override fun onShowFileChooser(
                view: WebView, callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                cameraUri = contentResolver.insert(
                    MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                    ContentValues().apply {
                        put(MediaStore.Images.Media.DISPLAY_NAME, "corex-photo-${System.currentTimeMillis()}.jpg")
                        put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                    }
                )
                val camera = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, cameraUri)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                val gallery = Intent(Intent.ACTION_GET_CONTENT).setType("image/*")
                val chooser = Intent.createChooser(gallery, "Photo")
                    .putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(camera))
                @Suppress("DEPRECATION")
                startActivityForResult(chooser, 2)
                return true
            }
        }
        if (savedInstanceState == null) webView.loadUrl(BuildConfig.COREX_URL)
        else webView.restoreState(savedInstanceState)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != 2) return
        val result = when {
            resultCode != RESULT_OK -> null
            data?.data != null -> arrayOf(data.data!!)
            cameraUri != null -> arrayOf(cameraUri!!)
            else -> null
        }
        fileCallback?.onReceiveValue(result)
        fileCallback = null
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }
}
