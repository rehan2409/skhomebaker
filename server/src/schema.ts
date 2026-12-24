import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull().default(""),
  badge: text("badge").notNull().default(""),
  imageKey: text("image_key"),
  pricePerKg: integer("price_per_kg"),
  flatPrice: integer("flat_price"),
  unit: text("unit").notNull().default("kg"),
  kgOptionsJson: text("kg_options_json").notNull().default("[0.5,1,1.5,2,3]"),
  flavoursJson: text("flavours_json").notNull().default("[]"),
  stock: integer("stock"),
  visible: integer("visible").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const coupons = sqliteTable("coupons", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  type: text("type", { enum: ["percent", "flat"] }).notNull(),
  value: integer("value").notNull(),
  cap: integer("cap"),
  minOrder: integer("min_order").notNull().default(0),
  expiry: text("expiry"),
  usageLimit: integer("usage_limit"),
  usedCount: integer("used_count").notNull().default(0),
  active: integer("active").notNull().default(1),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  kind: text("kind", { enum: ["order", "enquiry"] }).notNull().default("order"),
  customerName: text("customer_name").notNull(),
  phone: text("phone").notNull(),
  fulfilment: text("fulfilment", { enum: ["pickup", "delivery"] }).notNull().default("pickup"),
  neededDate: text("needed_date").notNull().default(""),
  neededTime: text("needed_time").notNull().default(""),
  occasion: text("occasion").notNull().default(""),
  address: text("address").notNull().default(""),
  note: text("note").notNull().default(""),
  estimate: integer("estimate"),
  discount: integer("discount").notNull().default(0),
  couponCode: text("coupon_code"),
  urgent: integer("urgent").notNull().default(0),
  status: text("status").notNull().default("New enquiry"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull(),
  productId: integer("product_id"),
  name: text("name").notNull(),
  category: text("category").notNull().default(""),
  kg: real("kg"),
  qty: integer("qty").notNull().default(1),
  flavour: text("flavour").notNull().default(""),
  cakeMessage: text("cake_message").notNull().default(""),
  unitEstimate: integer("unit_estimate"),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const events = sqliteTable("events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  type: text("type").notNull(),
  productId: integer("product_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
