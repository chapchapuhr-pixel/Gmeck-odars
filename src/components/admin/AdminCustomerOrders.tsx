import React, { useMemo, useState } from 'react';
import {
  Search,
  ChevronDown,
  ClipboardList,
  CheckCircle2,
  Printer,
  Download,
  Eye,
  Trash2,
  Phone,
  MapPin,
  ExternalLink,
  X,
  FileText,
  Plus,
  Minus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CustomerOrder, CustomerOrderItem, CustomerOrderStatus } from '../../types';
import {
  CustomerOrderService,
  buildOrderWhatsAppMessage,
  buildWhatsAppUrl,
  getCustomerOrderStatusLabel,
} from '../../services/customerOrderService';
import {
  downloadCustomerOrderPdf,
  printCustomerOrderDocument,
} from '../../utils/customerOrderDocument';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { getAdminManagedShops, isPlatformAdmin } from '../../utils/permissions';

const STATUS_OPTIONS: Array<{
  value: CustomerOrderStatus;
  label: string;
  textClass: string;
}> = [
  { value: 'PENDING', label: 'Inasubiri', textClass: 'text-amber-300' },
  { value: 'CONFIRMED', label: 'Oda Imeandaliwa', textClass: 'text-emerald-300' },
  { value: 'READY', label: 'Tayari', textClass: 'text-sky-300' },
  { value: 'COMPLETED', label: 'Imekamilika', textClass: 'text-emerald-400' },
  { value: 'CANCELLED', label: 'Imefutwa', textClass: 'text-rose-300' },
];

export const AdminCustomerOrders: React.FC = () => {
  const { currentUser, dbState, addToast } = useApp();
  const settings = dbState.settings;
  const currency = settings.currencySymbol || 'TSh';
  const isAdmin = isPlatformAdmin(currentUser);

  const allShops = dbState.shops || [];
  const managedShops = useMemo(
    () => (isAdmin ? allShops : getAdminManagedShops(currentUser, allShops)),
    [isAdmin, allShops, currentUser]
  );
  const managedShopIds = useMemo(
    () => new Set(managedShops.map(s => s.id)),
    [managedShops]
  );
  const shopMap = useMemo(() => new Map(allShops.map(s => [s.id, s])), [allShops]);

  const [searchQuery, setSearchQuery] = useState('');
  const [shopFilter, setShopFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [viewingOrder, setViewingOrder] = useState<CustomerOrder | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const scopedOrders = useMemo(() => {
    const sorted = [...(dbState.customerOrders || [])].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    if (isAdmin) return sorted;
    return sorted.filter(o => {
      if (managedShopIds.has(o.shopId)) return true;
      return o.items.some(it => managedShopIds.has(it.shopId));
    });
  }, [dbState.customerOrders, isAdmin, managedShopIds]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedOrders.filter(o => {
      if (shopFilter !== 'ALL' && o.shopId !== shopFilter) return false;
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (sourceFilter !== 'ALL' && o.source !== sourceFilter) return false;
      if (!q) return true;
      const itemNames = o.items.map(i => i.productName).join(' ').toLowerCase();
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.shopName.toLowerCase().includes(q) ||
        itemNames.includes(q)
      );
    });
  }, [scopedOrders, searchQuery, shopFilter, statusFilter, sourceFilter]);

  const stats = useMemo(() => {
    const total = scopedOrders.length;
    const pending = scopedOrders.filter(o => o.status === 'PENDING').length;
    const confirmed = scopedOrders.filter(o => o.status === 'CONFIRMED').length;
    const completed = scopedOrders.filter(o => o.status === 'COMPLETED').length;
    const totalValue = scopedOrders
      .filter(o => o.status !== 'CANCELLED')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    return { total, pending, confirmed, completed, totalValue };
  }, [scopedOrders]);

  const handleConfirmOrder = (order: CustomerOrder) => {
    CustomerOrderService.updateStatus(order.id, 'CONFIRMED', currentUser);
    const updated: CustomerOrder = {
      ...order,
      status: 'CONFIRMED',
      confirmedAt: new Date().toISOString(),
      confirmedByName: currentUser?.name,
    };
    if (viewingOrder?.id === order.id) {
      setViewingOrder(updated);
    }
    addToast({
      type: 'success',
      title: 'Oda Imeandaliwa',
      description: `Oda ${order.orderNumber} imethibitishwa na sasa inaonekana Oda Imeandaliwa kwa mteja.`,
    });
  };

  const handleStatusChange = (order: CustomerOrder, status: CustomerOrderStatus) => {
    CustomerOrderService.updateStatus(order.id, status, currentUser);
    if (viewingOrder?.id === order.id) {
      setViewingOrder({
        ...viewingOrder,
        status,
        confirmedAt:
          status === 'CONFIRMED' ? new Date().toISOString() : viewingOrder.confirmedAt,
        confirmedByName:
          status === 'CONFIRMED' ? currentUser?.name : viewingOrder.confirmedByName,
      });
    }
    addToast({
      type: 'success',
      title: 'Hali Imebadilishwa',
      description: `Oda ${order.orderNumber}: ${getCustomerOrderStatusLabel(status)}`,
    });
  };

  const handlePrint = (order: CustomerOrder) => {
    const ok = printCustomerOrderDocument(order, settings, shopMap.get(order.shopId));
    if (!ok) {
      addToast({
        type: 'error',
        title: 'Hitilafu ya Kuchapisha',
        description: 'Imeshindwa kufungua ukurasa wa kuchapisha.',
      });
    }
  };

  const handleDownloadPdf = async (order: CustomerOrder) => {
    setDownloadingId(order.id);
    try {
      const res = await downloadCustomerOrderPdf(order, settings, shopMap.get(order.shopId));
      if (res.ok) {
        addToast({
          type: 'success',
          title: 'PDF Imepakuliwa',
          description: res.fileName,
        });
      } else {
        addToast({
          type: 'error',
          title: 'Imeshindwa Kupakua',
          description: res.error || 'Jaribu tena.',
        });
      }
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeleteOrder = (orderId: string) => {
    CustomerOrderService.deleteOrder(orderId);
    setConfirmDeleteId(null);
    if (viewingOrder?.id === orderId) setViewingOrder(null);
    addToast({
      type: 'info',
      title: 'Oda Imefutwa',
      description: 'Oda imeondolewa kwenye orodha.',
    });
  };

  const handleAdminUpdateItemQty = (order: CustomerOrder, itemId: string, nextQty: number) => {
    const safeQty = Math.floor(nextQty);
    if (safeQty <= 0) {
      handleAdminRemoveItem(order, itemId);
      return;
    }
    const nextItems: CustomerOrderItem[] = order.items.map(it =>
      it.id === itemId
        ? { ...it, quantity: safeQty, lineTotal: safeQty * it.sellingPrice }
        : it
    );
    const updated = CustomerOrderService.updateOrderItems(order.id, nextItems);
    if (updated) {
      setViewingOrder(updated);
      addToast({
        type: 'success',
        title: 'Oda Imesasishwa',
        description: `Idadi imebadilishwa kwenye oda ${order.orderNumber}.`,
      });
    }
  };

  const handleAdminRemoveItem = (order: CustomerOrder, itemId: string) => {
    if (order.items.length <= 1) {
      addToast({
        type: 'warning',
        title: 'Haiwezi Kuondoa',
        description: 'Oda lazima iwe na angalau bidhaa moja. Tumia Futa kuondoa oda yote.',
      });
      return;
    }
    const nextItems = order.items.filter(it => it.id !== itemId);
    const updated = CustomerOrderService.updateOrderItems(order.id, nextItems);
    if (updated) {
      setViewingOrder(updated);
      addToast({
        type: 'info',
        title: 'Bidhaa Imeondolewa',
        description: `Oda ${order.orderNumber} imesasishwa na inaonekana kwa mteja.`,
      });
    }
  };

  return (
    <div
      id="admin-customer-orders-page"
      className="flex-1 flex flex-col bg-slate-950 text-slate-100 overflow-hidden"
    >
      {/* Top Header */}
      <div className="shrink-0 bg-slate-900/90 border-b border-slate-800 px-4 sm:px-6 lg:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white">
              Oda za Wateja (Admin)
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              {isAdmin ? 'Maduka yote' : `${managedShops.length} duka`} · Thibitisha, chapisha, au
              pakua hati ya oda
            </p>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Unboxed KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-5 pb-6 border-b border-slate-800">
            <div>
              <p className="text-xs text-slate-400">Jumla ya Oda</p>
              <p className="text-2xl font-semibold text-white mt-1 font-mono tabular-nums">
                {stats.total}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Zinasubiri</p>
              <p className="text-2xl font-semibold text-amber-300 mt-1 font-mono tabular-nums">
                {stats.pending}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Oda Imeandaliwa</p>
              <p className="text-2xl font-semibold text-emerald-300 mt-1 font-mono tabular-nums">
                {stats.confirmed}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Imekamilika</p>
              <p className="text-2xl font-semibold text-emerald-400 mt-1 font-mono tabular-nums">
                {stats.completed}
              </p>
            </div>
            <div className="col-span-2 lg:col-span-1">
              <p className="text-xs text-slate-400">Thamani Jumla</p>
              <p className="text-2xl font-semibold text-white mt-1 font-mono tabular-nums truncate">
                {formatCurrency(stats.totalValue, currency)}
              </p>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <div className="relative lg:col-span-5">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Sachi namba ya oda, mteja, simu, au bidhaa..."
                className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="relative lg:col-span-3">
              <select
                value={shopFilter}
                onChange={e => setShopFilter(e.target.value)}
                className="w-full appearance-none bg-slate-900 border border-slate-800 rounded-xl px-3.5 pr-8 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                <option value="ALL">Maduka Yote</option>
                {managedShops.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="relative lg:col-span-2">
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="w-full appearance-none bg-slate-900 border border-slate-800 rounded-xl px-3.5 pr-8 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                <option value="ALL">Hali Zote</option>
                {STATUS_OPTIONS.map(st => (
                  <option key={st.value} value={st.value}>
                    {st.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="relative lg:col-span-2">
              <select
                value={sourceFilter}
                onChange={e => setSourceFilter(e.target.value)}
                className="w-full appearance-none bg-slate-900 border border-slate-800 rounded-xl px-3.5 pr-8 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                <option value="ALL">Vyanzo Vyote</option>
                <option value="AI_CHAT">Oda na AI</option>
                <option value="CATALOG">Catalog</option>
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Orders List */}
          {filteredOrders.length === 0 ? (
            <div className="py-16 text-center bg-slate-900/50 border border-slate-800 rounded-xl">
              <ClipboardList className="w-10 h-10 mx-auto text-slate-600 mb-3" />
              <h3 className="text-sm font-medium text-slate-200">Hakuna oda</h3>
              <p className="text-xs text-slate-400 mt-1">
                Oda zote zitakazotumwa na wateja zitaonekana hapa.
              </p>
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-xs text-slate-400">
                      <th className="py-3 px-4 font-medium">Oda</th>
                      <th className="py-3 px-4 font-medium">Mteja</th>
                      <th className="py-3 px-4 font-medium">Duka</th>
                      <th className="py-3 px-4 font-medium">Bidhaa</th>
                      <th className="py-3 px-4 font-medium text-right">Jumla</th>
                      <th className="py-3 px-4 font-medium">Hali</th>
                      <th className="py-3 px-4 font-medium text-right">Vitendo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredOrders.map(order => {
                      const statusMeta =
                        STATUS_OPTIONS.find(s => s.value === order.status) || STATUS_OPTIONS[0];
                      const totalUnits = order.items.reduce((s, i) => s + i.quantity, 0);

                      return (
                        <tr key={order.id} className="hover:bg-slate-800/30 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="font-mono text-xs font-semibold text-white">
                              {order.orderNumber}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              {formatDateTime(order.createdAt)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-white">{order.customerName}</div>
                            <div className="text-xs text-slate-400 font-mono">
                              {order.customerPhone}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-300">{order.shopName}</td>
                          <td className="py-3.5 px-4 text-xs text-slate-300">
                            <span className="font-semibold text-white tabular-nums">
                              {order.items.length}
                            </span>{' '}
                            bidhaa ·{' '}
                            <span className="tabular-nums">{totalUnits.toLocaleString()}</span>{' '}
                            units
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                            {formatCurrency(order.total, order.currencySymbol)}
                          </td>
                          <td className="py-3.5 px-4">
                            <select
                              value={order.status}
                              onChange={e =>
                                handleStatusChange(order, e.target.value as CustomerOrderStatus)
                              }
                              className={`bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer ${statusMeta.textClass}`}
                            >
                              {STATUS_OPTIONS.map(st => (
                                <option
                                  key={st.value}
                                  value={st.value}
                                  className="text-slate-100"
                                >
                                  {st.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              {order.status === 'PENDING' && (
                                <button
                                  type="button"
                                  onClick={() => handleConfirmOrder(order)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Thibitisha</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setViewingOrder(order)}
                                title="Tazama oda"
                                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePrint(order)}
                                title="Chapisha oda"
                                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={downloadingId === order.id}
                                onClick={() => handleDownloadPdf(order)}
                                title="Pakua PDF"
                                className="p-2 rounded-lg text-emerald-400 hover:text-emerald-300 hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet Stacked Cards */}
              <div className="lg:hidden divide-y divide-slate-800">
                {filteredOrders.map(order => {
                  const statusMeta =
                    STATUS_OPTIONS.find(s => s.value === order.status) || STATUS_OPTIONS[0];
                  const totalUnits = order.items.reduce((s, i) => s + i.quantity, 0);

                  return (
                    <div key={order.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-semibold text-white">
                            {order.orderNumber}
                          </p>
                          <p className="text-sm font-medium text-slate-100 mt-0.5 truncate">
                            {order.customerName}
                          </p>
                          <p className="text-xs text-slate-400">
                            {order.shopName} · {order.items.length} bidhaa · {totalUnits} units
                          </p>
                        </div>
                        <p className="font-mono text-sm font-semibold text-emerald-400 tabular-nums shrink-0">
                          {formatCurrency(order.total, order.currencySymbol)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
                        <span className={`text-xs font-semibold ${statusMeta.textClass}`}>
                          {statusMeta.label}
                        </span>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {order.status === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => handleConfirmOrder(order)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Thibitisha</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handlePrint(order)}
                            className="p-1.5 rounded-lg bg-slate-800 text-slate-200 cursor-pointer"
                            title="Chapisha"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(order)}
                            className="p-1.5 rounded-lg bg-slate-800 text-emerald-400 cursor-pointer"
                            title="Pakua PDF"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewingOrder(order)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 cursor-pointer"
                          >
                            Tazama
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* PRINTABLE DOCUMENT DETAIL MODAL */}
      {viewingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs"
            onClick={() => {
              setViewingOrder(null);
              setConfirmDeleteId(null);
            }}
          />
          <div className="relative z-10 w-full max-w-3xl bg-white text-slate-900 rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            {/* Modal Top Document Header */}
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-base font-bold font-mono">{viewingOrder.orderNumber}</h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  {viewingOrder.shopName} · {formatDateTime(viewingOrder.createdAt)} ·{' '}
                  <span className="text-emerald-400 font-semibold">
                    {getCustomerOrderStatusLabel(viewingOrder.status)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setViewingOrder(null);
                  setConfirmDeleteId(null);
                }}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Document Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm">
                <div className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Taarifa za Mteja
                  </p>
                  <p className="font-semibold text-slate-900">{viewingOrder.customerName}</p>
                  <p className="text-xs font-mono text-slate-700 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>{viewingOrder.customerPhone}</span>
                  </p>
                  {viewingOrder.customerLocation && (
                    <p className="text-xs text-slate-600 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <span>{viewingOrder.customerLocation}</span>
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Hali ya Oda
                  </p>
                  <select
                    value={viewingOrder.status}
                    onChange={e =>
                      handleStatusChange(viewingOrder, e.target.value as CustomerOrderStatus)
                    }
                    className="w-full sm:w-auto bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-900 cursor-pointer"
                  >
                    {STATUS_OPTIONS.map(st => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                  {viewingOrder.confirmedAt && (
                    <p className="text-xs text-emerald-700">
                      Imethibitishwa: {formatDateTime(viewingOrder.confirmedAt)}
                      {viewingOrder.confirmedByName ? ` (${viewingOrder.confirmedByName})` : ''}
                    </p>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="py-2.5 px-3 font-semibold">#</th>
                      <th className="py-2.5 px-3 font-semibold">Bidhaa</th>
                      <th className="py-2.5 px-3 font-semibold text-center">Idadi</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Bei</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Jumla</th>
                      <th className="py-2.5 px-2 font-semibold text-right w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {viewingOrder.items.map((it, idx) => (
                      <tr key={it.id} className="even:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-900">
                          {it.productName}
                          {it.variation ? (
                            <span className="text-slate-500 font-normal"> ({it.variation})</span>
                          ) : null}
                          <div className="text-[11px] font-normal text-slate-500">
                            {it.unit || 'pcs'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-center">
                            <div className="inline-flex items-center bg-white border border-slate-300 rounded-lg overflow-hidden">
                              <button
                                type="button"
                                aria-label={`Punguza ${it.productName}`}
                                onClick={() =>
                                  handleAdminUpdateItemQty(viewingOrder, it.id, it.quantity - 1)
                                }
                                className="px-2 py-1 text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                min={1}
                                value={it.quantity}
                                onChange={e => {
                                  const parsed = parseInt(e.target.value, 10);
                                  if (!Number.isNaN(parsed) && parsed >= 1) {
                                    handleAdminUpdateItemQty(viewingOrder, it.id, parsed);
                                  }
                                }}
                                aria-label={`Idadi ya ${it.productName}`}
                                className="w-11 text-center font-mono text-xs font-semibold text-slate-900 focus:outline-none tabular-nums"
                              />
                              <button
                                type="button"
                                aria-label={`Ongeza ${it.productName}`}
                                onClick={() =>
                                  handleAdminUpdateItemQty(viewingOrder, it.id, it.quantity + 1)
                                }
                                className="px-2 py-1 text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700 whitespace-nowrap tabular-nums">
                          {formatCurrency(it.sellingPrice, viewingOrder.currencySymbol)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                          {formatCurrency(it.lineTotal, viewingOrder.currencySymbol)}
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleAdminRemoveItem(viewingOrder, it.id)}
                            title={`Ondoa ${it.productName}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-900 text-white">
                      <td colSpan={4} className="py-3 px-3 text-right font-semibold uppercase text-xs">
                        Jumla
                      </td>
                      <td
                        colSpan={2}
                        className="py-3 px-3 text-right font-mono font-bold text-base text-emerald-400 tabular-nums whitespace-nowrap"
                      >
                        {formatCurrency(viewingOrder.total, viewingOrder.currencySymbol)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {viewingOrder.notes && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-slate-800 flex items-start gap-2">
                  <FileText className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-amber-800 block mb-0.5">Maelekezo</span>
                    {viewingOrder.notes}
                  </div>
                </div>
              )}
            </div>

            {/* Action Footer */}
            <div className="px-6 py-4 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              {confirmDeleteId === viewingOrder.id ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-rose-700">Futa oda hii?</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteOrder(viewingOrder.id)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Ndiyo
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-3 py-1.5 rounded-lg bg-slate-300 text-slate-800 text-xs cursor-pointer"
                  >
                    Hapana
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(viewingOrder.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Futa</span>
                </button>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildWhatsAppUrl(
                    viewingOrder.customerPhone || settings.phone,
                    buildOrderWhatsAppMessage(viewingOrder)
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                  <span>WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => handlePrint(viewingOrder)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Chapisha</span>
                </button>
                <button
                  type="button"
                  disabled={downloadingId === viewingOrder.id}
                  onClick={() => handleDownloadPdf(viewingOrder)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Pakua PDF</span>
                </button>
                {viewingOrder.status === 'PENDING' && (
                  <button
                    type="button"
                    onClick={() => handleConfirmOrder(viewingOrder)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Thibitisha Oda</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
