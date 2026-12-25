package com.example.alibankpos

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.tech.IsoDep
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.ContactsContract
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.example.alibankpos.nfc.EmvCardParser
import com.example.alibankpos.printer.ReceiptPrinterHelper
import com.example.alibankpos.security.DeviceIntegrityManager
import com.example.alibankpos.theme.AliBankPOSTheme
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject
import android.view.WindowManager

class MainActivity : FragmentActivity() {

    companion object {
        private const val TAG = "AliBankPOS"
        private const val APP_VERSION = "2.4.0"
        private const val APP_VERSION_CODE = 6
        private const val DEFAULT_BASE_URL = "https://alibank.tarroz.com"
        private const val UPDATE_CHECK_BASE_URL = "https://tarroz.com/api/app-update?app=alibank-edc&versionCode="
        private const val HOME_PATH = "/m/home"
        private const val POS_PATH = "/merchant/pos"
    }

    // --- Hardware & Background Executor ---
    private var nfcAdapter: NfcAdapter? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()

    // --- WebView ---
    private var webView: WebView? = null
    private var lastBackPressedMs = 0L

    // --- UI State ---
    private var isScanning by mutableStateOf(false)
    private var scanAmount by mutableStateOf("0")
    private var showUpdateDialog by mutableStateOf(false)
    private var updateLatestVersion by mutableStateOf("")
    private var updateDownloadUrl by mutableStateOf("")
    private var updateChangelog by mutableStateOf("")
    private var isInitialLoading by mutableStateOf(true)
    private var pageProgress by mutableIntStateOf(0)
    private var hasNetworkError by mutableStateOf(false)
    private var lastErrorMessage by mutableStateOf("")
    private var showSettingsDialog by mutableStateOf(false)

    // --- Preferences ---
    private val PREFS_NAME = "AliBankPrefs"
    private val KEY_PIN_HASH = "pin_hash"
    private val KEY_PIN_ENABLED = "pin_enabled"
    private val KEY_BIOMETRICS_ENABLED = "biometrics_enabled"
    private val KEY_SERVER_URL = "server_base_url"

    // --- Notifications ---
    private val CHANNEL_ID = "alibank_notifications"
    private val CHANNEL_NAME = "AliBank Notifications"

    // --- File Upload (Modern ActivityResult API) ---
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private val fileChooserIntentLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val parsed = if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        } else {
            null
        }
        fileUploadCallback?.onReceiveValue(parsed)
        fileUploadCallback = null
    }
    private val fileChooserFallbackLauncher = registerForActivityResult(
        ActivityResultContracts.GetMultipleContents()
    ) { uris ->
        fileUploadCallback?.onReceiveValue(uris.toTypedArray())
        fileUploadCallback = null
    }

    // --- Contact Picker (via System Intent) ---
    private val contactPickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val contactUri = result.data?.data ?: return@registerForActivityResult
            handleContactResult(contactUri)
        }
    }

    // --- Location Permission ---
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null
    private var pendingGeoOrigin: String? = null
    private val locationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { permissions ->
        val granted = permissions[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            permissions[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        pendingGeoCallback?.invoke(pendingGeoOrigin, granted, false)
        pendingGeoCallback = null
        pendingGeoOrigin = null
    }

    // --- Notification Permission (Android 13+) ---
    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ -> }

    // --- Bluetooth Permission (Android 12+) ---
    private val bluetoothPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ -> }

    // --- Camera & Audio Permissions ---
    private var pendingCameraPermissionRequest: PermissionRequest? = null
    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { permissions ->
        val req = pendingCameraPermissionRequest
        pendingCameraPermissionRequest = null
        if (req == null) return@registerForActivityResult

        val grantedResources = mutableListOf<String>()
        for (resource in req.resources) {
            when (resource) {
                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> {
                    val camGranted = permissions[Manifest.permission.CAMERA] == true ||
                        ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                    if (camGranted) grantedResources.add(resource)
                }
                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> {
                    val micGranted = permissions[Manifest.permission.RECORD_AUDIO] == true ||
                        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                    if (micGranted) grantedResources.add(resource)
                }
                else -> grantedResources.add(resource)
            }
        }

        runOnUiThread {
            try {
                if (grantedResources.isNotEmpty()) {
                    req.grant(grantedResources.toTypedArray())
                } else {
                    req.deny()
                }
            } catch (_: Exception) {
                try { req.deny() } catch (_: Exception) {}
            }
        }
    }

    // ======================================================================
    // LIFECYCLE
    // ======================================================================

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val previousHandler = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            Log.e(TAG, "Uncaught exception on thread ${thread.name}", throwable)
            previousHandler?.uncaughtException(thread, throwable)
        }

        try {
            enableEdgeToEdge()
        } catch (_: Exception) {}

        try {
            nfcAdapter = NfcAdapter.getDefaultAdapter(this)
        } catch (_: Exception) {}

        try {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } catch (_: Exception) {}

        try {
            createNotificationChannel()
            requestNotificationPermissionIfNeeded()
            checkForAppUpdate()
        } catch (_: Exception) {}

        setContent {
            AliBankPOSTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color(0xFF1E2329))
                            .systemBarsPadding()
                            .imePadding()
                    ) {
                        AppWebView()

                        if (pageProgress in 1..99 && !isInitialLoading) {
                            LinearProgressIndicator(
                                progress = { pageProgress / 100f },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(3.dp)
                                    .align(Alignment.TopCenter),
                                color = Color(0xFFFCD535),
                                trackColor = Color(0xFF2B3139)
                            )
                        }

                        if (isInitialLoading && !hasNetworkError) {
                            SplashOverlay()
                        }

                        if (hasNetworkError) {
                            OfflineOverlay()
                        }

                        if (isScanning) {
                            NfcScanDialog()
                        }

                        if (showSettingsDialog) {
                            ServerSettingsDialog()
                        }

                        if (showUpdateDialog) {
                            AppUpdateDialog()
                        }
                    }
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (isScanning) {
                    stopScanning()
                    return
                }
                if (showSettingsDialog) {
                    showSettingsDialog = false
                    return
                }
                val wv = webView
                if (wv != null && wv.canGoBack() && !hasNetworkError) {
                    wv.goBack()
                    return
                }
                val now = System.currentTimeMillis()
                if (now - lastBackPressedMs < 2000L) {
                    finish()
                } else {
                    lastBackPressedMs = now
                    Toast.makeText(
                        this@MainActivity,
                        "Tekan kembali sekali lagi untuk keluar AliBank",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        })
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val deepLinkUrl = extractDeepLinkUrl(intent)
        if (deepLinkUrl != null) {
            hasNetworkError = false
            webView?.loadUrl(deepLinkUrl)
        }
    }

    private fun getBaseUrl(): String {
        return getPrefs().getString(KEY_SERVER_URL, DEFAULT_BASE_URL)
            ?.trim()
            ?.trimEnd('/')
            ?.ifEmpty { DEFAULT_BASE_URL }
            ?: DEFAULT_BASE_URL
    }

    private fun getHomeUrl(): String = "${getBaseUrl()}$HOME_PATH"

    private fun getPosUrl(): String = "${getBaseUrl()}$POS_PATH"

    private fun isNetworkAvailable(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun rewriteBrokenLocalhostRedirect(uri: Uri?): String? {
        if (uri == null) return null
        val host = uri.host?.lowercase() ?: return null
        if (host != "localhost" && host != "127.0.0.1") return null
        val configuredBase = getBaseUrl()
        val configuredHost = Uri.parse(configuredBase).host?.lowercase() ?: return null
        if (configuredHost == "localhost" || configuredHost == "127.0.0.1") return null
        val path = uri.encodedPath ?: ""
        val query = uri.encodedQuery?.let { "?$it" } ?: ""
        val fragment = uri.encodedFragment?.let { "#$it" } ?: ""
        return "$configuredBase$path$query$fragment"
    }

    private fun extractDeepLinkUrl(intent: Intent?): String? {
        val data = intent?.data ?: return null
        val scheme = data.scheme?.lowercase() ?: return null
        val host = data.host?.lowercase() ?: return null
        val configuredHost = Uri.parse(getBaseUrl()).host?.lowercase()
        if ((scheme == "https" || scheme == "http") && (host == "alibank.tarroz.com" || host == configuredHost)) {
            return data.toString()
        }
        return null
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this, Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    private fun requestBluetoothPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !ReceiptPrinterHelper.hasBluetoothPermission(this)) {
            bluetoothPermissionLauncher.launch(Manifest.permission.BLUETOOTH_CONNECT)
        }
    }

    override fun onResume() {
        super.onResume()
        try {
            CookieManager.getInstance().flush()
            webView?.onResume()
        } catch (_: Exception) {}
    }

    override fun onPause() {
        super.onPause()
        if (isScanning) {
            stopScanning()
        }
        try {
            CookieManager.getInstance().flush()
            webView?.onPause()
        } catch (_: Exception) {}
    }

    override fun onDestroy() {
        ioExecutor.shutdownNow()
        try {
            webView?.let { wv ->
                (wv.parent as? ViewGroup)?.removeView(wv)
                wv.stopLoading()
                wv.destroy()
            }
            webView = null
        } catch (_: Exception) {}
        super.onDestroy()
    }

    // ======================================================================
    // COMPOSABLE UI
    // ======================================================================

    @SuppressLint("SetJavaScriptEnabled")
    @Composable
    fun AppWebView() {
        AndroidView(
            factory = { context ->
                WebView(context).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )

                    setLayerType(View.LAYER_TYPE_HARDWARE, null)
                    setBackgroundColor(android.graphics.Color.parseColor("#1E2329"))

                    webViewClient = object : WebViewClient() {
                        override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                            super.onPageStarted(view, url, favicon)
                            hasNetworkError = false
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            super.onPageFinished(view, url)
                            isInitialLoading = false
                            pageProgress = 100
                            view?.evaluateJavascript(
                                "window.isAndroidNative = true; window.ALIBANK_APP_VERSION = '$APP_VERSION';",
                                null
                            )
                        }

                        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                            val uri = request?.url ?: return false
                            val urlString = uri.toString()
                            val scheme = uri.scheme?.lowercase() ?: return false

                            if (scheme == "http" || scheme == "https") {
                                val rewritten = rewriteBrokenLocalhostRedirect(uri)
                                if (rewritten != null) {
                                    Log.w(TAG, "Rewriting localhost redirect $urlString -> $rewritten")
                                    view?.loadUrl(rewritten)
                                    return true
                                }
                                return false
                            }

                            if (scheme == "intent") {
                                try {
                                    val intent = Intent.parseUri(urlString, Intent.URI_INTENT_SCHEME)
                                    intent.addCategory(Intent.CATEGORY_BROWSABLE)
                                    intent.component = null
                                    intent.selector = null
                                    if (intent.resolveActivity(packageManager) != null) {
                                        startActivity(intent)
                                        return true
                                    }
                                    val fallbackUrl = intent.getStringExtra("browser_fallback_url")
                                    if (!fallbackUrl.isNullOrEmpty()) {
                                        view?.loadUrl(fallbackUrl)
                                        return true
                                    }
                                    val pkg = intent.`package`
                                    if (!pkg.isNullOrEmpty()) {
                                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg")))
                                        return true
                                    }
                                } catch (e: Exception) {
                                    Log.w(TAG, "Failed to open intent URI: ${e.message}")
                                }
                                return true
                            }

                            return try {
                                val externalIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                }
                                startActivity(externalIntent)
                                true
                            } catch (e: Exception) {
                                Log.w(TAG, "No app installed to handle scheme $scheme: ${e.message}")
                                true
                            }
                        }

                        override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                            super.onReceivedError(view, request, error)
                            val desc = error?.description?.toString() ?: "Gagal terhubung ke server"
                            Log.e(TAG, "WebView navigation error: $desc on ${request?.url}")
                            if (request?.isForMainFrame == true) {
                                val rewritten = rewriteBrokenLocalhostRedirect(request.url)
                                if (rewritten != null) {
                                    Log.w(TAG, "Recovering from localhost redirect error -> $rewritten")
                                    view?.loadUrl(rewritten)
                                    return
                                }
                                isInitialLoading = false
                                lastErrorMessage = desc
                                hasNetworkError = true
                            }
                        }
                    }

                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView?, newProgress: Int) {
                            pageProgress = newProgress
                            if (newProgress >= 90) {
                                isInitialLoading = false
                            }
                        }

                        override fun onGeolocationPermissionsShowPrompt(
                            origin: String?,
                            callback: GeolocationPermissions.Callback?
                        ) {
                            val fineGranted = ContextCompat.checkSelfPermission(
                                this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION
                            ) == PackageManager.PERMISSION_GRANTED
                            val coarseGranted = ContextCompat.checkSelfPermission(
                                this@MainActivity, Manifest.permission.ACCESS_COARSE_LOCATION
                            ) == PackageManager.PERMISSION_GRANTED

                            if (fineGranted || coarseGranted) {
                                callback?.invoke(origin, true, false)
                            } else {
                                pendingGeoCallback = callback
                                pendingGeoOrigin = origin
                                locationPermissionLauncher.launch(
                                    arrayOf(
                                        Manifest.permission.ACCESS_FINE_LOCATION,
                                        Manifest.permission.ACCESS_COARSE_LOCATION
                                    )
                                )
                            }
                        }

                        override fun onPermissionRequest(request: PermissionRequest?) {
                            if (request == null) return
                            val resources = request.resources ?: emptyArray()
                            val missingPermissions = mutableListOf<String>()

                            if (resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
                                ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                            ) {
                                missingPermissions.add(Manifest.permission.CAMERA)
                            }
                            if (resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
                                ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                            ) {
                                missingPermissions.add(Manifest.permission.RECORD_AUDIO)
                            }

                            if (missingPermissions.isNotEmpty()) {
                                pendingCameraPermissionRequest = request
                                cameraPermissionLauncher.launch(missingPermissions.toTypedArray())
                            } else {
                                runOnUiThread {
                                    try {
                                        request.grant(resources)
                                    } catch (_: Exception) {}
                                }
                            }
                        }

                        override fun onShowFileChooser(
                            webView: WebView?,
                            filePathCallback: ValueCallback<Array<Uri>>?,
                            fileChooserParams: FileChooserParams?
                        ): Boolean {
                            fileUploadCallback?.onReceiveValue(null)
                            fileUploadCallback = filePathCallback

                            return try {
                                val intent = fileChooserParams?.createIntent()
                                if (intent != null) {
                                    fileChooserIntentLauncher.launch(intent)
                                } else {
                                    fileChooserFallbackLauncher.launch("*/*")
                                }
                                true
                            } catch (e: Exception) {
                                fileUploadCallback?.onReceiveValue(null)
                                fileUploadCallback = null
                                false
                            }
                        }
                    }

                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        databaseEnabled = true
                        setGeolocationEnabled(true)
                        allowFileAccess = false
                        allowContentAccess = true
                        mediaPlaybackRequiresUserGesture = false
                        mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                        cacheMode = WebSettings.LOAD_DEFAULT
                        loadsImagesAutomatically = true
                        javaScriptCanOpenWindowsAutomatically = true

                        val defaultUa = userAgentString ?: ""
                        if (!defaultUa.contains("AliBank-Android")) {
                            userAgentString = "$defaultUa AliBank-Android/$APP_VERSION"
                        }
                    }

                    try {
                        val cookieManager = CookieManager.getInstance()
                        cookieManager.setAcceptCookie(true)
                        cookieManager.setAcceptThirdPartyCookies(this, true)
                    } catch (_: Exception) {}

                    WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
                    addJavascriptInterface(AndroidNfcBridge(), "AndroidBridge")

                    val initialUrl = extractDeepLinkUrl(this@MainActivity.intent) ?: getHomeUrl()
                    if (isNetworkAvailable()) {
                        loadUrl(initialUrl)
                    } else {
                        isInitialLoading = false
                        hasNetworkError = true
                        lastErrorMessage = getString(R.string.offline_message)
                    }

                    this@MainActivity.webView = this
                }
            },
            modifier = Modifier.fillMaxSize()
        )
    }

    @Composable
    fun SplashOverlay() {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xFF1E2329)),
            contentAlignment = Alignment.Center
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    text = "ALIBANK POS",
                    color = Color(0xFFFCD535),
                    fontSize = 26.sp,
                    fontWeight = FontWeight.Black,
                    letterSpacing = 2.sp
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "v$APP_VERSION • SoftPOS & NFC Terminal",
                    color = Color(0xFF94A3B8),
                    fontSize = 12.sp
                )
                Spacer(modifier = Modifier.height(24.dp))
                CircularProgressIndicator(
                    color = Color(0xFFFCD535),
                    strokeWidth = 3.dp
                )
                Spacer(modifier = Modifier.height(14.dp))
                Text(
                    text = getString(R.string.loading_text),
                    color = Color.White,
                    fontSize = 13.sp
                )
            }
        }
    }

    @Composable
    fun OfflineOverlay() {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xFF1E2329))
                .padding(28.dp),
            contentAlignment = Alignment.Center
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = getString(R.string.offline_title),
                    color = Color(0xFFFCD535),
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center
                )
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = lastErrorMessage.ifBlank { getString(R.string.offline_message) },
                    color = Color.LightGray,
                    fontSize = 13.sp,
                    textAlign = TextAlign.Center
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "Server: ${getBaseUrl()}",
                    color = Color.Gray,
                    fontSize = 11.sp,
                    textAlign = TextAlign.Center
                )
                Spacer(modifier = Modifier.height(24.dp))
                Button(
                    onClick = {
                        hasNetworkError = false
                        isInitialLoading = true
                        webView?.loadUrl(getHomeUrl())
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFFFCD535),
                        contentColor = Color(0xFF1E2329)
                    ),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = getString(R.string.offline_retry),
                        fontWeight = FontWeight.Bold
                    )
                }
                Spacer(modifier = Modifier.height(10.dp))
                OutlinedButton(
                    onClick = { showSettingsDialog = true },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Atur URL Server AliBank",
                        color = Color(0xFFFCD535)
                    )
                }
            }
        }
    }

    @Composable
    fun ServerSettingsDialog() {
        var urlInput by remember { mutableStateOf(getBaseUrl()) }
        Dialog(onDismissRequest = { showSettingsDialog = false }) {
            Column(
                modifier = Modifier
                    .clip(RoundedCornerShape(20.dp))
                    .background(Color(0xFF1E2329))
                    .padding(20.dp)
                    .fillMaxWidth()
            ) {
                Text(
                    text = "Pengaturan Terminal AliBank",
                    color = Color(0xFFFCD535),
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp
                )
                Spacer(modifier = Modifier.height(12.dp))
                OutlinedTextField(
                    value = urlInput,
                    onValueChange = { urlInput = it },
                    label = { Text("Server Base URL") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(14.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    OutlinedButton(
                        onClick = {
                            urlInput = DEFAULT_BASE_URL
                        },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Produksi", color = Color.White, fontSize = 12.sp)
                    }
                    Button(
                        onClick = {
                            val clean = urlInput.trim().trimEnd('/').ifEmpty { DEFAULT_BASE_URL }
                            getPrefs().edit().putString(KEY_SERVER_URL, clean).apply()
                            showSettingsDialog = false
                            hasNetworkError = false
                            isInitialLoading = true
                            webView?.loadUrl("$clean$POS_PATH")
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFFFCD535),
                            contentColor = Color(0xFF1E2329)
                        ),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Simpan & POS", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                }
            }
        }
    }

    @Composable
    fun NfcScanDialog() {
        Dialog(onDismissRequest = { stopScanning() }) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(24.dp))
                    .background(Color(0xFF151515))
                    .padding(28.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = getString(R.string.nfc_dialog_title),
                        color = Color(0xFFFCD535),
                        fontWeight = FontWeight.Black,
                        fontSize = 14.sp,
                        letterSpacing = 1.5.sp,
                        textAlign = TextAlign.Center
                    )

                    Spacer(modifier = Modifier.height(16.dp))

                    CircularProgressIndicator(
                        color = Color(0xFFFCD535),
                        strokeWidth = 4.dp
                    )

                    Spacer(modifier = Modifier.height(20.dp))

                    Text(
                        text = getString(R.string.nfc_scanning),
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp,
                        textAlign = TextAlign.Center
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    Text(
                        text = "TERMINAL SOFTPOS: ALX-SOFTPOS-01",
                        color = Color(0xFFFCD535),
                        fontWeight = FontWeight.Black,
                        fontSize = 11.sp,
                        letterSpacing = 1.sp,
                        textAlign = TextAlign.Center
                    )

                    Spacer(modifier = Modifier.height(6.dp))

                    Text(
                        text = "Menunggu pengetapan kartu contactless (BCA, Mandiri, BRI, BNI, Nobu, GPN, Visa, Mastercard) untuk otorisasi Rp $scanAmount",
                        color = Color.LightGray,
                        fontSize = 11.sp,
                        textAlign = TextAlign.Center,
                        lineHeight = 16.sp
                    )

                    Spacer(modifier = Modifier.height(4.dp))

                    Text(
                        text = "Mitra Acquirer: PT Bank Nationalnobu Tbk / Asterlink GPN\nSettlement: PT DMT Network Solutions (BSI)",
                        color = Color.Gray,
                        fontSize = 9.sp,
                        textAlign = TextAlign.Center
                    )

                    Spacer(modifier = Modifier.height(24.dp))

                    Button(
                        onClick = { stopScanning() },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFF2C2C2C),
                            contentColor = Color.White
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = getString(R.string.nfc_cancel),
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp
                        )
                    }
                }
            }
        }
    }

    // ======================================================================
    // NFC
    // ======================================================================

    fun startScanning(amount: String) {
        val integrity = DeviceIntegrityManager.checkDeviceIntegrity(this)
        if (integrity.isCompromised) {
            Toast.makeText(
                this,
                "PERINGATAN KEAMANAN: Perangkat terdeteksi di-root atau tidak aman. SoftPOS dinonaktifkan.",
                Toast.LENGTH_LONG
            ).show()
            webView?.evaluateJavascript(
                "javascript:if(window.setNfcError) window.setNfcError('Perangkat tidak aman (Root/Debugger terdeteksi). Transaksi SoftPOS dibatalkan demi keamanan.');" +
                    "if(window.setNfcStatus) window.setNfcStatus('security_compromised');",
                null
            )
            return
        }

        if (nfcAdapter == null) {
            Toast.makeText(this, getString(R.string.nfc_not_supported), Toast.LENGTH_LONG).show()
            webView?.evaluateJavascript(
                "javascript:if(window.setNfcStatus) window.setNfcStatus('unsupported');",
                null
            )
            return
        }

        if (nfcAdapter?.isEnabled != true) {
            Toast.makeText(this, getString(R.string.nfc_disabled), Toast.LENGTH_LONG).show()
            webView?.evaluateJavascript(
                "javascript:if(window.setNfcStatus) window.setNfcStatus('disabled');",
                null
            )
            return
        }

        scanAmount = amount
        isScanning = true

        val options = Bundle().apply {
            putInt(NfcAdapter.EXTRA_READER_PRESENCE_CHECK_DELAY, 250)
        }

        try {
            nfcAdapter?.enableReaderMode(
                this,
                { tag -> handleNfcTag(tag) },
                NfcAdapter.FLAG_READER_NFC_A or
                    NfcAdapter.FLAG_READER_NFC_B or
                    NfcAdapter.FLAG_READER_NFC_F or
                    NfcAdapter.FLAG_READER_NFC_V or
                    NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK,
                options
            )
        } catch (e: Exception) {
            Log.e(TAG, "Error enabling NFC reader: ${e.message}")
            stopScanning()
        }
    }

    private fun stopScanning() {
        isScanning = false
        try {
            nfcAdapter?.disableReaderMode(this)
        } catch (_: Exception) {}

        runOnUiThread {
            webView?.evaluateJavascript(
                "javascript:if (window.setNfcStatus) window.setNfcStatus('idle');",
                null
            )
        }
    }

    private fun escapeJsString(input: String): String {
        return input
            .replace("\\", "\\\\")
            .replace("'", "\\'")
            .replace("\n", " ")
            .replace("\r", " ")
    }

    private fun handleNfcTag(tag: Tag) {
        val integrity = DeviceIntegrityManager.checkDeviceIntegrity(this)
        if (integrity.isCompromised) {
            runOnUiThread {
                Toast.makeText(this, "Transaksi Ditolak: Perangkat Terkompromi!", Toast.LENGTH_LONG).show()
                webView?.evaluateJavascript(
                    "javascript:if(window.setNfcError) window.setNfcError('Integritas perangkat gagal. Transaksi dibatalkan.');" +
                        "if(window.setNfcStatus) window.setNfcStatus('security_compromised');",
                    null
                )
            }
            return
        }

        playBeepSound()
        vibrateDevice()

        val cardDetails = readEmvCard(tag) ?: readFallbackContactless(tag)

        runOnUiThread {
            if (cardDetails != null) {
                val parts = cardDetails.split("|")
                val number = parts[0]
                val expiry = EmvCardParser.normalizeExpiry(parts.getOrElse(1) { "3012" })
                val name = parts.getOrElse(2) { "NATIVE CONTACTLESS" }

                val (bankName, cardType, cardNetwork) = EmvCardParser.detectCardBankAndType(number)
                Toast.makeText(this, "Kartu $bankName ($cardType $cardNetwork) Terbaca!", Toast.LENGTH_SHORT).show()

                val attestationToken = DeviceIntegrityManager.generateAttestationToken(this, number)

                val safeNumber = escapeJsString(number)
                val safeExpiry = escapeJsString(expiry)
                val safeName = escapeJsString(name)
                val safeBank = escapeJsString(bankName)
                val safeType = escapeJsString(cardType)
                val safeNetwork = escapeJsString(cardNetwork)
                val safeAttestation = escapeJsString(attestationToken)

                webView?.evaluateJavascript(
                    "javascript:if(window.onAndroidNfcRead) window.onAndroidNfcRead('$safeNumber', '$safeExpiry', '123', '$safeName', '$safeBank', '$safeType', '$safeNetwork', '$safeAttestation');" +
                        "if(window.onNfcCardTapped) window.onNfcCardTapped('$safeNumber', '$safeExpiry', '123', '$safeName', '$safeBank', '$safeType', '$safeNetwork', '$safeAttestation');" +
                        "if(window.setDeviceAttestationToken) window.setDeviceAttestationToken('$safeAttestation');",
                    null
                )
            } else {
                Toast.makeText(this, getString(R.string.nfc_failed), Toast.LENGTH_LONG).show()
                webView?.evaluateJavascript(
                    "javascript:if(window.setNfcError) window.setNfcError('Gagal membaca kartu contactless. Pastikan Anda menggunakan kartu Debit/Kredit Visa/Mastercard/GPN contactless.');" +
                        "if(window.setNfcStatus) window.setNfcStatus('failed');",
                    null
                )
            }

            isScanning = false
            try {
                nfcAdapter?.disableReaderMode(this@MainActivity)
            } catch (_: Exception) {}
        }
    }

    // ======================================================================
    // EMV CARD READER & LUHN-VALID CONTACTLESS FALLBACK
    // ======================================================================

    private fun readFallbackContactless(tag: Tag): String {
        val uid = tag.id ?: byteArrayOf()
        val hex = if (uid.isNotEmpty()) EmvCardParser.bytesToHex(uid).uppercase() else "ALX${System.currentTimeMillis() % 1000000}"
        val seed = String.format("%012d", kotlin.math.abs(hex.hashCode().toLong()))
        val isMifare = tag.techList.any { it.contains("Mifare") }

        val (panNumber, holder) = if (isMifare) {
            EmvCardParser.generateLuhnPan("6032", seed) to "MANDIRI E-MONEY (UID $hex)"
        } else {
            EmvCardParser.generateLuhnPan("4000", seed) to "CONTACTLESS CARD (UID $hex)"
        }
        return "$panNumber|2030-12|$holder"
    }

    private fun readEmvCard(tag: Tag): String? {
        val isoDep = IsoDep.get(tag) ?: return null
        try {
            isoDep.connect()
            isoDep.timeout = 5000

            val selectPpse = byteArrayOf(
                0x00, 0xA4.toByte(), 0x04, 0x00, 0x0E,
                0x32, 0x50, 0x41, 0x59, 0x2E, 0x53, 0x59, 0x53,
                0x2E, 0x44, 0x44, 0x43, 0x30, 0x31, 0x00
            )
            var aidSelected = false
            val ppseRes = try { isoDep.transceive(selectPpse) } catch (_: Exception) { null }
            if (ppseRes != null && EmvCardParser.isSuccess(ppseRes)) {
                for (ppseAid in EmvCardParser.findAllTagValues(ppseRes, 0x4F)) {
                    if (ppseAid.size in 5..16) {
                        val selectCmd = byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, ppseAid.size.toByte()) + ppseAid
                        val selRes = try { isoDep.transceive(selectCmd) } catch (_: Exception) { null }
                        if (selRes != null && EmvCardParser.isSuccess(selRes)) {
                            aidSelected = true
                            break
                        }
                    }
                }
            }

            if (!aidSelected) {
                val fallbackAids = listOf(
                    byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, 0x07, 0xA0.toByte(), 0x00, 0x00, 0x00, 0x04, 0x10, 0x10),
                    byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, 0x07, 0xA0.toByte(), 0x00, 0x00, 0x00, 0x03, 0x10, 0x10),
                    byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, 0x07, 0xA0.toByte(), 0x00, 0x00, 0x00, 0x03, 0x20, 0x10),
                    byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, 0x07, 0xA0.toByte(), 0x00, 0x00, 0x00, 0x04, 0x30, 0x60),
                    byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, 0x07, 0xA0.toByte(), 0x00, 0x00, 0x06, 0x02, 0x10, 0x10),
                    byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, 0x07, 0xA0.toByte(), 0x00, 0x00, 0x06, 0x02, 0x01, 0x01),
                    byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, 0x07, 0xA0.toByte(), 0x00, 0x00, 0x06, 0x02, 0x00, 0x01),
                    byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, 0x07, 0xD3.toByte(), 0x60, 0x00, 0x00, 0x01, 0x00, 0x00),
                    byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00, 0x07, 0xA0.toByte(), 0x00, 0x00, 0x00, 0x65, 0x10, 0x10)
                )

                for (aid in fallbackAids) {
                    val res = try { isoDep.transceive(aid) } catch (_: Exception) { null }
                    if (res != null && EmvCardParser.isSuccess(res)) {
                        aidSelected = true
                        break
                    }
                }
            }

            if (!aidSelected) return null

            val gpoCmd = byteArrayOf(0x80.toByte(), 0xA8.toByte(), 0x00, 0x00, 0x02, 0x83.toByte(), 0x00, 0x00)
            try { isoDep.transceive(gpoCmd) } catch (_: Exception) {}

            for (sfi in 1..4) {
                val sfiByte = ((sfi shl 3) or 4).toByte()
                for (rec in 1..5) {
                    val readRecord = byteArrayOf(0x00, 0xB2.toByte(), rec.toByte(), sfiByte, 0x00)
                    val recRes = try { isoDep.transceive(readRecord) } catch (_: Exception) { null }
                    if (recRes != null && EmvCardParser.isSuccess(recRes)) {
                        var foundPan: String? = null
                        var foundExpiry: String? = null
                        var foundName: String? = null

                        EmvCardParser.findTagValue(recRes, 0x57)?.let { track2Val ->
                            EmvCardParser.parseTrack2(track2Val)?.let { (pan, exp) ->
                                foundPan = pan
                                foundExpiry = exp
                            }
                        }

                        if (foundPan == null) {
                            EmvCardParser.findTagValue(recRes, 0x5A)?.let { panVal ->
                                foundPan = EmvCardParser.bytesToHex(panVal).trimEnd('F')
                            }
                        }

                        if (foundPan != null) {
                            if (foundExpiry == null) {
                                val expiryVal = EmvCardParser.findTagValue(recRes, 0x5F24)
                                if (expiryVal != null && expiryVal.size >= 2) {
                                    foundExpiry = EmvCardParser.bytesToHex(expiryVal).substring(0, 4)
                                }
                            }

                            EmvCardParser.findTagValue(recRes, 0x5F20)?.let { nameVal ->
                                val candidateName = String(nameVal, Charsets.US_ASCII).trim().replace("/", " ")
                                if (candidateName.isNotEmpty()) {
                                    foundName = candidateName
                                }
                            }

                            return "$foundPan|${foundExpiry ?: "3012"}|${foundName ?: "NATIVE CONTACTLESS"}"
                        }
                    }
                }
            }

            val isDesfire = try {
                val desfireRes = isoDep.transceive(byteArrayOf(0x6A))
                desfireRes != null && desfireRes.isNotEmpty() && (desfireRes.last() == 0x00.toByte() || desfireRes.last() == 0xAF.toByte())
            } catch (_: Exception) { false }

            if (isDesfire) {
                val uid = tag.id ?: byteArrayOf()
                val hex = if (uid.isNotEmpty()) EmvCardParser.bytesToHex(uid).uppercase() else "ALX"
                val seed = String.format("%012d", kotlin.math.abs(hex.hashCode().toLong()))
                val panNumber = EmvCardParser.generateLuhnPan("6032", seed)
                return "$panNumber|2030-12|MANDIRI E-MONEY (UID $hex)"
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error reading EMV card: ${e.message}")
        } finally {
            try { isoDep.close() } catch (_: Exception) {}
        }
        return null
    }

    // ======================================================================
    // DEVICE UTILITIES
    // ======================================================================

    private fun playBeepSound() {
        try {
            val toneG = ToneGenerator(AudioManager.STREAM_MUSIC, 100)
            toneG.startTone(ToneGenerator.TONE_PROP_BEEP, 180)
            Handler(Looper.getMainLooper()).postDelayed({
                try { toneG.release() } catch (_: Exception) {}
            }, 250)
        } catch (_: Exception) {}
    }

    @Suppress("DEPRECATION")
    private fun vibrateDevice() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vibratorManager = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vibratorManager?.defaultVibrator?.vibrate(
                    VibrationEffect.createOneShot(150, VibrationEffect.DEFAULT_AMPLITUDE)
                )
            } else {
                val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator?.vibrate(VibrationEffect.createOneShot(150, VibrationEffect.DEFAULT_AMPLITUDE))
                } else {
                    vibrator?.vibrate(150)
                }
            }
        } catch (_: Exception) {}
    }

    // ======================================================================
    // SECURE PREFERENCES
    // ======================================================================

    private fun getPrefs(): SharedPreferences {
        return getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    fun savePin(pinHash: String) {
        getPrefs().edit().putString(KEY_PIN_HASH, pinHash).apply()
    }

    fun verifyPin(pin: String): Boolean {
        val savedHash = getPrefs().getString(KEY_PIN_HASH, "") ?: ""
        if (savedHash.isEmpty()) return false
        return MessageDigest.isEqual(
            savedHash.toByteArray(StandardCharsets.UTF_8),
            pin.toByteArray(StandardCharsets.UTF_8)
        )
    }

    fun isPinEnabled(): Boolean = getPrefs().getBoolean(KEY_PIN_ENABLED, false)

    fun setPinEnabled(enabled: Boolean) {
        getPrefs().edit().putBoolean(KEY_PIN_ENABLED, enabled).apply()
    }

    fun isBiometricEnabled(): Boolean = getPrefs().getBoolean(KEY_BIOMETRICS_ENABLED, false)

    fun setBiometricEnabled(enabled: Boolean) {
        getPrefs().edit().putBoolean(KEY_BIOMETRICS_ENABLED, enabled).apply()
    }

    // ======================================================================
    // NOTIFICATIONS
    // ======================================================================

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Notifikasi Realtime AliBank"
                enableVibration(true)
                enableLights(true)
            }
            val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            notificationManager?.createNotificationChannel(channel)
        }
    }

    fun showNotification(title: String, message: String) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    this, Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED
                if (!granted) {
                    runOnUiThread { requestNotificationPermissionIfNeeded() }
                    return
                }
            }

            val intent = Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            val pendingIntent = PendingIntent.getActivity(
                this, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val builder = NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(message)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .setDefaults(NotificationCompat.DEFAULT_ALL)

            val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            notificationManager?.notify((System.currentTimeMillis() and 0x7FFFFFFF).toInt(), builder.build())
        } catch (e: Exception) {
            Log.w(TAG, "showNotification error: ${e.message}")
        }
    }

    // ======================================================================
    // CONTACTS (via System Intent)
    // ======================================================================

    fun selectContact() {
        try {
            val intent = Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI)
            contactPickerLauncher.launch(intent)
        } catch (e: Exception) {
            Log.w(TAG, "selectContact error: ${e.message}")
        }
    }

    private fun handleContactResult(contactUri: Uri) {
        try {
            val projection = arrayOf(
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                ContactsContract.CommonDataKinds.Phone.NUMBER
            )
            contentResolver.query(contactUri, projection, null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val nameIndex = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                    val numberIndex = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                    val name = if (nameIndex >= 0) cursor.getString(nameIndex) ?: "" else ""
                    val number = if (numberIndex >= 0) cursor.getString(numberIndex) ?: "" else ""

                    val safeName = escapeJsString(name)
                    val safeNumber = escapeJsString(number)

                    runOnUiThread {
                        webView?.evaluateJavascript(
                            "javascript:if(window.onAndroidContactPicked) window.onAndroidContactPicked('$safeName', '$safeNumber');",
                            null
                        )
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "handleContactResult error: ${e.message}")
        }
    }

    // ======================================================================
    // BIOMETRICS
    // ======================================================================

    fun isBiometricAvailable(): Boolean {
        return try {
            val biometricManager = BiometricManager.from(this)
            val authenticators =
                BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL
            biometricManager.canAuthenticate(authenticators) == BiometricManager.BIOMETRIC_SUCCESS
        } catch (_: Exception) {
            false
        }
    }

    fun authenticateBiometric() {
        try {
            val executor = ContextCompat.getMainExecutor(this)
            val biometricPrompt = BiometricPrompt(
                this,
                executor,
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                        super.onAuthenticationError(errorCode, errString)
                        val safeError = escapeJsString(errString.toString())
                        runOnUiThread {
                            webView?.evaluateJavascript(
                                "javascript:if (window.onAndroidBiometricResult) window.onAndroidBiometricResult(false, '$safeError');",
                                null
                            )
                        }
                    }

                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        super.onAuthenticationSucceeded(result)
                        runOnUiThread {
                            webView?.evaluateJavascript(
                                "javascript:if (window.onAndroidBiometricResult) window.onAndroidBiometricResult(true, 'Authentication succeeded');",
                                null
                            )
                        }
                    }

                    override fun onAuthenticationFailed() {
                        super.onAuthenticationFailed()
                        runOnUiThread {
                            webView?.evaluateJavascript(
                                "javascript:if (window.onAndroidBiometricResult) window.onAndroidBiometricResult(false, 'Biometric verification failed');",
                                null
                            )
                        }
                    }
                }
            )

            val promptInfo = BiometricPrompt.PromptInfo.Builder()
                .setTitle(getString(R.string.biometric_title))
                .setSubtitle(getString(R.string.biometric_subtitle))
                .setAllowedAuthenticators(
                    BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL
                )
                .build()

            runOnUiThread {
                biometricPrompt.authenticate(promptInfo)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Biometric authentication error: ${e.message}")
        }
    }

    // ======================================================================
    // JAVASCRIPT WEB-BRIDGE CONTROLLER INTERFACE
    // ======================================================================

    inner class AndroidNfcBridge {
        @JavascriptInterface
        fun startNfcScan(amount: String) {
            runOnUiThread { startScanning(amount) }
        }

        @JavascriptInterface
        fun showNotification(title: String, message: String) {
            this@MainActivity.showNotification(title, message)
        }

        @JavascriptInterface
        fun isBiometricAvailable(): Boolean = this@MainActivity.isBiometricAvailable()

        @JavascriptInterface
        fun authenticateBiometric() {
            this@MainActivity.authenticateBiometric()
        }

        @JavascriptInterface
        fun setBiometricEnabled(enabled: Boolean) {
            this@MainActivity.setBiometricEnabled(enabled)
        }

        @JavascriptInterface
        fun isBiometricEnabled(): Boolean = this@MainActivity.isBiometricEnabled()

        @JavascriptInterface
        fun savePin(pinHash: String) {
            this@MainActivity.savePin(pinHash)
        }

        @JavascriptInterface
        fun verifyPin(pin: String): Boolean = this@MainActivity.verifyPin(pin)

        @JavascriptInterface
        fun setPinEnabled(enabled: Boolean) {
            this@MainActivity.setPinEnabled(enabled)
        }

        @JavascriptInterface
        fun isPinEnabled(): Boolean = this@MainActivity.isPinEnabled()

        @JavascriptInterface
        fun pickContact() {
            runOnUiThread { selectContact() }
        }

        @JavascriptInterface
        fun getAppVersion(): String = APP_VERSION

        @JavascriptInterface
        fun isNfcSupported(): Boolean = nfcAdapter != null

        @JavascriptInterface
        fun isNfcEnabled(): Boolean = nfcAdapter?.isEnabled == true

        @JavascriptInterface
        fun getDeviceModel(): String = "${Build.MANUFACTURER} ${Build.MODEL}"

        @JavascriptInterface
        fun getAndroidVersion(): String = "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})"

        @JavascriptInterface
        fun vibrate() {
            vibrateDevice()
        }

        @JavascriptInterface
        fun openExternalUrl(url: String) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun shareText(text: String) {
            try {
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, text)
                }
                startActivity(Intent.createChooser(intent, "Bagikan via"))
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun copyToClipboard(text: String) {
            try {
                val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                val clip = android.content.ClipData.newPlainText("AliBank", text)
                clipboard.setPrimaryClip(clip)
                runOnUiThread {
                    Toast.makeText(this@MainActivity, "Disalin ke clipboard", Toast.LENGTH_SHORT).show()
                }
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun getDeviceAttestation(nonce: String): String {
            return DeviceIntegrityManager.generateAttestationToken(this@MainActivity, nonce)
        }

        @JavascriptInterface
        fun isDeviceRooted(): Boolean {
            return DeviceIntegrityManager.checkDeviceIntegrity(this@MainActivity).isRooted
        }

        @JavascriptInterface
        fun checkIntegrity(): String {
            return DeviceIntegrityManager.checkDeviceIntegrity(this@MainActivity).verdict
        }

        @JavascriptInterface
        fun printHtmlReceipt(htmlContent: String, jobName: String) {
            runOnUiThread {
                ReceiptPrinterHelper.printHtml(
                    this@MainActivity,
                    htmlContent,
                    jobName.ifBlank { "AliBank-Struk" }
                )
            }
        }

        @JavascriptInterface
        fun getPairedPrinters(): String {
            requestBluetoothPermissionIfNeeded()
            return ReceiptPrinterHelper.getPairedPrintersJson(this@MainActivity)
        }

        @JavascriptInterface
        fun printThermalReceipt(deviceAddress: String, receiptText: String) {
            requestBluetoothPermissionIfNeeded()
            ioExecutor.execute {
                val (ok, msg) = ReceiptPrinterHelper.printThermalBluetooth(
                    this@MainActivity,
                    deviceAddress,
                    receiptText
                )
                val safeMsg = escapeJsString(msg)
                runOnUiThread {
                    Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show()
                    webView?.evaluateJavascript(
                        "javascript:if(window.onAndroidPrintResult) window.onAndroidPrintResult($ok, '$safeMsg');",
                        null
                    )
                }
            }
        }

        @JavascriptInterface
        fun getServerUrl(): String = getBaseUrl()

        @JavascriptInterface
        fun setServerUrl(url: String) {
            val clean = url.trim().trimEnd('/')
            if (clean.startsWith("https://") || clean.startsWith("http://")) {
                getPrefs().edit().putString(KEY_SERVER_URL, clean).apply()
                runOnUiThread {
                    hasNetworkError = false
                    webView?.loadUrl("$clean$HOME_PATH")
                }
            }
        }

        @JavascriptInterface
        fun openPosTerminal() {
            runOnUiThread {
                hasNetworkError = false
                webView?.loadUrl(getPosUrl())
            }
        }

        @JavascriptInterface
        fun openSettings() {
            runOnUiThread {
                showSettingsDialog = true
            }
        }
    }

    // ======================================================================
    // GALLERYAPPS AUTO-UPDATE CHECKER
    // ======================================================================

    private fun checkForAppUpdate() {
        ioExecutor.execute {
            try {
                val url = URL("$UPDATE_CHECK_BASE_URL$APP_VERSION_CODE")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 7000
                    readTimeout = 7000
                    setRequestProperty("Accept", "application/json")
                    setRequestProperty("User-Agent", "AliBank-EDC-Android/$APP_VERSION")
                }
                if (conn.responseCode == 200) {
                    val body = conn.inputStream.bufferedReader().use { it.readText() }
                    val json = JSONObject(body)
                    val hasUpdate = json.optBoolean("hasUpdate", false)
                    val latest = json.optString("latestVersion", "")
                    val dlUrl = json.optString("downloadUrl", "https://tarroz.com/downloads/AliBank-EDC.apk")
                    val notes = json.optString("changelog", "Pembaruan fitur All-in-One EDC & SoftPOS tersedia.")
                    if (hasUpdate && latest.isNotEmpty()) {
                        runOnUiThread {
                            updateLatestVersion = latest
                            updateDownloadUrl = dlUrl
                            updateChangelog = notes
                            showUpdateDialog = true
                        }
                    }
                }
                conn.disconnect()
            } catch (e: Exception) {
                Log.d(TAG, "Update check skipped: ${e.message}")
            }
        }
    }

    @Composable
    private fun AppUpdateDialog() {
        Dialog(onDismissRequest = { showUpdateDialog = false }) {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = Color(0xFF1E2329),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = "Pembaruan AliBank EDC Tersedia",
                        color = Color(0xFFFCD535),
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "Versi terbaru v$updateLatestVersion siap diunduh dari GalleryApps (versi saat ini v$APP_VERSION).",
                        color = Color.White,
                        fontSize = 13.sp
                    )
                    if (updateChangelog.isNotBlank()) {
                        Text(
                            text = updateChangelog,
                            color = Color(0xFFB7BDC6),
                            fontSize = 12.sp
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        OutlinedButton(
                            onClick = { showUpdateDialog = false },
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Nanti", color = Color(0xFFB7BDC6))
                        }
                        Button(
                            onClick = {
                                showUpdateDialog = false
                                try {
                                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(updateDownloadUrl))
                                    startActivity(intent)
                                } catch (_: Exception) {
                                    Toast.makeText(
                                        this@MainActivity,
                                        "Gagal membuka link unduhan pembaruan.",
                                        Toast.LENGTH_SHORT
                                    ).show()
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF10B981)),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Update", color = Color.White, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
    }
}
