import { PublicProductView } from './customerOrderService';

export interface AIOrderMatchedItem {
  productId: string;
  shopId: string;
  shopName: string;
  productName: string;
  variation?: string;
  sku?: string;
  sellingPrice: number; // Strictly selling price only
  unit: string;
  quantity: number;
}

export interface AIOrderPriceInquiryItem {
  productId: string;
  shopId: string;
  shopName: string;
  productName: string;
  variation?: string;
  sku?: string;
  sellingPrice: number;
  unit: string;
}

export type AIOrderIntent =
  | 'GREETING'
  | 'START_ORDER'
  | 'SELECT_SHOP'
  | 'ADD_PRODUCTS'
  | 'PRICE_INQUIRY'
  | 'CONTACT_SUPPORT'
  | 'CONFIRM_ORDER'
  | 'GENERAL';

export interface AIOrderChatResponse {
  reply: string;
  intent: AIOrderIntent;
  detectedShopId: string | null;
  showShopOptions: boolean;
  showContactActions: boolean;
  matchedItems: AIOrderMatchedItem[];
  priceInquiryProducts: AIOrderPriceInquiryItem[];
  suggestions: string[];
}

export async function sendCustomerOrderChat(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  shops: Array<{ id: string; name: string; address?: string; phone?: string }>;
  products: PublicProductView[];
  selectedShopId: string | null;
  currentDraftItems: Array<{
    productId: string;
    productName: string;
    quantity: number;
    sellingPrice: number;
  }>;
  settings: {
    businessName?: string;
    phone?: string;
    email?: string;
    currencySymbol?: string;
  };
}): Promise<AIOrderChatResponse> {
  // Explicitly project public fields only — never transmit purchasePrice / cost / profit
  const safeProducts = params.products.map(p => ({
    id: p.id,
    shopId: p.shopId,
    shopName: p.shopName,
    name: p.name,
    variation: p.variation,
    sku: p.sku,
    categoryName: p.categoryName,
    sellingPrice: p.sellingPrice,
    unit: p.unit,
    currentStock: p.currentStock,
  }));

  const response = await fetch('/api/ai/customer-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: params.message,
      history: params.history,
      shops: params.shops,
      products: safeProducts,
      selectedShopId: params.selectedShopId,
      currentDraftItems: params.currentDraftItems,
      settings: params.settings,
    }),
  });

  const data = await response.json().catch(() => ({
    error: `Server responded with status ${response.status}`,
  }));

  if (!response.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Failed to reach AI assistant (HTTP ${response.status})`
    );
  }

  return data as AIOrderChatResponse;
}
