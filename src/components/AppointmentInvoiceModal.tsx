import { useEffect, useState } from "react";
import { X, Download, Printer, Loader2, AlertCircle, FileText } from "lucide-react";
import {
  getAppointmentInvoice,
  downloadAppointmentInvoicePdf,
  type AppointmentInvoiceData,
} from "../lib/api";
import AppointmentInvoiceSheet from "./AppointmentInvoiceSheet";

type AppointmentInvoiceModalProps = {
  isOpen: boolean;
  appointmentId: number | null;
  onClose: () => void;
};

export default function AppointmentInvoiceModal({
  isOpen,
  appointmentId,
  onClose,
}: AppointmentInvoiceModalProps) {
  const [invoice, setInvoice] = useState<AppointmentInvoiceData | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !appointmentId) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setInvoice(null);

    getAppointmentInvoice(appointmentId)
      .then((data) => {
        if (!cancelled) setInvoice(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load invoice",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, appointmentId]);

  if (!isOpen || !appointmentId) return null;

  const handleDownloadPdf = async () => {
    if (!appointmentId) return;
    setDownloading(true);
    try {
      await downloadAppointmentInvoicePdf(
        appointmentId,
        invoice?.invoiceNumber,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to download PDF invoice",
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-6 print:static print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl max-h-[92vh] bg-[#F8FAF9] rounded-2xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden print:max-h-none print:shadow-none print:border-0 print:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Bar (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-white border-b border-gray-200 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E0ECEE] text-[#0F766E] flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#0A3F3B]">
                {invoice?.summary.totalPaid === 0 ? "Session Invoice" : "Tax Invoice"}
              </h3>
              <p className="text-xs text-gray-500">
                {invoice
                  ? `${invoice.invoiceNumber} • ${invoice.summary.totalPaid === 0 ? "Complimentary" : "GST Inclusive"}`
                  : `Appointment #${appointmentId}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {invoice && (
              <>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 text-gray-700 hover:bg-gray-50 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Print
                </button>
                <button
                  type="button"
                  disabled={downloading}
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D635C] text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer shadow-sm"
                >
                  {downloading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  Download PDF
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 print:overflow-visible print:p-0">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="w-8 h-8 text-[#0F766E] animate-spin" />
              <p className="text-sm text-gray-500">Loading tax invoice...</p>
            </div>
          ) : error ? (
            <div className="max-w-md mx-auto my-12 p-5 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-sm">Could not load invoice</p>
                <p className="text-xs mt-1">{error}</p>
              </div>
            </div>
          ) : invoice ? (
            <AppointmentInvoiceSheet invoice={invoice} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
