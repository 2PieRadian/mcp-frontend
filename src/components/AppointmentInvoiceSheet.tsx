import type { AppointmentInvoiceData } from "../lib/api";

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function CornerTrianglesTopRight() {
  return (
    <svg
      viewBox="0 0 150 60"
      className="pointer-events-none absolute top-0 right-0 w-36 h-14 print:block"
      aria-hidden
    >
      <polygon points="15,0 58,0 36,24" fill="#E0ECEE" />
      <polygon points="58,0 100,0 79,24" fill="#62AF9B" />
      <polygon points="100,0 150,0 125,28" fill="#0F766E" />
      <polygon points="58,0 36,24 79,24" fill="#A7DDD0" />
      <polygon points="100,0 79,24 125,28" fill="#149373" />
      <polygon points="150,0 150,42 125,28" fill="#0A3F3B" />
      <polygon points="79,24 102,46 125,28" fill="#62AF9B" />
      <polygon points="125,28 102,46 150,42" fill="#E0ECEE" />
    </svg>
  );
}

function CornerTrianglesBottomLeft() {
  return (
    <svg
      viewBox="0 0 150 60"
      className="pointer-events-none absolute bottom-0 left-0 w-36 h-14 print:block"
      aria-hidden
    >
      <polygon points="0,60 48,60 24,34" fill="#0F766E" />
      <polygon points="48,60 94,60 71,36" fill="#62AF9B" />
      <polygon points="94,60 138,60 116,40" fill="#E0ECEE" />
      <polygon points="0,60 0,18 24,34" fill="#0A3F3B" />
      <polygon points="48,60 24,34 71,36" fill="#149373" />
      <polygon points="94,60 71,36 116,40" fill="#A7DDD0" />
      <polygon points="24,34 46,14 71,36" fill="#E0ECEE" />
    </svg>
  );
}

export default function AppointmentInvoiceSheet({
  invoice,
}: {
  invoice: AppointmentInvoiceData;
}) {
  return (
    <div className="relative bg-white text-[#0F172A] px-5 py-9 sm:px-9 sm:py-11 shadow-sm border border-gray-200 overflow-hidden print:shadow-none print:border-0 print:p-6">
      <CornerTrianglesTopRight />
      <CornerTrianglesBottomLeft />

      {/* Outer framed invoice container matching reference layout */}
      <div className="relative z-10 border border-[#1E293B] bg-white">
        {/* Section 1: Company Header & TAX INVOICE Title */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 px-5 py-5 border-b border-[#1E293B]">
          <div>
            <div className="flex items-center gap-2.5">
              <img
                src="/images/navbar/logo.png"
                alt="MindCurePath"
                draggable={false}
                className="h-8 w-auto object-contain shrink-0"
              />
              <h2 className="text-base sm:text-lg font-bold text-[#0A3F3B] tracking-tight">
                {invoice.company.legalName}
              </h2>
            </div>
            <div className="mt-1.5 text-xs text-[#52606D] space-y-0.5 leading-relaxed">
              <p>{invoice.company.addressLine1}</p>
              <p>{invoice.company.addressLine2}</p>
              <p>
                <span className="font-medium text-[#304048]">CIN:</span>{" "}
                {invoice.company.cin}
              </p>
              <p>
                <span className="font-medium text-[#304048]">GSTIN:</span>{" "}
                {invoice.company.gstin}
              </p>
              <p>{invoice.company.email}</p>
            </div>
          </div>

          <div className="sm:text-right">
            <p className="text-2xl sm:text-3xl font-normal tracking-wide text-[#0F766E]">
              TAX INVOICE
            </p>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#52606D] mt-1">
              {invoice.summary.totalPaid === 0 ? "Complimentary" : "GST Inclusive"}
            </p>
          </div>
        </div>

        {/* Section 2: Metadata Split Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-[#1E293B] text-xs">
          <div className="px-5 py-4 space-y-1.5 sm:border-r border-b sm:border-b-0 border-[#1E293B]">
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <span className="text-[#52606D]">Invoice#</span>
              <span className="font-semibold text-[#0F172A] break-all">
                {invoice.invoiceNumber}
              </span>
            </div>
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <span className="text-[#52606D]">Invoice Date</span>
              <span className="font-semibold text-[#0F172A]">
                {invoice.invoiceDateDisplay}
              </span>
            </div>
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <span className="text-[#52606D]">Payment Status</span>
              <span className="font-semibold text-[#0F766E]">
                {invoice.paymentStatus}
              </span>
            </div>
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <span className="text-[#52606D]">Payment Mode</span>
              <span className="font-semibold text-[#0F172A]">
                {invoice.paymentMethod}
              </span>
            </div>
          </div>

          <div className="px-5 py-4 space-y-1.5">
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <span className="text-[#52606D]">Appointment#</span>
              <span className="font-semibold text-[#0F172A]">
                #{invoice.appointmentId}
              </span>
            </div>
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <span className="text-[#52606D]">Order ID</span>
              <span className="font-semibold text-[#0F172A] break-all">
                {invoice.orderId}
              </span>
            </div>
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <span className="text-[#52606D]">Payment ID</span>
              <span className="font-semibold text-[#0F172A] break-all">
                {invoice.paymentId}
              </span>
            </div>
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <span className="text-[#52606D]">Tax Basis</span>
              <span className="font-semibold text-[#0F172A]">
                GST Inclusive ({invoice.currency})
              </span>
            </div>
          </div>
        </div>

        {/* Section 3 & 4: Bill To | Consultation Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-[#1E293B]">
          <div className="sm:border-r border-b sm:border-b-0 border-[#1E293B]">
            <div className="bg-[#E0ECEE] px-5 py-2 border-b border-[#1E293B] text-xs font-semibold text-[#0A3F3B]">
              Bill To
            </div>
            <div className="px-5 py-3.5 text-xs space-y-1">
              <p className="text-sm font-bold text-[#0F172A]">
                {invoice.billTo.name}
              </p>
              <p className="text-[#52606D] break-all">{invoice.billTo.email}</p>
              {invoice.billTo.phoneNumber && (
                <p className="text-[#52606D]">
                  Phone: {invoice.billTo.phoneNumber}
                </p>
              )}
            </div>
          </div>

          <div>
            <div className="bg-[#E0ECEE] px-5 py-2 border-b border-[#1E293B] text-xs font-semibold text-[#0A3F3B]">
              Consultation Details
            </div>
            <div className="px-5 py-3.5 text-xs space-y-1">
              <p className="text-sm font-bold text-[#0F172A]">
                {invoice.consultation.expertName}
                {invoice.consultation.expertTitle
                  ? ` (${invoice.consultation.expertTitle})`
                  : ""}
              </p>
              {invoice.consultation.specializationName && (
                <p className="text-[#52606D]">
                  Focus: {invoice.consultation.specializationName}
                </p>
              )}
              <p className="text-[#52606D]">
                Session: {invoice.consultation.sessionDate},{" "}
                {invoice.consultation.sessionTime}
              </p>
              <p className="text-[#52606D]">
                Mode: {invoice.consultation.communicationLabel}
              </p>
            </div>
          </div>
        </div>

        {/* Section 5: Line Items Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#0F766E] text-white">
                <th className="py-2.5 px-3 text-left font-semibold border-r border-[#0A3F3B] w-10">
                  #
                </th>
                <th className="py-2.5 px-4 text-left font-semibold border-r border-[#0A3F3B]">
                  Service &amp; Description
                </th>
                <th className="py-2.5 px-3 text-right font-semibold border-r border-[#0A3F3B] w-16">
                  Qty
                </th>
                <th className="py-2.5 px-3 text-right font-semibold border-r border-[#0A3F3B] w-28">
                  Rate (Excl. GST)
                </th>
                <th className="py-2.5 px-4 text-right font-semibold w-28">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {invoice.lineItems.map((item) => (
                <tr key={item.index} className="border-b border-[#1E293B]">
                  <td className="py-4 px-3 align-top border-r border-[#1E293B] text-[#0F172A]">
                    {item.index}
                  </td>
                  <td className="py-4 px-4 align-top border-r border-[#1E293B]">
                    <p className="font-semibold text-[#0F172A] text-sm">
                      {item.title}
                    </p>
                    <p className="text-[#52606D] mt-1 leading-relaxed">
                      {item.description}
                    </p>
                  </td>
                  <td className="py-4 px-3 align-top text-right border-r border-[#1E293B] tabular-nums">
                    {item.qty}
                  </td>
                  <td className="py-4 px-3 align-top text-right border-r border-[#1E293B] tabular-nums">
                    {formatInr(item.taxableRate)}
                  </td>
                  <td className="py-4 px-4 align-top text-right font-medium tabular-nums">
                    {formatInr(item.taxableAmount)}
                  </td>
                </tr>
              ))}
              <tr className="border-b border-[#1E293B]">
                <td colSpan={4} className="py-2.5 px-4 text-right font-bold text-[#0F172A] border-r border-[#1E293B]">
                  Sub Total (Taxable)
                </td>
                <td className="py-2.5 px-4 text-right font-bold text-[#0F172A] tabular-nums">
                  {formatInr(invoice.summary.subTotalTaxable)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Section 6: Bottom Notes + Shaded GST & Total Box */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_290px]">
          <div className="px-5 py-5 text-xs space-y-4 order-2 sm:order-1">
            <p className="text-[#52606D]">
              Thank you for choosing MindCurePath.
            </p>
            <div>
              <p className="text-sm font-semibold text-[#0A3F3B] mb-1.5">
                Terms &amp; Conditions
              </p>
              <ul className="space-y-1 text-[#52606D] list-disc pl-4 leading-relaxed">
                {invoice.terms.map((term, i) => (
                  <li key={i}>{term}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="bg-[#E0ECEE] sm:border-l border-b sm:border-b-0 border-[#1E293B] px-5 py-4 text-xs space-y-2 order-1 sm:order-2 self-start w-full">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-[#0F172A]">
                GST ({invoice.summary.gstRatePercent}% Included)
              </span>
              <span className="font-semibold text-[#0F172A] tabular-nums">
                {formatInr(invoice.summary.gstAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[11px] text-[#52606D]">
              <span>
                CGST ({invoice.summary.cgstRatePercent}%) + SGST (
                {invoice.summary.sgstRatePercent}%)
              </span>
              <span className="tabular-nums">
                {formatInr(invoice.summary.cgstAmount)} +{" "}
                {formatInr(invoice.summary.sgstAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-[#0F766E]/25">
              <span className="font-bold text-[#0F172A] text-sm">
                Total (Incl. GST)
              </span>
              <span className="font-bold text-[#0F172A] text-sm tabular-nums">
                {formatInr(invoice.summary.totalPaid)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="font-bold text-[#0A3F3B]">Amount Paid</span>
              <span className="font-bold text-[#0F766E] tabular-nums">
                {formatInr(invoice.summary.totalPaid)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#0F766E]/20">
              <span className="font-bold text-[#0F172A]">Balance Due</span>
              <span className="font-bold text-[#0F172A] tabular-nums">
                {formatInr(invoice.summary.balanceDue)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
