import { db } from '../db/storage';
import {
  CustomerOrder,
  CustomerOrderItem,
  CustomerOrderSource,
  CustomerOrderStatus,
  Product,
  Shop,
  User,
} from '../types';
import { generateUUID } from '../utils/crypto';
import { formatCurrency } from '../utils/formatters';
import { CloudflareApi } from './cloudflareApi';

export interface PublicProductView {
  id: string;
  shopId: string;
  shopName: string;
  name: string;
  variation?: string;
  sku: string;
  categoryId: string;
  categoryName: string;
  sellingPrice: number; // Strictly selling price only (no purchase price / cost / margin)
  unit: string;
  currentStock: number;
  imageUrl?: string;
}

export function generateOrderNumber(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate()
  ).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `ORD-${ymd}-${rand}`;
}

export function sanitizePhoneForWhatsApp(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  // Normalize local Tanzanian numbers starting with 0 to 255
  if (digits.length === 10 && digits.startsWith('0')) {
    return `255${digits.slice(1)}`;
  }
  return digits;
}

export function buildWhatsAppUrl(phone: string | undefined, message: string): string {
  const clean = sanitizePhoneForWhatsApp(phone);
  const encoded = encodeURIComponent(message);
  if (!clean) {
    return `https://wa.me/?text=${encoded}`;
  }
  return `https://wa.me/${clean}?text=${encoded}`;
}

export function buildOrderWhatsAppMessage(order: CustomerOrder): string {
  const lines = order.items.map(
    (item, idx) =>
      `${idx + 1}. ${item.productName}${item.variation ? ` (${item.variation})` : ''} — ${
        item.quantity
      } ${item.unit} × ${formatCurrency(item.sellingPrice, order.currencySymbol)} = ${formatCurrency(
        item.lineTotal,
        order.currencySymbol
      )}`
  );
  return [
    `Habari, naweka Oda mpya:`,
    `Order: ${order.orderNumber}`,
    `Duka: ${order.shopName}`,
    `Mteja: ${order.customerName} (${order.customerPhone})`,
    order.customerLocation ? `Mahali: ${order.customerLocation}` : '',
    '',
    `Bidhaa:`,
    ...lines,
    '',
    `Jumla: ${formatCurrency(order.total, order.currencySymbol)}`,
    order.notes ? `Maelezo: ${order.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function toPublicProduct(
  product: Product,
  shopName: string,
  categoryName: string
): PublicProductView {
  return {
    id: product.id,
    shopId: product.shopId,
    shopName,
    name: product.name,
    variation: product.variation,
    sku: product.sku,
    categoryId: product.categoryId,
    categoryName,
    sellingPrice: Number(product.sellingPrice) || 0,
    unit: product.unit || 'pcs',
    currentStock: Number(product.currentStock) || 0,
    imageUrl: product.imageUrl,
  };
}

export function createOrderItemFromProduct(
  product: Product,
  shop: Shop | undefined,
  quantity: number
): CustomerOrderItem {
  const safeQty = Math.max(1, Number(quantity) || 1);
  const price = Number(product.sellingPrice) || 0;
  return {
    id: generateUUID(),
    productId: product.id,
    productName: product.name,
    variation: product.variation,
    sku: product.sku,
    unit: product.unit || 'pcs',
    sellingPrice: price,
    quantity: safeQty,
    lineTotal: price * safeQty,
    shopId: product.shopId,
    shopName: shop?.name || 'Shop',
  };
}

export const CUSTOMER_PROFILE_STORAGE_KEY = 'gmeck_customer_order_profile_v1';
export const CATALOG_ORDER_DRAFT_KEY = 'gmeck_customer_order_draft_v1';
export const AI_ORDER_DRAFT_KEY = 'gmeck_customer_ai_draft_v1';
export const SELECTED_SHOP_STORAGE_KEY = 'gmeck_customer_selected_shop_v1';

export interface SavedCustomerProfile {
  customerName: string;
  customerPhone: string;
  customerLocation: string;
  orderNotes: string;
}

export interface CatalogOrderDraft {
  cart: CustomerOrderItem[];
  shopFilter: string;
  categoryFilter: string;
  viewMode: 'catalog' | 'preview';
}

export interface SavedAIChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  showShopOptions?: boolean;
  showContactActions?: boolean;
  showOrderTable?: boolean;
  priceInquiryProducts?: Array<{
    productId: string;
    shopId: string;
    shopName: string;
    productName: string;
    variation?: string;
    sku?: string;
    sellingPrice: number;
    unit: string;
    currentStock: number;
  }>;
  suggestions?: string[];
  completedOrder?: CustomerOrder;
  error?: boolean;
}

export interface AIOrderDraft {
  messages: SavedAIChatMessage[];
  selectedShopId: string | null;
  draftItems: CustomerOrderItem[];
  viewMode: 'chat' | 'preview';
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedCustomerProfile(): SavedCustomerProfile {
  return safeReadJson<SavedCustomerProfile>(CUSTOMER_PROFILE_STORAGE_KEY, {
    customerName: '',
    customerPhone: '',
    customerLocation: '',
    orderNotes: '',
  });
}

export function saveCustomerProfile(profile: Partial<SavedCustomerProfile>): void {
  const current = loadSavedCustomerProfile();
  safeWriteJson(CUSTOMER_PROFILE_STORAGE_KEY, {
    ...current,
    ...profile,
  });
}

export function loadSavedSelectedShop(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'ALL';
    const saved = window.localStorage.getItem(SELECTED_SHOP_STORAGE_KEY);
    return saved && saved.trim() ? saved.trim() : 'ALL';
  } catch {
    return 'ALL';
  }
}

export function saveSelectedShop(shopId: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SELECTED_SHOP_STORAGE_KEY, shopId || 'ALL');
  } catch {
    // Ignore storage errors
  }
}

export function loadCatalogOrderDraft(): CatalogOrderDraft {
  const rememberedShop = loadSavedSelectedShop();
  const draft = safeReadJson<CatalogOrderDraft>(CATALOG_ORDER_DRAFT_KEY, {
    cart: [],
    shopFilter: rememberedShop,
    categoryFilter: 'ALL',
    viewMode: 'catalog',
  });
  return {
    ...draft,
    shopFilter: rememberedShop !== 'ALL' ? rememberedShop : draft.shopFilter || 'ALL',
  };
}

export function saveCatalogOrderDraft(draft: CatalogOrderDraft): void {
  safeWriteJson(CATALOG_ORDER_DRAFT_KEY, draft);
}

export function loadAIOrderDraft(): AIOrderDraft {
  return safeReadJson<AIOrderDraft>(AI_ORDER_DRAFT_KEY, {
    messages: [],
    selectedShopId: null,
    draftItems: [],
    viewMode: 'chat',
  });
}

export function saveAIOrderDraft(draft: AIOrderDraft): void {
  safeWriteJson(AI_ORDER_DRAFT_KEY, draft);
}

export const CustomerOrderService = {
  getAll(): CustomerOrder[] {
    return [...db.getCustomerOrders()].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  },

  createOrder(params: {
    shopId: string;
    shopName: string;
    customerName: string;
    customerPhone: string;
    customerLocation?: string;
    notes?: string;
    source: CustomerOrderSource;
    items: CustomerOrderItem[];
    currencySymbol?: string;
    currentUser?: User | null;
  }): CustomerOrder {
    const now = new Date().toISOString();
    const cleanItems: CustomerOrderItem[] = params.items.map(it => {
      const qty = Math.max(1, Number(it.quantity) || 1);
      const price = Math.max(0, Number(it.sellingPrice) || 0);
      return {
        ...it,
        id: it.id || generateUUID(),
        sellingPrice: price,
        quantity: qty,
        lineTotal: qty * price,
      };
    });
    const subtotal = cleanItems.reduce((sum, it) => sum + it.lineTotal, 0);
    const order: CustomerOrder = {
      id: generateUUID(),
      orderNumber: generateOrderNumber(),
      shopId: params.shopId,
      shopName: params.shopName,
      customerName: params.customerName.trim(),
      customerPhone: params.customerPhone.trim(),
      customerLocation: params.customerLocation?.trim() || undefined,
      notes: params.notes?.trim() || undefined,
      source: params.source,
      status: 'PENDING',
      items: cleanItems,
      subtotal,
      total: subtotal,
      currencySymbol: params.currencySymbol || db.getSettings().currencySymbol || 'TSh',
      stockDeducted: false,
      createdByUserId: params.currentUser?.id,
      createdByName: params.currentUser?.name,
      createdAt: now,
      updatedAt: now,
    };

    db.addCustomerOrder(order);

    // Immediately persist to Cloudflare D1 backend tables (order_customers, customer_orders, customer_order_items)
    if (CloudflareApi.isOnline()) {
      CloudflareApi.createCustomerOrder(order)
        .then(res => {
          if (res?.order?.id) {
            db.addCustomerOrder(res.order as CustomerOrder);
          }
        })
        .catch(err => {
          console.warn('[CustomerOrderService] Failed to sync order to D1:', err?.message || err);
        });
    }

    return order;
  },

  async createOrderAsync(params: {
    shopId: string;
    shopName: string;
    customerName: string;
    customerPhone: string;
    customerLocation?: string;
    notes?: string;
    source: CustomerOrderSource;
    items: CustomerOrderItem[];
    currencySymbol?: string;
    currentUser?: User | null;
  }): Promise<{ order: CustomerOrder; synced: boolean; syncError?: string }> {
    const now = new Date().toISOString();
    const cleanItems: CustomerOrderItem[] = params.items.map(it => {
      const qty = Math.max(1, Number(it.quantity) || 1);
      const price = Math.max(0, Number(it.sellingPrice) || 0);
      return {
        ...it,
        id: it.id || generateUUID(),
        sellingPrice: price,
        quantity: qty,
        lineTotal: qty * price,
      };
    });
    const subtotal = cleanItems.reduce((sum, it) => sum + it.lineTotal, 0);
    const localOrder: CustomerOrder = {
      id: generateUUID(),
      orderNumber: generateOrderNumber(),
      shopId: params.shopId,
      shopName: params.shopName,
      customerName: params.customerName.trim(),
      customerPhone: params.customerPhone.trim(),
      customerLocation: params.customerLocation?.trim() || undefined,
      notes: params.notes?.trim() || undefined,
      source: params.source,
      status: 'PENDING',
      items: cleanItems,
      subtotal,
      total: subtotal,
      currencySymbol: params.currencySymbol || db.getSettings().currencySymbol || 'TSh',
      stockDeducted: false,
      createdByUserId: params.currentUser?.id,
      createdByName: params.currentUser?.name,
      createdAt: now,
      updatedAt: now,
    };

    // Save locally first so order is never lost even if offline
    db.addCustomerOrder(localOrder);

    try {
      const res = await CloudflareApi.createCustomerOrder(localOrder);
      if (res?.order?.id) {
        const serverOrder = res.order as CustomerOrder;
        db.addCustomerOrder(serverOrder);
        return { order: serverOrder, synced: true };
      }
      return { order: localOrder, synced: true };
    } catch (err: any) {
      const syncError = err?.message || 'Could not reach server';
      console.warn('[CustomerOrderService] D1 createOrder failed:', syncError);
      return { order: localOrder, synced: false, syncError };
    }
  },

  async syncOrdersFromCloud(phone?: string): Promise<{
    success: boolean;
    orders: CustomerOrder[];
    error?: string;
  }> {
    try {
      const cleanPhone = (phone || '').trim();
      const hasToken = Boolean(CloudflareApi.getToken());
      if (!cleanPhone && !hasToken) {
        return { success: false, orders: this.getAll(), error: 'Phone number required' };
      }

      const res = await CloudflareApi.getCustomerOrders(
        cleanPhone ? { phone: cleanPhone } : {}
      );
      const serverOrders = Array.isArray(res?.orders) ? (res.orders as CustomerOrder[]) : [];

      if (serverOrders.length > 0) {
        // Merge server orders cleanly (server wins on matching id)
        const byId = new Map<string, CustomerOrder>();
        for (const existing of db.getCustomerOrders()) {
          byId.set(existing.id, existing);
        }
        for (const srv of serverOrders) {
          byId.set(srv.id, srv);
        }
        const merged = Array.from(byId.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        db.saveCustomerOrders(merged);
        return { success: true, orders: merged };
      }

      return { success: true, orders: this.getAll() };
    } catch (err: any) {
      return {
        success: false,
        orders: this.getAll(),
        error: err?.message || 'Failed to sync orders',
      };
    }
  },

  async syncCustomerProfileToCloud(profile: SavedCustomerProfile): Promise<void> {
    if (!profile.customerPhone?.trim() || !CloudflareApi.isOnline()) return;
    try {
      await CloudflareApi.upsertOrderCustomer({
        customerName: profile.customerName?.trim() || 'Mteja',
        customerPhone: profile.customerPhone.trim(),
        customerLocation: profile.customerLocation?.trim() || undefined,
        defaultNotes: profile.orderNotes?.trim() || undefined,
      });
    } catch (err: any) {
      console.warn('[CustomerOrderService] Failed to sync customer profile:', err?.message || err);
    }
  },

  updateStatus(
    orderId: string,
    status: CustomerOrderStatus,
    actor?: User | null
  ): void {
    const existing = db.getCustomerOrders().find(o => o.id === orderId);
    const now = new Date().toISOString();
    const patch: Partial<CustomerOrder> = { status };

    if (status === 'CONFIRMED' && !existing?.confirmedAt) {
      patch.confirmedAt = now;
      if (actor?.name) patch.confirmedByName = actor.name;
    }

    // Never deduct stock while PENDING. Only deduct once when an Admin confirms the order.
    const shouldDeductStock =
      existing &&
      !existing.stockDeducted &&
      (status === 'CONFIRMED' || status === 'READY' || status === 'COMPLETED');

    const shouldRestoreStock =
      existing && Boolean(existing.stockDeducted) && status === 'CANCELLED';

    if (shouldDeductStock && existing) {
      const qtyByProduct = new Map<string, number>();
      for (const item of existing.items) {
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (qty <= 0) continue;
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + qty);
      }

      if (qtyByProduct.size > 0) {
        const updatedProducts = db.getProducts().map(prod => {
          const deductQty = qtyByProduct.get(prod.id);
          if (!deductQty) return prod;
          const nextStock = Math.max(0, (Number(prod.currentStock) || 0) - deductQty);
          return { ...prod, currentStock: nextStock, updatedAt: now };
        });
        db.saveProducts(updatedProducts);
      }

      patch.stockDeducted = true;
      patch.stockDeductedAt = now;
    } else if (shouldRestoreStock && existing) {
      const qtyByProduct = new Map<string, number>();
      for (const item of existing.items) {
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (qty <= 0) continue;
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + qty);
      }

      if (qtyByProduct.size > 0) {
        const updatedProducts = db.getProducts().map(prod => {
          const restoreQty = qtyByProduct.get(prod.id);
          if (!restoreQty) return prod;
          const nextStock = (Number(prod.currentStock) || 0) + restoreQty;
          return { ...prod, currentStock: nextStock, updatedAt: now };
        });
        db.saveProducts(updatedProducts);
      }

      patch.stockDeducted = false;
      patch.stockDeductedAt = undefined;
    }

    db.updateCustomerOrder(orderId, patch);

    if (CloudflareApi.getToken() && CloudflareApi.isOnline()) {
      CloudflareApi.updateCustomerOrder(orderId, { status }).catch(err => {
        console.warn('[CustomerOrderService] Failed to update status in D1:', err?.message || err);
      });
    }
  },

  updateOrderItems(
    orderId: string,
    nextItems: CustomerOrderItem[]
  ): CustomerOrder | null {
    const existing = db.getCustomerOrders().find(o => o.id === orderId);
    if (!existing) return null;

    const now = new Date().toISOString();
    const cleanItems: CustomerOrderItem[] = nextItems
      .filter(it => (Number(it.quantity) || 0) > 0)
      .map(it => {
        const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
        const price = Math.max(0, Number(it.sellingPrice) || 0);
        return {
          ...it,
          quantity: qty,
          sellingPrice: price,
          lineTotal: qty * price,
        };
      });

    if (cleanItems.length === 0) return null;

    // Only adjust stock if this order already had stock deducted (i.e. confirmed by admin)
    if (existing.stockDeducted) {
      const oldQtyByProd = new Map<string, number>();
      for (const item of existing.items) {
        oldQtyByProd.set(
          item.productId,
          (oldQtyByProd.get(item.productId) || 0) + Math.max(0, Number(item.quantity) || 0)
        );
      }

      const newQtyByProd = new Map<string, number>();
      for (const item of cleanItems) {
        newQtyByProd.set(
          item.productId,
          (newQtyByProd.get(item.productId) || 0) + Math.max(0, Number(item.quantity) || 0)
        );
      }

      const touchedIds = new Set<string>([
        ...Array.from(oldQtyByProd.keys()),
        ...Array.from(newQtyByProd.keys()),
      ]);

      const updatedProducts = db.getProducts().map(prod => {
        if (!touchedIds.has(prod.id)) return prod;
        const delta = (newQtyByProd.get(prod.id) || 0) - (oldQtyByProd.get(prod.id) || 0);
        if (delta === 0) return prod;
        const nextStock = Math.max(0, (Number(prod.currentStock) || 0) - delta);
        return { ...prod, currentStock: nextStock, updatedAt: now };
      });
      db.saveProducts(updatedProducts);
    }

    const subtotal = cleanItems.reduce((sum, it) => sum + it.lineTotal, 0);
    db.updateCustomerOrder(orderId, {
      items: cleanItems,
      subtotal,
      total: subtotal,
    });

    if (CloudflareApi.getToken() && CloudflareApi.isOnline()) {
      CloudflareApi.updateCustomerOrder(orderId, { items: cleanItems }).catch(err => {
        console.warn('[CustomerOrderService] Failed to update items in D1:', err?.message || err);
      });
    }

    return {
      ...existing,
      items: cleanItems,
      subtotal,
      total: subtotal,
      updatedAt: now,
    };
  },

  deleteOrder(orderId: string): void {
    const existing = db.getCustomerOrders().find(o => o.id === orderId);
    if (existing?.stockDeducted) {
      const now = new Date().toISOString();
      const qtyByProduct = new Map<string, number>();
      for (const item of existing.items) {
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (qty <= 0) continue;
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + qty);
      }
      if (qtyByProduct.size > 0) {
        const updatedProducts = db.getProducts().map(prod => {
          const restoreQty = qtyByProduct.get(prod.id);
          if (!restoreQty) return prod;
          return {
            ...prod,
            currentStock: (Number(prod.currentStock) || 0) + restoreQty,
            updatedAt: now,
          };
        });
        db.saveProducts(updatedProducts);
      }
    }
    db.deleteCustomerOrder(orderId);

    if (CloudflareApi.getToken() && CloudflareApi.isOnline()) {
      CloudflareApi.deleteCustomerOrder(orderId).catch(err => {
        console.warn('[CustomerOrderService] Failed to delete order in D1:', err?.message || err);
      });
    }
  },
};

export function getCustomerOrderStatusLabel(status: CustomerOrderStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Inasubiri';
    case 'CONFIRMED':
      return 'Oda Imeandaliwa';
    case 'READY':
      return 'Tayari';
    case 'COMPLETED':
      return 'Imekamilika';
    case 'CANCELLED':
      return 'Imefutwa';
    default:
      return status;
  }
}
