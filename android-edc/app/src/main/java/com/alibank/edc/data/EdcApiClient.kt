package com.alibank.edc.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

data class EdcSession(
    val uid: String = "",
    val email: String = "",
    val displayName: String = "",
    val idToken: String = "",
    val refreshToken: String = "",
    val merchantName: String = "PT. DMT Network Solutions",
    val terminalId: String = "EDC-DMT-001",
    val merchantId: String = "MID-ALIBANK-01",
    val printerName: String = "",
    val printerAddress: String = ""
) {
    val isLoggedIn: Boolean get() = idToken.isNotBlank()
}

data class EdcTransaction(
    val orderId: String,
    val invoiceId: String,
    val mode: String,
    val amount: Long,
    val status: String,
    val customerName: String,
    val note: String,
    val paymentUrl: String,
    val paymentChannel: String,
    val stan: String,
    val rrn: String,
    val approvalCode: String,
    val maskedPan: String,
    val createdAt: String
)

data class SettlementSummary(
    val paidCount: Int = 0,
    val pendingCount: Int = 0,
    val voidCount: Int = 0,
    val totalPaidIdr: Long = 0L
)

data class GalleryUpdateInfo(
    val hasUpdate: Boolean,
    val latestVersionName: String,
    val latestVersionCode: Int,
    val downloadUrl: String,
    val releaseNotes: String
)

class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("AliBankEdcPrefs", Context.MODE_PRIVATE)

    fun load(): EdcSession = EdcSession(
        uid = prefs.getString("uid", "") ?: "",
        email = prefs.getString("email", "") ?: "",
        displayName = prefs.getString("displayName", "") ?: "",
        idToken = prefs.getString("idToken", "") ?: "",
        refreshToken = prefs.getString("refreshToken", "") ?: "",
        merchantName = prefs.getString("merchantName", "PT. DMT Network Solutions") ?: "PT. DMT Network Solutions",
        terminalId = prefs.getString("terminalId", "EDC-DMT-001") ?: "EDC-DMT-001",
        merchantId = prefs.getString("merchantId", "MID-ALIBANK-01") ?: "MID-ALIBANK-01",
        printerName = prefs.getString("printerName", "") ?: "",
        printerAddress = prefs.getString("printerAddress", "") ?: ""
    )

    fun save(s: EdcSession) {
        prefs.edit()
            .putString("uid", s.uid)
            .putString("email", s.email)
            .putString("displayName", s.displayName)
            .putString("idToken", s.idToken)
            .putString("refreshToken", s.refreshToken)
            .putString("merchantName", s.merchantName)
            .putString("terminalId", s.terminalId)
            .putString("merchantId", s.merchantId)
            .putString("printerName", s.printerName)
            .putString("printerAddress", s.printerAddress)
            .apply()
    }

    fun clearAuth() {
        prefs.edit()
            .remove("uid")
            .remove("idToken")
            .remove("refreshToken")
            .apply()
    }
}

class EdcApiClient(private val store: SessionStore) {
    companion object {
        private const val BASE_URL = "https://alibank.tarroz.com"
        private const val GALLERY_UPDATE_URL = "https://tarroz.com/api/app-update"
    }

    private fun parseTx(o: JSONObject): EdcTransaction = EdcTransaction(
        orderId = o.optString("orderId", ""),
        invoiceId = o.optString("invoiceId", ""),
        mode = o.optString("mode", "QRIS"),
        amount = o.optLong("amount", 0L),
        status = o.optString("status", "PENDING").uppercase(),
        customerName = o.optString("customerName", ""),
        note = o.optString("note", ""),
        paymentUrl = o.optString("paymentUrl", ""),
        paymentChannel = o.optString("paymentChannel", "ALIBANK"),
        stan = o.optString("stan", ""),
        rrn = o.optString("rrn", ""),
        approvalCode = o.optString("approvalCode", ""),
        maskedPan = o.optString("maskedPan", ""),
        createdAt = o.optString("createdAt", "")
    )

    private fun syncRefreshedCookies(conn: HttpURLConnection) {
        val cookies = conn.headerFields["Set-Cookie"] ?: conn.headerFields["set-cookie"] ?: return
        var cur = store.load()
        var changed = false
        for (c in cookies) {
            val part = c.substringBefore(";")
            if (part.startsWith("alibank_token=")) {
                val tok = part.substringAfter("alibank_token=").trim()
                if (tok.isNotBlank() && tok != cur.idToken) {
                    cur = cur.copy(idToken = tok)
                    changed = true
                }
            } else if (part.startsWith("alibank_refresh=")) {
                val ref = part.substringAfter("alibank_refresh=").trim()
                if (ref.isNotBlank() && ref != cur.refreshToken) {
                    cur = cur.copy(refreshToken = ref)
                    changed = true
                }
            }
        }
        if (changed) store.save(cur)
    }

    private fun requestJson(method: String, urlStr: String, body: JSONObject? = null, useAuth: Boolean = true): Pair<Int, JSONObject> {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 15000
            readTimeout = 20000
            setRequestProperty("Accept", "application/json")
            setRequestProperty("User-Agent", "AliBank-EDC-Native/3.0.0 (Android)")
            if (useAuth) {
                val s = store.load()
                if (s.idToken.isNotBlank()) {
                    setRequestProperty("Authorization", "Bearer ${s.idToken}")
                    setRequestProperty("Cookie", "alibank_token=${s.idToken}; alibank_refresh=${s.refreshToken}")
                }
            }
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }
        if (body != null) {
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(body.toString()) }
        }
        val code = conn.responseCode
        syncRefreshedCookies(conn)
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = if (stream != null) {
            BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
        } else "{}"
        conn.disconnect()
        val json = runCatching { JSONObject(text) }.getOrElse { JSONObject().put("error", text.take(200)) }
        return code to json
    }

    suspend fun login(email: String, password: String): Result<EdcSession> = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().put("email", email.trim()).put("password", password)
            val (code, json) = requestJson("POST", "$BASE_URL/api/auth/login", payload, useAuth = false)
            if (code !in 200..299 || !json.optBoolean("success", false)) {
                return@withContext Result.failure(Exception(json.optString("error", "Login gagal (HTTP $code)")))
            }
            val current = store.load()
            val updated = current.copy(
                uid = json.optString("uid", ""),
                email = json.optString("email", email.trim()),
                displayName = json.optString("displayName", ""),
                idToken = json.optString("idToken", ""),
                refreshToken = json.optString("refreshToken", "")
            )
            store.save(updated)
            Result.success(updated)
        } catch (e: Exception) {
            Result.failure(Exception("Koneksi gagal: ${e.message ?: "Periksa jaringan internet"}"))
        }
    }

    suspend fun createCharge(
        mode: String,
        amountIdr: Long,
        customerName: String,
        note: String,
        motoReference: String = "",
        maskedPan: String = "",
        cardBrand: String = "",
        cardExpiry: String = ""
    ): Result<EdcTransaction> = withContext(Dispatchers.IO) {
        try {
            val s = store.load()
            val payload = JSONObject().apply {
                put("action", "charge")
                put("mode", mode)
                put("amount", amountIdr)
                put("customerName", customerName.ifBlank { "Pelanggan AliBank" })
                put("customerEmail", s.email.ifBlank { "merchant@alibank.tarroz.com" })
                put("note", note.ifBlank { "Pembayaran AliBank EDC" })
                put("idempotencyKey", "EDC-${UUID.randomUUID()}")
                if (motoReference.isNotBlank()) put("motoReference", motoReference)
                if (maskedPan.isNotBlank()) put("maskedPan", maskedPan)
                if (cardBrand.isNotBlank()) put("cardBrand", cardBrand)
                if (cardExpiry.isNotBlank()) put("cardExpiry", cardExpiry)
            }
            val (code, json) = requestJson("POST", "$BASE_URL/api/payments/edc", payload, useAuth = true)
            if (code == 401) return@withContext Result.failure(Exception("SESSION_EXPIRED"))
            if (code !in 200..299 || !json.optBoolean("success", false)) {
                return@withContext Result.failure(Exception(json.optString("error", "Gagal membuat tagihan EDC (HTTP $code)")))
            }
            val txObj = json.optJSONObject("transaction") ?: JSONObject()
            val tx = parseTx(txObj).let {
                if (it.paymentUrl.isBlank()) it.copy(paymentUrl = json.optString("paymentUrl", "")) else it
            }
            Result.success(tx)
        } catch (e: Exception) {
            Result.failure(Exception("Gagal menghubungi host AliBank: ${e.message ?: "Timeout"}"))
        }
    }

    suspend fun checkStatus(orderId: String): Result<EdcTransaction> = withContext(Dispatchers.IO) {
        try {
            val (code, json) = requestJson("GET", "$BASE_URL/api/payments/edc?action=status&orderId=$orderId", null, useAuth = true)
            if (code !in 200..299 || !json.optBoolean("success", false)) {
                return@withContext Result.failure(Exception(json.optString("error", "Status belum tersedia")))
            }
            val txObj = json.optJSONObject("transaction") ?: return@withContext Result.failure(Exception("Data transaksi kosong"))
            Result.success(parseTx(txObj))
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun fetchHistory(): Result<Pair<SettlementSummary, List<EdcTransaction>>> = withContext(Dispatchers.IO) {
        try {
            val (code, json) = requestJson("GET", "$BASE_URL/api/payments/edc?action=settlement", null, useAuth = true)
            if (code == 401) return@withContext Result.failure(Exception("SESSION_EXPIRED"))
            if (code !in 200..299) {
                return@withContext Result.failure(Exception(json.optString("error", "Gagal memuat riwayat (HTTP $code)")))
            }
            val cfg = json.optJSONObject("config")
            if (cfg != null) {
                val cur = store.load()
                store.save(
                    cur.copy(
                        merchantName = cfg.optString("merchantName", cur.merchantName).ifBlank { cur.merchantName },
                        terminalId = cfg.optString("terminalId", cur.terminalId).ifBlank { cur.terminalId },
                        merchantId = cfg.optString("merchantId", cur.merchantId).ifBlank { cur.merchantId }
                    )
                )
            }
            val arr = json.optJSONArray("transactions") ?: JSONArray()
            val list = mutableListOf<EdcTransaction>()
            var paidCount = 0
            var pendingCount = 0
            var voidCount = 0
            var totalPaid = 0L
            for (i in 0 until arr.length()) {
                val tx = parseTx(arr.getJSONObject(i))
                list.add(tx)
                when (tx.status) {
                    "PAID", "SUCCESS", "SETTLED" -> {
                        paidCount++
                        totalPaid += tx.amount
                    }
                    "VOID", "CANCELLED" -> voidCount++
                    else -> pendingCount++
                }
            }
            Result.success(SettlementSummary(paidCount, pendingCount, voidCount, totalPaid) to list)
        } catch (e: Exception) {
            Result.failure(Exception("Gagal memuat riwayat: ${e.message ?: "Periksa jaringan"}"))
        }
    }

    suspend fun voidTransaction(orderId: String, reason: String = "Permintaan Kasir EDC"): Result<EdcTransaction> =
        withContext(Dispatchers.IO) {
            try {
                val payload = JSONObject()
                    .put("action", "void")
                    .put("orderId", orderId)
                    .put("reason", reason)
                val (code, json) = requestJson("POST", "$BASE_URL/api/payments/edc", payload, useAuth = true)
                if (code !in 200..299 || !json.optBoolean("success", false)) {
                    return@withContext Result.failure(Exception(json.optString("error", "Void gagal (HTTP $code)")))
                }
                val txObj = json.optJSONObject("transaction") ?: JSONObject().put("orderId", orderId).put("status", "VOID")
                Result.success(parseTx(txObj))
            } catch (e: Exception) {
                Result.failure(e)
            }
        }

    suspend fun closeSettlement(): Result<String> = withContext(Dispatchers.IO) {
        try {
            val payload = JSONObject().put("action", "settlement_close")
            val (code, json) = requestJson("POST", "$BASE_URL/api/payments/edc", payload, useAuth = true)
            if (code !in 200..299 || !json.optBoolean("success", false)) {
                return@withContext Result.failure(Exception(json.optString("error", "Settlement gagal (HTTP $code)")))
            }
            val batch = json.optJSONObject("batch")
            val batchId = batch?.optString("batchId", "BATCH-${System.currentTimeMillis() / 1000}") ?: "BATCH-OK"
            Result.success(batchId)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun checkGalleryUpdate(currentVersionCode: Int): GalleryUpdateInfo? = withContext(Dispatchers.IO) {
        try {
            val (code, json) = requestJson(
                "GET",
                "$GALLERY_UPDATE_URL?app=alibank-edc&versionCode=$currentVersionCode",
                null,
                useAuth = false
            )
            if (code !in 200..299) return@withContext null
            GalleryUpdateInfo(
                hasUpdate = json.optBoolean("hasUpdate", false) || json.optBoolean("updateAvailable", false),
                latestVersionName = json.optString("latestVersionName", "3.0.0"),
                latestVersionCode = json.optInt("latestVersionCode", currentVersionCode),
                downloadUrl = json.optString("downloadUrl", "https://tarroz.com/api/gallery/download/alibank-edc"),
                releaseNotes = json.optString("releaseNotes", "")
            )
        } catch (_: Exception) {
            null
        }
    }
}
