import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  X,
  Package,
  Store,
  ChevronDown,
  CheckCircle2,
  ClipboardList,
  Phone,
  MapPin,
  Download,
  Loader2,
  Eye,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  CustomerOrder,
  CustomerOrderItem,
  CustomerOrderStatus,
  Product,
} from '../../types';
import {
  CustomerOrderService,
  createOrderItemFromProduct,
  loadCatalogOrderDraft,
  loadSavedCustomerProfile,
  loadSavedSelectedShop,
  saveCatalogOrderDraft,
  saveCustomerProfile,
  saveSelectedShop,
} from '../../services/customerOrderService';
import { OrderPreviewPage } from './OrderPreviewPage';
import { downloadCustomerOrderPdf } from '../../utils/customerOrderDocument';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { getMainProductImageUrl } from '../../utils/imageUtils';
import { generateUUID } from '../../utils/crypto';

const CATALOG_VISIBLE_COUNT = 5;

const STATUS_OPTIONS: Array<{ value: CustomerOrderStatus; label: string; textClass: string }> = [
  { value: 'PENDING', label: 'Inasubiri', textClass: 'text-amber-300' },
  { value: 'CONFIRMED', label: 'Oda Imeandaliwa', textClass: 'text-emerald-300' },
  { value: 'READY', label: 'Tayari', textClass: 'text-sky-300' },
  { value: 'COMPLETED', label: 'Imekamilika', textClass: 'text-emerald-400' },
  { value: 'CANCELLED', label: 'Imefutwa', textClass: 'text-rose-300' },
];

interface OrdersCustomersPageProps {
  initialSection?: 'catalog' | 'orders';
  onSectionChange?: (section: 'catalog' | 'orders') => void;
}

export const OrdersCustomersPage: React.FC<OrdersCustomersPageProps> = ({
  initialSection = 'catalog',
  onSectionChange,
}) => {
  const { currentUser, dbState, addToast } = useApp();
  const settings = dbState.settings;
  const currency = settings.currencySymbol || 'TSh';

  // Restore saved draft & customer profile so user continues where they stopped
  const initialDraft = useMemo(() => loadCatalogOrderDraft(), []);
  const initialProfile = useMemo(() => loadSavedCustomerProfile(), []);

  const [section, setSection] = useState<'catalog' | 'orders'>(initialSection);
  const [isPreviewOpen, setIsPreviewOpen] = useState<boolean>(
    initialDraft.viewMode === 'preview' && initialDraft.cart.length > 0
  );

  const switchSection = (next: 'catalog' | 'orders') => {
    setSection(next);
    setConfirmDeleteId(null);
    if (next === 'orders') {
      setIsPreviewOpen(false);
    }
    onSectionChange?.(next);
  };

  useEffect(() => {
    setSection(initialSection);
    if (initialSection === 'orders') {
      setIsPreviewOpen(false);
    }
  }, [initialSection]);

  // Catalog filters (remembers chosen shop until user changes it)
  const [searchQuery, setSearchQuery] = useState('');
  const [shopFilter, setShopFilter] = useState<string>(
    () => loadSavedSelectedShop() || initialDraft.shopFilter || 'ALL'
  );
  const catalogSearchRef = useRef<HTMLInputElement>(null);

  // Selected order items state (appears inline below search bar, Transfer Stock style)
  const [cart, setCart] = useState<CustomerOrderItem[]>(initialDraft.cart || []);
  const [selectedQueueFilter, setSelectedQueueFilter] = useState('');
  const [swappingItemId, setSwappingItemId] = useState<string | null>(null);
  const [swapSearch, setSwapSearch] = useState('');

  // Remembered Taarifa za Mteja (shared across catalog + AI chat, never asked twice)
  const [customerName, setCustomerName] = useState(initialProfile.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(initialProfile.customerPhone || '');
  const [customerLocation, setCustomerLocation] = useState(initialProfile.customerLocation || '');
  const [orderNotes, setOrderNotes] = useState(initialProfile.orderNotes || '');
  const [isEditingProfileInline, setIsEditingProfileInline] = useState(
    !initialProfile.customerName.trim() || !initialProfile.customerPhone.trim()
  );
  const [formError, setFormError] = useState('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<CustomerOrder | null>(null);

  // Pull live order updates from D1 tables when a saved customer phone is available
  useEffect(() => {
    const cleanPhone = customerPhone.trim();
    if (cleanPhone.length < 7) return;
    const timer = window.setTimeout(() => {
      CustomerOrderService.syncOrdersFromCloud(cleanPhone).catch(() => {});
    }, 500);
    return () => window.clearTimeout(timer);
  }, [section, customerPhone]);

  // Persist draft state & remembered shop whenever cart, shopFilter, or preview state changes
  useEffect(() => {
    saveSelectedShop(shopFilter);
    saveCatalogOrderDraft({
      cart,
      shopFilter,
      categoryFilter: 'ALL',
      viewMode: isPreviewOpen && cart.length > 0 ? 'preview' : 'catalog',
    });
  }, [cart, shopFilter, isPreviewOpen]);

  // Persist customer profile immediately so it is never asked twice
  useEffect(() => {
    saveCustomerProfile({
      customerName,
      customerPhone,
      customerLocation,
      orderNotes,
    });
  }, [customerName, customerPhone, customerLocation, orderNotes]);

  // Orders list filters
  const [ordersSearch, setOrdersSearch] = useState('');
  const [ordersStatusFilter, setOrdersStatusFilter] = useState<string>('ALL');
  const [ordersShopFilter, setOrdersShopFilter] = useState<string>(
    () => loadSavedSelectedShop() || 'ALL'
  );
  const [viewingOrder, setViewingOrder] = useState<CustomerOrder | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [downloadingOrderId, setDownloadingOrderId] = useState<string | null>(null);

  // Active shops only (fallback to all if none marked active)
  const shops = useMemo(() => {
    const all = dbState.shops || [];
    const active = all.filter(s => s.status === 'ACTIVE');
    return active.length > 0 ? active : all;
  }, [dbState.shops]);

  const shopMap = useMemo(() => new Map(shops.map(s => [s.id, s])), [shops]);
  const categoryMap = useMemo(
    () => new Map((dbState.categories || []).map(c => [c.id, c])),
    [dbState.categories]
  );

  // All active products projected strictly with selling price only
  const activeProducts = useMemo(() => {
    return (dbState.products || []).filter(p => p.status === 'ACTIVE');
  }, [dbState.products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

    const filtered = activeProducts.filter(p => {
      if (shopFilter !== 'ALL' && p.shopId !== shopFilter) return false;
      if (!q) return true;
      const shopName = shopMap.get(p.shopId)?.name || '';
      const catName = categoryMap.get(p.categoryId)?.name || '';
      const cf = p.customFields;
      const hay = [
        p.name,
        p.variation || '',
        p.sku || '',
        p.barcode || '',
        cf?.field1 || '',
        cf?.field2 || '',
        cf?.field3 || '',
        cf?.field4 || '',
        catName,
        shopName,
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every(t => hay.includes(t));
    });

    // Arrange identically to Stock Transfer product search:
    // 1. Name starts with full query, 2. Higher stock, 3. Alphabetical
    return [...filtered].sort((a, b) => {
      if (q) {
        const aStarts = a.name.toLowerCase().startsWith(q) ? 1 : 0;
        const bStarts = b.name.toLowerCase().startsWith(q) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
      }
      const aQty = Number(a.currentStock) || 0;
      const bQty = Number(b.currentStock) || 0;
      if (bQty !== aQty) return bQty - aQty;
      return a.name.localeCompare(b.name);
    });
  }, [activeProducts, shopFilter, searchQuery, shopMap, categoryMap]);

  const isSearching = searchQuery.trim().length > 0;
  const shouldShowCatalogResults = isSearching || cart.length === 0;
  const visibleProducts = filteredProducts.slice(0, CATALOG_VISIBLE_COUNT);

  // Cart helpers
  const cartTotalQty = cart.reduce((sum, i) => sum + i.quantity, 0);
  const cartSubtotal = cart.reduce((sum, i) => sum + i.lineTotal, 0);

  const getProductQtyInCart = (productId: string) =>
    cart.find(item => item.productId === productId)?.quantity || 0;

  const addToCart = (product: Product) => {
    const shop = shopMap.get(product.shopId);
    setCompletedOrder(null);
    setCart(prev => {
      const idx = prev.findIndex(item => item.productId === product.id);
      if (idx >= 0) {
        return prev.map((item, i) => {
          if (i !== idx) return item;
          const nextQty = item.quantity + 1;
          return { ...item, quantity: nextQty, lineTotal: nextQty * item.sellingPrice };
        });
      }
      return [...prev, createOrderItemFromProduct(product, shop, 1)];
    });
  };

  const updateCartItemQty = (itemId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart(prev => prev.filter(i => i.id !== itemId));
      return;
    }
    setCart(prev =>
      prev.map(i =>
        i.id === itemId
          ? { ...i, quantity: nextQty, lineTotal: nextQty * i.sellingPrice }
          : i
      )
    );
  };

  const clearSelectedItems = () => {
    setCart([]);
    setSelectedQueueFilter('');
    setSwappingItemId(null);
    setSwapSearch('');
    setFormError('');
  };

  const filteredSelectedCart = useMemo(() => {
    const qSel = selectedQueueFilter.trim().toLowerCase();
    if (!qSel) return cart;
    return cart.filter(
      item =>
        item.productName.toLowerCase().includes(qSel) ||
        (item.sku || '').toLowerCase().includes(qSel) ||
        (item.variation || '').toLowerCase().includes(qSel) ||
        (item.shopName || '').toLowerCase().includes(qSel)
    );
  }, [cart, selectedQueueFilter]);

  const swapCartItemProduct = (itemId: string, newProduct: Product) => {
    const newShop = shopMap.get(newProduct.shopId);
    setCart(prev =>
      prev.map(item => {
        if (item.id !== itemId) return item;
        const price = Number(newProduct.sellingPrice) || 0;
        return {
          id: generateUUID(),
          productId: newProduct.id,
          productName: newProduct.name,
          variation: newProduct.variation,
          sku: newProduct.sku,
          unit: newProduct.unit || 'pcs',
          sellingPrice: price,
          quantity: item.quantity,
          lineTotal: price * item.quantity,
          shopId: newProduct.shopId,
          shopName: newShop?.name || 'Shop',
        };
      })
    );
    setSwappingItemId(null);
    setSwapSearch('');
  };

  const handleOpenPreview = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFormError('');

    if (cart.length === 0) {
      setFormError('Ongeza angalau bidhaa moja kwanza.');
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setIsEditingProfileInline(true);
      setFormError('Tafadhali jaza jina kamili na namba ya simu.');
      return;
    }

    setIsPreviewOpen(true);
  };

  const handleCompleteOrder = async () => {
    if (isSubmittingOrder) return;
    setFormError('');

    if (cart.length === 0) {
      setFormError('Ongeza angalau bidhaa moja kabla ya kutuma oda.');
      setIsPreviewOpen(false);
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setFormError('Tafadhali jaza jina kamili na namba ya simu.');
      return;
    }

    const uniqueShopIds: string[] = Array.from(new Set<string>(cart.map(i => i.shopId)));
    const primaryShopId: string = uniqueShopIds[0] || '';
    const primaryShopName =
      uniqueShopIds.length === 1
        ? shopMap.get(primaryShopId)?.name || cart[0].shopName
        : uniqueShopIds.map(id => shopMap.get(id)?.name || 'Shop').join(', ');

    setIsSubmittingOrder(true);
    try {
      const { order: created, synced, syncError } = await CustomerOrderService.createOrderAsync({
        shopId: primaryShopId,
        shopName: primaryShopName,
        customerName,
        customerPhone,
        customerLocation,
        notes: orderNotes,
        source: 'CATALOG',
        items: cart,
        currencySymbol: currency,
        currentUser,
      });

      // Remember Taarifa za Mteja — only clear cart items & preview
      setCompletedOrder(created);
      setCart([]);
      setSelectedQueueFilter('');
      setSwappingItemId(null);
      setSwapSearch('');
      setIsPreviewOpen(false);

      if (synced) {
        addToast({
          type: 'success',
          title: 'Oda Imetumwa',
          description: `Oda ${created.orderNumber} imehifadhiwa kwenye mfumo na Oda Zote.`,
        });
      } else {
        addToast({
          type: 'warning',
          title: 'Oda Imehifadhiwa Kwenye Simu',
          description: `Imeshindwa kufikia seva kwa sasa (${syncError || 'offline'}). Itajaribiwa tena.`,
        });
      }
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleDeleteDraftFromPreview = () => {
    clearSelectedItems();
    setIsPreviewOpen(false);
    addToast({
      type: 'info',
      title: 'Oda Imefutwa',
      description: 'Rasimu ya oda imeondolewa.',
    });
  };

  // Orders list
  const allOrders = useMemo(() => {
    return [...(dbState.customerOrders || [])].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [dbState.customerOrders]);

  const filteredOrders = useMemo(() => {
    const q = ordersSearch.trim().toLowerCase();
    return allOrders.filter(o => {
      if (ordersStatusFilter !== 'ALL' && o.status !== ordersStatusFilter) return false;
      if (ordersShopFilter !== 'ALL' && o.shopId !== ordersShopFilter) return false;
      if (!q) return true;
      const itemText = o.items.map(i => i.productName).join(' ').toLowerCase();
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.shopName.toLowerCase().includes(q) ||
        itemText.includes(q)
      );
    });
  }, [allOrders, ordersSearch, ordersStatusFilter, ordersShopFilter]);

  const orderStats = useMemo(() => {
    const pending = allOrders.filter(o => o.status === 'PENDING').length;
    const completed = allOrders.filter(o => o.status === 'COMPLETED').length;
    const totalValue = allOrders
      .filter(o => o.status !== 'CANCELLED')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    return { total: allOrders.length, pending, completed, totalValue };
  }, [allOrders]);

  const handleStatusChange = (orderId: string, status: CustomerOrderStatus) => {
    CustomerOrderService.updateStatus(orderId, status);
    if (viewingOrder && viewingOrder.id === orderId) {
      setViewingOrder({ ...viewingOrder, status });
    }
    addToast({
      type: 'success',
      title: 'Order Updated',
      description: `Order status changed to ${status.toLowerCase()}.`,
    });
  };

  const handleDeleteOrder = (orderId: string) => {
    CustomerOrderService.deleteOrder(orderId);
    setConfirmDeleteId(null);
    if (viewingOrder?.id === orderId) setViewingOrder(null);
    addToast({
      type: 'info',
      title: 'Oda Imefutwa',
      description: 'Oda imeondolewa kwenye orodha ya Oda Zote.',
    });
  };

  const handleDownloadOrderPdf = async (order: CustomerOrder) => {
    if (downloadingOrderId) return;
    setDownloadingOrderId(order.id);
    try {
      const shop = shopMap.get(order.shopId);
      const res = await downloadCustomerOrderPdf(order, settings, shop);
      if (res.ok) {
        addToast({
          type: 'success',
          title: 'PDF Imepakuliwa',
          description: res.fileName,
        });
      } else {
        addToast({
          type: 'error',
          title: 'Imeshindikana Kupakua PDF',
          description: res.error || 'Tafadhali jaribu tena.',
        });
      }
    } catch {
      addToast({
        type: 'error',
        title: 'Imeshindikana Kupakua PDF',
        description: 'Tafadhali jaribu tena.',
      });
    } finally {
      setDownloadingOrderId(null);
    }
  };

  const swapCandidates = useMemo(() => {
    if (!swappingItemId) return [];
    const currentItem = cart.find(i => i.id === swappingItemId);
    const q = swapSearch.trim().toLowerCase();
    return activeProducts
      .filter(p => {
        if (currentItem && p.id === currentItem.productId) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.variation || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 25);
  }, [swappingItemId, swapSearch, activeProducts, cart]);

  if (isPreviewOpen && cart.length > 0) {
    const uniqueShopIds: string[] = Array.from(new Set<string>(cart.map(i => i.shopId)));
    const previewShopName =
      uniqueShopIds.length === 1
        ? shopMap.get(uniqueShopIds[0])?.name || cart[0].shopName
        : uniqueShopIds.map(id => shopMap.get(id)?.name || 'Shop').join(', ');

    return (
      <OrderPreviewPage
        businessName={settings.businessName || 'Duka'}
        shopName={previewShopName}
        currency={currency}
        items={cart}
        customerName={customerName}
        customerPhone={customerPhone}
        customerLocation={customerLocation}
        orderNotes={orderNotes}
        sourceLabel="Weka Oda"
        onUpdateCustomerDetails={patch => {
          if (patch.customerName !== undefined) setCustomerName(patch.customerName);
          if (patch.customerPhone !== undefined) setCustomerPhone(patch.customerPhone);
          if (patch.customerLocation !== undefined) setCustomerLocation(patch.customerLocation);
          if (patch.orderNotes !== undefined) setOrderNotes(patch.orderNotes);
        }}
        onSendOrder={handleCompleteOrder}
        onEditOrder={() => setIsPreviewOpen(false)}
        onDeleteOrder={handleDeleteDraftFromPreview}
        isSending={isSubmittingOrder}
      />
    );
  }

  return (
    <div
      id="oderscustomers-page"
      className="flex-1 flex flex-col bg-slate-950 text-slate-100 overflow-hidden"
    >
      {/* Top Workspace Bar */}
      <div className="shrink-0 bg-slate-900/90 border-b border-slate-800 px-4 sm:px-6 lg:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white">
              {section === 'orders' ? 'Oda Zote' : 'Weka Oda'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* Weka Oda Toggle */}
            <button
              type="button"
              id="orders-tab-catalog"
              onClick={() => switchSection('catalog')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'catalog'
                  ? 'bg-emerald-600 border-emerald-500 text-white'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              Weka Oda
            </button>

            {/* Oda Zote Button */}
            <button
              type="button"
              id="open-order-list-btn"
              onClick={() => switchSection('orders')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                section === 'orders'
                  ? 'bg-emerald-600 border-emerald-500 text-white'
                  : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-100'
              }`}
            >
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span>Oda Zote ({allOrders.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="max-w-7xl mx-auto">
          {section === 'catalog' ? (
            <div className="space-y-4">
              {/* Prominent High-Contrast Search & Shop Bar */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="flex items-center gap-2 md:col-span-8">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-5 h-5 text-emerald-400 stroke-[2.5] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={catalogSearchRef}
                      id="customer-catalog-search"
                      type="text"
                      inputMode="search"
                      autoComplete="off"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Sachi hapa bidhaa..."
                      className="w-full bg-slate-800/95 border-2 border-emerald-500/80 rounded-xl pl-12 pr-10 py-3.5 text-base font-medium text-white placeholder-slate-300 shadow-lg shadow-emerald-950/40 ring-1 ring-emerald-500/20 focus:outline-none focus:ring-4 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          catalogSearchRef.current?.focus();
                        }}
                        aria-label="Clear search"
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={clearSelectedItems}
                      className="shrink-0 px-3.5 py-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                <div className="relative md:col-span-4">
                  <Store className="w-4 h-4 text-emerald-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    id="customer-catalog-shop-filter"
                    value={shopFilter}
                    onChange={e => {
                      const next = e.target.value;
                      setShopFilter(next);
                      saveSelectedShop(next);
                    }}
                    className="w-full appearance-none bg-slate-900 border border-slate-700 rounded-xl pl-10 pr-8 py-3.5 text-sm font-medium text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    <option value="ALL">Chagua Duka</option>
                    {shops.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              {/* Matching Results List: hides default products while searching or once items are selected */}
              {shouldShowCatalogResults && (
                filteredProducts.length === 0 ? (
                <div className="py-10 text-center bg-slate-900/60 border border-slate-800 rounded-xl">
                  <Package className="w-9 h-9 mx-auto text-slate-600 mb-2" />
                  <h3 className="text-sm font-medium text-slate-200">
                    {isSearching
                      ? `No products match "${searchQuery.trim()}"`
                      : 'No products found'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                    Badilisha duka au andika jina lingine la bidhaa.
                  </p>
                </div>
              ) : (
                <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-4 py-2 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="truncate">
                      {searchQuery.trim() ? (
                        <>
                          <strong className="text-white tabular-nums">
                            {filteredProducts.length}
                          </strong>{' '}
                          match{filteredProducts.length === 1 ? '' : 'es'} for &ldquo;
                          <span className="text-slate-200">{searchQuery.trim()}</span>&rdquo; — tap
                          a product to add below
                        </>
                      ) : (
                        <>Showing {visibleProducts.length} of {filteredProducts.length} products — tap a product to add below</>
                      )}
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                          }}
                          className="text-slate-300 hover:text-white underline underline-offset-4 cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                      <span className="tabular-nums font-mono text-slate-500">
                        {visibleProducts.length} / {CATALOG_VISIBLE_COUNT}
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-800/70">
                    {visibleProducts.map(product => {
                      const imgUrl = getMainProductImageUrl(product);
                      const shop = shopMap.get(product.shopId);
                      const qtyInCart = getProductQtyInCart(product.id);
                      const isAdded = qtyInCart > 0;

                      return (
                        <button
                          key={product.id}
                          type="button"
                          onClick={() => addToCart(product)}
                          className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 sm:gap-4 transition-colors cursor-pointer ${
                            isAdded
                              ? 'bg-emerald-950/20 hover:bg-emerald-950/30'
                              : 'hover:bg-slate-800/45'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-11 h-11 rounded-lg bg-slate-950 border border-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                              {imgUrl ? (
                                <img
                                  src={imgUrl}
                                  alt={product.name}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  className="w-full h-full object-cover object-center"
                                />
                              ) : (
                                <Package className="w-4 h-4 text-slate-600" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-x-2 gap-y-0.5 flex-wrap">
                                <span className="text-sm font-semibold text-white truncate">
                                  {product.name}
                                </span>
                                {product.variation && (
                                  <span className="text-xs text-slate-400 truncate">
                                    · {product.variation}
                                  </span>
                                )}
                                {isAdded && (
                                  <span className="text-xs font-semibold text-emerald-400 tabular-nums">
                                    · In List ({qtyInCart})
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-0.5 text-xs text-slate-400">
                                <span className="truncate">{shop?.name || 'Shop'}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <span className="text-sm sm:text-base font-semibold text-emerald-400 font-mono tabular-nums whitespace-nowrap">
                                {formatCurrency(product.sellingPrice, currency)}
                              </span>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap transition-colors ${
                                isAdded
                                  ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-emerald-600 text-white'
                              }`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{isAdded ? '+1' : 'Add'}</span>
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )
              )}

              {/* Downward Order Confirmed Panel (inline below search bar) */}
              {completedOrder && cart.length === 0 && (
                <div
                  id="inline-order-confirmed"
                  className="bg-slate-900 border border-emerald-500/40 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <CheckCircle2 className="w-9 h-9 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-white">Order Confirmed</h3>
                      <p className="font-mono text-xs text-emerald-400 mt-0.5">
                        {completedOrder.orderNumber}
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Your order for{' '}
                        <span className="text-slate-200 font-medium">
                          {completedOrder.shopName}
                        </span>{' '}
                        has been saved to Oda Zote.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      disabled={downloadingOrderId === completedOrder.id}
                      onClick={() => handleDownloadOrderPdf(completedOrder)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {downloadingOrderId === completedOrder.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>Pakua PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCompletedOrder(null);
                        switchSection('orders');
                      }}
                      className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Oda Zote
                    </button>
                  </div>
                </div>
              )}

              {/* Downward Selected Order Items List + Checkout (exact Transfer Stock flow) */}
              {cart.length > 0 && (
                <div
                  id="inline-selected-order-panel"
                  className="bg-slate-900 border border-emerald-500/35 rounded-xl overflow-hidden"
                >
                  <div className="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Machaguo Yako
                      </h2>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {cart.length} bidhaa · {cartTotalQty}{' '}
                        unit{cartTotalQty === 1 ? '' : 's'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={clearSelectedItems}
                      className="text-xs font-medium text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>

                  {cart.length > 10 && (
                    <div className="px-4 py-2 border-b border-slate-800/70 bg-slate-950/50">
                      <input
                        type="text"
                        value={selectedQueueFilter}
                        onChange={e => setSelectedQueueFilter(e.target.value)}
                        placeholder="Filter inside selected items..."
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>
                  )}

                  {/* Horizontally scrollable single-line table */}
                  <div className="overflow-x-auto max-h-96 overflow-y-auto">
                    <div className="min-w-[640px] w-full divide-y divide-slate-800/70">
                      {/* Sticky Column Headers */}
                      <div className="sticky top-0 z-10 flex items-center gap-3 px-4 py-2.5 bg-slate-950/95 border-b border-slate-800 text-[11px] font-semibold text-slate-400">
                        <div className="flex-1 min-w-[220px]">Bidhaa</div>
                        <div className="w-[132px] shrink-0 text-center">Idadi</div>
                        <div className="w-[116px] shrink-0 text-right">Bei</div>
                        <div className="w-[120px] shrink-0 text-right">Jumla</div>
                        <div className="w-8 shrink-0" />
                      </div>

                      {filteredSelectedCart.map((item, idx) => (
                        <div key={item.id} className="bg-slate-900">
                          <div className="flex flex-nowrap items-center gap-3 px-4 py-3 text-xs hover:bg-slate-800/30 transition-colors">
                            {/* Product & Swap action */}
                            <div className="flex-1 min-w-[220px] overflow-hidden">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                                  #{idx + 1}
                                </span>
                                <span className="text-sm font-semibold text-white truncate">
                                  {item.productName}
                                  {item.variation ? ` (${item.variation})` : ''}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                                <span className="truncate">{item.shopName}</span>
                                <span aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSwappingItemId(
                                      swappingItemId === item.id ? null : item.id
                                    );
                                    setSwapSearch('');
                                  }}
                                  className="inline-flex items-center gap-1 text-slate-300 hover:text-emerald-400 transition-colors cursor-pointer shrink-0"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>Change</span>
                                </button>
                              </div>
                            </div>

                            {/* Qty Stepper + Numeric Input */}
                            <div className="w-[132px] shrink-0 flex items-center justify-center">
                              <div className="flex items-center bg-slate-950 border border-slate-700 rounded-lg overflow-hidden">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity of ${item.productName}`}
                                  onClick={() => updateCartItemQty(item.id, item.quantity - 1)}
                                  className="px-2 py-1.5 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  inputMode="numeric"
                                  value={item.quantity}
                                  onChange={e =>
                                    updateCartItemQty(
                                      item.id,
                                      Math.max(1, parseInt(e.target.value, 10) || 1)
                                    )
                                  }
                                  aria-label={`Quantity for ${item.productName}`}
                                  className="w-12 bg-transparent text-center text-xs font-mono font-semibold text-white focus:outline-none tabular-nums"
                                />
                                <button
                                  type="button"
                                  aria-label={`Increase quantity of ${item.productName}`}
                                  onClick={() => updateCartItemQty(item.id, item.quantity + 1)}
                                  className="px-2 py-1.5 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Selling Price (read-only) */}
                            <div className="w-[116px] shrink-0 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                              {formatCurrency(item.sellingPrice, currency)}
                            </div>

                            {/* Line Subtotal */}
                            <div className="w-[120px] shrink-0 text-right font-mono tabular-nums font-semibold text-emerald-400 whitespace-nowrap">
                              {formatCurrency(item.lineTotal, currency)}
                            </div>

                            {/* Remove */}
                            <div className="w-8 shrink-0 flex justify-end">
                              <button
                                type="button"
                                aria-label={`Remove ${item.productName}`}
                                onClick={() => updateCartItemQty(item.id, 0)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Inline Swap Product Picker */}
                          {swappingItemId === item.id && (
                            <div className="px-4 pb-3 bg-slate-950/60 border-t border-slate-800/60 pt-2.5 space-y-2">
                              <input
                                type="text"
                                value={swapSearch}
                                onChange={e => setSwapSearch(e.target.value)}
                                placeholder="Search replacement product..."
                                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                              />
                              <div className="max-h-40 overflow-y-auto divide-y divide-slate-800/60 rounded-lg border border-slate-800 bg-slate-900">
                                {swapCandidates.length === 0 ? (
                                  <p className="text-xs text-slate-500 py-3 text-center">
                                    No matching products
                                  </p>
                                ) : (
                                  swapCandidates.map(cand => (
                                    <button
                                      key={cand.id}
                                      type="button"
                                      onClick={() => swapCartItemProduct(item.id, cand)}
                                      className="w-full flex items-center justify-between gap-3 py-2 px-3 text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
                                    >
                                      <span className="text-xs text-slate-200 truncate">
                                        {cand.name}
                                        {cand.variation ? ` · ${cand.variation}` : ''}
                                      </span>
                                      <span className="text-xs font-mono text-emerald-400 shrink-0 tabular-nums">
                                        {formatCurrency(cand.sellingPrice, currency)}
                                      </span>
                                    </button>
                                  ))
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Live Running Total Footer */}
                  <div className="px-4 py-3 bg-slate-950 border-t border-emerald-500/25 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300 tabular-nums">
                      Jumla ({cart.length} bidhaa · {cartTotalQty.toLocaleString()} unit
                      {cartTotalQty === 1 ? '' : 's'})
                    </span>
                    <span className="text-lg font-bold font-mono tabular-nums text-emerald-400">
                      {formatCurrency(cartSubtotal, currency)}
                    </span>
                  </div>

                  {/* Remembered Taarifa za Mteja + Tazama Oda CTA */}
                  <form
                    id="customer-order-form"
                    onSubmit={handleOpenPreview}
                    className="p-4 sm:p-5 border-t border-slate-800 bg-slate-900 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-200">Taarifa za Mteja</h3>
                      {customerName.trim() && customerPhone.trim() && (
                        <button
                          type="button"
                          onClick={() => setIsEditingProfileInline(prev => !prev)}
                          className="text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
                        >
                          {isEditingProfileInline ? 'Funga' : 'Badilisha'}
                        </button>
                      )}
                    </div>

                    {formError && (
                      <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-800/50 rounded-lg px-3 py-2">
                        {formError}
                      </p>
                    )}

                    {!isEditingProfileInline && customerName.trim() && customerPhone.trim() ? (
                      <div className="rounded-lg bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-xs text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-semibold text-white">{customerName}</span>
                        <span className="text-slate-600">·</span>
                        <span className="font-mono">{customerPhone}</span>
                        {customerLocation && (
                          <>
                            <span className="text-slate-600">·</span>
                            <span>{customerLocation}</span>
                          </>
                        )}
                        {orderNotes && (
                          <>
                            <span className="text-slate-600">·</span>
                            <span className="text-slate-400 truncate max-w-xs">{orderNotes}</span>
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Full Name *</label>
                          <input
                            type="text"
                            required
                            value={customerName}
                            onChange={e => setCustomerName(e.target.value)}
                            placeholder="e.g. Amina Hassan"
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Simu *</label>
                          <input
                            type="tel"
                            required
                            value={customerPhone}
                            onChange={e => setCustomerPhone(e.target.value)}
                            placeholder="e.g. 0712 345 678"
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-400 mb-1">
                            Delivery Location (optional)
                          </label>
                          <input
                            type="text"
                            value={customerLocation}
                            onChange={e => setCustomerLocation(e.target.value)}
                            placeholder="e.g. Kariakoo, Dar es Salaam"
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-400 mb-1">
                            Maelekezo (optional)
                          </label>
                          <input
                            type="text"
                            value={orderNotes}
                            onChange={e => setOrderNotes(e.target.value)}
                            placeholder="Delivery instructions..."
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                      <button
                        type="submit"
                        id="catalog-tazama-oda-btn"
                        className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Tazama Oda · {formatCurrency(cartSubtotal, currency)}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          ) : (
            /* ORDERS LIST VIEW */
            <div className="space-y-6">
              {/* Summary Strip (unboxed, single hairline bottom divider) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pb-6 border-b border-slate-800">
                <div>
                  <p className="text-xs text-slate-400">Total Orders</p>
                  <p className="text-2xl font-semibold text-white mt-1 font-mono tabular-nums">
                    {orderStats.total}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Pending Review</p>
                  <p className="text-2xl font-semibold text-amber-300 mt-1 font-mono tabular-nums">
                    {orderStats.pending}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Completed</p>
                  <p className="text-2xl font-semibold text-emerald-400 mt-1 font-mono tabular-nums">
                    {orderStats.completed}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Total Order Value</p>
                  <p className="text-2xl font-semibold text-white mt-1 font-mono tabular-nums truncate">
                    {formatCurrency(orderStats.totalValue, currency)}
                  </p>
                </div>
              </div>

              {/* Orders Filter Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                <div className="relative lg:col-span-6">
                  <Search className="w-4 h-4 text-emerald-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="orders-list-search"
                    type="text"
                    value={ordersSearch}
                    onChange={e => setOrdersSearch(e.target.value)}
                    placeholder="Tafuta namba ya oda, mteja, simu, au bidhaa..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="relative lg:col-span-3">
                  <select
                    value={ordersShopFilter}
                    onChange={e => {
                      const next = e.target.value;
                      setOrdersShopFilter(next);
                      saveSelectedShop(next);
                    }}
                    className="w-full appearance-none bg-slate-900 border border-slate-800 rounded-lg px-3.5 pr-8 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    <option value="ALL">Chagua Duka</option>
                    {shops.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <div className="relative lg:col-span-3">
                  <select
                    value={ordersStatusFilter}
                    onChange={e => setOrdersStatusFilter(e.target.value)}
                    className="w-full appearance-none bg-slate-900 border border-slate-800 rounded-lg px-3.5 pr-8 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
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
              </div>

              {/* Orders Table / List */}
              {filteredOrders.length === 0 ? (
                <div className="py-16 text-center bg-slate-900/50 border border-slate-800 rounded-xl">
                  <ClipboardList className="w-10 h-10 mx-auto text-slate-600 mb-3" />
                  <h3 className="text-sm font-medium text-slate-200">Hakuna oda bado</h3>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                    Oda zote zinazowekwa kwenye Weka Oda zitaonekana hapa.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => switchSection('catalog')}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors cursor-pointer"
                    >
                      Weka Oda
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                  {/* Desktop Table */}
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-950/60 text-xs text-slate-400">
                          <th className="py-3 px-4 font-medium">Order</th>
                          <th className="py-3 px-4 font-medium">Mteja</th>
                          <th className="py-3 px-4 font-medium">Duka</th>
                          <th className="py-3 px-4 font-medium">Bidhaa</th>
                          <th className="py-3 px-4 font-medium text-right">Jumla</th>
                          <th className="py-3 px-4 font-medium">Hali</th>
                          <th className="py-3 px-4 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {filteredOrders.map(order => {
                          const statusMeta =
                            STATUS_OPTIONS.find(s => s.value === order.status) || STATUS_OPTIONS[0];
                          const isDownloading = downloadingOrderId === order.id;

                          return (
                            <tr
                              key={order.id}
                              className="hover:bg-slate-800/30 transition-colors"
                            >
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
                              <td className="py-3.5 px-4 text-slate-300 text-xs">
                                {order.shopName}
                              </td>
                              <td className="py-3.5 px-4 text-xs text-slate-300">
                                <span className="tabular-nums font-medium text-white">
                                  {order.items.reduce((s, i) => s + i.quantity, 0)}
                                </span>{' '}
                                units ·{' '}
                                <span className="text-slate-400 truncate max-w-[180px] inline-block align-bottom">
                                  {order.items.map(i => i.productName).join(', ')}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                                {formatCurrency(order.total, order.currencySymbol)}
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`text-xs font-semibold whitespace-nowrap ${statusMeta.textClass}`}
                                >
                                  {statusMeta.label}
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="flex items-center justify-end gap-1.5">
                                  {confirmDeleteId === order.id ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteOrder(order.id)}
                                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                                      >
                                        Futa
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer whitespace-nowrap"
                                      >
                                        Ghairi
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => setViewingOrder(order)}
                                        title="Tazama oda"
                                        aria-label={`Tazama oda ${order.orderNumber}`}
                                        className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                                      >
                                        <Eye className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isDownloading}
                                        onClick={() => handleDownloadOrderPdf(order)}
                                        title="Pakua PDF"
                                        aria-label={`Pakua PDF ya oda ${order.orderNumber}`}
                                        className="p-2 rounded-lg text-emerald-400 hover:text-emerald-300 hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                                      >
                                        {isDownloading ? (
                                          <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                          <Download className="w-4 h-4" />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(order.id)}
                                        title="Futa oda"
                                        aria-label={`Futa oda ${order.orderNumber}`}
                                        className="p-2 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 transition-colors cursor-pointer"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </>
                                  )}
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
                      const isDownloading = downloadingOrderId === order.id;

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
                                {order.shopName} · {formatDateTime(order.createdAt)}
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
                              {confirmDeleteId === order.id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteOrder(order.id)}
                                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer"
                                  >
                                    Futa
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300 cursor-pointer"
                                  >
                                    Ghairi
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setViewingOrder(order)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>Tazama</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isDownloading}
                                    onClick={() => handleDownloadOrderPdf(order)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-semibold text-emerald-300 disabled:opacity-60 cursor-pointer"
                                  >
                                    {isDownloading ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Download className="w-3.5 h-3.5" />
                                    )}
                                    <span>PDF</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(order.id)}
                                    aria-label={`Futa oda ${order.orderNumber}`}
                                    className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-950/40 cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ORDER DETAIL MODAL */}
      {viewingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs"
            onClick={() => {
              setViewingOrder(null);
              setConfirmDeleteId(null);
            }}
          />
          <div className="relative z-10 w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-white font-mono">
                  {viewingOrder.orderNumber}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {viewingOrder.shopName} · {formatDateTime(viewingOrder.createdAt)}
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

            <div className="p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm pb-4 border-b border-slate-800">
                <div className="space-y-1">
                  <p className="text-xs text-slate-400">Customer</p>
                  <p className="font-medium text-white">{viewingOrder.customerName}</p>
                  <p className="text-xs text-slate-300 font-mono flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-500" />
                    {viewingOrder.customerPhone}
                  </p>
                  {viewingOrder.customerLocation && (
                    <p className="text-xs text-slate-400 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-500" />
                      {viewingOrder.customerLocation}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs text-slate-400">Hali ya Oda</p>
                  <p
                    className={`text-sm font-semibold ${
                      (
                        STATUS_OPTIONS.find(st => st.value === viewingOrder.status) ||
                        STATUS_OPTIONS[0]
                      ).textClass
                    }`}
                  >
                    {
                      (
                        STATUS_OPTIONS.find(st => st.value === viewingOrder.status) ||
                        STATUS_OPTIONS[0]
                      ).label
                    }
                  </p>
                  {viewingOrder.confirmedAt && (
                    <p className="text-[11px] text-slate-400">
                      Imethibitishwa: {formatDateTime(viewingOrder.confirmedAt)}
                    </p>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3 font-medium">Bidhaa</th>
                      <th className="py-2 px-3 font-medium text-right">Bei</th>
                      <th className="py-2 px-3 font-medium text-center">Idadi</th>
                      <th className="py-2 pl-3 font-medium text-right">Jumla</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {viewingOrder.items.map(it => (
                      <tr key={it.id}>
                        <td className="py-2.5 pr-3 text-slate-100 font-medium">
                          {it.productName}
                          {it.variation ? (
                            <span className="text-slate-400 font-normal"> ({it.variation})</span>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-300 tabular-nums">
                          {formatCurrency(it.sellingPrice, viewingOrder.currencySymbol)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-white tabular-nums">
                          {it.quantity} {it.unit}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                          {formatCurrency(it.lineTotal, viewingOrder.currencySymbol)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-700">
                      <td colSpan={3} className="py-3 text-right text-sm text-slate-300 font-medium">
                        Total
                      </td>
                      <td className="py-3 pl-3 text-right font-mono text-base font-semibold text-white tabular-nums">
                        {formatCurrency(viewingOrder.total, viewingOrder.currencySymbol)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {viewingOrder.notes && (
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300">
                  <span className="text-slate-500 block mb-1">Notes</span>
                  {viewingOrder.notes}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
              {confirmDeleteId === viewingOrder.id ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-300">Futa oda hii?</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteOrder(viewingOrder.id)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Futa
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                  >
                    Ghairi
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(viewingOrder.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs text-rose-400 hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Futa</span>
                </button>
              )}

              <button
                type="button"
                disabled={downloadingOrderId === viewingOrder.id}
                onClick={() => handleDownloadOrderPdf(viewingOrder)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {downloadingOrderId === viewingOrder.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Pakua PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
