package com.alibank.edc.hardware

import android.nfc.Tag
import android.nfc.tech.IsoDep

data class NfcCardReading(
    val brand: String,
    val maskedPan: String,
    val rawPanEphemeral: String, // RAM-only for 1-tap clipboard copy into 3DS modal; NEVER persisted or logged
    val expiryDisplay: String,   // MM/YY
    val aid: String
)

object NfcEmvReader {
    private val KNOWN_AIDS = listOf(
        "A0000000031010" to "VISA",
        "A0000000032010" to "VISA ELECTRON",
        "A0000000041010" to "MASTERCARD",
        "A0000000043060" to "MAESTRO",
        "A0000000651010" to "JCB",
        "A00000002501" to "AMEX",
        "A000000333010101" to "UNIONPAY",
        "A0000006021010" to "GPN"
    )

    fun readCard(tag: Tag): NfcCardReading? {
        val isoDep = IsoDep.get(tag) ?: return null
        return try {
            isoDep.connect()
            isoDep.timeout = 5000

            // Try PPSE first (2PAY.SYS.DDF01), then fallback to known AIDs
            val candidateAids = mutableListOf<Pair<String, String>>()
            val ppseResp = transceiveSelect(isoDep, "325041592E5359532E4444463031")
            if (ppseResp != null && isSwOk(ppseResp)) {
                val ppseHex = ppseResp.toHex()
                for ((aid, brand) in KNOWN_AIDS) {
                    if (ppseHex.contains(aid, ignoreCase = true)) {
                        candidateAids.add(aid to brand)
                    }
                }
            }
            for (pair in KNOWN_AIDS) {
                if (candidateAids.none { it.first == pair.first }) {
                    candidateAids.add(pair)
                }
            }

            for ((aid, brand) in candidateAids) {
                val selResp = transceiveSelect(isoDep, aid) ?: continue
                if (!isSwOk(selResp)) continue

                // Try GPO with empty PDOL
                val gpoCmd = hexToBytes("80A8000002830000")
                val gpoResp = runCatching { isoDep.transceive(gpoCmd) }.getOrNull()
                if (gpoResp != null) {
                    parseTrack2FromBytes(gpoResp, brand, aid)?.let { return it }
                }

                // Read standard SFI records (SFI 1..4, records 1..4)
                for (sfi in 1..4) {
                    val p2 = ((sfi shl 3) or 4).toByte()
                    for (rec in 1..4) {
                        val readCmd = byteArrayOf(0x00, 0xB2.toByte(), rec.toByte(), p2, 0x00)
                        val recResp = runCatching { isoDep.transceive(readCmd) }.getOrNull() ?: continue
                        if (recResp.size <= 2) continue
                        parseTrack2FromBytes(recResp, brand, aid)?.let { return it }
                    }
                }
            }
            null
        } catch (_: Exception) {
            null
        } finally {
            runCatching { isoDep.close() }
        }
    }

    private fun transceiveSelect(isoDep: IsoDep, aidHex: String): ByteArray? {
        val aidBytes = hexToBytes(aidHex)
        val cmd = ByteArray(6 + aidBytes.size)
        cmd[0] = 0x00
        cmd[1] = 0xA4.toByte()
        cmd[2] = 0x04
        cmd[3] = 0x00
        cmd[4] = aidBytes.size.toByte()
        System.arraycopy(aidBytes, 0, cmd, 5, aidBytes.size)
        cmd[cmd.size - 1] = 0x00
        return runCatching { isoDep.transceive(cmd) }.getOrNull()
    }

    private fun parseTrack2FromBytes(data: ByteArray, defaultBrand: String, aid: String): NfcCardReading? {
        val hex = data.toHex()
        // Track 2 Equivalent Data (tag 57) pattern: 13-19 digits + 'D' + YYMM
        val match = Regex("([3-6][0-9]{12,18})D([0-9]{2})([0-9]{2})").find(hex) ?: return null
        val pan = match.groupValues[1]
        val yy = match.groupValues[2]
        val mm = match.groupValues[3]
        if (pan.length < 13 || pan.length > 19) return null
        val brand = when {
            pan.startsWith("4") -> "VISA"
            pan.startsWith("5") || pan.startsWith("2") -> "MASTERCARD"
            pan.startsWith("35") -> "JCB"
            pan.startsWith("34") || pan.startsWith("37") -> "AMEX"
            pan.startsWith("62") -> "UNIONPAY"
            else -> defaultBrand
        }
        val masked = "${pan.take(4)} **** **** ${pan.takeLast(4)}"
        return NfcCardReading(
            brand = brand,
            maskedPan = masked,
            rawPanEphemeral = pan,
            expiryDisplay = "$mm/$yy",
            aid = aid
        )
    }

    private fun isSwOk(resp: ByteArray): Boolean =
        resp.size >= 2 && resp[resp.size - 2] == 0x90.toByte() && resp[resp.size - 1] == 0x00.toByte()

    private fun hexToBytes(hex: String): ByteArray {
        val len = hex.length
        val out = ByteArray(len / 2)
        var i = 0
        while (i < len) {
            out[i / 2] = ((Character.digit(hex[i], 16) shl 4) + Character.digit(hex[i + 1], 16)).toByte()
            i += 2
        }
        return out
    }

    private fun ByteArray.toHex(): String = joinToString("") { "%02X".format(it) }
}
