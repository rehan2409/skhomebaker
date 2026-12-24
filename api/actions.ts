// SK Home Baker — Vercel Serverless Function API (free tier: Vercel + Turso).
// POST /api/actions  { action, args }  ->  { ok: true, result } | { ok: false, error }
//
// No payment anywhere: every order/enquiry is saved in Turso (libSQL) and
// handed to WhatsApp. Prices are enquiry-based unless the owner sets
// price-per-kg / flat price in Admin (then shown as an estimate).
//
// Environment variables (Vercel → Project → Settings → Environment Variables):
//   TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, ADMIN_SETUP_TOKEN
// If the Turso variables are missing this returns a clear JSON error with
// code "DB_NOT_CONFIGURED" (never an HTML crash page); the frontend then
// uses its local fallback so the site still works before the DB is connected.
//
// Admin security: no default PIN ships. First-time PIN setup requires the
// ADMIN_SETUP_TOKEN environment variable.

import { createClient, type Client, type InValue } from "@libsql/client";

export const config = { runtime: "nodejs" };

// --- Minimal D1-style adapter over libSQL, so the action handlers below are
// --- identical to the Cloudflare version apart from the database driver.
class Stmt {
  constructor(private client: Client, private sql: string, private args: InValue[] = []) {}
  bind(...args: unknown[]): Stmt {
    return new Stmt(this.client, this.sql, args as InValue[]);
  }
  async first<T = Row>(): Promise<T | null> {
    const rs = await this.client.execute({ sql: this.sql, args: this.args });
    return (rs.rows[0] as T | undefined) ?? null;
  }
  async all<T = Row>(): Promise<{ results: T[] }> {
    const rs = await this.client.execute({ sql: this.sql, args: this.args });
    return { results: rs.rows as T[] };
  }
  async run(): Promise<void> {
    await this.client.execute({ sql: this.sql, args: this.args });
  }
  toStatement() { return { sql: this.sql, args: this.args }; }
}

class Db {
  constructor(private client: Client) {}
  prepare(sql: string): Stmt { return new Stmt(this.client, sql); }
  async batch(stmts: Stmt[]): Promise<void> {
    await this.client.batch(stmts.map((s) => s.toStatement()), "write");
  }
  async execSchema(sql: string): Promise<void> {
    await this.client.executeMultiple(sql);
  }
}

interface Env {
  DB: Db;
  ADMIN_SETUP_TOKEN?: string;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', badge TEXT NOT NULL DEFAULT '',
  image_key TEXT, price_per_kg INTEGER, flat_price INTEGER,
  unit TEXT NOT NULL DEFAULT 'kg',
  kg_options_json TEXT NOT NULL DEFAULT '[0.5,1,1.5,2,3]',
  flavours_json TEXT NOT NULL DEFAULT '[]',
  stock INTEGER, visible INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE, type TEXT NOT NULL, value INTEGER NOT NULL,
  cap INTEGER, min_order INTEGER NOT NULL DEFAULT 0, expiry TEXT,
  usage_limit INTEGER, used_count INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE, kind TEXT NOT NULL DEFAULT 'order',
  customer_name TEXT NOT NULL, phone TEXT NOT NULL,
  fulfilment TEXT NOT NULL DEFAULT 'pickup',
  needed_date TEXT NOT NULL DEFAULT '', needed_time TEXT NOT NULL DEFAULT '',
  occasion TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '', estimate INTEGER,
  discount INTEGER NOT NULL DEFAULT 0, coupon_code TEXT,
  urgent INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'New enquiry', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL, product_id INTEGER,
  name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '',
  kg REAL, qty INTEGER NOT NULL DEFAULT 1,
  flavour TEXT NOT NULL DEFAULT '', cake_message TEXT NOT NULL DEFAULT '',
  unit_estimate INTEGER
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL, product_id INTEGER, created_at INTEGER NOT NULL
);
`;

let schemaReady: Promise<void> | null = null;
function ensureTables(db: Db): Promise<void> {
  if (!schemaReady) {
    schemaReady = db.execSchema(SCHEMA_SQL).catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}

type Row = Record<string, unknown>;
const now = () => Date.now();
const str = (v: unknown, max = 1000) => String(v ?? "").trim().slice(0, max);
const intOrNull = (v: unknown): number | null =>
  v === null || v === undefined || v === "" ? null : Math.trunc(Number(v));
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

async function getSettingsMap(db: Db): Promise<Record<string, string>> {
  const { results } = await db.prepare("SELECT key, value FROM settings").all<Row>();
  const map: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const r of results) map[String(r.key)] = String(r.value);
  return map;
}

function publicSettings(map: Record<string, string>) {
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

async function requirePin(db: Db, pin: unknown) {
  const map = await getSettingsMap(db);
  if (!map.admin_pin)
    throw new Error("Admin PIN is not set yet — the site owner must set it first (Admin → first-time setup with the setup token).");
  if (!pin || String(pin) !== map.admin_pin) throw new Error("Wrong admin PIN.");
}

async function ensureSeed(db: Db) {
  const existing = await db.prepare("SELECT id FROM products LIMIT 1").first();
  if (existing) return;
  const t = now();
  const stmts: Stmt[] = SEED_PRODUCTS.map((p, i) =>
    db.prepare(
      `INSERT INTO products (name, category, description, badge, image_key, price_per_kg,
        flat_price, unit, kg_options_json, flavours_json, stock, visible, sort_order,
        created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, NULL, 1, ?, ?, ?)`,
    ).bind(p.name, p.category, p.desc, p.badge, p.img, p.unit,
      JSON.stringify(p.kg), JSON.stringify(p.flavours), i, t, t),
  );
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    stmts.push(db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)").bind(key, value));
  }
  await db.batch(stmts);
}

function productToOut(row: Row) {
  const imageKey = row.image_key ? String(row.image_key) : null;
  // asset:* keys resolve to bundled images client-side; uploaded photos are
  // stored as data URLs directly in image_key (free-tier friendly, capped).
  const imageUrl = imageKey && (imageKey.startsWith("asset:") || imageKey.startsWith("data:"))
    ? imageKey : null;
  return {
    id: Number(row.id), name: String(row.name), category: String(row.category),
    description: String(row.description ?? ""), badge: String(row.badge ?? ""),
    imageUrl,
    pricePerKg: row.price_per_kg === null ? null : Number(row.price_per_kg),
    flatPrice: row.flat_price === null ? null : Number(row.flat_price),
    unit: String(row.unit), kgOptions: parseNums(String(row.kg_options_json)),
    flavours: parseStrs(String(row.flavours_json)),
    stock: row.stock === null ? null : Number(row.stock),
    visible: Number(row.visible) === 1,
  };
}

function couponDiscount(c: Row, subtotal: number) {
  const code = String(c.code);
  if (Number(c.active) !== 1) return { ok: false, discount: 0, message: "This coupon is switched off." };
  if (c.expiry && new Date(`${c.expiry}T23:59:59+05:30`).getTime() < Date.now())
    return { ok: false, discount: 0, message: "This coupon has expired." };
  if (c.usage_limit !== null && Number(c.used_count) >= Number(c.usage_limit))
    return { ok: false, discount: 0, message: "This coupon has reached its usage limit." };
  if (subtotal < Number(c.min_order))
    return { ok: false, discount: 0, message: `This coupon needs a minimum estimate of ₹${c.min_order}.` };
  let discount = c.type === "percent" ? Math.floor((subtotal * Number(c.value)) / 100) : Number(c.value);
  if (c.type === "percent" && c.cap !== null) discount = Math.min(discount, Number(c.cap));
  discount = Math.min(discount, subtotal);
  return { ok: true, discount, message: `${code} applied — estimated saving ₹${discount}. Final price confirmed on WhatsApp.` };
}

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

async function setSetting(db: Db, key: string, value: string) {
  await db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).bind(key, value).run();
}

type Handler = (env: Env, args: Row) => Promise<unknown>;

const handlers: Record<string, Handler> = {
  async seedStore(env) {
    await ensureSeed(env.DB);
    return { ok: true };
  },

  async getStore(env) {
    await ensureSeed(env.DB);
    const { results } = await env.DB.prepare(
      "SELECT * FROM products WHERE visible = 1 ORDER BY sort_order ASC, id ASC",
    ).all<Row>();
    const map = await getSettingsMap(env.DB);
    return { products: results.map(productToOut), settings: publicSettings(map) };
  },

  async trackView(env, args) {
    const productId = Math.trunc(Number(args.productId));
    if (!productId) throw new Error("Invalid product.");
    await env.DB.prepare(
      "INSERT INTO events (type, product_id, created_at) VALUES ('product_view', ?, ?)",
    ).bind(productId, now()).run();
    return { ok: true };
  },

  async validateCoupon(env, args) {
    const code = str(args.code, 40).toUpperCase();
    const subtotal = Math.trunc(Number(args.subtotal) || 0);
    const c = await env.DB.prepare("SELECT * FROM coupons WHERE code = ?").bind(code).first<Row>();
    if (!c) return { ok: false, discount: 0, message: "That coupon code doesn't exist." };
    if (subtotal <= 0)
      return { ok: false, discount: 0, message: "Prices for these items are confirmed on WhatsApp, so the coupon saving will be applied there. Mention the code in your message." };
    return couponDiscount(c, subtotal);
  },

  async placeOrder(env, args) {
    const map = await getSettingsMap(env.DB);
    const s = publicSettings(map);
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

    const { results: all } = await env.DB.prepare("SELECT * FROM products").all<Row>();
    const byId = new Map(all.map((p) => [Number(p.id), p]));
    let estimate: number | null = 0;
    const priced: { row: Row; kg: number | null; qty: number; flavour: string; cakeMessage: string; unitEstimate: number | null }[] = [];
    for (const raw of items) {
      const it = raw as Row;
      const row = byId.get(Math.trunc(Number(it.productId)));
      if (!row || Number(row.visible) !== 1)
        return fail("One item in your bag is no longer available. Please refresh your bag.");
      const kg = it.kg === null || it.kg === undefined ? null : Number(it.kg);
      const qty = Math.min(200, Math.max(1, Math.trunc(Number(it.qty) || 1)));
      const kgOptions = parseNums(String(row.kg_options_json));
      if (kgOptions.length > 0 && kg === null)
        return fail(`Please choose a weight (kg) for ${row.name}.`);
      let unitEstimate: number | null = null;
      if (row.price_per_kg !== null && kg !== null) unitEstimate = Math.round(Number(row.price_per_kg) * kg);
      else if (row.flat_price !== null) unitEstimate = Number(row.flat_price);
      if (unitEstimate === null) estimate = null;
      else if (estimate !== null) estimate += unitEstimate * qty;
      priced.push({
        row, kg, qty, flavour: str(it.flavour, 60),
        cakeMessage: str(it.cakeMessage, 120), unitEstimate,
      });
    }

    let discount = 0;
    let coupon: Row | null = null;
    const couponCode = str(args.couponCode, 40);
    if (couponCode) {
      coupon = await env.DB.prepare("SELECT * FROM coupons WHERE code = ?")
        .bind(couponCode.toUpperCase()).first<Row>();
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
    const inserted = await env.DB.prepare(
      `INSERT INTO orders (code, kind, customer_name, phone, fulfilment, needed_date,
        needed_time, occasion, address, note, estimate, discount, coupon_code, urgent,
        status, created_at) VALUES (?, 'order', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New enquiry', ?)
       RETURNING id`,
    ).bind(code, customerName, phone, fulfilment, neededDate, neededTime,
      str(args.occasion, 60), address, str(args.note, 500), estimate, discount,
      coupon ? String(coupon.code) : null, urgent ? 1 : 0, now()).first<Row>();
    if (!inserted) return fail("Something went wrong saving your order. Please try again, or message us on WhatsApp directly.");
    const orderId = Number(inserted.id);
    const stmts = priced.map((p) =>
      env.DB.prepare(
        `INSERT INTO order_items (order_id, product_id, name, category, kg, qty, flavour,
          cake_message, unit_estimate) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(orderId, Number(p.row.id), String(p.row.name), String(p.row.category),
        p.kg, p.qty, p.flavour, p.cakeMessage, p.unitEstimate),
    );
    stmts.push(env.DB.prepare(
      "INSERT INTO events (type, product_id, created_at) VALUES ('order_placed', NULL, ?)",
    ).bind(now()));
    if (coupon) {
      stmts.push(env.DB.prepare("UPDATE coupons SET used_count = used_count + 1 WHERE id = ?")
        .bind(Number(coupon.id)));
    }
    await env.DB.batch(stmts);
    return {
      ok: true, message: `Order enquiry ${code} saved.`, orderCode: code,
      estimate, discount, urgent, whatsapp: s.whatsapp,
    };
  },

  async sendEnquiry(env, args) {
    const map = await getSettingsMap(env.DB);
    const s = publicSettings(map);
    const customerName = checkName(args.customerName);
    const phone = normalisePhone(checkPhone(args.phone));
    if (!phone)
      return { ok: false, message: "Please enter a valid 10-digit Indian mobile number.", orderCode: null, whatsapp: s.whatsapp };
    const topic = str(args.topic, 500);
    if (topic.length < 3) throw new Error("Tell us what you'd like to enquire about.");
    const code = `SKQ-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const inserted = await env.DB.prepare(
      `INSERT INTO orders (code, kind, customer_name, phone, fulfilment, needed_date, note,
        status, created_at) VALUES (?, 'enquiry', ?, ?, 'pickup', ?, ?, 'New enquiry', ?)
       RETURNING id`,
    ).bind(code, customerName, phone, str(args.neededDate, 10), topic, now()).first<Row>();
    if (!inserted)
      return { ok: false, message: "Something went wrong. Please message us on WhatsApp directly.", orderCode: null, whatsapp: s.whatsapp };
    await env.DB.prepare(
      "INSERT INTO events (type, product_id, created_at) VALUES ('enquiry_sent', NULL, ?)",
    ).bind(now()).run();
    return { ok: true, message: `Enquiry ${code} saved.`, orderCode: code, whatsapp: s.whatsapp };
  },

  async adminLogin(env, args) {
    const map = await getSettingsMap(env.DB);
    const needsSetup = !map.admin_pin;
    return { ok: !needsSetup && String(args.pin ?? "") === map.admin_pin, needsSetup };
  },

  async adminSetPin(env, args) {
    const newPin = str(args.newPin, 32);
    if (newPin.length < 4) throw new Error("New PIN needs at least 4 characters.");
    const map = await getSettingsMap(env.DB);
    if (!map.admin_pin) {
      // First-time setup: no default PIN, and visitors cannot take over.
      // The owner must present the ADMIN_SETUP_TOKEN secret configured in
      // Vercel. Compared in constant-ish time via length + equality on
      // the server only; the token never ships to the client bundle.
      const expected = env.ADMIN_SETUP_TOKEN ?? "";
      const provided = String(args.setupToken ?? "");
      if (!expected)
        throw new Error("ADMIN_SETUP_TOKEN is not configured in Vercel yet. Add it in Vercel → Project → Settings → Environment Variables, redeploy, then retry.");
      if (!provided || provided.length !== expected.length || provided !== expected)
        throw new Error("Wrong setup token. Enter the ADMIN_SETUP_TOKEN you set in Vercel.");
    } else {
      await requirePin(env.DB, args.pin);
    }
    await setSetting(env.DB, "admin_pin", newPin);
    await setSetting(env.DB, "pin_is_default", "0");
    return { ok: true };
  },

  async adminData(env, args) {
    await requirePin(env.DB, args.pin);
    await ensureSeed(env.DB);
    const days = Math.min(365, Math.max(1, Math.trunc(Number(args.days) || 30)));
    const db = env.DB;
    const [products, coupons, orders, items, events, map] = await Promise.all([
      db.prepare("SELECT * FROM products ORDER BY sort_order ASC, id ASC").all<Row>(),
      db.prepare("SELECT * FROM coupons ORDER BY id DESC").all<Row>(),
      db.prepare("SELECT * FROM orders ORDER BY id DESC LIMIT 500").all<Row>(),
      db.prepare("SELECT * FROM order_items").all<Row>(),
      db.prepare("SELECT * FROM events").all<Row>(),
      getSettingsMap(db),
    ]);
    const productRows = products.results, couponRows = coupons.results;
    const orderRows = orders.results, itemRows = items.results, eventRows = events.results;

    const itemsByOrder = new Map<number, unknown[]>();
    for (const it of itemRows) {
      const list = itemsByOrder.get(Number(it.order_id)) ?? [];
      list.push({
        name: String(it.name), category: String(it.category),
        kg: it.kg === null ? null : Number(it.kg), qty: Number(it.qty),
        flavour: String(it.flavour ?? ""), cakeMessage: String(it.cake_message ?? ""),
        unitEstimate: it.unit_estimate === null ? null : Number(it.unit_estimate),
      });
      itemsByOrder.set(Number(it.order_id), list);
    }
    const ordersOut = orderRows.map((o) => ({
      id: Number(o.id), code: String(o.code), kind: String(o.kind),
      customerName: String(o.customer_name), phone: String(o.phone),
      fulfilment: String(o.fulfilment), neededDate: String(o.needed_date ?? ""),
      neededTime: String(o.needed_time ?? ""), occasion: String(o.occasion ?? ""),
      address: String(o.address ?? ""), note: String(o.note ?? ""),
      estimate: o.estimate === null ? null : Number(o.estimate),
      discount: Number(o.discount), couponCode: o.coupon_code ? String(o.coupon_code) : null,
      urgent: Number(o.urgent) === 1, status: String(o.status),
      createdAt: new Date(Number(o.created_at)).toISOString(),
      items: itemsByOrder.get(Number(o.id)) ?? [],
    }));

    const since = Date.now() - days * 86400_000;
    const recent = orderRows.filter((o) => Number(o.created_at) >= since && o.status !== "Cancelled");
    const recentOrders = recent.filter((o) => o.kind === "order");
    const recentOrderIds = new Set(recentOrders.map((o) => Number(o.id)));
    const recentItems = itemRows.filter((it) => recentOrderIds.has(Number(it.order_id)));
    const priced = recentOrders.filter((o) => o.estimate !== null);
    const estimateTotal = priced.reduce((a, o) => a + Number(o.estimate) - Number(o.discount), 0);
    const totalKg = recentItems.reduce((a, it) => a + (it.kg === null ? 0 : Number(it.kg)) * Number(it.qty), 0);
    const views = eventRows.filter((e) => e.type === "product_view" && Number(e.created_at) >= since).length;

    const dailyMap = new Map<string, { date: string; orders: number; estimate: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const key = new Date(Date.now() - i * 86400_000)
        .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      dailyMap.set(key, { date: key, orders: 0, estimate: 0 });
    }
    for (const o of recentOrders) {
      const key = new Date(Number(o.created_at))
        .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const slot = dailyMap.get(key);
      if (slot) {
        slot.orders += 1;
        slot.estimate += (o.estimate === null ? 0 : Number(o.estimate)) - Number(o.discount);
      }
    }

    const catMap = new Map<string, { category: string; orders: number; kg: number; estimate: number }>();
    const prodMap = new Map<string, { name: string; orders: number; kg: number; views: number }>();
    for (const it of recentItems) {
      const kgQty = (it.kg === null ? 0 : Number(it.kg)) * Number(it.qty);
      const cat = catMap.get(String(it.category)) ??
        { category: String(it.category), orders: 0, kg: 0, estimate: 0 };
      cat.orders += 1; cat.kg += kgQty;
      cat.estimate += (it.unit_estimate === null ? 0 : Number(it.unit_estimate)) * Number(it.qty);
      catMap.set(String(it.category), cat);
      const prod = prodMap.get(String(it.name)) ??
        { name: String(it.name), orders: 0, kg: 0, views: 0 };
      prod.orders += 1; prod.kg += kgQty;
      prodMap.set(String(it.name), prod);
    }
    const viewByProduct = new Map<number, number>();
    for (const e of eventRows) {
      if (e.type === "product_view" && e.product_id !== null && Number(e.created_at) >= since)
        viewByProduct.set(Number(e.product_id), (viewByProduct.get(Number(e.product_id)) ?? 0) + 1);
    }
    for (const p of productRows) {
      const prod = prodMap.get(String(p.name)) ??
        { name: String(p.name), orders: 0, kg: 0, views: 0 };
      prod.views = viewByProduct.get(Number(p.id)) ?? 0;
      if (prod.orders > 0 || prod.views > 0) prodMap.set(String(p.name), prod);
    }

    const needsAttention: { name: string; reason: string }[] = [];
    for (const p of productRows) {
      if (Number(p.visible) !== 1) continue;
      const v = viewByProduct.get(Number(p.id)) ?? 0;
      const ordered = recentItems.some((it) => Number(it.product_id) === Number(p.id));
      if (p.stock !== null && Number(p.stock) <= 3)
        needsAttention.push({ name: String(p.name), reason: `Low stock — only ${p.stock} left.` });
      else if (v >= 5 && !ordered)
        needsAttention.push({ name: String(p.name), reason: `Viewed ${v} times but no orders yet — check photo/price.` });
      else if (p.price_per_kg === null && p.flat_price === null)
        needsAttention.push({ name: String(p.name), reason: "No price set — customers see “Price on enquiry”." });
    }

    const statusMap = new Map<string, number>();
    for (const o of orderRows)
      statusMap.set(String(o.status), (statusMap.get(String(o.status)) ?? 0) + 1);

    return {
      products: productRows.map(productToOut),
      coupons: couponRows.map((c) => ({
        id: Number(c.id), code: String(c.code), type: String(c.type),
        value: Number(c.value), cap: c.cap === null ? null : Number(c.cap),
        minOrder: Number(c.min_order), expiry: c.expiry ? String(c.expiry) : null,
        usageLimit: c.usage_limit === null ? null : Number(c.usage_limit),
        usedCount: Number(c.used_count), active: Number(c.active) === 1,
      })),
      orders: ordersOut,
      settings: publicSettings(map),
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
        couponStats: couponRows.map((c) => ({
          code: String(c.code), usedCount: Number(c.used_count),
          discountGiven: orderRows
            .filter((o) => o.coupon_code === c.code)
            .reduce((a, o) => a + Number(o.discount), 0),
        })),
        statusCounts: [...statusMap.entries()].map(([status, count]) => ({ status, count })),
      },
    };
  },

  async adminSaveProduct(env, args) {
    await requirePin(env.DB, args.pin);
    const name = str(args.name, 120), category = str(args.category, 60);
    if (name.length < 2 || category.length < 2)
      throw new Error("Product name and category are required.");
    // Uploaded photo: stored as a data URL in Turso (free tier, no R2 needed).
    // Cap ~1.5 MB of base64 (~1.1 MB image) so the free database stays healthy;
    // the admin UI already downscales phone photos before sending.
    let imageKey: string | null | undefined;
    const image = args.image as Row | null | undefined;
    if (image) {
      const mime = String(image.mimeType ?? "");
      const data = String(image.dataBase64 ?? "");
      if (!/^image\/(jpeg|png|webp|gif)$/.test(mime))
        throw new Error("Please upload a JPG, PNG, WebP or GIF photo.");
      if (data.length > 1_500_000)
        throw new Error("Photo is too large — please use an image under about 1 MB.");
      imageKey = `data:${mime};base64,${data}`;
    }
    const kgOptions = Array.isArray(args.kgOptions)
      ? args.kgOptions.map(Number).filter((n) => n >= 0.1 && n <= 50).slice(0, 12) : [];
    const flavours = Array.isArray(args.flavours)
      ? args.flavours.map((f) => str(f, 60)).filter(Boolean).slice(0, 30) : [];
    const common = [
      name, category, str(args.description, 600), str(args.badge, 40),
      intOrNull(args.pricePerKg), intOrNull(args.flatPrice),
      str(args.unit, 20) || "kg", JSON.stringify(kgOptions),
      JSON.stringify(flavours), intOrNull(args.stock),
      args.visible === false ? 0 : 1, now(),
    ];
    const id = intOrNull(args.id);
    if (id) {
      if (imageKey !== undefined) {
        await env.DB.prepare(
          `UPDATE products SET name=?, category=?, description=?, badge=?, price_per_kg=?,
            flat_price=?, unit=?, kg_options_json=?, flavours_json=?, stock=?, visible=?,
            updated_at=?, image_key=? WHERE id=?`,
        ).bind(...common, imageKey, id).run();
      } else {
        await env.DB.prepare(
          `UPDATE products SET name=?, category=?, description=?, badge=?, price_per_kg=?,
            flat_price=?, unit=?, kg_options_json=?, flavours_json=?, stock=?, visible=?,
            updated_at=? WHERE id=?`,
        ).bind(...common, id).run();
      }
      return { ok: true, id };
    }
    const row = await env.DB.prepare(
      `INSERT INTO products (name, category, description, badge, price_per_kg, flat_price,
        unit, kg_options_json, flavours_json, stock, visible, updated_at, image_key,
        sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 999, ?)
       RETURNING id`,
    ).bind(...common, imageKey ?? null, now()).first<Row>();
    return { ok: true, id: row ? Number(row.id) : 0 };
  },

  async adminDeleteProduct(env, args) {
    await requirePin(env.DB, args.pin);
    await env.DB.prepare("DELETE FROM products WHERE id = ?")
      .bind(Math.trunc(Number(args.id))).run();
    return { ok: true };
  },

  async adminSaveCoupon(env, args) {
    await requirePin(env.DB, args.pin);
    const type = args.type === "flat" ? "flat" : "percent";
    const value = Math.trunc(Number(args.value));
    if (!value || value < 1) throw new Error("Coupon value must be at least 1.");
    if (type === "percent" && value > 90)
      throw new Error("Percent coupons can be at most 90%.");
    const code = str(args.code, 40).toUpperCase().replace(/\s+/g, "");
    if (code.length < 3) throw new Error("Coupon code needs at least 3 characters.");
    const values = [
      code, type, value,
      type === "percent" ? intOrNull(args.cap) : null,
      Math.max(0, Math.trunc(Number(args.minOrder) || 0)),
      str(args.expiry, 10) || null, intOrNull(args.usageLimit),
      args.active === false ? 0 : 1,
    ];
    const id = intOrNull(args.id);
    try {
      if (id) {
        await env.DB.prepare(
          `UPDATE coupons SET code=?, type=?, value=?, cap=?, min_order=?, expiry=?,
            usage_limit=?, active=? WHERE id=?`,
        ).bind(...values, id).run();
        return { ok: true, id };
      }
      const row = await env.DB.prepare(
        `INSERT INTO coupons (code, type, value, cap, min_order, expiry, usage_limit,
          active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      ).bind(...values, now()).first<Row>();
      return { ok: true, id: row ? Number(row.id) : 0 };
    } catch {
      throw new Error(`Coupon code ${code} already exists.`);
    }
  },

  async adminDeleteCoupon(env, args) {
    await requirePin(env.DB, args.pin);
    await env.DB.prepare("DELETE FROM coupons WHERE id = ?")
      .bind(Math.trunc(Number(args.id))).run();
    return { ok: true };
  },

  async adminSetOrderStatus(env, args) {
    await requirePin(env.DB, args.pin);
    const allowed = ["New enquiry", "Confirmed on WhatsApp", "Baking", "Ready",
      "Delivered", "Picked up", "Cancelled"];
    const status = String(args.status ?? "");
    if (!allowed.includes(status)) throw new Error("Invalid order status.");
    await env.DB.prepare("UPDATE orders SET status = ? WHERE id = ?")
      .bind(status, Math.trunc(Number(args.id))).run();
    return { ok: true };
  },

  async adminSaveSettings(env, args) {
    await requirePin(env.DB, args.pin);
    const digits = str(args.whatsapp, 16).replace(/\D/g, "");
    const whatsapp = digits.length === 10 ? `91${digits}` : digits;
    if (whatsapp.length < 11 || whatsapp.length > 15)
      throw new Error("WhatsApp number should be country code + mobile, e.g. 919987950426.");
    const entries: [string, string][] = [
      ["announcement", str(args.announcement, 300)],
      ["whatsapp", whatsapp],
      ["phone_display", str(args.phoneDisplay, 30)],
      ["address", str(args.address, 300)],
      ["hours", str(args.hours, 160)],
      ["preorder_hours", String(Math.min(720, Math.max(1, Math.trunc(Number(args.preorderHours) || 48))))],
      ["instagram", str(args.instagram, 200)],
      ["youtube", str(args.youtube, 200)],
    ];
    const newPin = str(args.newPin, 32);
    if (newPin) {
      if (newPin.length < 4) throw new Error("New PIN needs at least 4 characters.");
      entries.push(["admin_pin", newPin], ["pin_is_default", "0"]);
    }
    await env.DB.batch(entries.map(([key, value]) =>
      env.DB.prepare(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      ).bind(key, value),
    ));
    return { ok: true };
  },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json" },
  });

export async function POST(request: Request): Promise<Response> {
  try {
    const url = process.env.TURSO_DATABASE_URL;
    const authToken = process.env.TURSO_AUTH_TOKEN;
    if (!url || (!authToken && !url.startsWith("file:"))) {
      return json({
        ok: false,
        code: "DB_NOT_CONFIGURED",
        error: "Database not configured yet. Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel → Project → Settings → Environment Variables, then redeploy.",
      }, 503);
    }
    const env: Env = {
      DB: new Db(createClient({ url, authToken })),
      ADMIN_SETUP_TOKEN: process.env.ADMIN_SETUP_TOKEN,
    };
    await ensureTables(env.DB);
    const body = (await request.json().catch(() => null)) as
      | { action?: string; args?: Row } | null;
    const handler = body?.action ? handlers[body.action] : undefined;
    if (!handler) return json({ ok: false, error: "Unknown action." }, 400);
    await ensureSeed(env.DB);
    const result = await handler(env, body?.args ?? {});
    return json({ ok: true, result });
  } catch (e) {
    return json(
      { ok: false, error: e instanceof Error ? e.message : "Something went wrong." },
      400,
    );
  }
}

export async function GET(): Promise<Response> {
  return json({ ok: false, error: "Use POST /api/actions with { action, args }." }, 405);
}
