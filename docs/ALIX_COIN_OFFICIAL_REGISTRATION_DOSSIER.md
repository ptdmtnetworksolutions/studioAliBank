# BERKAS PENDAFTARAN RESMI KOIN ALIX (ALX)
## Official Token Registration & Verification Dossier — AliBank V3

Dokumen ini memuat seluruh data teknis, spesifikasi tokenomics, tautan aset legal, deskripsi resmi dwi-bahasa (ID/EN), serta panduan langkah demi langkah untuk pendaftaran resmi koin **Alix Coin (ALX)** ke **Polygonscan**, **CoinGecko**, **CoinMarketCap**, **DexScreener**, dan **Trust Wallet Asset Repository**.

---

### 1. Data Spesifikasi Teknis Token (Token Technical Specifications)

| Parameter | Nilai Resmi |
| :--- | :--- |
| **Token Name** | Alix Coin |
| **Token Symbol** | ALX |
| **Contract Address** | `0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd` |
| **Blockchain Network** | Polygon Mainnet (PoS) |
| **Chain ID** | `137` (Hex: `0x89`) |
| **Token Standard** | ERC-20 (EIP-20 with EIP-2612 Gasless Permit) |
| **Decimals** | `18` |
| **Max Total Supply** | `100,000,000 ALX` (100 Juta Koin) |
| **Contract Owner (Governance Multisig)** | `0x906AC647ABaa4F369CDbBbd38fdA7433dE32A042` (Safe Multisig 2-of-3 Dewan Direksi) |
| **Safe Multisig Dashboard** | [https://app.safe.global/home?safe=matic:0x906AC647ABaa4F369CDbBbd38fdA7433dE32A042](https://app.safe.global/home?safe=matic:0x906AC647ABaa4F369CDbBbd38fdA7433dE32A042) |
| **Contract Deployer / Operational Hot Wallet** | `0xc7D06CA4a4B00b19fFa1a4EFCB3cB3e12c24d777` |
| **Polygonscan Explorer** | [https://polygonscan.com/token/0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd](https://polygonscan.com/token/0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd) |
| **Official Liquidity Pool** | Uniswap V4 / V3 (Polygon Mainnet) |
| **Uniswap Trade Link** | [https://app.uniswap.org/explore/tokens/polygon/0x8bafca0a5a5f288dcc0af6da6951dd3d59e0d1dd](https://app.uniswap.org/explore/tokens/polygon/0x8bafca0a5a5f288dcc0af6da6951dd3d59e0d1dd) |

---

### 2. Informasi Entitas & Proyek (Project & Entity Profile)

* **Nama Perusahaan / Organisasi**: PT DMT Network Solutions (AliBank Financial Network)
* **Situs Web Resmi**: [https://alibank.tarroz.com](https://alibank.tarroz.com)
* **Halaman Spesifikasi Token**: [https://alibank.tarroz.com/alx](https://alibank.tarroz.com/alx)
* **Email Resmi Organisasi**: `support@alibank.tarroz.com` / `compliance@alibank.tarroz.com`
* **Dokumentasi & Audit**: [https://alibank.tarroz.com/about](https://alibank.tarroz.com/about)
* **URL Logo Resmi (512x512 PNG)**: `https://alibank.tarroz.com/alx-logo.png`
* **URL Logo Vektor (SVG)**: `https://alibank.tarroz.com/alx-logo.svg`

---

### 3. Deskripsi Resmi Dwi-Bahasa (Official Descriptions)

#### A. Versi Bahasa Inggris (Untuk Polygonscan, CoinGecko, CoinMarketCap)
> "Alix Coin (ALX) is the sovereign utility and settlement token powering the AliBank V3 hybrid neobank ecosystem. Deployed on Polygon Mainnet with high-throughput and low-latency finality, ALX facilitates instant peer-to-peer settlement, SoftPOS contactless merchant acquiring, zero-fee treasury clearing, and decentralized yield staking. The token features a hard-capped supply of 100,000,000 ALX, an automated deflationary buyback-and-burn engine financed by 20% of banking operational profits, institutional 2-of-3 Safe Multisig contract governance (0x906AC647ABaa4F369CDbBbd38fdA7433dE32A042), and 100% verified Proof-of-Reserves."

#### B. Versi Bahasa Indonesia
> "Alix Coin (ALX) adalah token utilitas dan penyelesaian kedaulatan resmi pada ekosistem perbankan hibrida AliBank V3. Berjalan di atas jaringan Polygon Mainnet, ALX berfungsi sebagai instrumen utama untuk kliring pembayaran merchant SoftPOS EDC, diskon biaya transaksi bursa, staking imbal hasil terdesentralisasi, dan transfer P2P instan bebas biaya. Dilengkapi batas pasokan absolut 100.000.000 ALX, tata kelola smart contract melalui brankas Safe Multisig 2-of-3 Dewan Direksi (0x906AC647ABaa4F369CDbBbd38fdA7433dE32A042), mekanisme buyback-and-burn berkelanjutan dari 20% pendapatan bursa, serta didukung 100% Bukti Cadangan Terbuka (Proof-of-Reserves)."

---

### 4. Panduan Pengajuan Resmi Langkah Demi Langkah

#### 📌 Panduan 1: Pengajuan Update Token di Polygonscan (Etherscan Group)
1. Buka [https://polygonscan.com/token/0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd](https://polygonscan.com/token/0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd).
2. Di pojok kanan atas informasi token, klik icon titik tiga `...` lalu pilih **"Update Token Info"** (atau buka [https://polygonscan.com/tokenupdate/0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd](https://polygonscan.com/tokenupdate/0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd)).
3. **Verifikasi Kepemilikan Kontrak (Proof of Ownership)**:
   * Polygonscan akan meminta Anda menandatangani pesan (*Sign Message*) menggunakan dompet pembuat kontrak awal (*Contract Creator*):
     `0xc7D06CA4a4B00b19fFa1a4EFCB3cB3e12c24d777`
   * Hubungkan MetaMask Anda yang berisi alamat tersebut dan klik **Sign**. *(Catatan: Kepemilikan aktif `owner()` on-chain sudah dialihkan secara transparan ke brankas Safe Multisig 2-of-3 Dewan Direksi `0x906AC647ABaa4F369CDbBbd38fdA7433dE32A042`).*
4. **Isi Formulir Informasi Token**:
   * Token Name: `Alix Coin`
   * Symbol: `ALX`
   * Official Website: `https://alibank.tarroz.com`
   * Official Email: `support@alibank.tarroz.com`
   * Whitepaper / Documentation: `https://alibank.tarroz.com/about`
   * Icon / Logo: Masukkan URL `https://alibank.tarroz.com/alx-logo.png` atau unggah berkas PNG 512x512.
   * Deskripsi: Salin deskripsi Bahasa Inggris dari bagian 3A di atas.
5. Klik **Submit**. Dalam 1–3 hari kerja tim Polygonscan akan memvalidasi profil dan logo koin ALX akan muncul permanen dengan centang reputasi.

---

#### 📌 Panduan 2: Update Header di DexScreener & GeckoTerminal
1. Buka [https://dexscreener.com](https://dexscreener.com) dan cari kontrak `0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd`.
2. Klik tombol **"Update Token Info"** pada pair ALX/POL.
3. Masukkan tautan website `https://alibank.tarroz.com` dan URL logo `https://alibank.tarroz.com/alx-logo.png`.

---

#### 📌 Panduan 3: Pendaftaran di Trust Wallet Core Assets (GitHub PR)
1. Buka repositori resmi [https://github.com/trustwallet/assets](https://github.com/trustwallet/assets).
2. Tambahkan folder:
   `blockchains/polygon/assets/0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd/`
3. Letakkan berkas logo resmi:
   `logo.png` (ukuran 256x256 atau 512x512 PNG transparan)
   `info.json`:
   ```json
   {
     "name": "Alix Coin",
     "website": "https://alibank.tarroz.com",
     "description": "Alix Coin (ALX) is the sovereign utility token of the AliBank V3 hybrid neobank ecosystem on Polygon.",
     "explorer": "https://polygonscan.com/token/0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd",
     "type": "POLYGON",
     "symbol": "ALX",
     "decimals": 18,
     "status": "active",
     "id": "0x8BAFCa0a5a5F288DCc0af6da6951dD3D59E0d1Dd"
   }
   ```
4. Buat Pull Request (PR). Setelah di-merge, logo dan harga koin ALX akan langsung otomatis muncul di dompet Trust Wallet mobile di seluruh dunia.

