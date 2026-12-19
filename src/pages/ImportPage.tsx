import React, { useState, useRef } from 'react';
import { useErp } from '../context/ErpContext';
import { batchSaveErpRecords } from '../firebase';
import { formatMoney, parseCsvString, previewSteadfastImport, readXlsxFile } from '../services/erpEngine';
import { OrderRecord } from '../types/erp';
import {
  Boxes,
  ShoppingBag,
  Sparkles,
  Trash2,
  RefreshCw,
  CheckCircle2,
  Upload,
  FileSpreadsheet,
  AlertTriangle,
  X,
} from 'lucide-react';

export const ImportPage: React.FC = () => {
  const {
    busy,
    setBusy,
    canWrite,
    erpState,
    setErpState,
    existingDocIds,
    showToast,
    setPage,
    handleLoadRealData,
    handleClearDemoData,
  } = useErp();

  const [importPreview, setImportPreview] = useState<ReturnType<typeof previewSteadfastImport> | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [commitError, setCommitError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (file: File) => {
    if (!file) return;
    setSelectedFileName(file.name);
    setCommitError('');
    setBusy(true);
    try {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
        throw new Error('শুধুমাত্র .csv অথবা .xlsx ফাইল আপলোড করুন।');
      }
      const rows = lower.endsWith('.xlsx')
        ? await readXlsxFile(file)
        : parseCsvString(await file.text());

      if (!rows.length) {
        throw new Error('ফাইলে কোনো অর্ডার ডেটা পাওয়া যায়নি।');
      }

      const preview = previewSteadfastImport(rows, erpState.Orders);
      setImportPreview(preview);
      showToast(
        `প্রিভিউ প্রস্তুত: ${preview.newCount}টি নতুন অর্ডার, ${preview.updatedCount}টি আপডেট, ${preview.unchangedCount}টি অপরিবর্তিত।`
      );
    } catch (err) {
      setImportPreview(null);
      const msg = err instanceof Error ? err.message : String(err);
      setCommitError(msg);
      showToast(msg);
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const applyOrdersToState = (ordersToMerge: OrderRecord[]) => {
    setErpState((prev) => {
      const map = new Map<string, OrderRecord>();
      for (const o of prev.Orders) {
        map.set(o.id, o);
      }
      for (const ord of ordersToMerge) {
        map.set(ord.id, ord);
      }
      return {
        ...prev,
        Orders: Array.from(map.values()),
      };
    });
  };

  const handleCommitImport = async (onlyNew = false) => {
    if (!importPreview) return;
    const targetOrders = onlyNew ? importPreview.newOrders : importPreview.mergedOrders;
    if (targetOrders.length === 0) return;

    setCommitError('');
    setImporting(true);
    setBusy(true);
    setProgress({ done: 0, total: targetOrders.length });

    try {
      applyOrdersToState(targetOrders);

      await batchSaveErpRecords('Orders', targetOrders, existingDocIds, (done, total) => {
        setProgress({ done, total });
      });

      // Re-apply after batches finish in case mid-batch onSnapshot overwrote optimistic state
      applyOrdersToState(targetOrders);

      showToast(
        onlyNew
          ? `✅ সফলভাবে ${targetOrders.length}টি নতুন অর্ডার যুক্ত হয়েছে!`
          : `✅ সফলভাবে ইমপোর্ট হয়েছে: ${importPreview.newCount}টি নতুন যোগ, ${importPreview.updatedCount}টি আপডেট!`
      );
      setImportPreview(null);
      setSelectedFileName('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setCommitError(msg);
      showToast('❌ ইমপোর্ট ব্যর্থ: ' + msg);
    } finally {
      setImporting(false);
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* PRIMARY CARD: Steadfast CSV / XLSX Upload */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-600 text-white shadow-sm">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold font-display text-slate-900 dark:text-white">
                Steadfast অর্ডার ইমপোর্ট / আপডেট (CSV অথবা XLSX)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Steadfast পোর্টাল থেকে ডাউনলোড করা <code className="font-mono font-semibold">.csv</code> বা{' '}
                <code className="font-mono font-semibold">.xlsx</code> ফাইল এখানে আপলোড করুন।
                নতুন অর্ডার যুক্ত হবে এবং পুরোনো অর্ডারের স্ট্যাটাস, ফোন ও চার্জ আপডেট হবে (আপনার ম্যানুয়াল প্রোডাক্ট/কম্বো এন্ট্রি ঠিক থাকবে)।
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPage('Orders')}
            className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
          >
            Orders পেজে ফিরে যান
          </button>
        </div>

        {/* Drag & Drop / File Picker Area */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleFile(file);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
            dragActive
              ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
              : 'border-slate-300 dark:border-slate-700 hover:border-emerald-400 hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx"
            onChange={(ev) => {
              const file = ev.target.files?.[0];
              if (file) handleFile(file);
            }}
            className="hidden"
          />
          <Upload className="w-8 h-8 mx-auto text-emerald-600 mb-2" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {selectedFileName
              ? `নির্বাচিত ফাইল: ${selectedFileName}`
              : 'Steadfast CSV / XLSX ফাইল এখানে ক্লিক করে বেছে নিন অথবা ড্র্যাগ করে ছাড়ুন'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            সাপোর্টেড: Steadfast Consignment Export (.csv, .xlsx) — কলাম: Consignment ID, Tracking Code, Recipient Name, Phone, Address, COD Amount, Delivery Status
          </div>
        </div>

        {importPreview && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                মোট {importPreview.count}টি সারি বিশ্লেষণ করা হয়েছে
                {importPreview.start && importPreview.end && (
                  <span className="ml-2 font-mono text-slate-500">
                    ({importPreview.start} থেকে {importPreview.end})
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setImportPreview(null);
                  setSelectedFileName('');
                }}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear Preview</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 p-3">
                <div className="text-xs text-slate-500">নতুন অর্ডার (New)</div>
                <div className="text-lg font-bold text-emerald-600">{importPreview.newCount}</div>
              </div>
              <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-3">
                <div className="text-xs text-slate-500">আপডেট হবে (Updated)</div>
                <div className="text-lg font-bold text-blue-600">{importPreview.updatedCount}</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-xs text-slate-500">অপরিবর্তিত (Unchanged)</div>
                <div className="text-lg font-bold">{importPreview.unchangedCount}</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-xs text-slate-500">সতর্কতা / স্কিপড</div>
                <div className="text-lg font-bold text-amber-600">
                  {importPreview.errors.length + importPreview.problems.length}
                </div>
              </div>
            </div>

            {(importPreview.errors.length > 0 || importPreview.problems.length > 0) && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-1.5 text-xs text-amber-800 dark:text-amber-300">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>কিছু সারিতে সমস্যা পাওয়া গেছে (এগুলো বাদ দিয়ে বাকি বৈধ অর্ডার সেভ হবে):</span>
                </div>
                <ul className="list-disc pl-5 max-h-28 overflow-y-auto space-y-0.5 font-mono text-[11px]">
                  {[...importPreview.errors, ...importPreview.problems].slice(0, 20).map((e, i) => (
                    <li key={i}>
                      Row {e.row}: {e.error}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {importPreview.mergedOrders.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 sticky top-0">
                    <tr>
                      <th className="p-2.5">Action</th>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">CID / Tracking</th>
                      <th className="p-2.5">Customer</th>
                      <th className="p-2.5">Phone</th>
                      <th className="p-2.5">COD</th>
                      <th className="p-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {importPreview.mergedOrders.slice(0, 30).map((o) => {
                      const isUpdate = !importPreview.newOrders.some((no) => no.id === o.id);
                      return (
                        <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="p-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                isUpdate
                                  ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              }`}
                            >
                              {isUpdate ? 'UPDATE' : 'NEW'}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono whitespace-nowrap">{o.date}</td>
                          <td className="p-2.5 font-mono">{o.cid || o.tracking || o.id}</td>
                          <td className="p-2.5 font-medium">{o.name}</td>
                          <td className="p-2.5 font-mono">{o.phone || '—'}</td>
                          <td className="p-2.5 font-mono">{formatMoney(o.cod ?? o.total)}</td>
                          <td className="p-2.5">{o.status}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {importPreview.mergedOrders.length > 30 && (
                  <div className="p-2 text-center text-[11px] text-slate-500 bg-slate-50 dark:bg-slate-800/40">
                    ...এবং আরও {importPreview.mergedOrders.length - 30}টি অর্ডার
                  </div>
                )}
              </div>
            )}

            {commitError && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{commitError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={importing || busy || !canWrite || importPreview.mergedOrders.length === 0}
                onClick={() => handleCommitImport(false)}
                className="min-h-[44px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer flex items-center gap-2 shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {importing
                    ? `ইমপোর্ট হচ্ছে... (${progress ? `${progress.done}/${progress.total}` : 'প্রস্তুত হচ্ছে'})`
                    : `Confirm & Save ${importPreview.mergedOrders.length} Orders (ইআরপিতে সেভ করুন)`}
                </span>
              </button>

              {importPreview.newCount > 0 && importPreview.updatedCount > 0 && (
                <button
                  type="button"
                  disabled={importing || busy || !canWrite}
                  onClick={() => handleCommitImport(true)}
                  className="min-h-[44px] px-5 rounded-xl border border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  শুধু নতুন {importPreview.newCount}টি অর্ডার সেভ করুন
                </button>
              )}

              {importPreview.mergedOrders.length === 0 && (
                <span className="text-xs text-slate-500">
                  সব অর্ডার আগে থেকেই আপডেট করা আছে (কোনো নতুন পরিবর্তন নেই)।
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* SECONDARY CARD: Real Business Data Loader Banner */}
      <div className="rounded-2xl border border-emerald-300/60 dark:border-emerald-800/60 bg-gradient-to-r from-emerald-50/70 via-teal-50/60 to-emerald-50/70 dark:from-emerald-950/30 dark:via-teal-950/20 dark:to-emerald-950/30 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-600 text-white">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold font-display text-slate-900 dark:text-white">
                  শৌখিন হোম ডেকোর রিয়েল ডেটাবেজ (Base Seed Data)
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white uppercase tracking-wider">
                  Verified Sheet Export
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                মোট ১১১টি প্রোডাক্ট ও বর্তমান {erpState.Orders.length}টি অর্ডার সিঙ্ক ও ম্যানেজমেন্ট।
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !canWrite}
              onClick={handleLoadRealData}
              className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Sync Base Products & Orders</span>
            </button>

            <button
              type="button"
              disabled={busy || !canWrite}
              onClick={handleClearDemoData}
              className="min-h-[38px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-500" />
              <span>Reset Local View</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-3">
            <Boxes className="w-5 h-5 text-emerald-600" />
            <div>
              <div className="text-[11px] text-slate-500">Real Products</div>
              <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">{erpState.Products.length || 111} Items</div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-3">
            <ShoppingBag className="w-5 h-5 text-blue-600" />
            <div>
              <div className="text-[11px] text-slate-500">Total Orders</div>
              <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">{erpState.Orders.length} Orders</div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-amber-600" />
            <div>
              <div className="text-[11px] text-slate-500">Pricing Data</div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">Cost & Sales Set</div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-3">
            <Sparkles className="w-5 h-5 text-purple-600" />
            <div>
              <div className="text-[11px] text-slate-500">Stock & Combos</div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">Active & Linked</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
