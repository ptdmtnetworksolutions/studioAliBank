package com.alibank.edc.hardware

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.OutputStream
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

data class PairedPrinter(
    val name: String,
    val address: String
)

object ThermalPrinterManager {
    private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

    @SuppressLint("MissingPermission")
    fun getPairedPrinters(context: Context): List<PairedPrinter> {
        return try {
            val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val adapter: BluetoothAdapter = manager?.adapter ?: return emptyList()
            if (!adapter.isEnabled) return emptyList()
            adapter.bondedDevices?.map { dev ->
                PairedPrinter(
                    name = dev.name ?: "Printer Bluetooth",
                    address = dev.address
                )
            }?.sortedBy { it.name } ?: emptyList()
        } catch (_: SecurityException) {
            emptyList()
        } catch (_: Exception) {
            emptyList()
        }
    }

    @SuppressLint("MissingPermission")
    suspend fun printText(context: Context, macAddress: String, receiptText: String): Result<Unit> =
        withContext(Dispatchers.IO) {
            try {
                val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
                val adapter = manager?.adapter ?: return@withContext Result.failure(Exception("Bluetooth tidak tersedia"))
                val device = adapter.getRemoteDevice(macAddress)
                val socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
                socket.connect()
                val out: OutputStream = socket.outputStream
                // ESC @ (Init), Left Align, Normal Font
                out.write(byteArrayOf(0x1B, 0x40))
                out.write(receiptText.toByteArray(Charsets.UTF_8))
                out.write(byteArrayOf(0x0A, 0x0A, 0x0A, 0x1D, 0x56, 0x42, 0x00))
                out.flush()
                Thread.sleep(250)
                socket.close()
                Result.success(Unit)
            } catch (e: Exception) {
                Result.failure(Exception("Gagal cetak Bluetooth: ${e.message ?: "Periksa koneksi printer"}"))
            }
        }

    fun formatIdr(amount: Long): String {
        val nf = NumberFormat.getNumberInstance(Locale("in", "ID"))
        return "Rp ${nf.format(amount)}"
    }

    fun buildTransactionReceipt(
        merchantName: String,
        tid: String,
        mid: String,
        orderId: String,
        modeLabel: String,
        amountIdr: Long,
        status: String,
        customerName: String,
        note: String,
        stan: String = "",
        rrn: String = "",
        approvalCode: String = "",
        maskedPan: String = ""
    ): String {
        val now = SimpleDateFormat("dd/MM/yyyy HH:mm:ss", Locale("in", "ID")).format(Date())
        val sb = StringBuilder()
        sb.appendLine("================================")
        sb.appendLine("       ALIBANK EDC TERMINAL     ")
        sb.appendLine("   PT. DMT NETWORK SOLUTIONS    ")
        sb.appendLine("================================")
        sb.appendLine(merchantName.take(32))
        sb.appendLine("TID: $tid")
        sb.appendLine("MID: $mid")
        sb.appendLine("TGL: $now")
        sb.appendLine("--------------------------------")
        sb.appendLine("ORDER  : $orderId")
        sb.appendLine("METODE : $modeLabel")
        if (maskedPan.isNotBlank()) sb.appendLine("KARTU  : $maskedPan")
        if (customerName.isNotBlank()) sb.appendLine("KLIEN  : ${customerName.take(22)}")
        if (note.isNotBlank()) sb.appendLine("ITEM   : ${note.take(22)}")
        if (stan.isNotBlank()) sb.appendLine("STAN   : $stan")
        if (rrn.isNotBlank()) sb.appendLine("RRN    : $rrn")
        if (approvalCode.isNotBlank()) sb.appendLine("APPR   : $approvalCode")
        sb.appendLine("--------------------------------")
        sb.appendLine("TOTAL  : ${formatIdr(amountIdr)}")
        sb.appendLine("STATUS : $status")
        sb.appendLine("================================")
        sb.appendLine("  Terima kasih telah bertransaksi")
        sb.appendLine("        alibank.tarroz.com       ")
        sb.appendLine("           dmtns.com             ")
        sb.appendLine("================================")
        return sb.toString()
    }

    fun buildSettlementReceipt(
        merchantName: String,
        tid: String,
        mid: String,
        batchNo: String,
        paidCount: Int,
        voidCount: Int,
        totalPaidIdr: Long
    ): String {
        val now = SimpleDateFormat("dd/MM/yyyy HH:mm:ss", Locale("in", "ID")).format(Date())
        val sb = StringBuilder()
        sb.appendLine("================================")
        sb.appendLine("     SETTLEMENT / TUTUP SHIFT   ")
        sb.appendLine("       ALIBANK EDC TERMINAL     ")
        sb.appendLine("================================")
        sb.appendLine(merchantName.take(32))
        sb.appendLine("TID   : $tid")
        sb.appendLine("MID   : $mid")
        sb.appendLine("BATCH : $batchNo")
        sb.appendLine("WAKTU : $now")
        sb.appendLine("--------------------------------")
        sb.appendLine("TRANSAKSI LUNAS : $paidCount")
        sb.appendLine("TRANSAKSI VOID  : $voidCount")
        sb.appendLine("TOTAL NETTO     : ${formatIdr(totalPaidIdr)}")
        sb.appendLine("================================")
        sb.appendLine("   PT. DMT NETWORK SOLUTIONS    ")
        sb.appendLine("       alibank.tarroz.com       ")
        sb.appendLine("================================")
        return sb.toString()
    }
}
