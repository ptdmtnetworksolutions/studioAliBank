import { PublicComplianceShell } from "@/components/legal/PublicComplianceShell";

export const metadata = {
  title: "Kebijakan Privasi | AliBank — PT. DMT Network Solutions",
  description: "Kebijakan perlindungan data pribadi dan standar keamanan transaksi kartu PCI-DSS PT. DMT Network Solutions.",
};

export default function PrivacyPage() {
  return (
    <PublicComplianceShell
      title="Kebijakan Privasi (Privacy Policy)"
      subtitle="Komitmen PT. DMT Network Solutions dalam melindungi data pribadi pelanggan dan keamanan data transaksi sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP)."
      activePath="/privacy"
    >
      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">1. Data yang Kami Kumpulkan</h2>
        <p>
          Untuk memproses pemesanan layanan, penerbitan faktur, dan dukungan teknis, kami hanya mengumpulkan data yang relevan: nama lengkap/perusahaan, alamat email, nomor telepon/WhatsApp, detail pesanan, serta referensi status pembayaran (Order ID, waktu settlement, metode pembayaran, dan kode persetujuan).
        </p>
      </section>

      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">2. Standar Keamanan Data Kartu (PCI-DSS)</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong>Zero Raw PAN &amp; CVV Storage:</strong> Sistem kami tidak pernah menyimpan nomor lengkap kartu kredit/debit (raw PAN), kode keamanan (CVV/CVC), maupun PIN pelanggan pada database ataupun log server.</li>
          <li>Seluruh proses autentikasi kartu (3D-Secure / OTP) dan enkripsi transmisi dilakukan melalui kanal HTTPS/TLS 1.3 terenkripsi milik mitra Penyedia Jasa Pembayaran berizin Bank Indonesia.</li>
          <li>Data kartu yang dicatat untuk keperluan struk dan rekonsiliasi hanya berupa nomor tersamar (<em>masked PAN</em>, contoh: <code>4111 **** **** 1111</code>).</li>
        </ul>
      </section>

      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">3. Penggunaan &amp; Pembagian Data</h2>
        <p>
          Data pribadi tidak pernah dijual kepada pihak ketiga. Data hanya dibagikan secara terbatas kepada mitra pemrosesan pembayaran berizin untuk penyelesaian transaksi, verifikasi anti-fraud, atau apabila diwajibkan oleh peraturan perundang-undangan yang berlaku di Indonesia.
        </p>
      </section>

      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">4. Hak Subjek Data &amp; Kontak DPO</h2>
        <p>
          Anda berhak meminta akses, perbaikan, atau penghapusan data pribadi Anda sesuai ketentuan UU PDP dengan menghubungi tim kepatuhan kami melalui email <a href="mailto:info@dmtns.com" className="text-emerald-700 underline">info@dmtns.com</a> atau WhatsApp resmi +62 812-1628-5374.
        </p>
      </section>
    </PublicComplianceShell>
  );
}
