import { PublicComplianceShell } from "@/components/legal/PublicComplianceShell";

export const metadata = {
  title: "Kebijakan Refund & Pembatalan | AliBank — PT. DMT Network Solutions",
  description: "Kebijakan pembatalan, pengembalian dana (SLA 7–14 hari kerja), dan prosedur penyelesaian sengketa PT. DMT Network Solutions.",
};

export default function RefundPage() {
  return (
    <PublicComplianceShell
      title="Kebijakan Refund & Pembatalan (Refund & Cancellation Policy)"
      subtitle="Ketentuan transparan mengenai pembatalan pesanan, SLA pengembalian dana 7–14 hari kerja, serta prosedur penanganan sengketa transaksi (chargeback) pada layanan PT. DMT Network Solutions."
      activePath="/refund"
    >
      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">1. Pembatalan Pesanan &amp; Void Hari yang Sama</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong>Pembatalan sebelum aktivasi:</strong> Pesanan lisensi perangkat lunak atau jasa aktivasi dapat dibatalkan penuh sebelum layanan diaktifkan atau perangkat dikirimkan.</li>
          <li><strong>Void transaksi terminal EDC:</strong> Kesalahan nominal atau transaksi ganda pada hari yang sama sebelum <em>batch settlement</em> (sebelum pukul 22.00 WIB) dapat dibatalkan langsung melalui fitur Void terminal.</li>
        </ul>
      </section>

      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">2. Kriteria Pengembalian Dana (Refund)</h2>
        <p>Pengajuan refund disetujui apabila memenuhi salah satu kondisi berikut:</p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Terjadi pendebetan ganda (<em>double debit</em>) atas nomor order yang sama.</li>
          <li>Layanan digital/lisensi gagal diaktifkan akibat kendala teknis dari sistem kami lebih dari 3x24 jam kerja.</li>
          <li>Pembatalan pesanan yang diajukan maksimal <strong>3 (tiga) hari kalender</strong> sejak tanggal pembayaran selama layanan/lisensi belum digunakan secara komersial.</li>
        </ul>
      </section>

      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 space-y-3 text-sm text-[#222222] leading-relaxed">
        <h2 className="text-base font-bold text-emerald-700">3. SLA Pengembalian Dana (7–14 Hari Kerja)</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong>Verifikasi Pengajuan:</strong> Tim kami memverifikasi bukti pembayaran dan status order dalam <strong>1–3 hari kerja</strong> sejak laporan diterima.</li>
          <li><strong>Pembayaran QRIS, Virtual Account, &amp; E-Wallet:</strong> Dana dikembalikan ke rekening asal/sumber dana dalam <strong>7 hari kerja</strong> setelah disetujui.</li>
          <li><strong>Pembayaran Kartu Kredit / Debit (Visa, Mastercard, JCB):</strong> Refund diproses melalui bank acquirer/penerbit dan tampil pada lembar tagihan kartu dalam <strong>7–14 hari kerja</strong> (mengikuti siklus kliring bank penerbit).</li>
        </ul>
      </section>

      <section className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3 text-sm text-[#444444] leading-relaxed">
        <h2 className="text-base font-bold text-[#111111]">4. Prosedur Pengajuan Refund &amp; Sengketa (Chargeback)</h2>
        <ol className="list-decimal pl-5 space-y-1.5">
          <li>Kirim pengajuan ke email resmi <a href="mailto:info@dmtns.com" className="text-emerald-700 underline">info@dmtns.com</a> atau WhatsApp <strong>+62 812-1628-5374</strong> dengan subjek <code>REFUND - [Nomor Order]</code>.</li>
          <li>Lampirkan Nomor Order/Invoice, tanggal &amp; nominal transaksi (IDR), bukti pembayaran/struk, serta alasan pengajuan.</li>
          <li>Untuk sengketa transaksi kartu (<em>dispute/chargeback</em>), kami bekerja sama penuh dengan pemegang kartu dan bank penerbit menyediakan bukti layanan, log otorisasi 3D-Secure, dan tanda terima sesuai ketentuan prinsipal kartu.</li>
        </ol>
      </section>
    </PublicComplianceShell>
  );
}
