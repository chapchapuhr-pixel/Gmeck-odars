import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Send,
  Store,
  Plus,
  Minus,
  Trash2,
  RefreshCw,
  Phone,
  MessageCircle,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Search,
  AlertCircle,
  RotateCcw,
  ExternalLink,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CustomerOrder, CustomerOrderItem, Product, Shop } from '../../types';
import {
  CustomerOrderService,
  buildOrderWhatsAppMessage,
  buildWhatsAppUrl,
  loadAIOrderDraft,
  loadSavedCustomerProfile,
  saveAIOrderDraft,
  saveCustomerProfile,
  toPublicProduct,
} from '../../services/customerOrderService';
import {
  AIOrderPriceInquiryItem,
  sendCustomerOrderChat,
} from '../../services/customerOrderAIService';
import { OrderPreviewPage } from './OrderPreviewPage';
import { formatCurrency } from '../../utils/formatters';
import { generateUUID } from '../../utils/crypto';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  showShopOptions?: boolean;
  showContactActions?: boolean;
  showOrderTable?: boolean;
  priceInquiryProducts?: AIOrderPriceInquiryItem[];
  suggestions?: string[];
  completedOrder?: CustomerOrder;
  error?: boolean;
}

interface OrderWithAIPageProps {
  onBackToCatalog: () => void;
  onViewOrdersList: () => void;
}

export const OrderWithAIPage: React.FC<OrderWithAIPageProps> = ({
  onBackToCatalog,
  onViewOrdersList,
}) => {
  const { currentUser, dbState, addToast } = useApp();
  const settings = dbState.settings;
  const currency = settings.currencySymbol || 'TSh';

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

  // Strictly public products (selling price only — never purchase price / cost / profit)
  const publicProducts = useMemo(() => {
    return (dbState.products || [])
      .filter(p => p.status === 'ACTIVE')
      .map(p =>
        toPublicProduct(
          p,
          shopMap.get(p.shopId)?.name || 'Shop',
          categoryMap.get(p.categoryId)?.name || 'General'
        )
      );
  }, [dbState.products, shopMap, categoryMap]);

  const activeOrdersCount = (dbState.customerOrders || []).length;

  // Restore AI chat session, draft items, and shared Taarifa za Mteja so user always continues where they stopped
  const initialAIDraft = useMemo(() => loadAIOrderDraft(), []);
  const initialProfile = useMemo(() => loadSavedCustomerProfile(), []);

  const [messages, setMessages] = useState<ChatMessage[]>(
    (initialAIDraft.messages || []) as ChatMessage[]
  );
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(
    initialAIDraft.selectedShopId || null
  );
  const [draftItems, setDraftItems] = useState<CustomerOrderItem[]>(
    initialAIDraft.draftItems || []
  );
  const [isPreviewOpen, setIsPreviewOpen] = useState<boolean>(
    initialAIDraft.viewMode === 'preview' && (initialAIDraft.draftItems || []).length > 0
  );

  // Order table interactive controls
  const [changingRowId, setChangingRowId] = useState<string | null>(null);
  const [changeSearch, setChangeSearch] = useState('');
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [addSearch, setAddSearch] = useState('');

  // Shared remembered Taarifa za Mteja (never ask twice)
  const [showCheckoutForm, setShowCheckoutForm] = useState(false);
  const [customerName, setCustomerName] = useState(initialProfile.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(initialProfile.customerPhone || '');
  const [customerLocation, setCustomerLocation] = useState(initialProfile.customerLocation || '');
  const [orderNotes, setOrderNotes] = useState(initialProfile.orderNotes || '');
  const [checkoutError, setCheckoutError] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Persist chat draft state continuously
  useEffect(() => {
    saveAIOrderDraft({
      messages,
      selectedShopId,
      draftItems,
      viewMode: isPreviewOpen && draftItems.length > 0 ? 'preview' : 'chat',
    });
  }, [messages, selectedShopId, draftItems, isPreviewOpen]);

  // Persist shared Taarifa za Mteja profile immediately
  useEffect(() => {
    saveCustomerProfile({
      customerName,
      customerPhone,
      customerLocation,
      orderNotes,
    });
  }, [customerName, customerPhone, customerLocation, orderNotes]);

  useEffect(() => {
    if (!isPreviewOpen) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, isSending, draftItems.length, showCheckoutForm, isPreviewOpen]);

  const selectedShop = selectedShopId ? shopMap.get(selectedShopId) || null : null;
  const supportPhone = selectedShop?.phone || settings.phone || '';
  const supportWhatsAppUrl = buildWhatsAppUrl(
    supportPhone,
    `Habari ${settings.businessName || ''}, nahitaji msaada kuhusu ${
      selectedShop ? `duka la ${selectedShop.name}` : 'bidhaa na oda'
    }.`
  );

  // Products available inside the currently selected shop (or all if none chosen)
  const pickerPool = useMemo(() => {
    const base = selectedShopId
      ? publicProducts.filter(p => p.shopId === selectedShopId)
      : publicProducts;
    return base.length > 0 ? base : publicProducts;
  }, [publicProducts, selectedShopId]);

  const filteredChangeCandidates = useMemo(() => {
    const q = changeSearch.trim().toLowerCase();
    return pickerPool
      .filter(p => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.variation || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q)
        );
      })
      .slice(0, 30);
  }, [pickerPool, changeSearch]);

  const filteredAddCandidates = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    return pickerPool
      .filter(p => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.variation || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q)
        );
      })
      .slice(0, 30);
  }, [pickerPool, addSearch]);

  const draftTotal = draftItems.reduce((sum, i) => sum + i.lineTotal, 0);
  const draftUnits = draftItems.reduce((sum, i) => sum + i.quantity, 0);

  const handleResetChat = () => {
    setMessages([]);
    setInputText('');
    setSelectedShopId(null);
    setDraftItems([]);
    setIsPreviewOpen(false);
    setShowCheckoutForm(false);
    setChangingRowId(null);
    setIsAddingProduct(false);
    setCheckoutError('');
    inputRef.current?.focus();
  };

  const mergeMatchedItemsIntoDraft = (
    incoming: Array<{
      productId: string;
      shopId: string;
      shopName: string;
      productName: string;
      variation?: string;
      sku?: string;
      sellingPrice: number;
      unit: string;
      quantity: number;
    }>
  ) => {
    if (incoming.length === 0) return;
    setDraftItems(prev => {
      const next = [...prev];
      for (const item of incoming) {
        const idx = next.findIndex(existing => existing.productId === item.productId);
        const qty = Math.max(1, Number(item.quantity) || 1);
        const price = Math.max(0, Number(item.sellingPrice) || 0);
        if (idx >= 0) {
          const updatedQty = next[idx].quantity + qty;
          next[idx] = {
            ...next[idx],
            quantity: updatedQty,
            sellingPrice: price,
            lineTotal: updatedQty * price,
          };
        } else {
          next.push({
            id: generateUUID(),
            productId: item.productId,
            productName: item.productName,
            variation: item.variation,
            sku: item.sku,
            unit: item.unit || 'pcs',
            sellingPrice: price,
            quantity: qty,
            lineTotal: qty * price,
            shopId: item.shopId,
            shopName: item.shopName,
          });
        }
      }
      return next;
    });
  };

  const sendMessage = async (rawText: string, overrideShopId?: string | null) => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    const effectiveShopId = overrideShopId !== undefined ? overrideShopId : selectedShopId;

    const userMsg: ChatMessage = {
      id: generateUUID(),
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg]
      .filter(m => !m.error)
      .map(m => ({ role: m.role, text: m.text }));

    setMessages(prev => [...prev, userMsg]);
    setInputText('');
    setIsSending(true);

    try {
      const res = await sendCustomerOrderChat({
        message: trimmed,
        history: nextHistory,
        shops: shops.map(s => ({
          id: s.id,
          name: s.name,
          address: s.address,
          phone: s.phone,
        })),
        products: publicProducts,
        selectedShopId: effectiveShopId,
        currentDraftItems: draftItems.map(i => ({
          productId: i.productId,
          productName: i.productName,
          quantity: i.quantity,
          sellingPrice: i.sellingPrice,
        })),
        settings: {
          businessName: settings.businessName,
          phone: settings.phone,
          email: settings.email,
          currencySymbol: currency,
        },
      });

      // Lock in detected shop if user named one (e.g., "nataka kuweka oder Kariakoo1")
      if (res.detectedShopId) {
        setSelectedShopId(res.detectedShopId);
      }

      // If AI matched products, merge into the editable order table
      const hasMatched = Array.isArray(res.matchedItems) && res.matchedItems.length > 0;
      if (hasMatched) {
        mergeMatchedItemsIntoDraft(res.matchedItems);
        // Infer shop from first matched item if none selected yet
        if (!effectiveShopId && !res.detectedShopId && res.matchedItems[0]?.shopId) {
          setSelectedShopId(res.matchedItems[0].shopId);
        }
      }

      const aiMsg: ChatMessage = {
        id: generateUUID(),
        role: 'assistant',
        text: res.reply,
        timestamp: new Date().toISOString(),
        showShopOptions: res.showShopOptions && !res.detectedShopId && shops.length > 0,
        showContactActions: res.showContactActions,
        showOrderTable: hasMatched,
        priceInquiryProducts: res.priceInquiryProducts || [],
        suggestions: res.suggestions || [],
      };

      setMessages(prev => [...prev, aiMsg]);
    } catch (err: any) {
      const errorText =
        err?.message || 'Could not reach the AI assistant right now. Please try again.';
      setMessages(prev => [
        ...prev,
        {
          id: generateUUID(),
          role: 'assistant',
          text: errorText,
          timestamp: new Date().toISOString(),
          showContactActions: true,
          error: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleChooseShop = (shop: Shop) => {
    setSelectedShopId(shop.id);
    // Hide shop option buttons on older messages so UI stays tidy
    setMessages(prev => [
      ...prev.map(m => (m.showShopOptions ? { ...m, showShopOptions: false } : m)),
      {
        id: generateUUID(),
        role: 'user',
        text: shop.name,
        timestamp: new Date().toISOString(),
      },
      {
        id: generateUUID(),
        role: 'assistant',
        text: `Sawa! Umechagua duka la ${shop.name}. Tafadhali nitajie bidhaa unazohitaji (na idadi yake kama unajua) ili nikuandalie jedwali la oda.`,
        timestamp: new Date().toISOString(),
        suggestions: ['Onyesha bidhaa zilizopo', 'Nataka msaada WhatsApp'],
      },
    ]);
    inputRef.current?.focus();
  };

  const handleQuickAddFromPriceList = (item: AIOrderPriceInquiryItem) => {
    if (!selectedShopId && item.shopId) {
      setSelectedShopId(item.shopId);
    }
    mergeMatchedItemsIntoDraft([{ ...item, quantity: 1 }]);
    addToast({
      type: 'success',
      title: 'Added to Order Table',
      description: `${item.productName} added to your draft order.`,
    });
  };

  const updateRowQty = (rowId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setDraftItems(prev => prev.filter(i => i.id !== rowId));
      return;
    }
    setDraftItems(prev =>
      prev.map(i =>
        i.id === rowId
          ? { ...i, quantity: nextQty, lineTotal: nextQty * i.sellingPrice }
          : i
      )
    );
  };

  const swapRowProduct = (rowId: string, newProdId: string) => {
    const prod = publicProducts.find(p => p.id === newProdId);
    if (!prod) return;
    setDraftItems(prev =>
      prev.map(i => {
        if (i.id !== rowId) return i;
        return {
          ...i,
          productId: prod.id,
          productName: prod.name,
          variation: prod.variation,
          sku: prod.sku,
          unit: prod.unit,
          sellingPrice: prod.sellingPrice,
          lineTotal: i.quantity * prod.sellingPrice,
          shopId: prod.shopId,
          shopName: prod.shopName,
        };
      })
    );
    setChangingRowId(null);
    setChangeSearch('');
  };

  const addProductToDraft = (prodId: string) => {
    const prod = publicProducts.find(p => p.id === prodId);
    if (!prod) return;
    mergeMatchedItemsIntoDraft([{ ...prod, quantity: 1 }]);
    if (!selectedShopId) {
      setSelectedShopId(prod.shopId);
    }
    setIsAddingProduct(false);
    setAddSearch('');
  };

  const handleOpenAIPreview = () => {
    setCheckoutError('');
    if (draftItems.length === 0) {
      setCheckoutError('Ongeza angalau bidhaa moja kwanza.');
      return;
    }
    setIsPreviewOpen(true);
  };

  const handleCompleteDraftOrder = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setCheckoutError('');

    if (draftItems.length === 0) {
      setCheckoutError('Ongeza angalau bidhaa moja kwanza.');
      setIsPreviewOpen(false);
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setCheckoutError('Tafadhali jaza jina kamili na namba ya simu.');
      return;
    }

    const uniqueShopIds = Array.from(new Set(draftItems.map(i => i.shopId)));
    const primaryShopId = selectedShopId || uniqueShopIds[0] || '';
    const primaryShopName =
      uniqueShopIds.length === 1
        ? shopMap.get(primaryShopId)?.name || draftItems[0].shopName
        : uniqueShopIds.map(id => shopMap.get(id)?.name || 'Shop').join(', ');

    if (isSubmittingOrder) return;
    setIsSubmittingOrder(true);
    try {
      const { order: created, synced, syncError } = await CustomerOrderService.createOrderAsync({
        shopId: primaryShopId,
        shopName: primaryShopName,
        customerName,
        customerPhone,
        customerLocation,
        notes: orderNotes,
        source: 'AI_CHAT',
        items: draftItems,
        currencySymbol: currency,
        currentUser,
      });

      setMessages(prev => [
        ...prev,
        {
          id: generateUUID(),
          role: 'assistant',
          text: synced
            ? `Asante sana ${created.customerName}! Oda yako (${created.orderNumber}) ya duka la ${created.shopName} imetumwa na imehifadhiwa kwenye mfumo na Oda Zote.`
            : `Asante sana ${created.customerName}! Oda yako (${created.orderNumber}) imehifadhiwa kwenye simu yako, lakini haikuweza kufikia seva kwa sasa.`,
          timestamp: new Date().toISOString(),
          completedOrder: created,
          showContactActions: true,
        },
      ]);

      // Remember Taarifa za Mteja — only clear draftItems & close preview
      setDraftItems([]);
      setShowCheckoutForm(false);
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

  const handleDeleteAIDraftFromPreview = () => {
    setDraftItems([]);
    setIsPreviewOpen(false);
    setShowCheckoutForm(false);
    addToast({
      type: 'info',
      title: 'Oda Imefutwa',
      description: 'Rasimu ya oda imeondolewa.',
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(inputText);
    }
  };

  // Suppress unused import notice if Product isn't needed directly
  const _checkType: Product | null = null;
  void _checkType;

  if (isPreviewOpen && draftItems.length > 0) {
    const uniqueShopIds = Array.from(new Set(draftItems.map(i => i.shopId)));
    const primaryShopId = selectedShopId || uniqueShopIds[0] || '';
    const previewShopName =
      uniqueShopIds.length === 1
        ? shopMap.get(primaryShopId)?.name || draftItems[0].shopName
        : uniqueShopIds.map(id => shopMap.get(id)?.name || 'Shop').join(', ');

    return (
      <OrderPreviewPage
        businessName={settings.businessName || 'Duka'}
        shopName={previewShopName}
        currency={currency}
        items={draftItems}
        customerName={customerName}
        customerPhone={customerPhone}
        customerLocation={customerLocation}
        orderNotes={orderNotes}
        sourceLabel="Oda na AI"
        onUpdateCustomerDetails={patch => {
          if (patch.customerName !== undefined) setCustomerName(patch.customerName);
          if (patch.customerPhone !== undefined) setCustomerPhone(patch.customerPhone);
          if (patch.customerLocation !== undefined) setCustomerLocation(patch.customerLocation);
          if (patch.orderNotes !== undefined) setOrderNotes(patch.orderNotes);
        }}
        onSendOrder={() => handleCompleteDraftOrder()}
        onEditOrder={() => setIsPreviewOpen(false)}
        onDeleteOrder={handleDeleteAIDraftFromPreview}
        isSending={isSubmittingOrder}
      />
    );
  }

  return (
    <div
      id="order-with-ai-page"
      className="flex-1 flex flex-col bg-slate-950 text-slate-100 overflow-hidden"
    >
      {/* Clean Chat Header */}
      <header className="shrink-0 bg-slate-900/95 border-b border-slate-800 px-4 sm:px-6 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              id="ai-back-to-catalog-btn"
              onClick={onBackToCatalog}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Weka Oda</span>
            </button>

            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-white truncate">
                Oda na AI
              </h1>
              {selectedShop && (
                <p className="text-xs text-slate-400 truncate">
                  Duka: {selectedShop.name}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={supportWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={onViewOrdersList}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">Oda Zote</span>
              <span>({activeOrdersCount})</span>
            </button>

            <button
              type="button"
              onClick={handleResetChat}
              title="Anza upya"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Chat Transcript */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 flex flex-col">
        <div className="max-w-4xl w-full mx-auto space-y-6 flex-1 flex flex-col">
          {/* Minimal Quick-Start Prompts at Bottom (no instructions) */}
          {messages.length === 0 && (
            <div className="mt-auto pt-8 flex flex-wrap items-center justify-center gap-2.5 max-w-2xl mx-auto">
              {[
                'Habari',
                'Hi',
                'Nataka kuweka oda',
              ].map(prompt => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-sm text-slate-200 transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Messages */}
          {messages.map(msg => {
            const isUser = msg.role === 'user';

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-2.5`}
              >
                {/* Bubble */}
                <div
                  className={`max-w-[92%] sm:max-w-[80%] px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-line ${
                    isUser
                      ? 'bg-emerald-600 text-white rounded-br-sm'
                      : msg.error
                      ? 'bg-rose-950/50 border border-rose-800/70 text-rose-200 rounded-bl-sm'
                      : 'bg-slate-900 border border-slate-800 text-slate-100 rounded-bl-sm'
                  }`}
                >
                  {msg.error && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-300 mb-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Assistant Error</span>
                    </div>
                  )}
                  {msg.text}
                </div>

                {/* Shop Selection Options (only when user didn't already mention a shop) */}
                {!isUser && msg.showShopOptions && shops.length > 0 && (
                  <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {shops.map(shop => (
                      <button
                        key={shop.id}
                        type="button"
                        onClick={() => handleChooseShop(shop)}
                        className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/60 text-left transition-colors cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-emerald-400 shrink-0">
                          <Store className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{shop.name}</p>
                          {(shop.address || shop.phone) && (
                            <p className="text-xs text-slate-400 truncate">
                              {[shop.address, shop.phone].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Price Inquiry Cards (Selling Price ONLY) */}
                {!isUser &&
                  msg.priceInquiryProducts &&
                  msg.priceInquiryProducts.length > 0 && (
                    <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-950/60 border-b border-slate-800 text-xs font-medium text-slate-400">
                        Bei za Bidhaa
                      </div>
                      <div className="divide-y divide-slate-800/70">
                        {msg.priceInquiryProducts.map(item => (
                          <div
                            key={`${msg.id}-${item.productId}`}
                            className="flex items-center justify-between gap-3 px-4 py-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-white truncate">
                                {item.productName}
                                {item.variation ? (
                                  <span className="text-slate-400 font-normal">
                                    {' '}
                                    ({item.variation})
                                  </span>
                                ) : null}
                              </p>
                              <p className="text-xs text-slate-400">
                                {item.shopName} · per {item.unit}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                                {formatCurrency(item.sellingPrice, currency)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleQuickAddFromPriceList(item)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-600 text-slate-100 hover:text-white text-xs font-medium transition-colors cursor-pointer"
                              >
                                + Add
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Completed Order Receipt Card */}
                {!isUser && msg.completedOrder && (
                  <div className="w-full max-w-2xl bg-slate-900 border border-emerald-500/40 rounded-xl p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                        <div>
                          <p className="text-sm font-semibold text-white">
                            Order Saved — {msg.completedOrder.orderNumber}
                          </p>
                          <p className="text-xs text-slate-400">
                            {msg.completedOrder.shopName} · {msg.completedOrder.customerName} ·{' '}
                            {msg.completedOrder.customerPhone}
                          </p>
                        </div>
                      </div>
                      <p className="font-mono text-base font-semibold text-emerald-400 tabular-nums shrink-0">
                        {formatCurrency(msg.completedOrder.total, msg.completedOrder.currencySymbol)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={onViewOrdersList}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <ClipboardList className="w-3.5 h-3.5" />
                        <span>Oda Zote</span>
                      </button>
                      <a
                        href={buildWhatsAppUrl(
                          supportPhone,
                          buildOrderWhatsAppMessage(msg.completedOrder)
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Send via WhatsApp</span>
                      </a>
                    </div>
                  </div>
                )}

                {/* Direct Contact / WhatsApp Actions */}
                {!isUser && msg.showContactActions && !msg.completedOrder && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <a
                      href={supportWhatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-emerald-400 text-xs font-medium transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Chat on WhatsApp</span>
                    </a>
                    {supportPhone && (
                      <a
                        href={`tel:${supportPhone}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-medium transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        <span>Call {supportPhone}</span>
                      </a>
                    )}
                  </div>
                )}

                {/* Quick Reply Suggestions */}
                {!isUser && msg.suggestions && msg.suggestions.length > 0 && !isSending && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {msg.suggestions.map(sug => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => sendMessage(sug)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* INTERACTIVE IN-CHAT PRODUCTS ORDER TABLE */}
          {draftItems.length > 0 && (
            <section
              id="ai-order-products-table"
              className="bg-slate-900 border border-slate-700 rounded-xl overflow-hidden shadow-lg"
            >
              <div className="px-5 py-3.5 bg-slate-950/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">Machaguo Yako</h3>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {selectedShop ? `${selectedShop.name} · ` : ''}
                    {draftUnits} {draftUnits === 1 ? 'unit' : 'units'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingProduct(prev => !prev);
                    setAddSearch('');
                    setChangingRowId(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-400 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ongeza Bidhaa</span>
                </button>
              </div>

              {/* Add Product Inline Search Drawer */}
              {isAddingProduct && (
                <div className="p-4 bg-slate-950 border-b border-slate-800 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        autoFocus
                        value={addSearch}
                        onChange={e => setAddSearch(e.target.value)}
                        placeholder={`Search products${
                          selectedShop ? ` in ${selectedShop.name}` : ''
                        }...`}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAddingProduct(false)}
                      className="p-2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-800/70">
                    {filteredAddCandidates.length === 0 ? (
                      <p className="text-xs text-slate-500 py-3 text-center">No matching products</p>
                    ) : (
                      filteredAddCandidates.map(cand => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => addProductToDraft(cand.id)}
                          className="w-full flex items-center justify-between gap-3 py-2 px-2 hover:bg-slate-900 rounded text-left cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-100 truncate">
                              {cand.name}
                              {cand.variation ? ` (${cand.variation})` : ''}
                            </p>
                            <p className="text-[11px] text-slate-500">{cand.shopName}</p>
                          </div>
                          <span className="font-mono text-xs font-semibold text-emerald-400 shrink-0 tabular-nums">
                            {formatCurrency(cand.sellingPrice, currency)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Editable Products Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400 bg-slate-950/40">
                      <th className="py-2.5 px-4 font-medium">Bidhaa</th>
                      <th className="py-2.5 px-3 font-medium text-right">Bei</th>
                      <th className="py-2.5 px-3 font-medium text-center">Idadi</th>
                      <th className="py-2.5 px-4 font-medium text-right">Jumla</th>
                      <th className="py-2.5 px-3 font-medium text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {draftItems.map(item => (
                      <React.Fragment key={item.id}>
                        <tr className="hover:bg-slate-800/25">
                          <td className="py-3 px-4">
                            <div className="font-medium text-white">
                              {item.productName}
                              {item.variation ? (
                                <span className="text-slate-400 font-normal">
                                  {' '}
                                  ({item.variation})
                                </span>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[11px] text-slate-500">{item.shopName}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setChangingRowId(changingRowId === item.id ? null : item.id);
                                  setChangeSearch('');
                                  setIsAddingProduct(false);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>Change product</span>
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-slate-300 tabular-nums whitespace-nowrap">
                            {formatCurrency(item.sellingPrice, currency)}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center justify-center">
                              <div className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity for ${item.productName}`}
                                  onClick={() => updateRowQty(item.id, item.quantity - 1)}
                                  className="px-2 py-1.5 text-slate-300 hover:bg-slate-800 cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  value={item.quantity}
                                  onChange={e =>
                                    updateRowQty(
                                      item.id,
                                      Math.max(1, parseInt(e.target.value, 10) || 1)
                                    )
                                  }
                                  className="w-12 bg-transparent text-center font-mono text-xs font-semibold text-white focus:outline-none tabular-nums"
                                />
                                <button
                                  type="button"
                                  aria-label={`Increase quantity for ${item.productName}`}
                                  onClick={() => updateRowQty(item.id, item.quantity + 1)}
                                  className="px-2 py-1.5 text-slate-300 hover:bg-slate-800 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                            {formatCurrency(item.lineTotal, currency)}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              aria-label={`Remove ${item.productName}`}
                              onClick={() => updateRowQty(item.id, 0)}
                              className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>

                        {/* Inline Change Product Picker Row */}
                        {changingRowId === item.id && (
                          <tr className="bg-slate-950/90">
                            <td colSpan={5} className="p-4 space-y-2.5">
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  autoFocus
                                  value={changeSearch}
                                  onChange={e => setChangeSearch(e.target.value)}
                                  placeholder="Search replacement product..."
                                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => setChangingRowId(null)}
                                  className="px-3 py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                              <div className="max-h-44 overflow-y-auto divide-y divide-slate-800/70">
                                {filteredChangeCandidates.length === 0 ? (
                                  <p className="text-xs text-slate-500 py-2 text-center">
                                    No matching products
                                  </p>
                                ) : (
                                  filteredChangeCandidates.map(cand => (
                                    <button
                                      key={cand.id}
                                      type="button"
                                      onClick={() => swapRowProduct(item.id, cand.id)}
                                      className="w-full flex items-center justify-between gap-3 py-2 px-2 hover:bg-slate-900 rounded text-left cursor-pointer"
                                    >
                                      <span className="text-xs text-slate-200 truncate">
                                        {cand.name}
                                        {cand.variation ? ` (${cand.variation})` : ''} —{' '}
                                        <span className="text-slate-500">{cand.shopName}</span>
                                      </span>
                                      <span className="font-mono text-xs text-emerald-400 shrink-0 tabular-nums">
                                        {formatCurrency(cand.sellingPrice, currency)}
                                      </span>
                                    </button>
                                  ))
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Table Footer & Inline Checkout */}
              <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-950/60 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm text-slate-400">Jumla</span>
                  <span className="text-lg font-semibold text-white font-mono tabular-nums">
                    {formatCurrency(draftTotal, currency)}
                  </span>
                </div>

                {!showCheckoutForm ? (
                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setDraftItems([])}
                      className="px-4 py-2 rounded-lg text-xs text-slate-400 hover:text-rose-300 hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      Futa
                    </button>
                    <button
                      type="button"
                      id="ai-order-complete-btn"
                      onClick={handleOpenAIPreview}
                      className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Tazama Oda
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={handleCompleteDraftOrder}
                    className="pt-4 border-t border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-slate-200">
                        Taarifa za Mteja
                      </h4>
                      <button
                        type="button"
                        onClick={() => setShowCheckoutForm(false)}
                        className="text-xs text-slate-400 hover:text-white cursor-pointer"
                      >
                        Ghairi
                      </button>
                    </div>

                    {checkoutError && (
                      <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-800/60 rounded-lg px-3 py-2">
                        {checkoutError}
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={e => setCustomerName(e.target.value)}
                        placeholder="Jina kamili *"
                        className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={e => setCustomerPhone(e.target.value)}
                        placeholder="Simu (mf. 0712...) *"
                        className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={customerLocation}
                        onChange={e => setCustomerLocation(e.target.value)}
                        placeholder="Mahali / eneo (hiari)"
                        className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="text"
                        value={orderNotes}
                        onChange={e => setOrderNotes(e.target.value)}
                        placeholder="Maelekezo (hiari)"
                        className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        id="ai-order-submit-final-btn"
                        className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer"
                      >
                        Kamilisha Oda
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </section>
          )}

          {/* Typing Indicator */}
          {isSending && (
            <div className="flex items-center gap-2 text-xs text-slate-400 px-1">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              <span>Assistant is replying...</span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Chat Composer */}
      <div className="shrink-0 bg-slate-900/95 border-t border-slate-800 px-4 sm:px-6 py-3 safe-bottom">
        <div className="max-w-4xl mx-auto flex flex-col gap-2">
          {selectedShop && (
            <div className="flex items-center justify-between text-xs text-slate-400 px-1">
              <span>
                Ordering from <span className="text-slate-200 font-medium">{selectedShop.name}</span>
              </span>
              <button
                type="button"
                onClick={() => setSelectedShopId(null)}
                className="text-slate-400 hover:text-white underline underline-offset-4 cursor-pointer"
              >
                Switch shop
              </button>
            </div>
          )}

          <form
            onSubmit={e => {
              e.preventDefault();
              sendMessage(inputText);
            }}
            className="flex items-end gap-2.5"
          >
            <textarea
              ref={inputRef}
              id="ai-order-chat-input"
              rows={1}
              value={inputText}
              onChange={e => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Habari, Hi..."
              className="flex-1 bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none resize-none max-h-32"
            />
            <button
              type="submit"
              id="ai-order-send-btn"
              disabled={!inputText.trim() || isSending}
              aria-label="Send message"
              className="p-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
