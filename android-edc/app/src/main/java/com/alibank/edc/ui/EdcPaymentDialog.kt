package com.alibank.edc.ui

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Contactless
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.alibank.edc.data.EdcTransaction
import com.alibank.edc.hardware.NfcCardReading
import com.alibank.edc.hardware.ThermalPrinterManager
import com.alibank.edc.theme.AliBankColors

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun EdcPaymentDialog(
    tx: EdcTransaction,
    nfcCard: NfcCardReading?,
    isPolling: Boolean,
    isPrinting: Boolean,
    onCheckStatusNow: () -> Unit,
    onPrintReceipt: (EdcTransaction) -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val isPaid = tx.status == "PAID" || tx.status == "SUCCESS" || tx.status == "SETTLED"

    Dialog(
        onDismissRequest = { if (isPaid) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            modifier = Modifier
                .fillMaxSize()
                .padding(8.dp),
            shape = RoundedCornerShape(16.dp),
            color = AliBankColors.CreamCanvas,
            border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                // Header
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(AliBankColors.PureWhite)
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isPaid) "Pembayaran Berhasil" else "Layar Pembayaran AliBank EDC",
                            style = MaterialTheme.typography.titleMedium,
                            color = AliBankColors.InkPrimary
                        )
                        Text(
                            text = "${tx.orderId} • ${ThermalPrinterManager.formatIdr(tx.amount)}",
                            fontSize = 12.sp,
                            fontFamily = FontFamily.Monospace,
                            color = AliBankColors.InkSecondary
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (!isPaid) {
                            IconButton(onClick = onCheckStatusNow) {
                                Icon(Icons.Default.Refresh, contentDescription = "Cek Status", tint = AliBankColors.InkPrimary)
                            }
                        }
                        IconButton(onClick = onDismiss) {
                            Icon(Icons.Default.Close, contentDescription = "Tutup", tint = AliBankColors.InkPrimary)
                        }
                    }
                }
                HorizontalDivider(color = AliBankColors.HairlineBorder)

                if (isPaid) {
                    // PAID SUCCESS SCREEN (100% Native)
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Box(
                            modifier = Modifier
                                .size(76.dp)
                                .clip(CircleShape)
                                .background(AliBankColors.EmeraldSoft),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = "Lunas",
                                tint = AliBankColors.EmeraldLive,
                                modifier = Modifier.size(48.dp)
                            )
                        }
                        Spacer(Modifier.height(16.dp))
                        Text(
                            text = "TRANSAKSI LUNAS",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 1.5.sp,
                            color = AliBankColors.EmeraldLive
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = ThermalPrinterManager.formatIdr(tx.amount),
                            fontFamily = FontFamily.Serif,
                            fontSize = 30.sp,
                            fontWeight = FontWeight.Bold,
                            color = AliBankColors.InkPrimary
                        )
                        Spacer(Modifier.height(16.dp))
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            color = AliBankColors.PureWhite,
                            border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
                        ) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                ReceiptRow("Order ID", tx.orderId)
                                ReceiptRow("Metode", tx.paymentChannel.ifBlank { tx.mode })
                                if (tx.customerName.isNotBlank()) ReceiptRow("Pelanggan", tx.customerName)
                                if (tx.note.isNotBlank()) ReceiptRow("Layanan", tx.note)
                                if (tx.stan.isNotBlank()) ReceiptRow("STAN", tx.stan)
                                if (tx.rrn.isNotBlank()) ReceiptRow("RRN", tx.rrn)
                                if (tx.approvalCode.isNotBlank()) ReceiptRow("Approval", tx.approvalCode)
                            }
                        }
                        Spacer(Modifier.height(20.dp))
                        Button(
                            onClick = { onPrintReceipt(tx) },
                            enabled = !isPrinting,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(50.dp),
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = AliBankColors.InkPrimary)
                        ) {
                            Icon(Icons.Default.Print, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(if (isPrinting) "Mencetak Struk 58mm..." else "Cetak Struk Thermal 58mm", fontWeight = FontWeight.Bold)
                        }
                        Spacer(Modifier.height(10.dp))
                        OutlinedButton(
                            onClick = onDismiss,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(46.dp),
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, AliBankColors.HairlineBorder)
                        ) {
                            Text("Transaksi Baru", color = AliBankColors.InkPrimary, fontWeight = FontWeight.SemiBold)
                        }
                    }
                } else {
                    // PENDING PAYMENT VIEW
                    if (nfcCard != null) {
                        // White-label NFC Quick-Copy Bar (same PCI-safe flow as crypto/buy)
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            shape = RoundedCornerShape(10.dp),
                            color = AliBankColors.AliGoldSoft,
                            border = BorderStroke(1.dp, AliBankColors.AliGold)
                        ) {
                            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Icon(Icons.Default.Contactless, contentDescription = null, tint = AliBankColors.AliGoldDark, modifier = Modifier.size(18.dp))
                                    Text(
                                        text = "${nfcCard.brand} • ${nfcCard.maskedPan} • EXP ${nfcCard.expiryDisplay}",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        fontFamily = FontFamily.Monospace,
                                        color = AliBankColors.InkPrimary
                                    )
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(
                                        onClick = {
                                            copyToClipboard(context, "Nomor Kartu", nfcCard.rawPanEphemeral)
                                        },
                                        modifier = Modifier.weight(1f).height(36.dp),
                                        contentPadding = PaddingValues(horizontal = 8.dp),
                                        colors = ButtonDefaults.buttonColors(containerColor = AliBankColors.InkPrimary)
                                    ) {
                                        Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(14.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("Salin No. Kartu", fontSize = 11.sp)
                                    }
                                    OutlinedButton(
                                        onClick = {
                                            copyToClipboard(context, "Masa Berlaku", nfcCard.expiryDisplay)
                                        },
                                        modifier = Modifier.weight(1f).height(36.dp),
                                        contentPadding = PaddingValues(horizontal = 8.dp),
                                        border = BorderStroke(1.dp, AliBankColors.InkPrimary)
                                    ) {
                                        Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(14.dp), tint = AliBankColors.InkPrimary)
                                        Spacer(Modifier.width(4.dp))
                                        Text("Salin Expiry", fontSize = 11.sp, color = AliBankColors.InkPrimary)
                                    }
                                }
                            }
                        }
                    }

                    // Status bar
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(AliBankColors.SoftSurface)
                            .padding(horizontal = 14.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = if (isPolling) "Menunggu pembayaran • Cek otomatis tiap 3 dtk" else "Selesaikan pembayaran di bawah ini",
                            fontSize = 11.sp,
                            color = AliBankColors.InkSecondary
                        )
                        Text(
                            text = "ALIBANK SECURE",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            color = AliBankColors.EmeraldLive
                        )
                    }

                    // Isolated Secure Payment Frame (QRIS / VA / E-Wallet / 3DS)
                    if (tx.paymentUrl.isNotBlank()) {
                        AndroidView(
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f),
                            factory = { ctx ->
                                WebView(ctx).apply {
                                    settings.javaScriptEnabled = true
                                    settings.domStorageEnabled = true
                                    settings.useWideViewPort = true
                                    settings.loadWithOverviewMode = true
                                    webChromeClient = WebChromeClient()
                                    webViewClient = object : WebViewClient() {
                                        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                                            val url = request?.url?.toString() ?: return false
                                            if (url.contains("alibank.tarroz.com")) {
                                                onCheckStatusNow()
                                            }
                                            return false
                                        }
                                    }
                                    loadUrl(tx.paymentUrl)
                                }
                            }
                        )
                    } else {
                        Box(
                            modifier = Modifier.fillMaxSize().padding(24.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = "Tautan pembayaran tidak tersedia. Tekan Refresh atau buat transaksi baru.",
                                textAlign = TextAlign.Center,
                                color = AliBankColors.InkSecondary
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ReceiptRow(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, fontSize = 12.sp, color = AliBankColors.InkSecondary)
        Text(
            value,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            fontFamily = FontFamily.Monospace,
            color = AliBankColors.InkPrimary,
            textAlign = TextAlign.End
        )
    }
}

private fun copyToClipboard(context: Context, label: String, value: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
    cm?.setPrimaryClip(ClipData.newPlainText(label, value))
    Toast.makeText(context, "$label disalin", Toast.LENGTH_SHORT).show()
}
