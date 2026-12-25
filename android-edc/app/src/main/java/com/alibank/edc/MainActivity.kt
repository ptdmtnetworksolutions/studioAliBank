package com.alibank.edc

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.nfc.NfcAdapter
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.alibank.edc.data.*
import com.alibank.edc.hardware.NfcCardReading
import com.alibank.edc.hardware.NfcEmvReader
import com.alibank.edc.hardware.PairedPrinter
import com.alibank.edc.hardware.ThermalPrinterManager
import com.alibank.edc.theme.AliBankColors
import com.alibank.edc.theme.AliBankEdcTheme
import com.alibank.edc.ui.EdcPaymentDialog
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

data class PaymentModeOption(
    val code: String,
    val label: String,
    val shortSub: String
)

private val PAYMENT_MODES = listOf(
    PaymentModeOption("QRIS", "QRIS Dinamis", "Scan Semua E-Wallet & Bank"),
    PaymentModeOption("ALL_DOKU", "VA & E-Wallet", "13 Bank SNAP, Retail, Paylater"),
    PaymentModeOption("CARD_3DS", "Kartu 3DS", "Visa, Mastercard, JCB, Amex"),
    PaymentModeOption("SOFTPOS_NFC", "NFC Tap", "Tap Kartu Contactless"),
    PaymentModeOption("MOTO_2DS", "2DS MOTO", "Mail / Telephone Order"),
    PaymentModeOption("MKI", "MKI Manual", "Manual Key-In Terminal")
)

class MainActivity : ComponentActivity() {
    private var nfcAdapter: NfcAdapter? = null
    private val latestNfcCardState = mutableStateOf<NfcCardReading?>(null)
    private val nfcAvailableState = mutableStateOf(false)
    private val nfcEnabledState = mutableStateOf(false)

    private val btPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Layar EDC selalu menyala (anti-sleep)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        nfcAdapter = NfcAdapter.getDefaultAdapter(this)
        nfcAvailableState.value = nfcAdapter != null
        nfcEnabledState.value = nfcAdapter?.isEnabled == true

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                btPermissionLauncher.launch(arrayOf(Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN))
            }
        }

        val sessionStore = SessionStore(applicationContext)
        val apiClient = EdcApiClient(sessionStore)

        setContent {
            AliBankEdcTheme {
                AliBankEdcRoot(
                    sessionStore = sessionStore,
                    apiClient = apiClient,
                    nfcAvailable = nfcAvailableState.value,
                    nfcEnabled = nfcEnabledState.value,
                    nfcCard = latestNfcCardState.value,
                    onClearNfcCard = { latestNfcCardState.value = null }
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        val adapter = nfcAdapter ?: return
        nfcEnabledState.value = adapter.isEnabled
        if (adapter.isEnabled) {
            val flags = NfcAdapter.FLAG_READER_NFC_A or
                NfcAdapter.FLAG_READER_NFC_B or
                NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK
            adapter.enableReaderMode(this, { tag ->
                val reading = NfcEmvReader.readCard(tag)
                if (reading != null) {
                    runOnUiThread {
                        vibrateShort()
                        latestNfcCardState.value = reading
                        Toast.makeText(
                            this,
                            "Kartu ${reading.brand} terbaca (${reading.maskedPan})",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }, flags, null)
        }
    }

    override fun onPause() {
        super.onPause()
        runCatching { nfcAdapter?.disableReaderMode(this) }
    }

    @Suppress("DEPRECATION")
    private fun vibrateShort() {
        runCatching {
            val vib = getSystemService(VIBRATOR_SERVICE) as? Vibrator ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vib.vibrate(VibrationEffect.createOneShot(80, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                vib.vibrate(80)
            }
        }
    }
}

@Composable
private fun AliBankEdcRoot(
    sessionStore: SessionStore,
    apiClient: EdcApiClient,
    nfcAvailable: Boolean,
    nfcEnabled: Boolean,
    nfcCard: NfcCardReading?,
    onClearNfcCard: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var session by remember { mutableStateOf(sessionStore.load()) }
    var activeTab by remember { mutableIntStateOf(0) }
    var updateInfo by remember { mutableStateOf<GalleryUpdateInfo?>(null) }

    // Active payment modal state
    var activeTx by remember { mutableStateOf<EdcTransaction?>(null) }
    var isCharging by remember { mutableStateOf(false) }
    var isPrinting by remember { mutableStateOf(false) }

    // History state
    var summary by remember { mutableStateOf(SettlementSummary()) }
    var history by remember { mutableStateOf<List<EdcTransaction>>(emptyList()) }
    var isLoadingHistory by remember { mutableStateOf(false) }

    // Check GalleryApps update once on startup
    LaunchedEffect(Unit) {
        val info = apiClient.checkGalleryUpdate(BuildConfig.VERSION_CODE)
        if (info?.hasUpdate == true) updateInfo = info
    }

    // Load history when logged in
    LaunchedEffect(session.isLoggedIn) {
        if (session.isLoggedIn) {
            isLoadingHistory = true
            apiClient.fetchHistory().onSuccess { (sum, list) ->
                summary = sum
                history = list
                session = sessionStore.load()
            }.onFailure { err ->
                if (err.message == "SESSION_EXPIRED") {
                    sessionStore.clearAuth()
                    session = sessionStore.load()
                }
            }
            isLoadingHistory = false
        }
    }

    // Poll active pending transaction every 3s
    LaunchedEffect(activeTx?.orderId, activeTx?.status) {
        val tx = activeTx ?: return@LaunchedEffect
        val isPending = tx.status != "PAID" && tx.status != "SUCCESS" && tx.status != "SETTLED" && tx.status != "VOID"
        if (!isPending) return@LaunchedEffect
        while (true) {
            delay(3000)
            val res = apiClient.checkStatus(tx.orderId)
            val updated = res.getOrNull()
            if (updated != null && updated.status != tx.status) {
                activeTx = updated
                if (updated.status == "PAID" || updated.status == "SUCCESS" || updated.status == "SETTLED") {
                    apiClient.fetchHistory().onSuccess { (sum, list) ->
                        summary = sum
                        history = list
                    }
                    break
                }
            }
        }
    }

    fun triggerPrintReceipt(tx: EdcTransaction) {
        val s = sessionStore.load()
        if (s.printerAddress.isBlank()) {
            Toast.makeText(context, "Pilih printer Bluetooth 58mm dulu di tab Pengaturan EDC", Toast.LENGTH_LONG).show()
            return
        }
        scope.launch {
            isPrinting = true
            val receipt = ThermalPrinterManager.buildTransactionReceipt(
                merchantName = s.merchantName,
                tid = s.terminalId,
                mid = s.merchantId,
                orderId = tx.orderId,
                modeLabel = tx.paymentChannel.ifBlank { tx.mode },
                amountIdr = tx.amount,
                status = tx.status,
                customerName = tx.customerName,
                note = tx.note,
                stan = tx.stan,
                rrn = tx.rrn,
                approvalCode = tx.approvalCode,
                maskedPan = tx.maskedPan
            )
            ThermalPrinterManager.printText(context, s.printerAddress, receipt)
                .onSuccess { Toast.makeText(context, "Struk tercetak!", Toast.LENGTH_SHORT).show() }
                .onFailure { Toast.makeText(context, it.message ?: "Gagal cetak", Toast.LENGTH_LONG).show() }
            isPrinting = false
        }
    }

    fun startCharge(mode: String, amountIdr: Long, customerName: String, note: String, motoRef: String = "") {
        if (amountIdr < 1_000L) {
            Toast.makeText(context, "Minimal transaksi Rp 1.000", Toast.LENGTH_SHORT).show()
            return
        }
        if (mode == "SOFTPOS_NFC" && nfcCard == null) {
            Toast.makeText(context, "Tempelkan kartu contactless di belakang perangkat terlebih dahulu", Toast.LENGTH_LONG).show()
            return
        }
        scope.launch {
            isCharging = true
            apiClient.createCharge(
                mode = mode,
                amountIdr = amountIdr,
                customerName = customerName,
                note = note,
                motoReference = motoRef,
                maskedPan = if (mode == "SOFTPOS_NFC") nfcCard?.maskedPan.orEmpty() else "",
                cardBrand = if (mode == "SOFTPOS_NFC") nfcCard?.brand.orEmpty() else "",
                cardExpiry = if (mode == "SOFTPOS_NFC") nfcCard?.expiryDisplay.orEmpty() else ""
            ).onSuccess { tx ->
                activeTx = tx
                apiClient.fetchHistory().onSuccess { (sum, list) ->
                    summary = sum
                    history = list
                }
            }.onFailure { err ->
                if (err.message == "SESSION_EXPIRED") {
                    Toast.makeText(context, "Sesi habis, silakan masuk kembali", Toast.LENGTH_LONG).show()
                    sessionStore.clearAuth()
                    session = sessionStore.load()
                } else {
                    Toast.makeText(context, err.message ?: "Gagal membuat tagihan", Toast.LENGTH_LONG).show()
                }
            }
            isCharging = false
        }
    }

    // GalleryApps Auto-Update Dialog
    updateInfo?.let { info ->
        AlertDialog(
            onDismissRequest = { updateInfo = null },
            containerColor = AliBankColors.PureWhite,
            title = {
                Text(
                    "Pembaruan AliBank EDC v${info.latestVersionName}",
                    style = MaterialTheme.typography.titleLarge,
                    color = AliBankColors.InkPrimary
                )
            },
            text = {
                Text(
                    info.releaseNotes.ifBlank { "Versi terbaru AliBank EDC tersedia di Tarroz GalleryApps." },
                    style = MaterialTheme.typography.bodyMedium,
                    color = AliBankColors.InkSecondary
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        updateInfo = null
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(info.downloadUrl)))
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = AliBankColors.InkPrimary)
                ) { Text("Unduh Pembaruan") }
            },
            dismissButton = {
                TextButton(onClick = { updateInfo = null }) {
                    Text("Nanti", color = AliBankColors.InkSecondary)
                }
            }
        )
    }

    // Active Payment Dialog
    activeTx?.let { tx ->
        EdcPaymentDialog(
            tx = tx,
            nfcCard = if (tx.mode == "SOFTPOS_NFC") nfcCard else null,
            isPolling = tx.status != "PAID" && tx.status != "SUCCESS" && tx.status != "SETTLED",
            isPrinting = isPrinting,
            onCheckStatusNow = {
                scope.launch {
                    apiClient.checkStatus(tx.orderId).onSuccess { updated ->
                        activeTx = updated
                        if (updated.status == "PAID" || updated.status == "SUCCESS") {
                            apiClient.fetchHistory().onSuccess { (s, l) -> summary = s; history = l }
                        }
                    }
                }
            },
            onPrintReceipt = { triggerPrintReceipt(it) },
            onDismiss = {
                activeTx = null
                onClearNfcCard()
            }
        )
    }

    if (!session.isLoggedIn) {
        LoginScreen(
            initialEmail = session.email,
            onLogin = { email, pass, onError ->
                scope.launch {
                    apiClient.login(email, pass)
                        .onSuccess { session = it }
                        .onFailure { onError(it.message ?: "Login gagal") }
                }
            }
        )
        return
    }

    Scaffold(
        containerColor = AliBankColors.CreamCanvas,
        topBar = {
            Surface(
                color = AliBankColors.PureWhite,
                shadowElevation = 0.dp
            ) {
                Column {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .statusBarsPadding()
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Box(
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(CircleShape)
                                    .background(AliBankColors.AliGold),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    "A",
                                    fontFamily = FontFamily.Serif,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 18.sp,
                                    color = AliBankColors.InkPrimary
                                )
                            }
                            Column {
                                Text(
                                    text = "AliBank EDC",
                                    style = MaterialTheme.typography.titleLarge,
                                    color = AliBankColors.InkPrimary
                                )
                                Text(
                                    text = "${session.merchantName} • ${session.terminalId}",
                                    fontSize = 11.sp,
                                    color = AliBankColors.InkSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = AliBankColors.EmeraldSoft,
                            border = BorderStroke(1.dp, AliBankColors.EmeraldLive.copy(alpha = 0.3f))
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(AliBankColors.EmeraldLive)
                                )
                                Text(
                                    "LIVE v${BuildConfig.VERSION_NAME}",
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace,
                                    color = AliBankColors.EmeraldLive
                                )
                            }
                        }
                    }
                    HorizontalDivider(color = AliBankColors.HairlineBorder)
                }
            }
        },
        bottomBar = {
            NavigationBar(
                containerColor = AliBankColors.PureWhite,
                tonalElevation = 0.dp
            ) {
                val tabs = listOf(
                    Triple("Kasir", Icons.Default.Dialpad, 0),
                    Triple("Layanan", Icons.Default.GridView, 1),
                    Triple("Riwayat", Icons.Default.ReceiptLong, 2),
                    Triple("EDC", Icons.Default.Settings, 3)
                )
                tabs.forEach { (label, icon, idx) ->
                    NavigationBarItem(
                        selected = activeTab == idx,
                        onClick = {
                            activeTab = idx
                            if (idx == 2) {
                                scope.launch {
                                    isLoadingHistory = true
                                    apiClient.fetchHistory().onSuccess { (s, l) -> summary = s; history = l }
                                    isLoadingHistory = false
                                }
                            }
                        },
                        icon = { Icon(icon, contentDescription = label) },
                        label = { Text(label, fontSize = 11.sp, fontWeight = if (activeTab == idx) FontWeight.Bold else FontWeight.Medium) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = AliBankColors.InkPrimary,
                            selectedTextColor = AliBankColors.InkPrimary,
                            indicatorColor = AliBankColors.AliGoldSoft,
                            unselectedIconColor = AliBankColors.InkMuted,
                            unselectedTextColor = AliBankColors.InkMuted
                        )
                    )
                }
            }
        }
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            when (activeTab) {
                0 -> CashierTab(
                    nfcAvailable = nfcAvailable,
                    nfcEnabled = nfcEnabled,
                    nfcCard = nfcCard,
                    isCharging = isCharging,
                    onClearNfcCard = onClearNfcCard,
                    onCharge = { mode, amount, cust, note, motoRef ->
                        startCharge(mode, amount, cust, note, motoRef)
                    }
                )
                1 -> ServicesCatalogTab(
                    isCharging = isCharging,
                    nfcCard = nfcCard,
                    onCheckoutService = { svc, amount, customerRef, mode ->
                        startCharge(
                            mode = mode,
                            amountIdr = amount,
                            customerName = customerRef.ifBlank { "Klien PT. DMT" },
                            note = "[${svc.sku}] ${svc.title}"
                        )
                    }
                )
                2 -> HistorySettlementTab(
                    summary = summary,
                    history = history,
                    isLoading = isLoadingHistory,
                    isPrinting = isPrinting,
                    onRefresh = {
                        scope.launch {
                            isLoadingHistory = true
                            apiClient.fetchHistory().onSuccess { (s, l) -> summary = s; history = l }
                            isLoadingHistory = false
                        }
                    },
                    onPrint = { triggerPrintReceipt(it) },
                    onVoid = { tx ->
                        scope.launch {
                            apiClient.voidTransaction(tx.orderId)
                                .onSuccess {
                                    Toast.makeText(context, "Transaksi ${tx.orderId} di-VOID", Toast.LENGTH_SHORT).show()
                                    apiClient.fetchHistory().onSuccess { (s, l) -> summary = s; history = l }
                                }
                                .onFailure { Toast.makeText(context, it.message ?: "Gagal Void", Toast.LENGTH_LONG).show() }
                        }
                    },
                    onCloseSettlement = {
                        scope.launch {
                            apiClient.closeSettlement()
                                .onSuccess { batchId ->
                                    Toast.makeText(context, "Settlement $batchId selesai", Toast.LENGTH_LONG).show()
                                    val s = sessionStore.load()
                                    if (s.printerAddress.isNotBlank()) {
                                        val rec = ThermalPrinterManager.buildSettlementReceipt(
                                            merchantName = s.merchantName,
                                            tid = s.terminalId,
                                            mid = s.merchantId,
                                            batchNo = batchId,
                                            paidCount = summary.paidCount,
                                            voidCount = summary.voidCount,
                                            totalPaidIdr = summary.totalPaidIdr
                                        )
                                        ThermalPrinterManager.printText(context, s.printerAddress, rec)
                                    }
                                    apiClient.fetchHistory().onSuccess { (sum, list) -> summary = sum; history = list }
                                }
                                .onFailure { Toast.makeText(context, it.message ?: "Gagal Settlement", Toast.LENGTH_LONG).show() }
                        }
                    }
                )
                3 -> SettingsEdcTab(
                    session = session,
                    nfcAvailable = nfcAvailable,
                    nfcEnabled = nfcEnabled,
                    onSelectPrinter = { printer ->
                        val next = session.copy(printerName = printer.name, printerAddress = printer.address)
                        sessionStore.save(next)
                        session = next
                        Toast.makeText(context, "Printer ${printer.name} dipilih", Toast.LENGTH_SHORT).show()
                    },
                    onTestPrint = {
                        val s = sessionStore.load()
                        if (s.printerAddress.isBlank()) {
                            Toast.makeText(context, "Pilih printer Bluetooth terlebih dahulu", Toast.LENGTH_SHORT).show()
                        } else {
                            scope.launch {
                                val sample = ThermalPrinterManager.buildTransactionReceipt(
                                    merchantName = s.merchantName,
                                    tid = s.terminalId,
                                    mid = s.merchantId,
                                    orderId = "TEST-EDC-001",
                                    modeLabel = "TEST PRINT 58MM",
                                    amountIdr = 10_000L,
                                    status = "OK",
                                    customerName = "Tes Printer AliBank",
                                    note = "Koneksi Bluetooth Normal"
                                )
                                ThermalPrinterManager.printText(context, s.printerAddress, sample)
                                    .onSuccess { Toast.makeText(context, "Test print berhasil!", Toast.LENGTH_SHORT).show() }
                                    .onFailure { Toast.makeText(context, it.message ?: "Gagal cetak", Toast.LENGTH_LONG).show() }
                            }
                        }
                    },
                    onCheckUpdate = {
                        scope.launch {
                            val info = apiClient.checkGalleryUpdate(BuildConfig.VERSION_CODE)
                            if (info?.hasUpdate == true) {
                                updateInfo = info
                            } else {
                                Toast.makeText(context, "AliBank EDC v${BuildConfig.VERSION_NAME} sudah versi terbaru", Toast.LENGTH_SHORT).show()
                            }
                        }
                    },
                    onLogout = {
                        sessionStore.clearAuth()
                        session = sessionStore.load()
                    }
                )
            }
        }
    }
}

@Composable
private fun LoginScreen(
    initialEmail: String,
    onLogin: (String, String, (String) -> Unit) -> Unit
) {
    var email by remember { mutableStateOf(initialEmail) }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(AliBankColors.CreamCanvas)
            .statusBarsPadding()
            .padding(24.dp)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            modifier = Modifier
                .size(64.dp)
                .clip(CircleShape)
                .background(AliBankColors.AliGold),
            contentAlignment = Alignment.Center
        ) {
            Text("A", fontFamily = FontFamily.Serif, fontWeight = FontWeight.Bold, fontSize = 32.sp, color = AliBankColors.InkPrimary)
        }
        Spacer(Modifier.height(14.dp))
        Text("AliBank EDC", style = MaterialTheme.typography.headlineLarge, color = AliBankColors.InkPrimary)
        Text(
            "Terminal Pembayaran Resmi • PT. DMT Network Solutions",
            fontSize = 12.sp,
            color = AliBankColors.InkSecondary
        )
        Spacer(Modifier.height(28.dp))

        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
            color = AliBankColors.PureWhite,
            border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
        ) {
            Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("Masuk Akun Merchant / Kasir", style = MaterialTheme.typography.titleMedium, color = AliBankColors.InkPrimary)
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it; errorMsg = "" },
                    label = { Text("Email Merchant AliBank") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it; errorMsg = "" },
                    label = { Text("Kata Sandi") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.fillMaxWidth()
                )
                if (errorMsg.isNotBlank()) {
                    Text(errorMsg, color = AliBankColors.CrimsonVoid, fontSize = 12.sp)
                }
                Button(
                    onClick = {
                        if (email.isBlank() || password.isBlank()) {
                            errorMsg = "Email dan kata sandi wajib diisi."
                            return@Button
                        }
                        loading = true
                        onLogin(email, password) { err ->
                            loading = false
                            errorMsg = err
                        }
                    },
                    enabled = !loading,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AliBankColors.InkPrimary)
                ) {
                    if (loading) {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp), color = AliBankColors.PureWhite, strokeWidth = 2.dp)
                    } else {
                        Text("Masuk Terminal EDC", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        Text(
            "Full Native Android EDC • v${BuildConfig.VERSION_NAME}",
            fontSize = 11.sp,
            fontFamily = FontFamily.Monospace,
            color = AliBankColors.InkMuted
        )
    }
}

@Composable
private fun CashierTab(
    nfcAvailable: Boolean,
    nfcEnabled: Boolean,
    nfcCard: NfcCardReading?,
    isCharging: Boolean,
    onClearNfcCard: () -> Unit,
    onCharge: (mode: String, amount: Long, customer: String, note: String, motoRef: String) -> Unit
) {
    var rawDigits by remember { mutableStateOf("") }
    var selectedMode by remember { mutableStateOf("QRIS") }
    var customerName by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var motoRef by remember { mutableStateOf("") }

    val amountIdr = rawDigits.toLongOrNull() ?: 0L

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Amount Display Card
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
            color = AliBankColors.PureWhite,
            border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        "NOMINAL TAGIHAN (IDR)",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.2.sp,
                        color = AliBankColors.InkMuted
                    )
                    if (rawDigits.isNotEmpty()) {
                        Text(
                            "Reset",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = AliBankColors.CrimsonVoid,
                            modifier = Modifier.clickable { rawDigits = "" }
                        )
                    }
                }
                Spacer(Modifier.height(6.dp))
                Text(
                    text = ThermalPrinterManager.formatIdr(amountIdr),
                    fontFamily = FontFamily.Serif,
                    fontWeight = FontWeight.Bold,
                    fontSize = 34.sp,
                    color = AliBankColors.InkPrimary,
                    maxLines = 1
                )
                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf(10_000L to "+10rb", 50_000L to "+50rb", 100_000L to "+100rb", 500_000L to "+500rb", 1_000_000L to "+1jt").forEach { (inc, lbl) ->
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = AliBankColors.SoftSurface,
                            border = BorderStroke(1.dp, AliBankColors.HairlineBorder),
                            modifier = Modifier.clickable {
                                val next = (amountIdr + inc).coerceAtMost(999_999_999L)
                                rawDigits = next.toString()
                            }
                        ) {
                            Text(
                                lbl,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = AliBankColors.InkPrimary,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                            )
                        }
                    }
                }
            }
        }

        // Payment Mode Selector
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            PAYMENT_MODES.forEach { m ->
                val active = selectedMode == m.code
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (active) AliBankColors.InkPrimary else AliBankColors.PureWhite,
                    border = BorderStroke(1.dp, if (active) AliBankColors.InkPrimary else AliBankColors.HairlineBorder),
                    modifier = Modifier.clickable { selectedMode = m.code }
                ) {
                    Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                        Text(
                            m.label,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (active) AliBankColors.PureWhite else AliBankColors.InkPrimary
                        )
                        Text(
                            m.shortSub,
                            fontSize = 9.sp,
                            color = if (active) AliBankColors.AliGold else AliBankColors.InkMuted
                        )
                    }
                }
            }
        }

        // NFC Card Status Banner (when SOFTPOS_NFC selected or card tapped)
        if (selectedMode == "SOFTPOS_NFC" || nfcCard != null) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                color = if (nfcCard != null) AliBankColors.EmeraldSoft else AliBankColors.AliGoldSoft,
                border = BorderStroke(1.dp, if (nfcCard != null) AliBankColors.EmeraldLive else AliBankColors.AliGold)
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.weight(1f)) {
                        Icon(
                            Icons.Default.Contactless,
                            contentDescription = null,
                            tint = if (nfcCard != null) AliBankColors.EmeraldLive else AliBankColors.AliGoldDark
                        )
                        Column {
                            Text(
                                text = if (nfcCard != null) "${nfcCard.brand} • ${nfcCard.maskedPan}" else if (nfcAvailable && nfcEnabled) "Siap Tap Kartu NFC Contactless" else "Aktifkan NFC di Pengaturan Perangkat",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = AliBankColors.InkPrimary
                            )
                            Text(
                                text = if (nfcCard != null) "EXP ${nfcCard.expiryDisplay} • Tekan Tagih Sekarang" else "Tempelkan kartu Visa/Mastercard/JCB di punggung EDC",
                                fontSize = 11.sp,
                                color = AliBankColors.InkSecondary
                            )
                        }
                    }
                    if (nfcCard != null) {
                        IconButton(onClick = onClearNfcCard) {
                            Icon(Icons.Default.Close, contentDescription = "Hapus Kartu", modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
        }

        // Optional Customer & Note
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = customerName,
                onValueChange = { customerName = it },
                label = { Text("Pelanggan", fontSize = 11.sp) },
                singleLine = true,
                modifier = Modifier.weight(1f)
            )
            OutlinedTextField(
                value = note,
                onValueChange = { note = it },
                label = { Text("Catatan / Layanan", fontSize = 11.sp) },
                singleLine = true,
                modifier = Modifier.weight(1f)
            )
        }

        if (selectedMode == "MOTO_2DS") {
            OutlinedTextField(
                value = motoRef,
                onValueChange = { motoRef = it },
                label = { Text("Referensi Order MOTO (No. Telepon / Booking)", fontSize = 11.sp) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        }

        // Tactile EDC Numpad (3x4)
        val keys = listOf(
            listOf("1", "2", "3"),
            listOf("4", "5", "6"),
            listOf("7", "8", "9"),
            listOf("000", "0", "DEL")
        )
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            keys.forEach { row ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    row.forEach { key ->
                        Surface(
                            modifier = Modifier
                                .weight(1f)
                                .height(54.dp)
                                .clickable {
                                    rawDigits = when (key) {
                                        "DEL" -> rawDigits.dropLast(1)
                                        "000" -> if (rawDigits.isEmpty()) "" else (rawDigits + "000").take(9)
                                        "0" -> if (rawDigits.isEmpty()) "" else (rawDigits + "0").take(9)
                                        else -> (rawDigits + key).take(9)
                                    }
                                },
                            shape = RoundedCornerShape(10.dp),
                            color = AliBankColors.PureWhite,
                            border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                if (key == "DEL") {
                                    Icon(Icons.AutoMirrored.Filled.Backspace, contentDescription = "Hapus", tint = AliBankColors.InkPrimary)
                                } else {
                                    Text(
                                        key,
                                        fontSize = 20.sp,
                                        fontWeight = FontWeight.Bold,
                                        fontFamily = FontFamily.Monospace,
                                        color = AliBankColors.InkPrimary
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Primary CTA Button
        Button(
            onClick = { onCharge(selectedMode, amountIdr, customerName, note, motoRef) },
            enabled = !isCharging && amountIdr >= 1_000L,
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp),
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.buttonColors(containerColor = AliBankColors.InkPrimary)
        ) {
            if (isCharging) {
                CircularProgressIndicator(modifier = Modifier.size(20.dp), color = AliBankColors.PureWhite, strokeWidth = 2.dp)
            } else {
                Text(
                    text = "TAGIH SEKARANG • ${ThermalPrinterManager.formatIdr(amountIdr)}",
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )
            }
        }
    }
}

@Composable
private fun ServicesCatalogTab(
    isCharging: Boolean,
    nfcCard: NfcCardReading?,
    onCheckoutService: (EcosystemService, Long, String, String) -> Unit
) {
    var selectedCategory by remember { mutableStateOf(ServiceCategory.ALL) }
    var searchQuery by remember { mutableStateOf("") }
    var activeService by remember { mutableStateOf<EcosystemService?>(null) }

    val filtered = remember(selectedCategory, searchQuery) {
        EcosystemCatalog.items.filter { item ->
            val catMatch = selectedCategory == ServiceCategory.ALL || item.category == selectedCategory
            val q = searchQuery.trim().lowercase()
            val qMatch = q.isEmpty() ||
                item.title.lowercase().contains(q) ||
                item.subtitle.lowercase().contains(q) ||
                item.sku.lowercase().contains(q)
            catMatch && qMatch
        }
    }

    // Service Checkout Sheet Dialog
    activeService?.let { svc ->
        var priceText by remember(svc.sku) { mutableStateOf(svc.defaultPriceIdr.toString()) }
        var refText by remember(svc.sku) { mutableStateOf("") }
        var payMode by remember(svc.sku) { mutableStateOf("QRIS") }

        AlertDialog(
            onDismissRequest = { activeService = null },
            containerColor = AliBankColors.PureWhite,
            title = {
                Column {
                    Text(svc.title, style = MaterialTheme.typography.titleLarge, color = AliBankColors.InkPrimary)
                    Text("SKU ${svc.sku} • ${svc.category.label}", fontSize = 11.sp, fontFamily = FontFamily.Monospace, color = AliBankColors.InkMuted)
                }
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(svc.subtitle, fontSize = 12.sp, color = AliBankColors.InkSecondary)
                    OutlinedTextField(
                        value = priceText,
                        onValueChange = { priceText = it.filter { ch -> ch.isDigit() }.take(10) },
                        label = { Text("Nominal Tagihan (IDR)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = refText,
                        onValueChange = { refText = it },
                        label = { Text(svc.referenceHint, fontSize = 11.sp) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Text("Metode Pembayaran", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = AliBankColors.InkSecondary)
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        PAYMENT_MODES.take(4).forEach { m ->
                            val sel = payMode == m.code
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = if (sel) AliBankColors.InkPrimary else AliBankColors.SoftSurface,
                                modifier = Modifier.clickable { payMode = m.code }
                            ) {
                                Text(
                                    m.label,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (sel) AliBankColors.PureWhite else AliBankColors.InkPrimary,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                )
                            }
                        }
                    }
                    if (payMode == "SOFTPOS_NFC") {
                        Text(
                            text = if (nfcCard != null) "Kartu siap: ${nfcCard.brand} ${nfcCard.maskedPan}" else "Tempelkan kartu NFC di belakang EDC sebelum menekan Proses",
                            fontSize = 11.sp,
                            color = if (nfcCard != null) AliBankColors.EmeraldLive else AliBankColors.AliGoldDark
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        val amt = priceText.toLongOrNull() ?: 0L
                        activeService = null
                        onCheckoutService(svc, amt, refText, payMode)
                    },
                    enabled = !isCharging,
                    colors = ButtonDefaults.buttonColors(containerColor = AliBankColors.InkPrimary)
                ) {
                    Text("Proses Pembayaran", fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { activeService = null }) {
                    Text("Batal", color = AliBankColors.InkSecondary)
                }
            }
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Text(
            "Layanan PT. DMT Network Solutions & Ekosistem Tarroz",
            style = MaterialTheme.typography.titleMedium,
            color = AliBankColors.InkPrimary
        )
        OutlinedTextField(
            value = searchQuery,
            onValueChange = { searchQuery = it },
            placeholder = { Text("Cari Tarroz, Invensa, QMeja, Tiket Pesawat, Hotel, Server, AI...", fontSize = 12.sp) },
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            ServiceCategory.entries.forEach { cat ->
                val active = selectedCategory == cat
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = if (active) AliBankColors.InkPrimary else AliBankColors.PureWhite,
                    border = BorderStroke(1.dp, if (active) AliBankColors.InkPrimary else AliBankColors.HairlineBorder),
                    modifier = Modifier.clickable { selectedCategory = cat }
                ) {
                    Text(
                        cat.label,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = if (active) AliBankColors.PureWhite else AliBankColors.InkPrimary,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                    )
                }
            }
        }

        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxSize()
        ) {
            items(filtered, key = { it.sku }) { item ->
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { activeService = item },
                    shape = RoundedCornerShape(12.dp),
                    color = AliBankColors.PureWhite,
                    border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f).padding(end = 10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(item.title, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = AliBankColors.InkPrimary)
                                if (item.badge.isNotBlank()) {
                                    Surface(
                                        shape = RoundedCornerShape(4.dp),
                                        color = AliBankColors.AliGoldSoft
                                    ) {
                                        Text(
                                            item.badge,
                                            fontSize = 9.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = AliBankColors.AliGoldDark,
                                            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp)
                                        )
                                    }
                                }
                            }
                            Spacer(Modifier.height(3.dp))
                            Text(item.subtitle, fontSize = 11.sp, color = AliBankColors.InkSecondary, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text(
                                ThermalPrinterManager.formatIdr(item.defaultPriceIdr),
                                fontFamily = FontFamily.Monospace,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp,
                                color = AliBankColors.InkPrimary
                            )
                            Text(
                                if (item.editablePrice) "Nominal Fleksibel" else "Harga Tetap",
                                fontSize = 10.sp,
                                color = AliBankColors.EmeraldLive
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HistorySettlementTab(
    summary: SettlementSummary,
    history: List<EdcTransaction>,
    isLoading: Boolean,
    isPrinting: Boolean,
    onRefresh: () -> Unit,
    onPrint: (EdcTransaction) -> Unit,
    onVoid: (EdcTransaction) -> Unit,
    onCloseSettlement: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Settlement Summary Card
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
            color = AliBankColors.PureWhite,
            border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("TOTAL SETTLEMENT HARI INI", fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp, color = AliBankColors.InkMuted)
                        Text(
                            ThermalPrinterManager.formatIdr(summary.totalPaidIdr),
                            fontFamily = FontFamily.Serif,
                            fontSize = 26.sp,
                            fontWeight = FontWeight.Bold,
                            color = AliBankColors.InkPrimary
                        )
                    }
                    IconButton(onClick = onRefresh) {
                        Icon(Icons.Default.Refresh, contentDescription = "Segarkan", tint = AliBankColors.InkPrimary)
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    KpiChip("Lunas: ${summary.paidCount}", AliBankColors.EmeraldSoft, AliBankColors.EmeraldLive)
                    KpiChip("Pending: ${summary.pendingCount}", AliBankColors.AliGoldSoft, AliBankColors.AliGoldDark)
                    KpiChip("Void: ${summary.voidCount}", AliBankColors.CrimsonSoft, AliBankColors.CrimsonVoid)
                }
                Button(
                    onClick = onCloseSettlement,
                    modifier = Modifier.fillMaxWidth().height(44.dp),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AliBankColors.InkPrimary)
                ) {
                    Text("Tutup Shift & Cetak Rekap Settlement", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                }
            }
        }

        if (isLoading) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = AliBankColors.InkPrimary)
            }
        } else if (history.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("Belum ada transaksi EDC hari ini.", color = AliBankColors.InkSecondary)
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(history, key = { it.orderId }) { tx ->
                    val statusColor = when (tx.status) {
                        "PAID", "SUCCESS", "SETTLED" -> AliBankColors.EmeraldLive
                        "VOID", "CANCELLED" -> AliBankColors.CrimsonVoid
                        else -> AliBankColors.AliGoldDark
                    }
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        color = AliBankColors.PureWhite,
                        border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(tx.orderId, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 12.sp, color = AliBankColors.InkPrimary)
                                Text(tx.status, fontWeight = FontWeight.Bold, fontSize = 11.sp, color = statusColor)
                            }
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(
                                    tx.note.ifBlank { tx.customerName.ifBlank { tx.mode } },
                                    fontSize = 12.sp,
                                    color = AliBankColors.InkSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f)
                                )
                                Text(
                                    ThermalPrinterManager.formatIdr(tx.amount),
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                    color = AliBankColors.InkPrimary
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(
                                    onClick = { onPrint(tx) },
                                    enabled = !isPrinting,
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                    modifier = Modifier.height(34.dp),
                                    border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
                                ) {
                                    Icon(Icons.Default.Print, contentDescription = null, modifier = Modifier.size(14.dp), tint = AliBankColors.InkPrimary)
                                    Spacer(Modifier.width(4.dp))
                                    Text("Cetak Struk", fontSize = 11.sp, color = AliBankColors.InkPrimary)
                                }
                                if (tx.status != "VOID" && tx.status != "CANCELLED") {
                                    OutlinedButton(
                                        onClick = { onVoid(tx) },
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                        modifier = Modifier.height(34.dp),
                                        border = BorderStroke(1.dp, AliBankColors.CrimsonVoid.copy(alpha = 0.5f))
                                    ) {
                                        Text("Void", fontSize = 11.sp, color = AliBankColors.CrimsonVoid)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun KpiChip(text: String, bg: Color, fg: Color) {
    Surface(shape = RoundedCornerShape(6.dp), color = bg) {
        Text(text, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = fg, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp))
    }
}

@Composable
private fun SettingsEdcTab(
    session: EdcSession,
    nfcAvailable: Boolean,
    nfcEnabled: Boolean,
    onSelectPrinter: (PairedPrinter) -> Unit,
    onTestPrint: () -> Unit,
    onCheckUpdate: () -> Unit,
    onLogout: () -> Unit
) {
    val context = LocalContext.current
    var printers by remember { mutableStateOf(ThermalPrinterManager.getPairedPrinters(context)) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Terminal Identity Card
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
            color = AliBankColors.PureWhite,
            border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Identitas Terminal EDC", style = MaterialTheme.typography.titleMedium, color = AliBankColors.InkPrimary)
                Text("Merchant: ${session.merchantName}", fontSize = 12.sp, color = AliBankColors.InkSecondary)
                Text("TID: ${session.terminalId} • MID: ${session.merchantId}", fontSize = 12.sp, fontFamily = FontFamily.Monospace, color = AliBankColors.InkSecondary)
                Text("Operator: ${session.email}", fontSize = 12.sp, color = AliBankColors.InkSecondary)
                Text(
                    "NFC Hardware: ${if (!nfcAvailable) "Tidak Tersedia" else if (nfcEnabled) "Aktif & Siap Tap" else "Nonaktif (Nyalakan di Pengaturan)"}",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (nfcAvailable && nfcEnabled) AliBankColors.EmeraldLive else AliBankColors.AliGoldDark
                )
            }
        }

        // Bluetooth Printer 58mm Card
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
            color = AliBankColors.PureWhite,
            border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Printer Thermal Bluetooth 58mm", style = MaterialTheme.typography.titleMedium, color = AliBankColors.InkPrimary)
                    TextButton(onClick = { printers = ThermalPrinterManager.getPairedPrinters(context) }) {
                        Text("Pindai", color = AliBankColors.InkPrimary, fontSize = 12.sp)
                    }
                }
                Text(
                    text = if (session.printerName.isNotBlank()) "Aktif: ${session.printerName} (${session.printerAddress})" else "Belum ada printer dipilih",
                    fontSize = 12.sp,
                    color = if (session.printerName.isNotBlank()) AliBankColors.EmeraldLive else AliBankColors.InkMuted
                )
                if (printers.isEmpty()) {
                    Text("Pair printer thermal Anda lewat Pengaturan Bluetooth Android terlebih dahulu.", fontSize = 11.sp, color = AliBankColors.InkMuted)
                } else {
                    printers.forEach { p ->
                        val active = p.address == session.printerAddress
                        Surface(
                            modifier = Modifier.fillMaxWidth().clickable { onSelectPrinter(p) },
                            shape = RoundedCornerShape(8.dp),
                            color = if (active) AliBankColors.AliGoldSoft else AliBankColors.SoftSurface,
                            border = BorderStroke(1.dp, if (active) AliBankColors.AliGold else AliBankColors.HairlineBorder)
                        ) {
                            Row(modifier = Modifier.padding(10.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column {
                                    Text(p.name, fontWeight = FontWeight.Bold, fontSize = 12.sp, color = AliBankColors.InkPrimary)
                                    Text(p.address, fontFamily = FontFamily.Monospace, fontSize = 10.sp, color = AliBankColors.InkSecondary)
                                }
                                if (active) {
                                    Text("DIPILIH", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = AliBankColors.AliGoldDark)
                                }
                            }
                        }
                    }
                }
                Button(
                    onClick = onTestPrint,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AliBankColors.InkPrimary)
                ) {
                    Icon(Icons.Default.Print, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Test Cetak Struk 58mm")
                }
            }
        }

        // GalleryApps Update & Logout
        OutlinedButton(
            onClick = onCheckUpdate,
            modifier = Modifier.fillMaxWidth().height(48.dp),
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
        ) {
            Icon(Icons.Default.SystemUpdate, contentDescription = null, tint = AliBankColors.InkPrimary, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("Cek Pembaruan GalleryApps (v${BuildConfig.VERSION_NAME})", color = AliBankColors.InkPrimary)
        }

        OutlinedButton(
            onClick = onLogout,
            modifier = Modifier.fillMaxWidth().height(48.dp),
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, AliBankColors.CrimsonVoid)
        ) {
            Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = null, tint = AliBankColors.CrimsonVoid, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("Keluar dari Terminal EDC", color = AliBankColors.CrimsonVoid, fontWeight = FontWeight.Bold)
        }
    }
}
