import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, Printer, Loader2, AlertCircle } from "lucide-react";
import Layout from "../components/Layout";
import AppointmentInvoiceSheet from "../components/AppointmentInvoiceSheet";
import { useAuth } from "../context/AuthContext";
import {
  getAppointmentInvoice,
  downloadAppointmentInvoicePdf,
  type AppointmentInvoiceData,
} from "../lib/api";

export default function AppointmentInvoicePage() {
  const { appointmentId } = useParams<{ appointmentId: string }>();
  const { user, isLoading: authLoading } = useAuth();
  const numericId = Number(appointmentId);

  const [invoice, setInvoice] = useState<AppointmentInvoiceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user) return;
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setError("Invalid appointment ID");
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    getAppointmentInvoice(numericId)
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
  }, [authLoading, user, numericId]);

  if (!authLoading && !user) {
    return <Navigate to="/login" replace />;
  }

  const handleDownloadPdf = async () => {
    if (!Number.isInteger(numericId) || numericId <= 0) return;
    setDownloading(true);
    try {
      await downloadAppointmentInvoicePdf(numericId, invoice?.invoiceNumber);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to download invoice PDF",
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 print:py-0 print:px-0">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6 print:hidden">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F766E] hover:text-[#0A3F3B] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to My Appointments
          </Link>

          {invoice && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-gray-300 text-gray-700 hover:bg-gray-50 text-sm font-semibold transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D635C] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer shadow-sm"
              >
                {downloading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                Download PDF
              </button>
            </div>
          )}
        </div>

        {authLoading || loading ? (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <Loader2 className="w-8 h-8 text-[#0F766E] animate-spin" />
            <p className="text-sm text-gray-500">Loading tax invoice...</p>
          </div>
        ) : error ? (
          <div className="p-6 rounded-2xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to display invoice</p>
              <p className="text-sm mt-1">{error}</p>
            </div>
          </div>
        ) : invoice ? (
          <AppointmentInvoiceSheet invoice={invoice} />
        ) : null}
      </div>
    </Layout>
  );
}
