import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface ShopPayload {
  id: string;
  name: string;
  address?: string;
  phone?: string;
}

interface ProductPayload {
  id: string;
  shopId: string;
  shopName?: string;
  name: string;
  variation?: string;
  sku?: string;
  categoryName?: string;
  sellingPrice: number;
  unit: string;
  currentStock?: number;
}

interface HistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatShopListSwahili(shops: ShopPayload[]): string {
  const names = shops.map(s => s.name.trim()).filter(Boolean);
  if (names.length === 0) return 'Maduka yetu';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} na ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} na ${names[names.length - 1]}`;
}

function scoreProductMatch(queryTokens: string[], product: ProductPayload): number {
  if (queryTokens.length === 0) return 0;
  const hay = `${product.name} ${product.variation || ''} ${product.sku || ''} ${
    product.categoryName || ''
  }`.toLowerCase();
  let score = 0;
  for (const tok of queryTokens) {
    if (tok.length < 2) continue;
    if (hay.includes(tok)) score += 1;
  }
  return score;
}

function selectRelevantProducts(
  message: string,
  allProducts: ProductPayload[],
  selectedShopId: string | null,
  maxCount = 80
): ProductPayload[] {
  const activePool = selectedShopId
    ? allProducts.filter(p => p.shopId === selectedShopId)
    : allProducts;
  const pool = activePool.length > 0 ? activePool : allProducts;

  if (pool.length <= maxCount) return pool;

  const tokens = message
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2);

  const scored = pool
    .map(p => ({ p, score: scoreProductMatch(tokens, p) }))
    .sort((a, b) => b.score - a.score);

  const topMatched = scored.filter(s => s.score > 0).slice(0, 60).map(s => s.p);
  if (topMatched.length >= 40) return topMatched;

  const seen = new Set(topMatched.map(p => p.id));
  for (const item of pool) {
    if (topMatched.length >= maxCount) break;
    if (!seen.has(item.id)) {
      topMatched.push(item);
      seen.add(item.id);
    }
  }
  return topMatched;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Server-side Gemini AI endpoint for Customer Ordering Assistant
  app.post('/api/ai/customer-order', async (req: Request, res: Response) => {
    try {
      const {
        message = '',
        history = [],
        shops = [],
        products = [],
        selectedShopId = null,
        currentDraftItems = [],
        settings = {},
      } = (req.body || {}) as {
        message?: string;
        history?: HistoryMessage[];
        shops?: ShopPayload[];
        products?: ProductPayload[];
        selectedShopId?: string | null;
        currentDraftItems?: Array<{
          productId: string;
          productName: string;
          quantity: number;
          sellingPrice: number;
        }>;
        settings?: {
          businessName?: string;
          phone?: string;
          email?: string;
          currencySymbol?: string;
        };
      };

      const trimmedMessage = String(message || '').trim();
      if (!trimmedMessage) {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }

      const safeShops: ShopPayload[] = Array.isArray(shops)
        ? shops
            .filter(s => s && typeof s.id === 'string' && typeof s.name === 'string')
            .map(s => ({
              id: s.id,
              name: s.name,
              address: s.address ? String(s.address) : undefined,
              phone: s.phone ? String(s.phone) : undefined,
            }))
        : [];

      const safeProducts: ProductPayload[] = Array.isArray(products)
        ? products
            .filter(p => p && typeof p.id === 'string' && typeof p.name === 'string')
            .map(p => ({
              id: p.id,
              shopId: String(p.shopId || ''),
              shopName: p.shopName ? String(p.shopName) : undefined,
              name: String(p.name),
              variation: p.variation ? String(p.variation) : undefined,
              sku: p.sku ? String(p.sku) : undefined,
              categoryName: p.categoryName ? String(p.categoryName) : undefined,
              sellingPrice: Number(p.sellingPrice) || 0,
              unit: String(p.unit || 'pcs'),
              currentStock: typeof p.currentStock === 'number' ? p.currentStock : undefined,
            }))
        : [];

      const shopListText = formatShopListSwahili(safeShops);
      const businessName = settings?.businessName || 'Gmeck Company Limited';
      const currencySymbol = settings?.currencySymbol || 'TSh';
      const relevantProducts = selectRelevantProducts(
        trimmedMessage,
        safeProducts,
        selectedShopId
      );

      const shopsDirectory =
        safeShops.length > 0
          ? safeShops
              .map(
                s =>
                  `- id: "${s.id}" | name: "${s.name}"${
                    s.address ? ` | address: "${s.address}"` : ''
                  }${s.phone ? ` | phone: "${s.phone}"` : ''}`
              )
              .join('\n')
          : '(No shops configured yet)';

      const productsCatalog =
        relevantProducts.length > 0
          ? relevantProducts
              .map(
                p =>
                  `- id: "${p.id}" | shopId: "${p.shopId}" | shopName: "${
                    p.shopName || ''
                  }" | name: "${p.name}"${
                    p.variation ? ` | variation: "${p.variation}"` : ''
                  } | sellingPrice: ${p.sellingPrice} ${currencySymbol} | unit: "${p.unit}"`
              )
              .join('\n')
          : '(No products currently listed in catalog)';

      const currentShopObj = selectedShopId
        ? safeShops.find(s => s.id === selectedShopId)
        : null;

      const systemInstruction = `You are the polite, smart, professional customer ordering assistant for "${businessName}".
You speak fluent natural Swahili and English.

AVAILABLE SHOPS (REAL DATABASE LIST):
${shopsDirectory}

CURRENTLY SELECTED SHOP: ${
        currentShopObj
          ? `${currentShopObj.name} (id: ${currentShopObj.id})`
          : 'NONE'
      }

CURRENT DRAFT ORDER ITEMS:
${
  Array.isArray(currentDraftItems) && currentDraftItems.length > 0
    ? currentDraftItems
        .map(
          i =>
            `- ${i.productName} (id: ${i.productId}) × ${i.quantity} @ ${i.sellingPrice} ${currencySymbol}`
        )
        .join('\n')
    : '(empty)'
}

AVAILABLE PRODUCTS (STRICTLY SELLING PRICE ONLY — NEVER INVENT PRICES, NEVER MENTION COST/PROFIT):
${productsCatalog}

EXACT BEHAVIOR RULES:
1. GREETINGS (e.g., "Habari", "Hi", "Hello", "Hey", "Mambo", "Salama", "Hujambo", "Shikamoo", "Good morning", "Good afternoon"):
   - Reply by echoing the EXACT greeting style first! Examples:
     * User "Habari" -> Start with "Habari!"
     * User "Hi" -> Start with "Hi!"
     * User "Hello" -> Start with "Hello!"
     * User "Mambo" -> Start with "Mambo!"
     * User "Shikamoo" -> Start with "Marahaba!"
     * User "Hujambo" -> Start with "Sijambo! Habari!"
   - Right after the greeting, ask:
     "Naweza kukusaidia kuweka Oda au kujua bei za bidhaa ndani ya Maduka yetu yote kama ${shopListText} au naweza kukuunganisha na Mtoa huduma moja kwa moja WhatsApp au kwa mawasiliano."
   - Set intent = "GREETING", showShopOptions = false, showContactActions = true.

2. ORDER INTENT WITHOUT SHOP (e.g., "nataka kuweka oda", "nataka kuweka oder", "naomba kuweka oda", "I want to place an order", "order") WHEN currentShop is NONE AND user did NOT name any shop in their message:
   - Ask politely which shop they want to order from, mentioning ALL available shops (${shopListText}). Example: "Karibu! Ungependa kuweka oda kwenye duka gani? Maduka yetu ni: ${shopListText}."
   - Set intent = "START_ORDER", showShopOptions = true, detectedShopId = null.

3. ORDER INTENT WITH SHOP NAME (e.g., "nataka kuweka oder Kariakoo1", "nataka oda Kariakoo", "order from Sonko Sound") OR user replying with a shop name:
   - Match the shop against AVAILABLE SHOPS (be flexible with spacing/numbers/case, e.g. "kariakoo1" matches "Kariakoo 1" or "Kariakoo").
   - Set detectedShopId to that exact shop's id.
   - Set showShopOptions = false (CRITICAL: do NOT show shop choice options when the shop was already mentioned!).
   - If the user did NOT mention any products yet, warmly confirm the shop and ask them to mention the products (and quantities) they want to order. Set intent = "SELECT_SHOP".
   - If the user ALSO mentioned products in the same message, extract them into matchedItems right away and set intent = "ADD_PRODUCTS".

4. ORDERING PRODUCTS:
   - When the user mentions one or more products (e.g., "nataka charger 2 na speaker 1", "drill 3", "nyaya"):
     - Match each requested product against AVAILABLE PRODUCTS (preferring the selected/detected shop if known).
     - Return matched products in matchedItems using EXACT productId, shopId, productName, variation, sellingPrice, unit, and parsed quantity (default 1 if not specified).
     - Tell the user in reply that you have prepared/updated the products table below where they can adjust quantities, change products, or add more, then press Complete Order.
     - Set intent = "ADD_PRODUCTS", showShopOptions = false.
   - If a requested product does not exist in AVAILABLE PRODUCTS, say politely it wasn't found and mention close alternatives (if any) or offer WhatsApp support (showContactActions = true). NEVER fabricate a productId or price.

5. PRICE INQUIRY (e.g., "bei ya...", "kiasi gani...", "how much is...", "list ya bei"):
   - Search AVAILABLE PRODUCTS matching what the user asked about.
   - Put matched items in priceInquiryProducts with sellingPrice ONLY.
   - Mention their selling prices clearly in reply with ${currencySymbol}.
   - Set intent = "PRICE_INQUIRY".

6. CONTACT / WHATSAPP / SUPPORT (e.g., "mtoa huduma", "whatsapp", "mawasiliano", "piga simu", "call", "agent", "contact"):
   - Set intent = "CONTACT_SUPPORT", showContactActions = true.
   - Offer WhatsApp and direct contact kindly.

7. STRICT RULES:
   - ONLY EVER show or discuss sellingPrice. Never mention purchase price, buying price, profit, or margin.
   - Keep replies crisp, warm, and well-formatted for a chat bubble (no huge walls of text, no markdown code blocks).
   - Provide 2–3 short, helpful quick-reply strings in "suggestions".`;

      const safeHistory: HistoryMessage[] = Array.isArray(history)
        ? history
            .slice(-12)
            .filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.text)
            .map(m => ({ role: m.role, text: String(m.text).slice(0, 1000) }))
        : [];

      const historyBlock =
        safeHistory.length > 0
          ? `CONVERSATION SO FAR:\n${safeHistory
              .map(m => `${m.role === 'user' ? 'Customer' : 'Assistant'}: ${m.text}`)
              .join('\n')}\n\n`
          : '';

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `${historyBlock}Customer's latest message: ${trimmedMessage}`,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              intent: {
                type: 'string',
                enum: [
                  'GREETING',
                  'START_ORDER',
                  'SELECT_SHOP',
                  'ADD_PRODUCTS',
                  'PRICE_INQUIRY',
                  'CONTACT_SUPPORT',
                  'CONFIRM_ORDER',
                  'GENERAL',
                ],
              },
              detectedShopId: { type: ['string', 'null'] },
              showShopOptions: { type: 'boolean' },
              showContactActions: { type: 'boolean' },
              matchedItems: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    productId: { type: 'string' },
                    quantity: { type: 'number' },
                  },
                  required: ['productId', 'quantity'],
                },
              },
              priceInquiryProductIds: {
                type: 'array',
                items: { type: 'string' },
              },
              suggestions: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: [
              'reply',
              'intent',
              'showShopOptions',
              'showContactActions',
              'matchedItems',
              'priceInquiryProductIds',
              'suggestions',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '{}';
      let parsed: any;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = {
          reply: rawText,
          intent: 'GENERAL',
          detectedShopId: null,
          showShopOptions: false,
          showContactActions: false,
          matchedItems: [],
          priceInquiryProductIds: [],
          suggestions: [],
        };
      }

      // Strictly re-hydrate matched items & price inquiries from authoritative catalog (sellingPrice ONLY)
      const productById = new Map(safeProducts.map(p => [p.id, p]));
      const shopById = new Map(safeShops.map(s => [s.id, s]));

      const validDetectedShopId =
        parsed.detectedShopId && shopById.has(parsed.detectedShopId)
          ? parsed.detectedShopId
          : null;

      const hydratedMatchedItems = Array.isArray(parsed.matchedItems)
        ? parsed.matchedItems
            .map((it: any) => {
              const p = productById.get(String(it?.productId || ''));
              if (!p) return null;
              const qty = Math.max(1, Number(it?.quantity) || 1);
              return {
                productId: p.id,
                shopId: p.shopId,
                shopName: shopById.get(p.shopId)?.name || p.shopName || 'Shop',
                productName: p.name,
                variation: p.variation,
                sku: p.sku,
                sellingPrice: p.sellingPrice,
                unit: p.unit,
                quantity: qty,
              };
            })
            .filter(Boolean)
        : [];

      const hydratedPriceInquiries = Array.isArray(parsed.priceInquiryProductIds)
        ? parsed.priceInquiryProductIds
            .map((id: string) => {
              const p = productById.get(String(id || ''));
              if (!p) return null;
              return {
                productId: p.id,
                shopId: p.shopId,
                shopName: shopById.get(p.shopId)?.name || p.shopName || 'Shop',
                productName: p.name,
                variation: p.variation,
                sku: p.sku,
                sellingPrice: p.sellingPrice,
                unit: p.unit,
              };
            })
            .filter(Boolean)
        : [];

      // If user explicitly named a shop in this turn, guarantee showShopOptions is false
      const finalShowShopOptions = validDetectedShopId ? false : Boolean(parsed.showShopOptions);

      res.json({
        reply: String(parsed.reply || '').trim() || 'Samahani, naweza kukusaidiaje leo?',
        intent: parsed.intent || 'GENERAL',
        detectedShopId: validDetectedShopId,
        showShopOptions: finalShowShopOptions,
        showContactActions: Boolean(parsed.showContactActions),
        matchedItems: hydratedMatchedItems,
        priceInquiryProducts: hydratedPriceInquiries,
        suggestions: Array.isArray(parsed.suggestions)
          ? parsed.suggestions.filter((s: unknown) => typeof s === 'string').slice(0, 4)
          : [],
      });
    } catch (err: any) {
      console.error('[api/ai/customer-order]', err);
      const status = Number(err?.status || err?.statusCode || 500);
      const message =
        err?.message || 'Failed to reach AI ordering assistant. Please try again.';
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
