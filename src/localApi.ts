// Local in-browser fallback for static hosting (GitHub Pages).
//
// The production UI is unchanged: api.ts first tries POST /api/actions
// (Cloudflare Pages Function + D1). When there is no backend — GitHub Pages
// answers that POST with a 404 HTML page — every action is served from here
// instead, with the exact same request/response shapes as
// functions/api/actions.ts, persisted in this browser's localStorage.
//
// Caveat (inherent to static hosting): data is per-device/per-browser.
// Orders still hand off to WhatsApp exactly as before, so the shop receives
// every order there; the local copy powers the thank-you screen and lets
// Admin work on the device where the PIN was set. No default PIN ships:
// the first PIN set in Admin becomes the PIN for this browser (the setup
// token field is accepted as-is locally, since there is no server secret).

import type { Actions, Coupon, Order, Product, Settings } from "./types";

const STORAGE_KEY = "sk-home-baker-pages-v1";

interface StoredOrderItem {
  productId: number | null;
  name: string; category: string; kg: number | null; qty: number;
  flavour: string; cakeMessage: string; unitEstimate: number | null;
}
interface StoredOrder extends Omit<Order, "items"> {
  items: StoredOrderItem[];
}
interface StoredEvent { type: string; productId: number | null; createdAt: number }
interface State {
  products: Product[];
  coupons: Coupon[];
  orders: StoredOrder[];
  settings: Settings;
  adminPin: string;
  events: StoredEvent[];
  nextProductId: number;
  nextCouponId: number;
  nextOrderId: number;
}

const DEFAULT_SETTINGS: Settings = {
  announcement: "100% eggless · FSSAI approved · Pre-order only, 48 hours prior · Malad East, Mumbai",
  whatsapp: "919987950426",
  phoneDisplay: "+91 99879 50426",
  address: "Near Bharat Medical, Sanjay Nagar, MBH Colony, Pathan Wadi, Malad East, Mumbai, Maharashtra 400097",
  hours: "Pre-order only — please order 48 hours in advance",
  preorderHours: 48,
  instagram: "https://www.instagram.com/sk_home_baker/",
  youtube: "https://www.youtube.com/@skhomebaker",
};

const CAKE_FLAVOURS = ["Chocolate Truffle", "Black Forest", "Pineapple", "Strawberry", "Butterscotch", "Red Velvet", "Mango", "Coffee", "Rasmalai", "KitKat Chocolate"];
const CAKE_KG = [0.5, 1, 1.5, 2, 3];

// Same catalogue seed as functions/api/actions.ts. No prices are published by
// the shop, so everything seeds as "Price on enquiry" (pricePerKg/flatPrice
// null) for the owner to set in Admin. asset:* images resolve client-side
// via shared.ts, exactly as with the server response.
const SEED_PRODUCTS: {
  name: string; category: string; badge: string; img: string; unit: string;
  kg: number[]; flavours: string[]; desc: string;
}[] = [
  { name: "Rose Celebration Cake", category: "Custom Cakes", badge: "Signature", img: "asset:hero-cake", unit: "kg", kg: CAKE_KG, flavours: CAKE_FLAVOURS, desc: "Blush buttercream, piped roses and a soft, moist eggless sponge. Our most-loved birthday cake — fully customisable in colour, flavour and message." },
  { name: "Heart Anniversary Cake", category: "Custom Cakes", badge: "Made to order", img: "asset:heart-cake", unit: "kg", kg: CAKE_KG, flavours: CAKE_FLAVOURS, desc: "A heart-shaped eggless cake for anniversaries and romantic celebrations, finished with fresh fruit and piped cream." },
  { name: "Bride-to-Be Cake", category: "Custom Cakes", badge: "", img: "asset:hero-cake", unit: "kg", kg: CAKE_KG, flavours: CAKE_FLAVOURS, desc: "Elegant bride-to-be and bachelorette cakes in your colours and theme, with toppers and personalised messages." },
  { name: "Kids Theme Cake — Teddy, Jungle & Moon", category: "Custom Cakes", badge: "Kids love it", img: "asset:kids-cake", unit: "kg", kg: CAKE_KG, flavours: CAKE_FLAVOURS, desc: "Teddy bear, jungle safari, moon-and-stars and more — tell us your child's favourite theme and we bake it eggless." },
  { name: "Black & White Cake with Cupcakes", category: "Custom Cakes", badge: "", img: "asset:coffee-cake", unit: "kg", kg: CAKE_KG, flavours: CAKE_FLAVOURS, desc: "Striking black-and-white celebration cake with matching cupcakes for the whole party table." },
  { name: "KitKat Coffee Cake", category: "Custom Cakes", badge: "Bestseller", img: "asset:coffee-cake", unit: "kg", kg: CAKE_KG, flavours: ["Coffee", "Chocolate Truffle", "KitKat Chocolate"], desc: "Chocolate-coffee sponge ringed with KitKat fingers and glossy ganache — a coffee lover's celebration cake." },
  { name: "Homemade Chocolate Gift Box", category: "Chocolates", badge: "Handmade", img: "asset:chocolates", unit: "box", kg: [], flavours: ["Assorted", "Dark Chocolate", "Milk Chocolate", "Dry Fruit"], desc: "Handmade chocolates and truffles, boxed for gifting — birthdays, festivals, corporate gifts and sweet thank-yous." },
  { name: "Homemade Chocolates — Bulk & Return Gifts", category: "Chocolates", badge: "", img: "asset:chocolates", unit: "box", kg: [], flavours: ["Assorted", "Dark Chocolate", "Milk Chocolate"], desc: "Homemade chocolates in bulk for return gifts, wedding favours and events. Custom tags available on enquiry." },
  { name: "Pistachio Bomboloni", category: "Bomboloni & Bakes", badge: "Bestseller", img: "asset:bomboloni", unit: "piece", kg: [], flavours: ["Pistachio", "Chocolate", "Vanilla Custard", "Strawberry"], desc: "Pillowy sugar-dusted bomboloni filled with pistachio cream — the bake everyone asks about. Sold per piece, box quantities on enquiry." },
  { name: "Viral Cookie Tin", category: "Bomboloni & Bakes", badge: "Trending", img: "asset:bomboloni", unit: "tin", kg: [], flavours: ["Choco Chip", "Double Chocolate", "Assorted"], desc: "The viral cookie tin, baked fresh at home — crisp edges, gooey centres, made to share (or not)." },
  { name: "Snack Box", category: "Snack Boxes & Savoury", badge: "Party favourite", img: "asset:snack-box", unit: "box", kg: [], flavours: ["Veg Assorted", "Custom Mix"], desc: "Ready-to-serve snack boxes for parties, office treats and get-togethers. Contents customised to your group size." },
  { name: "Baked Pasta Tray", category: "Snack Boxes & Savoury", badge: "", img: "asset:snack-box", unit: "tray", kg: [0.5, 1, 1.5, 2], flavours: ["White Sauce", "Red Sauce", "Mixed Sauce"], desc: "Cheesy baked pasta trays for family dinners and parties, made fresh to order." },
  { name: "Nikah Favour Boxes & Cards", category: "Favours & Gifting", badge: "Wedding", img: "asset:favours", unit: "box", kg: [], flavours: ["Chocolates", "Dry Fruits", "Chocolates + Dry Fruits"], desc: "Nikah favour boxes and cards with homemade chocolates — elegant, personalised and made in your wedding colours." },
  { name: "Custom Celebration Cake — Your Design", category: "Custom Cakes", badge: "Fully custom", img: "asset:heart-cake", unit: "kg", kg: CAKE_KG, flavours: CAKE_FLAVOURS, desc: "Seen a design on Instagram you love? Send us the photo on WhatsApp and we will recreate it, 100% eggless." },
];

function seedState(): State {
  return {
    products: SEED_PRODUCTS.map((p, i) => ({
      id: i + 1, name: p.name, category: p.category, description: p.desc,
      badge: p.badge, imageUrl: p.img, pricePerKg: null, flatPrice: null,
      unit: p.unit, kgOptions: [...p.kg], flavours: [...p.flavours],
      stock: null, visible: true,
    })),
    coupons: [],
    orders: [],
    settings: { ...DEFAULT_SETTINGS },
    adminPin: "",
    events: [],
    nextProductId: SEED_PRODUCTS.length + 1,
    nextCouponId: 1,
    nextOrderId: 1,
  };
}

let memoryState: State | null = null;

function loadState(): State {
  if (memoryState) return memoryState;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as State;
      if (parsed && Array.isArray(parsed.products) && parsed.settings) {
        memoryState = { ...seedState(), ...parsed };
        return memoryState;
      }
    }
  } catch { /* corrupted/blocked storage: fall through to seed */ }
  memoryState = seedState();
  saveState(memoryState);
  return memoryState;
}

function saveState(state: State) {
  memoryState = state;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    throw new Error("This browser's storage is full — please use a smaller product photo, or clear old site data.");
  }
}

// --- helpers mirrored from functions/api/actions.ts -------------------------

const str = (v: unknown, max = 1000) => String(v ?? "").trim().slice(0, max);
const intOrNull = (v: unknown): number | null =>
  v === null || v === undefined || v === "" ? null : Math.trunc(Number(v));

// Indian mobile: optional +91 / 0 prefix, then 10 digits starting 6-9.
function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const ten = digits.length === 12 && digits.startsWith("91") ? digits.slice(2)
    : digits.length === 11 && digits.startsWith("0") ? digits.slice(1)
    : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

function checkName(v: unknown): string {
  const name = str(v, 80);
  if (name.length < 2) throw new Error("Please enter your name.");
  return name;
}
function checkPhone(v: unknown): string {
  const phone = str(v, 16);
  if (phone.length < 10) throw new Error("Please enter your 10-digit mobile number.");
  return phone;
}

function requirePin(state: State, pin: unknown) {
  if (!state.adminPin)
    throw new Error("Admin PIN is not set yet — the site owner must set it first (Admin → first-time setup).");
  if (!pin || String(pin) !== state.adminPin) throw new Error("Wrong admin PIN.");
}

function couponDiscount(c: Coupon, subtotal: number) {
  if (!c.active) return { ok: false, discount: 0, message: "This coupon is switched off." };
  if (c.expiry && new Date(`${c.expiry}T23:59:59+05:30`).getTime() < Date.now())
    return { ok: false, discount: 0, message: "This coupon has expired." };
  if (c.usageLimit !== null && c.usedCount >= c.usageLimit)
    return { ok: false, discount: 0, message: "This coupon has reached its usage limit." };
  if (subtotal < c.minOrder)
    return { ok: false, discount: 0, message: `This coupon needs a minimum estimate of ₹${c.minOrder}.` };
  let discount = c.type === "percent" ? Math.floor((subtotal * c.value) / 100) : c.value;
  if (c.type === "percent" && c.cap !== null) discount = Math.min(discount, c.cap);
  discount = Math.min(discount, subtotal);
  return { ok: true, discount, message: `${c.code} applied — estimated saving ₹${discount}. Final price confirmed on WhatsApp.` };
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// --- action handlers ----------------------------------------------------------

type Handler<K extends keyof Actions> = (
  state: State,
  args: Actions[K]["req"],
) => Actions[K]["res"];

const handlers: { [K in keyof Actions]: Handler<K> } = {
  seedStore(state) {
    saveState(state);
    return { ok: true };
  },

  getStore(state) {
    return {
      products: clone(state.products.filter((p) => p.visible)),
      settings: clone(state.settings),
    };
  },

  trackView(state, args) {
    const productId = Math.trunc(Number(args.productId));
    if (!productId) throw new Error("Invalid product.");
    state.events.push({ type: "product_view", productId, createdAt: Date.now() });
    saveState(state);
    return { ok: true };
  },

  validateCoupon(state, args) {
    const code = str(args.code, 40).toUpperCase();
    const subtotal = Math.trunc(Number(args.subtotal) || 0);
    const c = state.coupons.find((x) => x.code === code);
    if (!c) return { ok: false, discount: 0, message: "That coupon code doesn't exist." };
    if (subtotal <= 0)
      return { ok: false, discount: 0, message: "Prices for these items are confirmed on WhatsApp, so the coupon saving will be applied there. Mention the code in your message." };
    return couponDiscount(c, subtotal);
  },

  placeOrder(state, args) {
    const s = state.settings;
    const fail = (message: string) => ({
      ok: false, message, orderCode: null, estimate: null, discount: 0,
      urgent: false, whatsapp: s.whatsapp,
    });
    const customerName = checkName(args.customerName);
    const phone = normalisePhone(checkPhone(args.phone));
    if (!phone) return fail("Please enter a valid 10-digit Indian mobile number so we can confirm your order.");
    const neededDate = str(args.neededDate, 10);
    const neededTime = str(args.neededTime, 10);
    const fulfilment = args.fulfilment === "delivery" ? "delivery" : "pickup";
    const address = str(args.address, 300);
    if (!neededDate) return fail("Please pick the date you need your cake.");
    if (fulfilment === "delivery" && address.length < 8)
      return fail("Please enter your full delivery address, or choose pickup from Malad East.");
    const items = Array.isArray(args.items) ? args.items.slice(0, 30) : [];
    if (items.length === 0) return fail("Your bag is empty.");

    const byId = new Map(state.products.map((p) => [p.id, p]));
    let estimate: number | null = 0;
    const priced: StoredOrderItem[] = [];
    for (const it of items) {
      const row = byId.get(Math.trunc(Number(it.productId)));
      if (!row || !row.visible)
        return fail("One item in your bag is no longer available. Please refresh your bag.");
      const kg = it.kg === null || it.kg === undefined ? null : Number(it.kg);
      const qty = Math.min(200, Math.max(1, Math.trunc(Number(it.qty) || 1)));
      if (row.kgOptions.length > 0 && kg === null)
        return fail(`Please choose a weight (kg) for ${row.name}.`);
      let unitEstimate: number | null = null;
      if (row.pricePerKg !== null && kg !== null) unitEstimate = Math.round(row.pricePerKg * kg);
      else if (row.flatPrice !== null) unitEstimate = row.flatPrice;
      if (unitEstimate === null) estimate = null;
      else if (estimate !== null) estimate += unitEstimate * qty;
      priced.push({
        productId: row.id, name: row.name, category: row.category, kg, qty,
        flavour: str(it.flavour, 60), cakeMessage: str(it.cakeMessage, 120),
        unitEstimate,
      });
    }

    let discount = 0;
    let coupon: Coupon | null = null;
    const couponCode = str(args.couponCode, 40);
    if (couponCode) {
      coupon = state.coupons.find((c) => c.code === couponCode.toUpperCase()) ?? null;
      if (!coupon) return fail("That coupon code doesn't exist.");
      if (estimate !== null && estimate > 0) {
        const check = couponDiscount(coupon, estimate);
        if (!check.ok) return fail(check.message);
        discount = check.discount;
      }
    }

    const needed = new Date(`${neededDate}T${neededTime || "12:00"}:00+05:30`).getTime();
    const urgent = Number.isFinite(needed) && needed - Date.now() < s.preorderHours * 3600_000;
    const code = `SK-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    state.orders.unshift({
      id: state.nextOrderId++, code, kind: "order", customerName, phone,
      fulfilment, neededDate, neededTime, occasion: str(args.occasion, 60),
      address, note: str(args.note, 500), estimate, discount,
      couponCode: coupon ? coupon.code : null, urgent,
      status: "New enquiry", createdAt: new Date().toISOString(), items: priced,
    });
    state.events.push({ type: "order_placed", productId: null, createdAt: Date.now() });
    if (coupon) coupon.usedCount += 1;
    saveState(state);
    return {
      ok: true, message: `Order enquiry ${code} saved.`, orderCode: code,
      estimate, discount, urgent, whatsapp: s.whatsapp,
    };
  },

  sendEnquiry(state, args) {
    const s = state.settings;
    const customerName = checkName(args.customerName);
    const phone = normalisePhone(checkPhone(args.phone));
    if (!phone)
      return { ok: false, message: "Please enter a valid 10-digit Indian mobile number.", orderCode: null, whatsapp: s.whatsapp };
    const topic = str(args.topic, 500);
    if (topic.length < 3) throw new Error("Tell us what you'd like to enquire about.");
    const code = `SKQ-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    state.orders.unshift({
      id: state.nextOrderId++, code, kind: "enquiry", customerName, phone,
      fulfilment: "pickup", neededDate: str(args.neededDate, 10), neededTime: "",
      occasion: "", address: "", note: topic, estimate: null, discount: 0,
      couponCode: null, urgent: false, status: "New enquiry",
      createdAt: new Date().toISOString(), items: [],
    });
    state.events.push({ type: "enquiry_sent", productId: null, createdAt: Date.now() });
    saveState(state);
    return { ok: true, message: `Enquiry ${code} saved.`, orderCode: code, whatsapp: s.whatsapp };
  },

  adminLogin(state, args) {
    const needsSetup = !state.adminPin;
    return { ok: !needsSetup && String(args.pin ?? "") === state.adminPin, needsSetup };
  },

  adminSetPin(state, args) {
    const newPin = str(args.newPin, 32);
    if (newPin.length < 4) throw new Error("New PIN needs at least 4 characters.");
    if (state.adminPin) requirePin(state, args.pin);
    // First-time setup on static hosting: there is no server secret to check
    // the setup token against, so any token (or none) is accepted and the
    // first PIN set becomes this browser's admin PIN. No default PIN ships.
    state.adminPin = newPin;
    saveState(state);
    return { ok: true };
  },

  adminData(state, args) {
    requirePin(state, args.pin);
    const days = Math.min(365, Math.max(1, Math.trunc(Number(args.days) || 30)));
    const orderRows = [...state.orders].sort((a, b) => b.id - a.id).slice(0, 500);
    const createdMs = (o: StoredOrder) => new Date(o.createdAt).getTime();

    const ordersOut: Order[] = orderRows.map((o) => ({
      ...clone(o),
      items: o.items.map(({ productId: _productId, ...item }) => item),
    }));

    const since = Date.now() - days * 86400_000;
    const recent = state.orders.filter((o) => createdMs(o) >= since && o.status !== "Cancelled");
    const recentOrders = recent.filter((o) => o.kind === "order");
    const recentItems = recentOrders.flatMap((o) => o.items);
    const priced = recentOrders.filter((o) => o.estimate !== null);
    const estimateTotal = priced.reduce((a, o) => a + (o.estimate ?? 0) - o.discount, 0);
    const totalKg = recentItems.reduce((a, it) => a + (it.kg === null ? 0 : it.kg) * it.qty, 0);
    const views = state.events.filter((e) => e.type === "product_view" && e.createdAt >= since).length;

    const dailyMap = new Map<string, { date: string; orders: number; estimate: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const key = new Date(Date.now() - i * 86400_000)
        .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      dailyMap.set(key, { date: key, orders: 0, estimate: 0 });
    }
    for (const o of recentOrders) {
      const key = new Date(createdMs(o))
        .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const slot = dailyMap.get(key);
      if (slot) {
        slot.orders += 1;
        slot.estimate += (o.estimate === null ? 0 : o.estimate) - o.discount;
      }
    }

    const catMap = new Map<string, { category: string; orders: number; kg: number; estimate: number }>();
    const prodMap = new Map<string, { name: string; orders: number; kg: number; views: number }>();
    for (const it of recentItems) {
      const kgQty = (it.kg === null ? 0 : it.kg) * it.qty;
      const cat = catMap.get(it.category) ??
        { category: it.category, orders: 0, kg: 0, estimate: 0 };
      cat.orders += 1; cat.kg += kgQty;
      cat.estimate += (it.unitEstimate === null ? 0 : it.unitEstimate) * it.qty;
      catMap.set(it.category, cat);
      const prod = prodMap.get(it.name) ??
        { name: it.name, orders: 0, kg: 0, views: 0 };
      prod.orders += 1; prod.kg += kgQty;
      prodMap.set(it.name, prod);
    }
    const viewByProduct = new Map<number, number>();
    for (const e of state.events) {
      if (e.type === "product_view" && e.productId !== null && e.createdAt >= since)
        viewByProduct.set(e.productId, (viewByProduct.get(e.productId) ?? 0) + 1);
    }
    for (const p of state.products) {
      const prod = prodMap.get(p.name) ??
        { name: p.name, orders: 0, kg: 0, views: 0 };
      prod.views = viewByProduct.get(p.id) ?? 0;
      if (prod.orders > 0 || prod.views > 0) prodMap.set(p.name, prod);
    }

    const needsAttention: { name: string; reason: string }[] = [];
    for (const p of state.products) {
      if (!p.visible) continue;
      const v = viewByProduct.get(p.id) ?? 0;
      const ordered = recentItems.some((it) => it.productId === p.id);
      if (p.stock !== null && p.stock <= 3)
        needsAttention.push({ name: p.name, reason: `Low stock — only ${p.stock} left.` });
      else if (v >= 5 && !ordered)
        needsAttention.push({ name: p.name, reason: `Viewed ${v} times but no orders yet — check photo/price.` });
      else if (p.pricePerKg === null && p.flatPrice === null)
        needsAttention.push({ name: p.name, reason: "No price set — customers see “Price on enquiry”." });
    }

    const statusMap = new Map<string, number>();
    for (const o of state.orders)
      statusMap.set(o.status, (statusMap.get(o.status) ?? 0) + 1);

    return {
      products: clone(state.products),
      coupons: clone([...state.coupons].sort((a, b) => b.id - a.id)),
      orders: ordersOut,
      settings: clone(state.settings),
      analytics: {
        days,
        orderCount: recentOrders.length,
        enquiryCount: recent.filter((o) => o.kind === "enquiry").length,
        estimateTotal,
        pricedOrders: priced.length,
        avgEstimate: priced.length ? Math.round(estimateTotal / priced.length) : 0,
        totalKg: Math.round(totalKg * 10) / 10,
        views,
        conversionPct: views > 0 ? Math.round((recentOrders.length / views) * 1000) / 10 : 0,
        daily: [...dailyMap.values()],
        byCategory: [...catMap.values()].sort((a, b) => b.orders - a.orders),
        topProducts: [...prodMap.values()]
          .sort((a, b) => b.orders - a.orders || b.views - a.views).slice(0, 10),
        needsAttention: needsAttention.slice(0, 12),
        couponStats: state.coupons.map((c) => ({
          code: c.code, usedCount: c.usedCount,
          discountGiven: state.orders
            .filter((o) => o.couponCode === c.code)
            .reduce((a, o) => a + o.discount, 0),
        })),
        statusCounts: [...statusMap.entries()].map(([status, count]) => ({ status, count })),
      },
    };
  },

  adminSaveProduct(state, args) {
    requirePin(state, args.pin);
    const name = str(args.name, 120), category = str(args.category, 60);
    if (name.length < 2 || category.length < 2)
      throw new Error("Product name and category are required.");
    let imageUrl: string | null | undefined;
    if (args.image) {
      const mime = String(args.image.mimeType ?? "");
      const data = String(args.image.dataBase64 ?? "");
      if (!/^image\/(jpeg|png|webp|gif)$/.test(mime))
        throw new Error("Please upload a JPG, PNG, WebP or GIF photo.");
      if (data.length > 1_500_000)
        throw new Error("Photo is too large — please use an image under about 1 MB.");
      imageUrl = `data:${mime};base64,${data}`;
    }
    const fields = {
      name, category,
      description: str(args.description, 600), badge: str(args.badge, 40),
      pricePerKg: intOrNull(args.pricePerKg), flatPrice: intOrNull(args.flatPrice),
      unit: str(args.unit, 20) || "kg",
      kgOptions: Array.isArray(args.kgOptions)
        ? args.kgOptions.map(Number).filter((n) => n >= 0.1 && n <= 50).slice(0, 12) : [],
      flavours: Array.isArray(args.flavours)
        ? args.flavours.map((f) => str(f, 60)).filter(Boolean).slice(0, 30) : [],
      stock: intOrNull(args.stock),
      visible: args.visible !== false,
    };
    const id = intOrNull(args.id);
    if (id) {
      const existing = state.products.find((p) => p.id === id);
      if (existing) {
        Object.assign(existing, fields);
        if (imageUrl !== undefined) existing.imageUrl = imageUrl;
      }
      saveState(state);
      return { ok: true, id };
    }
    const newId = state.nextProductId++;
    state.products.push({ id: newId, imageUrl: imageUrl ?? null, ...fields });
    saveState(state);
    return { ok: true, id: newId };
  },

  adminDeleteProduct(state, args) {
    requirePin(state, args.pin);
    state.products = state.products.filter((p) => p.id !== Math.trunc(Number(args.id)));
    saveState(state);
    return { ok: true };
  },

  adminSaveCoupon(state, args) {
    requirePin(state, args.pin);
    const type = args.type === "flat" ? "flat" : "percent";
    const value = Math.trunc(Number(args.value));
    if (!value || value < 1) throw new Error("Coupon value must be at least 1.");
    if (type === "percent" && value > 90)
      throw new Error("Percent coupons can be at most 90%.");
    const code = str(args.code, 40).toUpperCase().replace(/\s+/g, "");
    if (code.length < 3) throw new Error("Coupon code needs at least 3 characters.");
    const id = intOrNull(args.id);
    if (state.coupons.some((c) => c.code === code && c.id !== id))
      throw new Error(`Coupon code ${code} already exists.`);
    const fields = {
      code, type: type as Coupon["type"], value,
      cap: type === "percent" ? intOrNull(args.cap) : null,
      minOrder: Math.max(0, Math.trunc(Number(args.minOrder) || 0)),
      expiry: str(args.expiry, 10) || null,
      usageLimit: intOrNull(args.usageLimit),
      active: args.active !== false,
    };
    if (id) {
      const existing = state.coupons.find((c) => c.id === id);
      if (existing) Object.assign(existing, fields);
      saveState(state);
      return { ok: true, id };
    }
    const newId = state.nextCouponId++;
    state.coupons.push({ id: newId, usedCount: 0, ...fields });
    saveState(state);
    return { ok: true, id: newId };
  },

  adminDeleteCoupon(state, args) {
    requirePin(state, args.pin);
    state.coupons = state.coupons.filter((c) => c.id !== Math.trunc(Number(args.id)));
    saveState(state);
    return { ok: true };
  },

  adminSetOrderStatus(state, args) {
    requirePin(state, args.pin);
    const allowed = ["New enquiry", "Confirmed on WhatsApp", "Baking", "Ready",
      "Delivered", "Picked up", "Cancelled"];
    const status = String(args.status ?? "");
    if (!allowed.includes(status)) throw new Error("Invalid order status.");
    const order = state.orders.find((o) => o.id === Math.trunc(Number(args.id)));
    if (order) order.status = status;
    saveState(state);
    return { ok: true };
  },

  adminSaveSettings(state, args) {
    requirePin(state, args.pin);
    const digits = str(args.whatsapp, 16).replace(/\D/g, "");
    const whatsapp = digits.length === 10 ? `91${digits}` : digits;
    if (whatsapp.length < 11 || whatsapp.length > 15)
      throw new Error("WhatsApp number should be country code + mobile, e.g. 919987950426.");
    state.settings = {
      announcement: str(args.announcement, 300),
      whatsapp,
      phoneDisplay: str(args.phoneDisplay, 30),
      address: str(args.address, 300),
      hours: str(args.hours, 160),
      preorderHours: Math.min(720, Math.max(1, Math.trunc(Number(args.preorderHours) || 48))),
      instagram: str(args.instagram, 200),
      youtube: str(args.youtube, 200),
    };
    const newPin = str(args.newPin, 32);
    if (newPin) {
      if (newPin.length < 4) throw new Error("New PIN needs at least 4 characters.");
      state.adminPin = newPin;
    }
    saveState(state);
    return { ok: true };
  },
};

export async function localCall<K extends keyof Actions>(
  action: K,
  args: Actions[K]["req"],
): Promise<Actions[K]["res"]> {
  const handler = handlers[action] as Handler<K> | undefined;
  if (!handler) throw new Error("Unknown action.");
  return handler(loadState(), args);
}
