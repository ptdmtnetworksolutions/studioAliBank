import { PublicComplianceShell } from "@/components/legal/PublicComplianceShell";

export const metadata = {
  title: "Syarat & Ketentuan | AliBank — PT. DMT Network Solutions",
  description: "Syarat dan Ketentuan penggunaan layanan perangkat lunak POS, SoftPOS, dan terminal EDC PT. DMT Network Solutions.",
};

export default function TermsPage() {
  return (
    <PublicComplianceShell
      title="Syarat & Ketentuan (Terms & Conditions)"
      subtitle="Ketentuan hukum yang mengatur penggunaan platform perangkat lunak kasir, layanan merchant, dan pemesanan digital yang dioperasikan oleh PT. DMT Network Solutions."
      activePath="/terms"
    >
      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">1. Identitas Penyelenggara</h2>
        <p>
          Platform dan layanan teknologi pada situs ini diselenggarakan oleh <strong>PT. DMT Network Solutions</strong>, perseroan terbatas berbadan hukum Republik Indonesia (Akta Pendirian No. 08 tanggal 11 Desember 2026, SK Kemenkumham No. AHU-0099733.AH.01.01.TAHUN 2026, NIB 1412260089183) yang beralamat di Jalan Gudang Pesantren No. 1, Kel. Panglayungan, Kec. Cipedes, Kota Tasikmalaya, Jawa Barat 46134.
        </p>
      </section>

      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">2. Ruang Lingkup Layanan</h2>
        <p>
          PT. DMT Network Solutions menyediakan layanan perangkat lunak kasir (Point-of-Sale), aktivasi terminal Android EDC &amp; SoftPOS, lisensi perangkat lunak bisnis, jasa integrasi sistem pembayaran, serta konsultasi teknologi informasi sesuai klasifikasi KBLI perusahaan yang berlaku (58290, 62199, 62900, 46511, 46512).
        </p>
      </section>

      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">3. Harga, Pembayaran, &amp; Penagihan</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Seluruh harga produk dan layanan ditampilkan secara transparan dalam mata uang <strong>Rupiah (IDR)</strong> sebelum pelanggan menyelesaikan pembayaran.</li>
          <li>Pembayaran diproses secara aman melalui mitra Penyedia Jasa Pembayaran (PJP) berizin Bank Indonesia menggunakan QRIS, Virtual Account, E-Wallet, Gerai Retail, dan Kartu Kredit/Debit (3D-Secure 2.x).</li>
          <li>Bukti transaksi elektronik (struk/invoice) diterbitkan otomatis setelah pembayaran terkonfirmasi berhasil oleh host pembayaran.</li>
        </ul>
      </section>

      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">4. Penggunaan yang Dilarang &amp; Anti-Fraud</h2>
        <p>
          Pengguna dan merchant dilarang menggunakan platform untuk transaksi fiktif, pencucian uang, pendanaan terorisme, penipuan kartu pembayaran (*carding*), atau kegiatan melanggar hukum Republik Indonesia. Kami berhak menangguhkan akun atau membatalkan transaksi yang terindikasi anomali keamanan.
        </p>
      </section>

      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">5. Hukum yang Berlaku &amp; Penyelesaian Sengketa</h2>
        <p>
          Syarat dan Ketentuan ini tunduk pada hukum Negara Republik Indonesia. Setiap perselisihan akan diselesaikan secara musyawarah terlebih dahulu melalui layanan pengaduan resmi kami di <a href="mailto:info@dmtns.com" className="text-emerald-700 underline">info@dmtns.com</a> atau +62 812-1628-5374.
        </p>
      </section>
    </PublicComplianceShell>
  );
}
