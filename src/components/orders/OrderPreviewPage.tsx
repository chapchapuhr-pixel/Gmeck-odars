import React, { useState } from 'react';
import {
  Send,
  Pencil,
  Trash2,
  Phone,
  MapPin,
  Store,
  Calendar,
  FileText,
  Check,
  X,
  Loader2,
} from 'lucide-react';
import { CustomerOrderItem } from '../../types';
import { formatCurrency, formatDateTime } from '../../utils/formatters';

interface OrderPreviewPageProps {
  businessName: string;
  shopName: string;
  currency: string;
  items: CustomerOrderItem[];
  customerName: string;
  customerPhone: string;
  customerLocation: string;
  orderNotes: string;
  sourceLabel: string;
  onUpdateCustomerDetails: (patch: {
    customerName?: string;
    customerPhone?: string;
    customerLocation?: string;
    orderNotes?: string;
  }) => void;
  onSendOrder: () => void;
  onEditOrder: () => void;
  onDeleteOrder: () => void;
  isSending?: boolean;
}

export const OrderPreviewPage: React.FC<OrderPreviewPageProps> = ({
  businessName,
  shopName,
  currency,
  items,
  customerName,
  customerPhone,
  customerLocation,
  orderNotes,
  sourceLabel,
  onUpdateCustomerDetails,
  onSendOrder,
  onEditOrder,
  onDeleteOrder,
  isSending = false,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isEditingCustomer, setIsEditingCustomer] = useState(
    !customerName.trim() || !customerPhone.trim()
  );
  const [errorMsg, setErrorMsg] = useState('');

  const totalUnits = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const totalAmount = items.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0);

  const handleSubmit = () => {
    setErrorMsg('');
    if (items.length === 0) {
      setErrorMsg('Ongeza angalau bidhaa moja kabla ya kutuma oda.');
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setIsEditingCustomer(true);
      setErrorMsg('Tafadhali jaza jina kamili na namba ya simu.');
      return;
    }
    onSendOrder();
  };

  return (
    <div
      id="order-full-page-preview"
      className="flex-1 flex flex-col bg-slate-950 text-slate-100 overflow-hidden"
    >
      {/* Top Action Bar */}
      <div className="shrink-0 bg-slate-900/95 border-b border-slate-800 px-4 sm:px-6 lg:px-8 py-3.5">
        <div className="max-w-4xl mx-auto flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-white">
              Tazama Oda
            </h1>
            <p className="text-xs text-slate-400 tabular-nums">
              {items.length} bidhaa · {totalUnits.toLocaleString()} unit
              {totalUnits === 1 ? '' : 's'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {confirmDelete ? (
              <div className="flex items-center gap-2 bg-rose-950/50 border border-rose-800/60 rounded-lg px-3 py-1.5">
                <span className="text-xs text-rose-200 whitespace-nowrap">Futa oda hii?</span>
                <button
                  type="button"
                  id="preview-confirm-delete-btn"
                  onClick={onDeleteOrder}
                  className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Ndiyo
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs cursor-pointer"
                >
                  Hapana
                </button>
              </div>
            ) : (
              <button
                type="button"
                id="preview-delete-order-btn"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-700/60 text-rose-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Futa Oda</span>
              </button>
            )}

            <button
              type="button"
              id="preview-edit-order-btn"
              onClick={onEditOrder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Oda</span>
            </button>

            <button
              type="button"
              id="preview-send-order-btn"
              disabled={isSending}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Inatuma...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Tuma Oda</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Full-Page Printable-Look Order Document */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="max-w-4xl mx-auto">
          {errorMsg && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <article className="bg-white text-slate-900 rounded-2xl shadow-2xl overflow-hidden border border-slate-200">
            {/* Document Top Header */}
            <div className="bg-slate-900 text-white px-6 sm:px-8 py-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                  {businessName || 'Duka'}
                </h2>
                <p className="text-sm text-slate-300 mt-1 flex items-center gap-1.5">
                  <Store className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{shopName || 'Duka'}</span>
                </p>
              </div>
              <div className="sm:text-right">
                <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
                  Hati ya Oda
                </p>
                <p className="text-xs text-slate-300 mt-1 flex sm:justify-end items-center gap-1.5 tabular-nums">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>{formatDateTime(new Date().toISOString())}</span>
                </p>
                <p className="text-xs text-slate-400 mt-1">{sourceLabel}</p>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              {/* Customer Details Section */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Taarifa za Mteja
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsEditingCustomer(prev => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    {isEditingCustomer ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Hifadhi</span>
                      </>
                    ) : (
                      <>
                        <Pencil className="w-3 h-3" />
                        <span>Badilisha</span>
                      </>
                    )}
                  </button>
                </div>

                {isEditingCustomer ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Jina Kamili *
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={e => onUpdateCustomerDetails({ customerName: e.target.value })}
                        placeholder="mf. Amina Hassan"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Simu *
                      </label>
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={e => onUpdateCustomerDetails({ customerPhone: e.target.value })}
                        placeholder="mf. 0712 345 678"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Mahali (hiari)
                      </label>
                      <input
                        type="text"
                        value={customerLocation}
                        onChange={e =>
                          onUpdateCustomerDetails({ customerLocation: e.target.value })
                        }
                        placeholder="mf. Kariakoo, Dar es Salaam"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Maelekezo (hiari)
                      </label>
                      <input
                        type="text"
                        value={orderNotes}
                        onChange={e => onUpdateCustomerDetails({ orderNotes: e.target.value })}
                        placeholder="Maelekezo ya ziada..."
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div className="space-y-1">
                      <p className="font-semibold text-slate-900">{customerName}</p>
                      <p className="text-slate-600 font-mono text-xs flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        <span>{customerPhone}</span>
                      </p>
                    </div>
                    <div className="space-y-1">
                      {customerLocation && (
                        <p className="text-slate-700 text-xs flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span>{customerLocation}</span>
                        </p>
                      )}
                      {orderNotes && (
                        <p className="text-slate-700 text-xs flex items-start gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span>{orderNotes}</span>
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Itemized Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white text-xs font-semibold">
                      <th className="py-3 px-4 w-10">#</th>
                      <th className="py-3 px-4">Bidhaa</th>
                      <th className="py-3 px-4 text-center whitespace-nowrap">Idadi</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Bei</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Jumla</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {items.map((item, idx) => (
                      <tr key={item.id} className="even:bg-slate-50/70">
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-900">
                            {item.productName}
                            {item.variation ? (
                              <span className="font-normal text-slate-500">
                                {' '}
                                ({item.variation})
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {item.shopName}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono text-xs font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                          {item.quantity} {item.unit || 'pcs'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                          {formatCurrency(item.sellingPrice, currency)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-sm font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                          {formatCurrency(item.lineTotal, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Total Box */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
                <div className="text-xs text-slate-500 space-y-0.5">
                  <p>
                    Jumla ya bidhaa: <strong className="text-slate-800">{items.length}</strong>
                  </p>
                  <p>
                    Jumla ya units:{' '}
                    <strong className="text-slate-800 font-mono tabular-nums">
                      {totalUnits.toLocaleString()} units
                    </strong>
                  </p>
                </div>

                <div className="bg-slate-900 text-white rounded-xl px-6 py-4 min-w-[260px] flex items-center justify-between gap-6">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Jumla
                  </span>
                  <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-400">
                    {formatCurrency(totalAmount, currency)}
                  </span>
                </div>
              </div>

              {/* Bottom Action Buttons (convenient on mobile after scrolling) */}
              <div className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
                {confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Ghairi</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Futa Oda</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onEditOrder}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Oda</span>
                </button>

                <button
                  type="button"
                  onClick={handleSubmit}
                  className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Tuma Oda</span>
                </button>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
};
