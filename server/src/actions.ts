import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

// SK Home Baker — production store. No payment anywhere: every order/enquiry
// is saved here and handed to WhatsApp. Prices are enquiry-based unless the
// owner sets price-per-kg / flat price in Admin (then shown as an estimate).

const productOut = z.object({
  id: z.number(), name: z.string(), category: z.string(), description: z.string(),
  badge: z.string(), imageUrl: z.string().nullable(),
  pricePerKg: z.number().nullable(), flatPrice: z.number().nullable(),
  unit: z.string(), kgOptions: z.array(z.number()), flavours: z.array(z.string()),
  stock: z.number().nullable(), visible: z.boolean(),
});
const settingsOut = z.object({
  announcement: z.string(), whatsapp: z.string(), phoneDisplay: z.string(),
  address: z.string(), hours: z.string(), preorderHours: z.number(),
  instagram: z.string(), youtube: z.string(),
});
const couponOut = z.object({
  id: z.number(), code: z.string(), type: z.enum(["percent", "flat"]), value: z.number(),
  cap: z.number().nullable(), minOrder: z.number(), expiry: z.string().nullable(),
  usageLimit: z.number().nullable(), usedCount: z.number(), active: z.boolean(),
});
const orderItemOut = z.object({
  name: z.string(), category: z.string(), kg: z.number().nullable(), qty: z.number(),
  flavour: z.string(), cakeMessage: z.string(), unitEstimate: z.number().nullable(),
});
const orderOut = z.object({
  id: z.number(), code: z.string(), kind: z.string(), customerName: z.string(),
  phone: z.string(), fulfilment: z.string(), neededDate: z.string(), neededTime: z.string(),
  occasion: z.string(), address: z.string(), note: z.string(),
  estimate: z.number().nullable(), discount: z.number(), couponCode: z.string().nullable(),
  urgent: z.boolean(), status: z.string(), createdAt: z.string(),
  items: z.array(orderItemOut),
});

type ProductRow = typeof schema.products.$inferSelect;

const DEFAULT_SETTINGS: Record<string, string> = {
  announcement: "100% eggless · FSSAI approved · Pre-order only, 48 hours prior · Malad East, Mumbai",
  whatsapp: "919987950426",
  phone_display: "+91 99879 50426",
  address: "Near Bharat Medical, Sanjay Nagar, MBH Colony, Pathan Wadi, Malad East, Mumbai, Maharashtra 400097",
  hours: "Pre-order only — please order 48 hours in advance",
  preorder_hours: "48",
  instagram: "https://www.instagram.com/sk_home_baker/",
  youtube: "https://www.youtube.com/@skhomebaker",
  admin_pin: "",
  pin_is_default: "1",
};

const CAKE_FLAVOURS = ["Chocolate Truffle", "Black Forest", "Pineapple", "Strawberry", "Butterscotch", "Red Velvet", "Mango", "Coffee", "Rasmalai", "KitKat Chocolate"];
const CAKE_KG = [0.5, 1, 1.5, 2, 3];

// Catalogue themes from her Instagram @sk_home_baker. No prices are published
// by the shop, so everything seeds as "Price on enquiry" (pricePerKg/flatPrice
// null) for the owner to set in Admin. Images are illustrative and replaceable
// with her own photos in Admin.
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

function parseNums(json: string): number[] {
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? v.filter((n): n is number => typeof n === "number" && n > 0) : [];
  } catch { return []; }
}
function parseStrs(json: string): string[] {
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
  } catch { return []; }
}

async function getSettingsMap(ctx: Ctx): Promise<Record<string, string>> {
  const rows = await ctx.db<typeof schema>().select().from(schema.settings);
  const map: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function publicSettings(map: Record<string, string>): z.infer<typeof settingsOut> {
  return {
    announcement: map.announcement ?? "",
    whatsapp: (map.whatsapp ?? "").replace(/\D/g, ""),
    phoneDisplay: map.phone_display ?? "",
    address: map.address ?? "",
    hours: map.hours ?? "",
    preorderHours: Number(map.preorder_hours) || 48,
    instagram: map.instagram ?? "",
    youtube: map.youtube ?? "",
  };
}

async function requirePin(ctx: Ctx, pin: string) {
  const map = await getSettingsMap(ctx);
  if (!map.admin_pin)
    throw new Error("Admin PIN is not set yet — the site owner must set it first (Admin → first-time setup).");
  if (!pin || pin !== map.admin_pin) throw new Error("Wrong admin PIN.");
}

async function ensureSeed(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const existing = await db.select({ id: schema.products.id }).from(schema.products).limit(1);
  if (existing.length > 0) return;
  const now = new Date();
  await db.batch([
    db.insert(schema.products).values(SEED_PRODUCTS.map((p, i) => ({
      name: p.name, category: p.category, description: p.desc, badge: p.badge,
      imageKey: p.img, pricePerKg: null, flatPrice: null, unit: p.unit,
      kgOptionsJson: JSON.stringify(p.kg), flavoursJson: JSON.stringify(p.flavours),
      stock: null, visible: 1, sortOrder: i, createdAt: now, updatedAt: now,
    }))),
    db.insert(schema.settings).values(
      Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({ key, value })),
    ).onConflictDoNothing(),
  ]);
}

async function productToOut(ctx: Ctx, row: ProductRow): Promise<z.infer<typeof productOut>> {
  let imageUrl: string | null = null;
  if (row.imageKey?.startsWith("asset:")) imageUrl = row.imageKey;
  else if (row.imageKey) {
    try { imageUrl = await ctx.blobs.getUrl(row.imageKey); } catch { imageUrl = null; }
  }
  return {
    id: row.id, name: row.name, category: row.category, description: row.description,
    badge: row.badge, imageUrl, pricePerKg: row.pricePerKg, flatPrice: row.flatPrice,
    unit: row.unit, kgOptions: parseNums(row.kgOptionsJson), flavours: parseStrs(row.flavoursJson),
    stock: row.stock, visible: row.visible === 1,
  };
}

function couponDiscount(c: typeof schema.coupons.$inferSelect, subtotal: number) {
  if (c.active !== 1) return { ok: false, discount: 0, message: "This coupon is switched off." };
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

// Indian mobile: optional +91 / 0 prefix, then 10 digits starting 6-9.
function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const ten = digits.length === 12 && digits.startsWith("91") ? digits.slice(2)
    : digits.length === 11 && digits.startsWith("0") ? digits.slice(1)
    : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

const pinField = z.string().min(1).max(32);
const phoneField = z.string().trim().min(10, "Please enter your 10-digit mobile number.").max(16);
const nameField = z.string().trim().min(2, "Please enter your name.").max(80);

const orderItemIn = z.object({
  productId: z.number().int().positive(),
  kg: z.number().min(0.1).max(50).nullable().default(null),
  qty: z.number().int().min(1).max(200).default(1),
  flavour: z.string().trim().max(60).default(""),
  cakeMessage: z.string().trim().max(120).default(""),
});

export const Actions = {
  seedStore: defineAction({
    description: "Seeds the initial SK Home Baker catalogue and store settings once, only if the store is empty.",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      await ensureSeed(ctx);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getStore: defineAction({
    description: "Returns the public storefront: visible products and public store settings.",
    request: z.object({}),
    response: z.object({ products: z.array(productOut), settings: settingsOut }),
    async handler(ctx) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.products)
        .where(eq(schema.products.visible, 1))
        .orderBy(asc(schema.products.sortOrder), asc(schema.products.id));
      const map = await getSettingsMap(ctx);
      return { products: await Promise.all(rows.map((r) => productToOut(ctx, r))), settings: publicSettings(map) };
    },
  }),

  trackView: defineAction({
    description: "Records a product quick-view event for store analytics.",
    request: z.object({ productId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await ctx.db<typeof schema>().insert(schema.events).values({ type: "product_view", productId: args.productId });
      return { ok: true };
    },
  }),

  validateCoupon: defineAction({
    description: "Validates a coupon code against the estimated total on the server and returns the estimated discount.",
    request: z.object({ code: z.string().trim().min(1).max(40), subtotal: z.number().int().min(0) }),
    response: z.object({ ok: z.boolean(), discount: z.number(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [c] = await db.select().from(schema.coupons).where(eq(schema.coupons.code, args.code.toUpperCase()));
      if (!c) return { ok: false, discount: 0, message: "That coupon code doesn't exist." };
      if (args.subtotal <= 0)
        return { ok: false, discount: 0, message: "Prices for these items are confirmed on WhatsApp, so the coupon saving will be applied there. Mention the code in your message." };
      return couponDiscount(c, args.subtotal);
    },
  }),

  placeOrder: defineAction({
    description: "Saves a cake order enquiry (no payment): validates the customer's Indian mobile, kg/flavour/message per item, the pre-order window and coupon, and returns the order code plus estimate for the WhatsApp handoff and thank-you screen.",
    request: z.object({
      items: z.array(orderItemIn).min(1).max(30),
      customerName: nameField,
      phone: phoneField,
      fulfilment: z.enum(["pickup", "delivery"]),
      neededDate: z.string().trim().max(10).default(""),
      neededTime: z.string().trim().max(10).default(""),
      occasion: z.string().trim().max(60).default(""),
      address: z.string().trim().max(300).default(""),
      couponCode: z.string().trim().max(40).optional(),
      note: z.string().trim().max(500).default(""),
    }),
    response: z.object({
      ok: z.boolean(), message: z.string(), orderCode: z.string().nullable(),
      estimate: z.number().nullable(), discount: z.number(), urgent: z.boolean(),
      whatsapp: z.string(),
    }),
    async handler(ctx, args) {
      const map = await getSettingsMap(ctx);
      const s = publicSettings(map);
      const fail = (message: string) => ({
        ok: false, message, orderCode: null, estimate: null, discount: 0,
        urgent: false, whatsapp: s.whatsapp,
      });
      const phone = normalisePhone(args.phone);
      if (!phone) return fail("Please enter a valid 10-digit Indian mobile number so we can confirm your order.");
      if (!args.neededDate) return fail("Please pick the date you need your cake.");
      if (args.fulfilment === "delivery" && args.address.trim().length < 8)
        return fail("Please enter your full delivery address, or choose pickup from Malad East.");

      const db = ctx.db<typeof schema>();
      const all = await db.select().from(schema.products);
      const byId = new Map(all.map((p) => [p.id, p]));
      let estimate: number | null = 0;
      const priced: { row: ProductRow; kg: number | null; qty: number; flavour: string; cakeMessage: string; unitEstimate: number | null }[] = [];
      for (const it of args.items) {
        const row = byId.get(it.productId);
        if (!row || row.visible !== 1) return fail("One item in your bag is no longer available. Please refresh your bag.");
        const kgOptions = parseNums(row.kgOptionsJson);
        if (kgOptions.length > 0 && it.kg === null)
          return fail(`Please choose a weight (kg) for ${row.name}.`);
        let unitEstimate: number | null = null;
        if (row.pricePerKg !== null && it.kg !== null) unitEstimate = Math.round(row.pricePerKg * it.kg);
        else if (row.flatPrice !== null) unitEstimate = row.flatPrice;
        if (unitEstimate === null) estimate = null;
        else if (estimate !== null) estimate += unitEstimate * it.qty;
        priced.push({ row, kg: it.kg, qty: it.qty, flavour: it.flavour, cakeMessage: it.cakeMessage, unitEstimate });
      }

      let discount = 0;
      let coupon: typeof schema.coupons.$inferSelect | undefined;
      if (args.couponCode) {
        [coupon] = await db.select().from(schema.coupons).where(eq(schema.coupons.code, args.couponCode.toUpperCase()));
        if (!coupon) return fail("That coupon code doesn't exist.");
        if (estimate !== null && estimate > 0) {
          const check = couponDiscount(coupon, estimate);
          if (!check.ok) return fail(check.message);
          discount = check.discount;
        }
      }

      // Pre-order rule: flag (don't block) orders inside the window so the
      // baker can still say yes on WhatsApp if she has a slot.
      const needed = new Date(`${args.neededDate}T${args.neededTime || "12:00"}:00+05:30`).getTime();
      const urgent = Number.isFinite(needed) && needed - Date.now() < s.preorderHours * 3600_000;

      const code = `SK-${Date.now().toString(36).toUpperCase().slice(-6)}`;
      const [order] = await db.insert(schema.orders).values({
        code, kind: "order", customerName: args.customerName, phone,
        fulfilment: args.fulfilment, neededDate: args.neededDate, neededTime: args.neededTime,
        occasion: args.occasion, address: args.address, note: args.note,
        estimate, discount, couponCode: coupon?.code ?? null,
        urgent: urgent ? 1 : 0, status: "New enquiry",
      }).returning();
      if (!order) return fail("Something went wrong saving your order. Please try again, or message us on WhatsApp directly.");
      const statements: BatchItem<"sqlite">[] = [
        db.insert(schema.orderItems).values(priced.map((p) => ({
          orderId: order.id, productId: p.row.id, name: p.row.name, category: p.row.category,
          kg: p.kg, qty: p.qty, flavour: p.flavour, cakeMessage: p.cakeMessage,
          unitEstimate: p.unitEstimate,
        }))),
        db.insert(schema.events).values({ type: "order_placed", productId: null }),
      ];
      if (coupon) {
        statements.push(db.update(schema.coupons)
          .set({ usedCount: coupon.usedCount + 1 })
          .where(eq(schema.coupons.id, coupon.id)));
      }
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return {
        ok: true, message: `Order enquiry ${code} saved.`, orderCode: code,
        estimate, discount, urgent, whatsapp: s.whatsapp,
      };
    },
  }),

  sendEnquiry: defineAction({
    description: "Saves a general enquiry (name, phone, what they want to ask about) for the WhatsApp handoff; no payment involved.",
    request: z.object({
      customerName: nameField,
      phone: phoneField,
      topic: z.string().trim().min(3, "Tell us what you'd like to enquire about.").max(500),
      neededDate: z.string().trim().max(10).default(""),
    }),
    response: z.object({
      ok: z.boolean(), message: z.string(), orderCode: z.string().nullable(), whatsapp: z.string(),
    }),
    async handler(ctx, args) {
      const map = await getSettingsMap(ctx);
      const s = publicSettings(map);
      const phone = normalisePhone(args.phone);
      if (!phone)
        return { ok: false, message: "Please enter a valid 10-digit Indian mobile number.", orderCode: null, whatsapp: s.whatsapp };
      const db = ctx.db<typeof schema>();
      const code = `SKQ-${Date.now().toString(36).toUpperCase().slice(-6)}`;
      const [order] = await db.insert(schema.orders).values({
        code, kind: "enquiry", customerName: args.customerName, phone,
        fulfilment: "pickup", neededDate: args.neededDate, note: args.topic,
        status: "New enquiry",
      }).returning();
      if (!order)
        return { ok: false, message: "Something went wrong. Please message us on WhatsApp directly.", orderCode: null, whatsapp: s.whatsapp };
      await db.insert(schema.events).values({ type: "enquiry_sent", productId: null });
      ctx.invalidateQueries();
      return { ok: true, message: `Enquiry ${code} saved.`, orderCode: code, whatsapp: s.whatsapp };
    },
  }),

  adminLogin: defineAction({
    description: "Checks the admin PIN on the server and reports whether first-time PIN setup is still needed.",
    request: z.object({ pin: z.string().max(32).default("") }),
    response: z.object({ ok: z.boolean(), needsSetup: z.boolean() }),
    async handler(ctx, args) {
      const map = await getSettingsMap(ctx);
      const needsSetup = !map.admin_pin;
      return { ok: !needsSetup && args.pin === map.admin_pin, needsSetup };
    },
  }),

  adminSetPin: defineAction({
    description: "Sets the admin PIN: first-time setup is owner-only with no default credential; later changes need the current PIN.",
    request: z.object({
      pin: z.string().max(32).default(""),
      newPin: z.string().trim().min(4, "New PIN needs at least 4 characters.").max(32),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const map = await getSettingsMap(ctx);
      if (!map.admin_pin) {
        // No default credential ships, and first-time setup is NOT open to
        // storefront visitors: only the authenticated site owner from the
        // platform session (ctx.viewer, never caller-supplied) may create
        // the first PIN. Everyone else is refused here on the server.
        const viewer = ctx.viewer;
        const isOwner = !!viewer && viewer.authenticated === true &&
          viewer.isOwner === true &&
          (viewer.source === "local" || viewer.source === "cloudflare");
        if (!isOwner)
          throw new Error("First-time PIN setup must be done by the signed-in site owner.");
      } else {
        await requirePin(ctx, args.pin);
      }
      const db = ctx.db<typeof schema>();
      const statements: BatchItem<"sqlite">[] = [
        db.insert(schema.settings).values({ key: "admin_pin", value: args.newPin })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value: args.newPin } }),
        db.insert(schema.settings).values({ key: "pin_is_default", value: "0" })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value: "0" } }),
      ];
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminData: defineAction({
    description: "PIN-protected: all products, coupons, orders/enquiries with customer phone and kg details, settings, and analytics from real orders and view events.",
    request: z.object({ pin: pinField, days: z.number().int().min(1).max(365).default(30) }),
    response: z.object({
      products: z.array(productOut),
      coupons: z.array(couponOut),
      orders: z.array(orderOut),
      settings: settingsOut,
      analytics: z.object({
        days: z.number(), orderCount: z.number(), enquiryCount: z.number(),
        estimateTotal: z.number(), pricedOrders: z.number(), avgEstimate: z.number(),
        totalKg: z.number(), views: z.number(), conversionPct: z.number(),
        daily: z.array(z.object({ date: z.string(), orders: z.number(), estimate: z.number() })),
        byCategory: z.array(z.object({ category: z.string(), orders: z.number(), kg: z.number(), estimate: z.number() })),
        topProducts: z.array(z.object({ name: z.string(), orders: z.number(), kg: z.number(), views: z.number() })),
        needsAttention: z.array(z.object({ name: z.string(), reason: z.string() })),
        couponStats: z.array(z.object({ code: z.string(), usedCount: z.number(), discountGiven: z.number() })),
        statusCounts: z.array(z.object({ status: z.string(), count: z.number() })),
      }),
    }),
    async handler(ctx, args) {
      await requirePin(ctx, args.pin);
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const [productRows, couponRows, orderRows, itemRows, eventRows, map] = await Promise.all([
        db.select().from(schema.products).orderBy(asc(schema.products.sortOrder), asc(schema.products.id)),
        db.select().from(schema.coupons).orderBy(desc(schema.coupons.id)),
        db.select().from(schema.orders).orderBy(desc(schema.orders.id)).limit(500),
        db.select().from(schema.orderItems),
        db.select().from(schema.events),
        getSettingsMap(ctx),
      ]);
      const itemsByOrder = new Map<number, z.infer<typeof orderItemOut>[]>();
      for (const it of itemRows) {
        const list = itemsByOrder.get(it.orderId) ?? [];
        list.push({
          name: it.name, category: it.category, kg: it.kg, qty: it.qty,
          flavour: it.flavour, cakeMessage: it.cakeMessage, unitEstimate: it.unitEstimate,
        });
        itemsByOrder.set(it.orderId, list);
      }
      const orders = orderRows.map((o) => ({
        id: o.id, code: o.code, kind: o.kind, customerName: o.customerName, phone: o.phone,
        fulfilment: o.fulfilment, neededDate: o.neededDate, neededTime: o.neededTime,
        occasion: o.occasion, address: o.address, note: o.note, estimate: o.estimate,
        discount: o.discount, couponCode: o.couponCode, urgent: o.urgent === 1,
        status: o.status, createdAt: o.createdAt.toISOString(),
        items: itemsByOrder.get(o.id) ?? [],
      }));

      const since = Date.now() - args.days * 86400_000;
      const recent = orderRows.filter((o) => o.createdAt.getTime() >= since && o.status !== "Cancelled");
      const recentOrders = recent.filter((o) => o.kind === "order");
      const recentItems = itemRows.filter((it) => recentOrders.some((o) => o.id === it.orderId));
      const priced = recentOrders.filter((o) => o.estimate !== null);
      const estimateTotal = priced.reduce((a, o) => a + (o.estimate ?? 0) - o.discount, 0);
      const totalKg = recentItems.reduce((a, it) => a + (it.kg ?? 0) * it.qty, 0);
      const views = eventRows.filter((e) => e.type === "product_view" && e.createdAt.getTime() >= since).length;

      const dailyMap = new Map<string, { date: string; orders: number; estimate: number }>();
      for (let i = args.days - 1; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400_000);
        const key = d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
        dailyMap.set(key, { date: key, orders: 0, estimate: 0 });
      }
      for (const o of recentOrders) {
        const key = o.createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
        const slot = dailyMap.get(key);
        if (slot) { slot.orders += 1; slot.estimate += (o.estimate ?? 0) - o.discount; }
      }

      const catMap = new Map<string, { category: string; orders: number; kg: number; estimate: number }>();
      const prodMap = new Map<string, { name: string; orders: number; kg: number; views: number }>();
      for (const it of recentItems) {
        const cat = catMap.get(it.category) ?? { category: it.category, orders: 0, kg: 0, estimate: 0 };
        cat.orders += 1; cat.kg += (it.kg ?? 0) * it.qty;
        cat.estimate += (it.unitEstimate ?? 0) * it.qty;
        catMap.set(it.category, cat);
        const prod = prodMap.get(it.name) ?? { name: it.name, orders: 0, kg: 0, views: 0 };
        prod.orders += 1; prod.kg += (it.kg ?? 0) * it.qty;
        prodMap.set(it.name, prod);
      }
      const viewByProduct = new Map<number, number>();
      for (const e of eventRows) {
        if (e.type === "product_view" && e.productId !== null && e.createdAt.getTime() >= since)
          viewByProduct.set(e.productId, (viewByProduct.get(e.productId) ?? 0) + 1);
      }
      for (const p of productRows) {
        const prod = prodMap.get(p.name) ?? { name: p.name, orders: 0, kg: 0, views: 0 };
        prod.views = viewByProduct.get(p.id) ?? 0;
        if (prod.orders > 0 || prod.views > 0) prodMap.set(p.name, prod);
      }

      const needsAttention: { name: string; reason: string }[] = [];
      for (const p of productRows) {
        if (p.visible !== 1) continue;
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
      for (const o of orderRows) statusMap.set(o.status, (statusMap.get(o.status) ?? 0) + 1);

      return {
        products: await Promise.all(productRows.map((r) => productToOut(ctx, r))),
        coupons: couponRows.map((c) => ({
          id: c.id, code: c.code, type: c.type, value: c.value, cap: c.cap,
          minOrder: c.minOrder, expiry: c.expiry, usageLimit: c.usageLimit,
          usedCount: c.usedCount, active: c.active === 1,
        })),
        orders,
        settings: publicSettings(map),
        analytics: {
          days: args.days,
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
          topProducts: [...prodMap.values()].sort((a, b) => b.orders - a.orders || b.views - a.views).slice(0, 10),
          needsAttention: needsAttention.slice(0, 12),
          couponStats: couponRows.map((c) => ({
            code: c.code, usedCount: c.usedCount,
            discountGiven: orderRows.filter((o) => o.couponCode === c.code).reduce((a, o) => a + o.discount, 0),
          })),
          statusCounts: [...statusMap.entries()].map(([status, count]) => ({ status, count })),
        },
      };
    },
  }),

  adminSaveProduct: defineAction({
    description: "PIN-protected: creates or updates a product, including an optional device photo upload stored as a blob, kg options, flavours and enquiry/estimate pricing.",
    request: z.object({
      pin: pinField,
      id: z.number().int().positive().nullable().default(null),
      name: z.string().trim().min(2).max(120),
      category: z.string().trim().min(2).max(60),
      description: z.string().trim().max(600).default(""),
      badge: z.string().trim().max(40).default(""),
      pricePerKg: z.number().int().min(0).max(1000000).nullable().default(null),
      flatPrice: z.number().int().min(0).max(1000000).nullable().default(null),
      unit: z.string().trim().min(1).max(20).default("kg"),
      kgOptions: z.array(z.number().min(0.1).max(50)).max(12).default([]),
      flavours: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
      stock: z.number().int().min(0).max(100000).nullable().default(null),
      visible: z.boolean().default(true),
      image: z.object({
        dataBase64: z.string().min(1).max(8_000_000),
        mimeType: z.string().max(60),
      }).nullable().default(null),
    }),
    response: z.object({ ok: z.boolean(), id: z.number() }),
    async handler(ctx, args) {
      await requirePin(ctx, args.pin);
      const db = ctx.db<typeof schema>();
      let imageKey: string | null | undefined;
      if (args.image) {
        if (!/^image\/(jpeg|png|webp|gif)$/.test(args.image.mimeType))
          throw new Error("Please upload a JPG, PNG, WebP or GIF photo.");
        const bytes = Uint8Array.from(atob(args.image.dataBase64), (ch) => ch.charCodeAt(0));
        imageKey = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        await ctx.blobs.put(imageKey, bytes, { contentType: args.image.mimeType });
      }
      const values = {
        name: args.name, category: args.category, description: args.description,
        badge: args.badge, pricePerKg: args.pricePerKg, flatPrice: args.flatPrice,
        unit: args.unit, kgOptionsJson: JSON.stringify(args.kgOptions),
        flavoursJson: JSON.stringify(args.flavours), stock: args.stock,
        visible: args.visible ? 1 : 0, updatedAt: new Date(),
        ...(imageKey !== undefined ? { imageKey } : {}),
      };
      if (args.id) {
        await db.update(schema.products).set(values).where(eq(schema.products.id, args.id));
        ctx.invalidateQueries();
        return { ok: true, id: args.id };
      }
      const [row] = await db.insert(schema.products)
        .values({ ...values, imageKey: imageKey ?? null, sortOrder: 999 })
        .returning();
      ctx.invalidateQueries();
      return { ok: true, id: row?.id ?? 0 };
    },
  }),

  adminDeleteProduct: defineAction({
    description: "PIN-protected: deletes a product.",
    request: z.object({ pin: pinField, id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requirePin(ctx, args.pin);
      await ctx.db<typeof schema>().delete(schema.products).where(eq(schema.products.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminSaveCoupon: defineAction({
    description: "PIN-protected: creates or updates a percent or flat-rupee coupon (applied as an enquiry discount estimate).",
    request: z.object({
      pin: pinField,
      id: z.number().int().positive().nullable().default(null),
      code: z.string().trim().min(3).max(40),
      type: z.enum(["percent", "flat"]),
      value: z.number().int().min(1).max(100000),
      cap: z.number().int().min(0).max(1000000).nullable().default(null),
      minOrder: z.number().int().min(0).max(1000000).default(0),
      expiry: z.string().trim().max(10).nullable().default(null),
      usageLimit: z.number().int().min(1).max(100000).nullable().default(null),
      active: z.boolean().default(true),
    }),
    response: z.object({ ok: z.boolean(), id: z.number() }),
    async handler(ctx, args) {
      await requirePin(ctx, args.pin);
      if (args.type === "percent" && args.value > 90)
        throw new Error("Percent coupons can be at most 90%.");
      const db = ctx.db<typeof schema>();
      const values = {
        code: args.code.toUpperCase().replace(/\s+/g, ""), type: args.type, value: args.value,
        cap: args.type === "percent" ? args.cap : null, minOrder: args.minOrder,
        expiry: args.expiry || null, usageLimit: args.usageLimit, active: args.active ? 1 : 0,
      };
      try {
        if (args.id) {
          await db.update(schema.coupons).set(values).where(eq(schema.coupons.id, args.id));
          ctx.invalidateQueries();
          return { ok: true, id: args.id };
        }
        const [row] = await db.insert(schema.coupons).values(values).returning();
        ctx.invalidateQueries();
        return { ok: true, id: row?.id ?? 0 };
      } catch {
        throw new Error(`Coupon code ${values.code} already exists.`);
      }
    },
  }),

  adminDeleteCoupon: defineAction({
    description: "PIN-protected: deletes a coupon.",
    request: z.object({ pin: pinField, id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requirePin(ctx, args.pin);
      await ctx.db<typeof schema>().delete(schema.coupons).where(eq(schema.coupons.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminSetOrderStatus: defineAction({
    description: "PIN-protected: moves an order/enquiry through its status flow.",
    request: z.object({
      pin: pinField, id: z.number().int().positive(),
      status: z.enum(["New enquiry", "Confirmed on WhatsApp", "Baking", "Ready", "Delivered", "Picked up", "Cancelled"]),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requirePin(ctx, args.pin);
      await ctx.db<typeof schema>().update(schema.orders)
        .set({ status: args.status }).where(eq(schema.orders.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminSaveSettings: defineAction({
    description: "PIN-protected: updates store settings (WhatsApp number, address, hours, announcement, pre-order hours) and optionally the admin PIN.",
    request: z.object({
      pin: pinField,
      announcement: z.string().trim().max(300),
      whatsapp: z.string().trim().min(10).max(16),
      phoneDisplay: z.string().trim().max(30),
      address: z.string().trim().max(300),
      hours: z.string().trim().max(160),
      preorderHours: z.number().int().min(1).max(720),
      instagram: z.string().trim().max(200),
      youtube: z.string().trim().max(200),
      newPin: z.string().trim().min(4, "New PIN needs at least 4 characters.").max(32).nullable().default(null),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requirePin(ctx, args.pin);
      const digits = args.whatsapp.replace(/\D/g, "");
      const whatsapp = digits.length === 10 ? `91${digits}` : digits;
      if (whatsapp.length < 11 || whatsapp.length > 15)
        throw new Error("WhatsApp number should be country code + mobile, e.g. 919987950426.");
      const entries: [string, string][] = [
        ["announcement", args.announcement], ["whatsapp", whatsapp],
        ["phone_display", args.phoneDisplay], ["address", args.address],
        ["hours", args.hours], ["preorder_hours", String(args.preorderHours)],
        ["instagram", args.instagram], ["youtube", args.youtube],
      ];
      if (args.newPin) entries.push(["admin_pin", args.newPin], ["pin_is_default", "0"]);
      const db = ctx.db<typeof schema>();
      const statements: BatchItem<"sqlite">[] = entries.map(([key, value]) =>
        db.insert(schema.settings).values({ key, value })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value } }));
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
