import { MapPin, Mail, Phone, Building2, Clock, ShieldCheck } from "lucide-react";
import { PublicComplianceShell } from "@/components/legal/PublicComplianceShell";

export const metadata = {
  title: "Kontak Resmi Perusahaan | AliBank — PT. DMT Network Solutions",
  description: "Alamat kantor fisik, email domain resmi, telepon/WhatsApp layanan pelanggan, dan legalitas PT. DMT Network Solutions.",
};

export default function ContactPage() {
  return (
    <PublicComplianceShell
      title="Kontak Resmi Perusahaan"
      subtitle="Saluran komunikasi resmi layanan pelanggan, aktivasi merchant EDC, kepatuhan pembayaran, dan pengajuan refund PT. DMT Network Solutions."
      activePath="/contact"
    >
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
            <MapPin className="h-4 w-4" />
            Alamat Kantor Pusat
          </div>
          <p className="text-sm text-[#222222] leading-relaxed">
            <strong>PT. DMT NETWORK SOLUTIONS</strong>
            <br />
            Jalan Gudang Pesantren No. 1, Kelurahan Panglayungan,
            <br />
            Kecamatan Cipedes, Kota Tasikmalaya,
            <br />
            Jawa Barat 46134, Indonesia
          </p>
        </div>

        <div className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
            <Phone className="h-4 w-4" />
            Layanan Pelanggan &amp; WhatsApp Resmi
          </div>
          <div className="space-y-2 text-sm text-[#222222]">
            <p>
              Telepon / WhatsApp:{" "}
              <a href="https://wa.me/6281216285374" target="_blank" rel="noreferrer" className="text-emerald-700 font-semibold hover:underline">
                +62 812-1628-5374 (0812-1628-5374)
              </a>
            </p>
            <p className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#666666]" />
              <a href="mailto:info@dmtns.com" className="text-emerald-700 hover:underline">info@dmtns.com</a>
              <span className="text-[#777777]">•</span>
              <a href="mailto:pt@dmtns.com" className="text-emerald-700 hover:underline">pt@dmtns.com</a>
            </p>
            <p className="flex items-center gap-2 text-xs text-[#666666]">
              <Clock className="h-3.5 w-3.5" />
              Jam Operasional: Senin – Sabtu, 08.00 – 17.00 WIB
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#DFDAD0] bg-white p-6 space-y-3">
        <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
          <Building2 className="h-4 w-4" />
          Identitas Legalitas Badan Usaha
        </div>
        <div className="grid sm:grid-cols-2 gap-3 text-xs text-[#444444]">
          <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3">
            <div className="text-[#777777]">Nama Badan Hukum</div>
            <div className="font-semibold text-[#111111] mt-0.5">PT. DMT NETWORK SOLUTIONS (PMDN)</div>
          </div>
          <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3">
            <div className="text-[#777777]">Nomor Induk Berusaha (NIB)</div>
            <div className="font-mono font-semibold text-[#111111] mt-0.5">1412260089183</div>
          </div>
          <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3">
            <div className="text-[#777777]">SK Pengesahan Kemenkumham</div>
            <div className="font-mono font-semibold text-[#111111] mt-0.5">AHU-0099733.AH.01.01.TAHUN 2026</div>
          </div>
          <div className="rounded-xl bg-[#FAF9F6] border border-[#DFDAD0] p-3">
            <div className="text-[#777777]">Portal Korporat Resmi</div>
            <div className="font-semibold text-emerald-700 mt-0.5">dmtns.com • tarroz.com • alibank.tarroz.com</div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#666666] pt-1">
          <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>Seluruh transaksi komersial dilindungi enkripsi TLS 1.3 dan kebijakan refund 7–14 hari kerja.</span>
        </div>
      </div>
    </PublicComplianceShell>
  );
}
