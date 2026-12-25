package com.alibank.edc.data

enum class ServiceCategory(val label: String) {
    ALL("Semua"),
    TARROZ("Tarroz Ekosistem"),
    POS_MERCHANT("Invensa & QMeja"),
    TRAVEL("Travel & Tiket"),
    IT_AI_SERVER("IT, Server & AI"),
    HARDWARE_RENTAL("Hardware & Sewa")
}

data class EcosystemService(
    val sku: String,
    val title: String,
    val subtitle: String,
    val category: ServiceCategory,
    val defaultPriceIdr: Long,
    val editablePrice: Boolean = false,
    val referenceHint: String = "Nama Pelanggan / Email / Catatan",
    val badge: String = ""
)

object EcosystemCatalog {
    val items: List<EcosystemService> = listOf(
        // 1. TARROZ EKOSISTEM (Tarroz.com, Story, Drive, AI)
        EcosystemService(
            sku = "TRZ-PLUS-1M",
            title = "Tarroz Plus (1 Bulan)",
            subtitle = "Akses Enigma AI Plus, pencarian prioritas & fitur produktivitas Tarroz.com",
            category = ServiceCategory.TARROZ,
            defaultPriceIdr = 49_000L,
            referenceHint = "Email Akun Tarroz",
            badge = "POPULER"
        ),
        EcosystemService(
            sku = "TRZ-PRO-1M",
            title = "Tarroz Pro (1 Bulan)",
            subtitle = "Enigma AI Pro, Tarroz Drive Cloud & Workspace lengkap",
            category = ServiceCategory.TARROZ,
            defaultPriceIdr = 149_000L,
            referenceHint = "Email Akun Tarroz",
            badge = "PRO"
        ),
        EcosystemService(
            sku = "TRZ-ULTRA-1M",
            title = "Tarroz Ultra (1 Bulan)",
            subtitle = "Kuota maksimal Enigma AI Ultra, riset mendalam & prioritas tinggi",
            category = ServiceCategory.TARROZ,
            defaultPriceIdr = 299_000L,
            referenceHint = "Email Akun Tarroz",
            badge = "ULTRA"
        ),
        EcosystemService(
            sku = "TRZ-STORY-50",
            title = "Tarroz Story — 50 Kredit",
            subtitle = "Top-up 50 kredit generasi cerita, komik & visual Tarroz Story",
            category = ServiceCategory.TARROZ,
            defaultPriceIdr = 50_000L,
            referenceHint = "Email Akun Tarroz Story",
            badge = "KREDIT"
        ),
        EcosystemService(
            sku = "TRZ-DRIVE-PRO",
            title = "Tarroz Drive & Cloud Workspace",
            subtitle = "Penyimpanan cloud, kolaborasi dokumen & backup terenkripsi Tarroz Drive",
            category = ServiceCategory.TARROZ,
            defaultPriceIdr = 99_000L,
            editablePrice = true,
            referenceHint = "Email Akun / Nama Tim",
            badge = "CLOUD"
        ),
        EcosystemService(
            sku = "TRZ-CRYPTOBOT",
            title = "Tarroz CryptoBot Pro",
            subtitle = "Analisis pasar kripto & sinyal AI otomatis bulanan",
            category = ServiceCategory.TARROZ,
            defaultPriceIdr = 150_000L,
            referenceHint = "Email Akun Tarroz"
        ),

        // 2. POS & BISNIS MERCHANT (InvensaPOS & QMeja)
        EcosystemService(
            sku = "INV-PRO-1M",
            title = "InvensaPOS + HR Pro",
            subtitle = "Kasir POS, stok multi-gudang, absensi HR & pembukuan Invensa Akurat",
            category = ServiceCategory.POS_MERCHANT,
            defaultPriceIdr = 149_000L,
            referenceHint = "Nama Toko / Email Tenant Invensa",
            badge = "POS"
        ),
        EcosystemService(
            sku = "INV-ENT-1M",
            title = "InvensaPOS Enterprise",
            subtitle = "Multi-cabang, RBAC cluster, B2B Invoice PPh 23 & laporan keuangan lengkap",
            category = ServiceCategory.POS_MERCHANT,
            defaultPriceIdr = 299_000L,
            referenceHint = "Nama Perusahaan / Email Tenant",
            badge = "ENTERPRISE"
        ),
        EcosystemService(
            sku = "QMJ-START-1M",
            title = "QMeja + TarrozPay Starter",
            subtitle = "Self-order QR meja restoran/kafe, layar dapur & cetak struk thermal",
            category = ServiceCategory.POS_MERCHANT,
            defaultPriceIdr = 599_000L,
            referenceHint = "Nama Restoran / Email Tenant QMeja",
            badge = "F&B"
        ),
        EcosystemService(
            sku = "QMJ-PRO-1M",
            title = "QMeja + TarrozPay Pro",
            subtitle = "Menu varian/add-on, voucher promo, TV antrean TTS & rating pelanggan",
            category = ServiceCategory.POS_MERCHANT,
            defaultPriceIdr = 1_599_000L,
            referenceHint = "Nama Restoran / Email Tenant QMeja"
        ),
        EcosystemService(
            sku = "QMJ-ENT-1M",
            title = "QMeja + TarrozPay Enterprise",
            subtitle = "Multi-outlet F&B skala besar + integrasi penuh TarrozPay",
            category = ServiceCategory.POS_MERCHANT,
            defaultPriceIdr = 2_999_000L,
            referenceHint = "Nama Brand / Email Tenant"
        ),

        // 3. TRAVEL, TIKET & DESTINASI (KBLI 79110 — PT. DMT Network Solutions)
        EcosystemService(
            sku = "TRV-FLIGHT",
            title = "Pemesanan Tiket Pesawat",
            subtitle = "Tiket penerbangan domestik & internasional (semua maskapai)",
            category = ServiceCategory.TRAVEL,
            defaultPriceIdr = 1_250_000L,
            editablePrice = true,
            referenceHint = "Kode Booking / Rute / Nama Penumpang",
            badge = "PESAWAT"
        ),
        EcosystemService(
            sku = "TRV-TRAIN",
            title = "Pemesanan Tiket Kereta Api",
            subtitle = "Tiket KAI jarak jauh, Eksekutif, Bisnis, Ekonomi & Whoosh",
            category = ServiceCategory.TRAVEL,
            defaultPriceIdr = 350_000L,
            editablePrice = true,
            referenceHint = "Kode Booking KAI / Rute / Nama Penumpang",
            badge = "KERETA"
        ),
        EcosystemService(
            sku = "TRV-HOTEL",
            title = "Pemesanan Hotel & Penginapan",
            subtitle = "Reservasi kamar hotel, resort, vila & akomodasi bisnis",
            category = ServiceCategory.TRAVEL,
            defaultPriceIdr = 750_000L,
            editablePrice = true,
            referenceHint = "Nama Hotel / Tanggal Check-in / Nama Tamu",
            badge = "HOTEL"
        ),
        EcosystemService(
            sku = "TRV-TOUR",
            title = "Paket Wisata & Destinasi",
            subtitle = "Open trip, private tour, wisata domestik/internasional & tiket masuk destinasi",
            category = ServiceCategory.TRAVEL,
            defaultPriceIdr = 2_500_000L,
            editablePrice = true,
            referenceHint = "Nama Paket Wisata / Jumlah Pax / Tanggal",
            badge = "WISATA"
        ),

        // 4. IT, SERVER, AI & SOFTWARE (PT. DMT Network Solutions — KBLI 58290/62199/62194/62900/63900)
        EcosystemService(
            sku = "DMT-SERVER",
            title = "Pembuatan & Setup Server / HA",
            subtitle = "Instalasi server Linux/Windows, High-Availability cluster, Nginx, VPN & keamanan",
            category = ServiceCategory.IT_AI_SERVER,
            defaultPriceIdr = 3_500_000L,
            editablePrice = true,
            referenceHint = "Nama Klien / No. SPK atau Invoice",
            badge = "SERVER"
        ),
        EcosystemService(
            sku = "DMT-AI-LLM",
            title = "Pengembangan AI & Custom LLM",
            subtitle = "Implementasi AI enterprise, agentic workflow, RAG & custom model PT. DMT",
            category = ServiceCategory.IT_AI_SERVER,
            defaultPriceIdr = 5_000_000L,
            editablePrice = true,
            referenceHint = "Nama Klien / Proyek AI / No. Invoice",
            badge = "AI"
        ),
        EcosystemService(
            sku = "DMT-SOFTWARE",
            title = "Pembuatan Software, Web & Mobile",
            subtitle = "Pengembangan aplikasi web Next.js, Android native, ERP & integrasi API",
            category = ServiceCategory.IT_AI_SERVER,
            defaultPriceIdr = 4_500_000L,
            editablePrice = true,
            referenceHint = "Nama Proyek / Termin / No. Invoice",
            badge = "SOFTWARE"
        ),
        EcosystemService(
            sku = "DMT-IT-SVC",
            title = "Jasa IT Managed Service & Recovery",
            subtitle = "Pemeliharaan jaringan, audit keamanan, backup R2 & pemulihan data",
            category = ServiceCategory.IT_AI_SERVER,
            defaultPriceIdr = 1_500_000L,
            editablePrice = true,
            referenceHint = "Nama Perusahaan / No. Tiket Layanan"
        ),
        EcosystemService(
            sku = "DMT-API-B2B",
            title = "Tarroz Developer API B2B",
            subtitle = "Paket API Starter Rp 149rb / Growth Rp 499rb / Scale Rp 1.499rb",
            category = ServiceCategory.IT_AI_SERVER,
            defaultPriceIdr = 499_000L,
            editablePrice = true,
            referenceHint = "Email Developer / Nama Organisasi",
            badge = "API"
        ),

        // 5. HARDWARE & SEWA KENDARAAN (KBLI 46511, 46512, 77100)
        EcosystemService(
            sku = "DMT-HW-EDC",
            title = "Pengadaan Komputer, Server & EDC",
            subtitle = "Perdagangan perangkat keras komputer, printer thermal, server & mesin EDC",
            category = ServiceCategory.HARDWARE_RENTAL,
            defaultPriceIdr = 2_500_000L,
            editablePrice = true,
            referenceHint = "Nama Unit / Qty / No. PO",
            badge = "HARDWARE"
        ),
        EcosystemService(
            sku = "DMT-SW-LIC",
            title = "Pengadaan Lisensi Software",
            subtitle = "Lisensi perangkat lunak resmi & langganan korporat PT. DMT Network Solutions",
            category = ServiceCategory.HARDWARE_RENTAL,
            defaultPriceIdr = 1_000_000L,
            editablePrice = true,
            referenceHint = "Nama Lisensi / Perusahaan"
        ),
        EcosystemService(
            sku = "DMT-RENTAL",
            title = "Sewa Kendaraan Operasional",
            subtitle = "Layanan sewa kendaraan harian/bulanan untuk perjalanan dinas & wisata",
            category = ServiceCategory.HARDWARE_RENTAL,
            defaultPriceIdr = 650_000L,
            editablePrice = true,
            referenceHint = "Unit Kendaraan / Durasi / Nama Penyewa",
            badge = "SEWA"
        )
    )
}
