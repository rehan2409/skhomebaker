import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, fileToBase64 } from "./shim";
import { api, type ApiResponse } from "./api";

import { FIELDS } from "./shim";
import { downloadCsv, fmtKg, imgSrc, inr, waLink } from "./shared";

type AdminData = ApiResponse<"adminData">;
type Product = AdminData["products"][number];
type Coupon = AdminData["coupons"][number];
type Order = AdminData["orders"][number];

const STATUSES = ["New enquiry", "Confirmed on WhatsApp", "Baking", "Ready", "Delivered", "Picked up", "Cancelled"];
const CATEGORIES = ["Custom Cakes", "Chocolates", "Bomboloni & Bakes", "Snack Boxes & Savoury", "Favours & Gifting"];
const inputCls = "mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5";

export function Admin({ onExit }: { onExit: () => void }) {
  const [pin, setPin] = useState(() => sessionStorage.getItem("sk-admin-pin") ?? "");
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [tab, setTab] = useState<"overview" | "orders" | "products" | "coupons" | "settings">("overview");
  const [mustChangePin, setMustChangePin] = useState(false);
  const [newPinInput, setNewPinInput] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [days, setDays] = useState(30);
  const queryClient = useQueryClient();

  const data = useQuery({
    queryKey: ["admin", pin, days],
    queryFn: () => api.adminData({ pin, days }),
    enabled: pin.length > 0 && !mustChangePin,
    retry: false,
  });

  const login = useMutation({
    mutationFn: () => api.adminLogin({ pin: pinInput.trim() }),
    onSuccess: (r) => {
      if (r.needsSetup) {
        setPin("");
        setMustChangePin(true);
        setPinError("");
      } else if (r.ok) {
        sessionStorage.setItem("sk-admin-pin", pinInput.trim());
        setPin(pinInput.trim());
        setMustChangePin(false);
        setPinError("");
      } else setPinError("Wrong PIN. Try again.");
    },
    onError: () => setPinError("Couldn't check the PIN. Try again."),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["admin"] });
    queryClient.invalidateQueries({ queryKey: ["store"] });
  };

  const setOwnPin = useMutation({
    mutationFn: () => api.adminSetPin({ pin, newPin: newPinInput.trim(), setupToken: setupToken.trim() }),
    onSuccess: () => {
      sessionStorage.setItem("sk-admin-pin", newPinInput.trim());
      setPin(newPinInput.trim());
      setMustChangePin(false);
      setNewPinInput("");
      setPinError("");
    },
    onError: (e) => setPinError(e instanceof Error ? e.message : "Couldn't set the PIN."),
  });

  if (mustChangePin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-4 text-[var(--text)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <form
          className="w-full max-w-sm rounded-[2rem] bg-[var(--surface)] p-7 ring-1 ring-[var(--border)]"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (newPinInput.trim().length < 4) { setPinError("Choose a PIN of at least 4 characters."); return; }
            setOwnPin.mutate();
          }}
        >
          <h1 className="font-display text-2xl font-bold">Set your admin PIN</h1>
          <p className="mt-1 text-sm text-[var(--dim)]">
            No default PIN ships with this site. To set the first PIN, enter the
            ADMIN_SETUP_TOKEN secret you created in Cloudflare — visitors without it
            cannot take over admin. Choose your PIN to protect customer names, phone
            numbers and orders — admin opens right after.
          </p>
          <label className="mt-5 block font-medium">Your new PIN
            <input {...FIELDS.adminSetPin.newPin} aria-label="Your new PIN" type="password" inputMode="numeric"
              value={newPinInput} onChange={(e) => setNewPinInput(e.target.value)} placeholder="New PIN" className={inputCls} />
          </label>
          <label className="mt-4 block font-medium">Setup token (from Cloudflare secrets)
            <input aria-label="Setup token" type="password" autoComplete="off"
              value={setupToken} onChange={(e) => setSetupToken(e.target.value)} placeholder="ADMIN_SETUP_TOKEN" className={inputCls} />
          </label>
          {pinError && <p role="alert" className="mt-3 font-medium text-[var(--accent)]">{pinError}</p>}
          <button type="submit" disabled={setOwnPin.isPending}
            className="mt-5 w-full rounded-full bg-[var(--accent)] py-3.5 font-bold text-[var(--on-accent)] disabled:opacity-50">
            {setOwnPin.isPending ? "Saving…" : "Set PIN & open admin"}
          </button>
          <button type="button" onClick={onExit} className="mt-3 w-full rounded-full bg-[var(--soft)] py-3 font-semibold">
            Back to store
          </button>
        </form>
      </div>
    );
  }

  if (!pin || (data.error && !data.data)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-4 text-[var(--text)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <form
          className="w-full max-w-sm rounded-[2rem] bg-[var(--surface)] p-7 ring-1 ring-[var(--border)]"
          onSubmit={(e: FormEvent) => { e.preventDefault(); if (!pinInput.trim()) { setPinError("Enter the admin PIN."); return; } login.mutate(); }}
        >
          <h1 className="font-display text-2xl font-bold">SK Home Baker Admin</h1>
          <p className="mt-1 text-sm text-[var(--dim)]">Enter the admin PIN to manage cakes, coupons, orders and settings. First time here? Leave it blank and tap Open admin — the site owner sets the PIN, there is no default.</p>
          <label className="mt-5 block font-medium">Admin PIN
            <input {...FIELDS.adminLogin.pin} aria-label="Admin PIN" type="password" inputMode="numeric" value={pinInput}
              onChange={(e) => setPinInput(e.target.value)} placeholder="PIN" className={inputCls} />
          </label>
          {pinError && <p role="alert" className="mt-3 font-medium text-[var(--accent)]">{pinError}</p>}
          {data.error && pin && <p role="alert" className="mt-3 font-medium text-[var(--accent)]">Session expired or PIN changed — enter the PIN again.</p>}
          <button type="submit" disabled={login.isPending}
            className="mt-5 w-full rounded-full bg-[var(--accent)] py-3.5 font-bold text-[var(--on-accent)] disabled:opacity-50">
            {login.isPending ? "Checking…" : "Open admin"}
          </button>
          <button type="button" onClick={onExit} className="mt-3 w-full rounded-full bg-[var(--soft)] py-3 font-semibold">
            Back to store
          </button>
        </form>
      </div>
    );
  }

  const d = data.data;
  const tabs = [
    ["overview", "Overview"], ["orders", `Orders${d ? ` (${d.orders.filter((o) => o.status === "New enquiry").length} new)` : ""}`],
    ["products", "Products"], ["coupons", "Coupons"], ["settings", "Settings"],
  ] as const;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 pt-safe backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h1 className="font-display truncate text-xl font-bold">SK Home Baker Admin</h1>
            <p className="text-xs text-[var(--dim)]">Orders come to WhatsApp — no payment on the website</p>
          </div>
          <button type="button" onClick={() => { sessionStorage.removeItem("sk-admin-pin"); setPin(""); setPinInput(""); setMustChangePin(false); }}
            className="rounded-full bg-[var(--soft)] px-4 py-2 text-sm font-semibold">Lock</button>
          <button type="button" onClick={onExit}
            className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">View store</button>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 pb-3" aria-label="Admin sections">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${tab === key ? "bg-[var(--text)] text-[var(--bg)]" : "bg-[var(--soft)]"}`}>
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 pb-24">
        {data.isPending && <p className="py-10 text-center text-[var(--dim)]">Loading admin…</p>}
        {d && tab === "overview" && <Overview d={d} days={days} setDays={setDays} />}
        {d && tab === "orders" && <Orders pin={pin} orders={d.orders} whatsapp={d.settings.whatsapp} invalidate={invalidate} />}
        {d && tab === "products" && <Products pin={pin} products={d.products} invalidate={invalidate} />}
        {d && tab === "coupons" && <Coupons pin={pin} coupons={d.coupons} invalidate={invalidate} />}
        {d && tab === "settings" && <Settings pin={pin} settings={d.settings} invalidate={invalidate} onPinChanged={(p) => { sessionStorage.setItem("sk-admin-pin", p); setPin(p); }} />}
      </main>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]">
      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--dim)]">{label}</p>
      <p className="font-display mt-1 text-3xl font-bold">{value}</p>
      {sub && <p className="mt-1 text-sm text-[var(--dim)]">{sub}</p>}
    </div>
  );
}

function Overview({ d, days, setDays }: { d: AdminData; days: number; setDays: (n: number) => void }) {
  const a = d.analytics;
  const maxDaily = Math.max(1, ...a.daily.map((x) => x.orders));
  const maxCat = Math.max(1, ...a.byCategory.map((x) => x.orders));
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold">Store overview</h2>
        <label className="text-sm">Period
          <select aria-label="Analytics period" value={days} onChange={(e) => setDays(Number(e.target.value))}
            className="ml-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last year</option>
          </select>
        </label>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Order enquiries" value={String(a.orderCount)} sub={`${a.enquiryCount} general enquiries`} />
        <Stat label="Cake weight ordered" value={`${a.totalKg} kg`} sub="Across all cake orders" />
        <Stat label="Estimated value" value={a.pricedOrders ? inr(a.estimateTotal) : "—"}
          sub={a.pricedOrders ? `From ${a.pricedOrders} priced orders · avg ${inr(a.avgEstimate)}` : "Set prices in Products to see estimates"} />
        <Stat label="Product views" value={String(a.views)} sub={a.views ? `${a.conversionPct}% turned into orders` : "Quick views on the storefront"} />
      </div>

      <section className="mt-6 rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]" aria-label="Daily orders">
        <h3 className="font-display text-lg font-bold">Orders per day</h3>
        {a.orderCount === 0
          ? <p className="mt-2 text-sm text-[var(--dim)]">No orders yet in this period. Share the store link on Instagram and WhatsApp — orders will appear here with the customer's number.</p>
          : (
            <div className="mt-4 flex h-32 items-end gap-1" role="img" aria-label={`Daily order chart, peak ${maxDaily} orders in a day`}>
              {a.daily.map((x) => (
                <div key={x.date} className="group relative flex-1" title={`${x.date}: ${x.orders} orders`}>
                  <div className="w-full rounded-t-md bg-[var(--accent)]" style={{ height: `${Math.max(4, (x.orders / maxDaily) * 112)}px` }} />
                </div>
              ))}
            </div>
          )}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]" aria-label="Selling fast sections">
          <h3 className="font-display text-lg font-bold">Selling fast — sections</h3>
          {a.byCategory.length === 0 && <p className="mt-2 text-sm text-[var(--dim)]">No orders yet — section performance will show here.</p>}
          <ul className="mt-3 space-y-3">
            {a.byCategory.map((c) => (
              <li key={c.category}>
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{c.category}</span>
                  <span className="text-[var(--dim)]">{c.orders} items · {Math.round(c.kg * 10) / 10} kg{c.estimate ? ` · ${inr(c.estimate)}` : ""}</span>
                </div>
                <div className="mt-1 h-2.5 rounded-full bg-[var(--soft)]">
                  <div className="h-full rounded-full bg-[var(--gold)]" style={{ width: `${(c.orders / maxCat) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <h3 className="font-display mt-6 text-lg font-bold">Top products</h3>
          {a.topProducts.length === 0 && <p className="mt-2 text-sm text-[var(--dim)]">Nothing viewed or ordered yet.</p>}
          <ul className="mt-2 divide-y divide-[var(--border)] text-sm">
            {a.topProducts.map((p) => (
              <li key={p.name} className="flex justify-between gap-3 py-2">
                <span className="font-medium">{p.name}</span>
                <span className="whitespace-nowrap text-[var(--dim)]">{p.orders} orders · {Math.round(p.kg * 10) / 10} kg · {p.views} views</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]" aria-label="Needs attention">
          <h3 className="font-display text-lg font-bold">Needs attention</h3>
          {a.needsAttention.length === 0
            ? <p className="mt-2 text-sm text-[var(--dim)]">All good — prices set, nothing low on stock, nothing viewed-but-not-ordered.</p>
            : (
              <ul className="mt-3 space-y-2 text-sm">
                {a.needsAttention.map((n) => (
                  <li key={n.name + n.reason} className="rounded-2xl bg-[var(--soft)] p-3">
                    <strong>{n.name}</strong><span className="text-[var(--dim)]"> — {n.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          <h3 className="font-display mt-6 text-lg font-bold">Coupons</h3>
          {a.couponStats.length === 0
            ? <p className="mt-2 text-sm text-[var(--dim)]">No coupons yet — create one in the Coupons tab, e.g. FIRST10 for 10% off.</p>
            : (
              <ul className="mt-2 divide-y divide-[var(--border)] text-sm">
                {a.couponStats.map((c) => (
                  <li key={c.code} className="flex justify-between py-2">
                    <span className="font-bold">{c.code}</span>
                    <span className="text-[var(--dim)]">used {c.usedCount}× · {inr(c.discountGiven)} given</span>
                  </li>
                ))}
              </ul>
            )}
          <h3 className="font-display mt-6 text-lg font-bold">Order status</h3>
          <div className="mt-2 flex flex-wrap gap-2 text-sm">
            {a.statusCounts.length === 0 && <span className="text-[var(--dim)]">No orders yet.</span>}
            {a.statusCounts.map((s) => (
              <span key={s.status} className="rounded-full bg-[var(--soft)] px-3 py-1.5">{s.status}: <strong>{s.count}</strong></span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function Orders({ pin, orders, whatsapp, invalidate }: {
  pin: string; orders: Order[]; whatsapp: string; invalidate: () => void;
}) {
  const [filter, setFilter] = useState("All");
  const [error, setError] = useState("");
  const setStatus = useMutation({
    mutationFn: (args: { id: number; status: (typeof STATUSES)[number] }) =>
      api.adminSetOrderStatus({ pin, id: args.id, status: args.status as never }),
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't update status."),
  });
  const shown = orders.filter((o) => filter === "All" || o.status === filter || (filter === "Enquiries" && o.kind === "enquiry"));

  function exportCsv() {
    downloadCsv("sk-home-baker-orders.csv", [
      ["Order ID", "Type", "Customer", "Phone", "Items (kg)", "Flavour", "Cake message", "Needed", "Occasion", "Pickup/Delivery", "Address", "Estimate", "Discount", "Coupon", "Status", "Placed"],
      ...orders.map((o) => [
        o.code, o.kind, o.customerName, o.phone,
        o.items.map((i) => `${i.name}${i.kg !== null ? ` ${fmtKg(i.kg)}` : ""} x${i.qty}`).join("; ") || o.note,
        o.items.map((i) => i.flavour).filter(Boolean).join("; "),
        o.items.map((i) => i.cakeMessage).filter(Boolean).join("; "),
        `${o.neededDate} ${o.neededTime}`, o.occasion, o.fulfilment, o.address,
        o.estimate ?? "", o.discount, o.couponCode ?? "", o.status,
        new Date(o.createdAt).toLocaleString("en-IN"),
      ]),
    ]);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold">Orders & enquiries</h2>
        <button type="button" onClick={exportCsv} className="rounded-full bg-[var(--soft)] px-4 py-2 text-sm font-semibold">
          Export CSV
        </button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter orders">
        {["All", "Enquiries", ...STATUSES].map((s) => (
          <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${filter === s ? "bg-[var(--text)] text-[var(--bg)]" : "bg-[var(--soft)]"}`}>
            {s}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-3 font-medium text-[var(--accent)]">{error}</p>}
      {shown.length === 0 && (
        <p className="py-10 text-center text-[var(--dim)]">
          No {filter === "All" ? "orders" : filter.toLowerCase()} yet. When a customer orders, their name,
          phone number, cake and kg appear here — and the order also lands in your WhatsApp ({whatsapp}).
        </p>
      )}
      <ul className="mt-5 space-y-4">
        {shown.map((o) => (
          <li key={o.id} className="rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-display text-lg">{o.code}</strong>
              <span className="rounded-full bg-[var(--soft)] px-2.5 py-1 text-xs font-bold capitalize">{o.kind}</span>
              {o.urgent && <span className="rounded-full bg-[var(--accent)] px-2.5 py-1 text-xs font-bold text-white">Short notice</span>}
              <span className="ml-auto text-sm text-[var(--dim)]">{new Date(o.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
            </div>
            <p className="mt-2">
              <strong>{o.customerName}</strong> ·{" "}
              <a className="font-semibold underline" href={`tel:+91${o.phone}`}>+91 {o.phone}</a>{" "}
              <a className="ml-1 rounded-full bg-[var(--wa)] px-3 py-1 text-xs font-bold text-white" target="_blank" rel="noreferrer"
                href={waLink(`91${o.phone}`, `Hello ${o.customerName}! This is SK Home Baker about your ${o.kind} ${o.code}.`)}>
                WhatsApp customer
              </a>
            </p>
            {o.items.length > 0 ? (
              <ul className="mt-2 space-y-1 text-sm">
                {o.items.map((i, idx) => (
                  <li key={idx}>
                    • <strong>{i.name}</strong>
                    {i.kg !== null && <> — {fmtKg(i.kg)}</>}
                    {i.qty > 1 && <> × {i.qty}</>}
                    {i.flavour && <> · {i.flavour}</>}
                    {i.cakeMessage && <> · message: <em>“{i.cakeMessage}”</em></>}
                    {i.unitEstimate !== null && <> · est. {inr(i.unitEstimate * i.qty)}</>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm">{o.note}</p>
            )}
            <p className="mt-2 text-sm text-[var(--dim)]">
              {o.neededDate && <>Needed {o.neededDate}{o.neededTime ? ` at ${o.neededTime}` : ""} · </>}
              {o.occasion && <>{o.occasion} · </>}
              {o.kind === "order" && <>{o.fulfilment === "delivery" ? `Delivery: ${o.address}` : "Pickup from Malad East"} · </>}
              {o.estimate !== null ? <>Estimate {inr(o.estimate - o.discount)}{o.discount ? ` (coupon −${inr(o.discount)})` : ""}</> : "Price on enquiry"}
              {o.couponCode && <> · Coupon {o.couponCode}</>}
            </p>
            {o.kind === "order" && o.note && <p className="mt-1 text-sm italic text-[var(--dim)]">Note: {o.note}</p>}
            <label className="mt-3 block max-w-xs text-sm font-medium">Status
              <select aria-label={`Status for ${o.code}`} value={o.status}
                onChange={(e) => setStatus.mutate({ id: o.id, status: e.target.value as (typeof STATUSES)[number] })}
                className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

type ProductForm = {
  id: number | null; name: string; category: string; description: string; badge: string;
  pricePerKg: string; flatPrice: string; unit: string; kgOptions: string;
  flavours: string; stock: string; visible: boolean;
};
const emptyForm: ProductForm = {
  id: null, name: "", category: "Custom Cakes", description: "", badge: "",
  pricePerKg: "", flatPrice: "", unit: "kg", kgOptions: "0.5, 1, 1.5, 2, 3",
  flavours: "", stock: "", visible: true,
};

function Products({ pin, products, invalidate }: { pin: string; products: Product[]; invalidate: () => void }) {
  const [form, setForm] = useState<ProductForm | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      if (!form) throw new Error("Nothing to save.");
      const image = photo ? await fileToBase64(photo) : null;
      return api.adminSaveProduct({
        pin, id: form.id, name: form.name.trim(), category: form.category,
        description: form.description.trim(), badge: form.badge.trim(),
        pricePerKg: form.pricePerKg.trim() ? Number(form.pricePerKg) : null,
        flatPrice: form.flatPrice.trim() ? Number(form.flatPrice) : null,
        unit: form.unit.trim() || "kg",
        kgOptions: form.kgOptions.split(",").map((s) => parseFloat(s.trim())).filter((n) => n > 0),
        flavours: form.flavours.split(",").map((s) => s.trim()).filter(Boolean),
        stock: form.stock.trim() ? Number(form.stock) : null,
        visible: form.visible,
        image: image ? { dataBase64: image.dataBase64, mimeType: image.mimeType } : null,
      });
    },
    onSuccess: () => { setForm(null); setPhoto(null); setNotice("Product saved — the storefront is updated."); invalidate(); },
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't save the product."),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.adminDeleteProduct({ pin, id }),
    onSuccess: () => { setNotice("Product deleted."); invalidate(); },
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't delete."),
  });

  function edit(p: Product) {
    setError(""); setPhoto(null);
    setForm({
      id: p.id, name: p.name, category: p.category, description: p.description, badge: p.badge,
      pricePerKg: p.pricePerKg?.toString() ?? "", flatPrice: p.flatPrice?.toString() ?? "",
      unit: p.unit, kgOptions: p.kgOptions.join(", "), flavours: p.flavours.join(", "),
      stock: p.stock?.toString() ?? "", visible: p.visible,
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold">Products</h2>
        <button type="button" onClick={() => { setForm({ ...emptyForm }); setPhoto(null); setError(""); }}
          className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]">
          + Add product
        </button>
      </div>
      <p className="mt-2 text-sm text-[var(--dim)]">
        Upload your own cake photos from your device, set price per kg (or leave blank for
        “Price on enquiry”), kg options and flavours. Changes appear on the store instantly.
      </p>
      {notice && <p role="status" className="mt-3 rounded-2xl bg-[var(--soft)] px-4 py-3 text-sm">{notice}</p>}
      {error && !form && <p role="alert" className="mt-3 font-medium text-[var(--accent)]">{error}</p>}

      {form && (
        <form
          className="mt-5 rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]"
          onSubmit={(e: FormEvent) => {
            e.preventDefault(); setError("");
            if (form.name.trim().length < 2) { setError("Give the product a name."); return; }
            save.mutate();
          }}
        >
          <h3 className="font-display text-lg font-bold">{form.id ? `Edit: ${form.name}` : "New product"}</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="font-medium">Name *
              <input {...FIELDS.adminSaveProduct.name} aria-label="Product name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="e.g. Rose Celebration Cake" />
            </label>
            <label className="font-medium">Section
              <select aria-label="Product section" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="font-medium sm:col-span-2">Description
              <textarea {...FIELDS.adminSaveProduct.description} aria-label="Product description" value={form.description} rows={2}
                onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
            </label>
            <label className="font-medium">Photo from your device
              <input aria-label="Product photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} className={inputCls} />
              {photo && <span className="mt-1 block text-sm text-[var(--dim)]">{photo.name} will be uploaded on save.</span>}
            </label>
            <label className="font-medium">Badge <span className="font-normal text-[var(--dim)]">(e.g. Bestseller)</span>
              <input {...FIELDS.adminSaveProduct.badge} aria-label="Product badge" value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} className={inputCls} />
            </label>
            <label className="font-medium">Price per kg (₹) <span className="font-normal text-[var(--dim)]">blank = price on enquiry</span>
              <input {...FIELDS.adminSaveProduct.pricePerKg} aria-label="Price per kg" type="number" value={form.pricePerKg}
                onChange={(e) => setForm({ ...form, pricePerKg: e.target.value })} className={inputCls} placeholder="e.g. 1200" />
            </label>
            <label className="font-medium">Flat price (₹) <span className="font-normal text-[var(--dim)]">for boxes/pieces</span>
              <input {...FIELDS.adminSaveProduct.flatPrice} aria-label="Flat price" type="number" value={form.flatPrice}
                onChange={(e) => setForm({ ...form, flatPrice: e.target.value })} className={inputCls} placeholder="e.g. 499" />
            </label>
            <label className="font-medium">Unit
              <select aria-label="Product unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={inputCls}>
                {["kg", "box", "piece", "tin", "tray"].map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            <label className="font-medium">Kg options <span className="font-normal text-[var(--dim)]">(comma separated, blank for non-cakes)</span>
              <input aria-label="Kg options" value={form.kgOptions} onChange={(e) => setForm({ ...form, kgOptions: e.target.value })} className={inputCls} placeholder="0.5, 1, 1.5, 2, 3" />
            </label>
            <label className="font-medium sm:col-span-2">Flavours <span className="font-normal text-[var(--dim)]">(comma separated)</span>
              <input aria-label="Flavours" value={form.flavours} onChange={(e) => setForm({ ...form, flavours: e.target.value })} className={inputCls} placeholder="Chocolate Truffle, Pineapple, Butterscotch" />
            </label>
            <label className="font-medium">Stock <span className="font-normal text-[var(--dim)]">(optional, blank = made to order)</span>
              <input {...FIELDS.adminSaveProduct.stock} aria-label="Stock" type="number" value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })} className={inputCls} />
            </label>
            <label className="flex items-center gap-3 pt-6 font-medium">
              <input aria-label="Visible on store" type="checkbox" checked={form.visible}
                onChange={(e) => setForm({ ...form, visible: e.target.checked })} className="h-5 w-5" />
              Visible on store
            </label>
          </div>
          {error && <p role="alert" className="mt-3 font-medium text-[var(--accent)]">{error}</p>}
          <div className="mt-5 flex gap-3">
            <button type="submit" disabled={save.isPending}
              className="rounded-full bg-[var(--accent)] px-6 py-3 font-bold text-[var(--on-accent)] disabled:opacity-50">
              {save.isPending ? "Saving…" : "Save product"}
            </button>
            <button type="button" onClick={() => setForm(null)} className="rounded-full bg-[var(--soft)] px-6 py-3 font-semibold">Cancel</button>
          </div>
        </form>
      )}

      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {products.map((p) => {
          const src = imgSrc(p.imageUrl);
          return (
            <li key={p.id} className={`flex gap-4 rounded-3xl bg-[var(--surface)] p-4 ring-1 ring-[var(--border)] ${p.visible ? "" : "opacity-55"}`}>
              {src
                ? <img src={src} alt={p.name} className="h-20 w-20 shrink-0 rounded-2xl object-cover" />
                : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-[var(--soft)] text-xs">No photo</div>}
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug">{p.name}{!p.visible && <span className="text-[var(--dim)]"> (hidden)</span>}</p>
                <p className="text-sm text-[var(--dim)]">
                  {p.category} · {p.pricePerKg !== null ? `${inr(p.pricePerKg)}/kg` : p.flatPrice !== null ? `${inr(p.flatPrice)}/${p.unit}` : "Price on enquiry"}
                  {p.kgOptions.length > 0 && <> · {p.kgOptions.map(fmtKg).join(", ")}</>}
                  {p.stock !== null && <> · stock {p.stock}</>}
                </p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => edit(p)} className="rounded-full bg-[var(--soft)] px-4 py-1.5 text-sm font-semibold">Edit</button>
                  <ConfirmDelete label={`Delete ${p.name}`} onConfirm={() => remove.mutate(p.id)} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type CouponForm = {
  id: number | null; code: string; type: "percent" | "flat"; value: string;
  cap: string; minOrder: string; expiry: string; usageLimit: string; active: boolean;
};
const emptyCoupon: CouponForm = {
  id: null, code: "", type: "percent", value: "10", cap: "", minOrder: "0",
  expiry: "", usageLimit: "", active: true,
};

function Coupons({ pin, coupons, invalidate }: { pin: string; coupons: Coupon[]; invalidate: () => void }) {
  const [form, setForm] = useState<CouponForm | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const save = useMutation({
    mutationFn: () => {
      if (!form) throw new Error("Nothing to save.");
      return api.adminSaveCoupon({
        pin, id: form.id, code: form.code.trim(), type: form.type,
        value: Number(form.value), cap: form.cap.trim() ? Number(form.cap) : null,
        minOrder: Number(form.minOrder) || 0, expiry: form.expiry || null,
        usageLimit: form.usageLimit.trim() ? Number(form.usageLimit) : null, active: form.active,
      });
    },
    onSuccess: () => { setForm(null); setNotice("Coupon saved."); invalidate(); },
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't save the coupon."),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.adminDeleteCoupon({ pin, id }),
    onSuccess: () => { setNotice("Coupon deleted."); invalidate(); },
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't delete."),
  });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold">Coupons</h2>
        <button type="button" onClick={() => { setForm({ ...emptyCoupon }); setError(""); }}
          className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]">+ Add coupon</button>
      </div>
      <p className="mt-2 text-sm text-[var(--dim)]">
        Percent or flat-rupee coupons. The saving shows as an estimate in the customer's bag and in
        their WhatsApp message — final price is still confirmed by you on WhatsApp.
      </p>
      {notice && <p role="status" className="mt-3 rounded-2xl bg-[var(--soft)] px-4 py-3 text-sm">{notice}</p>}

      {form && (
        <form className="mt-5 rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]"
          onSubmit={(e: FormEvent) => {
            e.preventDefault(); setError("");
            if (form.code.trim().length < 3) { setError("Coupon code needs at least 3 characters."); return; }
            if (!(Number(form.value) > 0)) { setError("Enter a discount value above 0."); return; }
            save.mutate();
          }}>
          <h3 className="font-display text-lg font-bold">{form.id ? `Edit ${form.code}` : "New coupon"}</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="font-medium">Code *
              <input {...FIELDS.adminSaveCoupon.code} aria-label="Coupon code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} className={inputCls} placeholder="e.g. FIRST10" />
            </label>
            <label className="font-medium">Type
              <select aria-label="Coupon type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as "percent" | "flat" })} className={inputCls}>
                <option value="percent">Percent off (%)</option>
                <option value="flat">Flat rupees off (₹)</option>
              </select>
            </label>
            <label className="font-medium">{form.type === "percent" ? "Percent off" : "Rupees off"} *
              <input {...FIELDS.adminSaveCoupon.value} aria-label="Coupon value" type="number" value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })} className={inputCls} />
            </label>
            {form.type === "percent" && (
              <label className="font-medium">Max saving cap (₹) <span className="font-normal text-[var(--dim)]">(optional)</span>
                <input {...FIELDS.adminSaveCoupon.cap} aria-label="Coupon cap" type="number" value={form.cap}
                  onChange={(e) => setForm({ ...form, cap: e.target.value })} className={inputCls} placeholder="e.g. 300" />
              </label>
            )}
            <label className="font-medium">Minimum estimate (₹)
              <input {...FIELDS.adminSaveCoupon.minOrder} aria-label="Coupon minimum order" type="number" value={form.minOrder}
                onChange={(e) => setForm({ ...form, minOrder: e.target.value })} className={inputCls} />
            </label>
            <label className="font-medium">Expiry date <span className="font-normal text-[var(--dim)]">(optional)</span>
              <input aria-label="Coupon expiry" type="date" value={form.expiry}
                onChange={(e) => setForm({ ...form, expiry: e.target.value })} className={inputCls} />
            </label>
            <label className="font-medium">Usage limit <span className="font-normal text-[var(--dim)]">(optional)</span>
              <input {...FIELDS.adminSaveCoupon.usageLimit} aria-label="Coupon usage limit" type="number" value={form.usageLimit}
                onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} className={inputCls} />
            </label>
            <label className="flex items-center gap-3 pt-6 font-medium">
              <input aria-label="Coupon active" type="checkbox" checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-5 w-5" />
              Active
            </label>
          </div>
          {error && <p role="alert" className="mt-3 font-medium text-[var(--accent)]">{error}</p>}
          <div className="mt-5 flex gap-3">
            <button type="submit" disabled={save.isPending}
              className="rounded-full bg-[var(--accent)] px-6 py-3 font-bold text-[var(--on-accent)] disabled:opacity-50">
              {save.isPending ? "Saving…" : "Save coupon"}
            </button>
            <button type="button" onClick={() => setForm(null)} className="rounded-full bg-[var(--soft)] px-6 py-3 font-semibold">Cancel</button>
          </div>
        </form>
      )}

      {coupons.length === 0 && !form && (
        <p className="py-10 text-center text-[var(--dim)]">No coupons yet. Try FIRST10 — 10% off, capped at ₹300 — for first-time customers.</p>
      )}
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {coupons.map((c) => (
          <li key={c.id} className={`rounded-3xl bg-[var(--surface)] p-5 ring-1 ring-[var(--border)] ${c.active ? "" : "opacity-55"}`}>
            <p className="font-display text-xl font-bold">{c.code}{!c.active && <span className="text-sm text-[var(--dim)]"> (off)</span>}</p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {c.type === "percent" ? `${c.value}% off${c.cap ? ` up to ${inr(c.cap)}` : ""}` : `${inr(c.value)} off`}
              {c.minOrder > 0 && <> · min {inr(c.minOrder)}</>}
              {c.expiry && <> · expires {c.expiry}</>}
              <> · used {c.usedCount}{c.usageLimit ? `/${c.usageLimit}` : ""}×</>
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" className="rounded-full bg-[var(--soft)] px-4 py-1.5 text-sm font-semibold"
                onClick={() => setForm({
                  id: c.id, code: c.code, type: c.type, value: String(c.value),
                  cap: c.cap?.toString() ?? "", minOrder: String(c.minOrder),
                  expiry: c.expiry ?? "", usageLimit: c.usageLimit?.toString() ?? "", active: c.active,
                })}>Edit</button>
              <ConfirmDelete label={`Delete coupon ${c.code}`} onConfirm={() => remove.mutate(c.id)} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Settings({ pin, settings, invalidate, onPinChanged }: {
  pin: string; settings: AdminData["settings"]; invalidate: () => void;
  onPinChanged: (pin: string) => void;
}) {
  const [form, setForm] = useState({
    announcement: settings.announcement, whatsapp: settings.whatsapp,
    phoneDisplay: settings.phoneDisplay, address: settings.address, hours: settings.hours,
    preorderHours: String(settings.preorderHours), instagram: settings.instagram,
    youtube: settings.youtube, newPin: "",
  });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const save = useMutation({
    mutationFn: () => api.adminSaveSettings({
      pin, announcement: form.announcement.trim(), whatsapp: form.whatsapp.trim(),
      phoneDisplay: form.phoneDisplay.trim(), address: form.address.trim(),
      hours: form.hours.trim(), preorderHours: Number(form.preorderHours) || 48,
      instagram: form.instagram.trim(), youtube: form.youtube.trim(),
      newPin: form.newPin.trim() ? form.newPin.trim() : null,
    }),
    onSuccess: () => {
      setNotice("Settings saved — the storefront is updated.");
      if (form.newPin.trim()) onPinChanged(form.newPin.trim());
      setForm((f) => ({ ...f, newPin: "" }));
      invalidate();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't save settings."),
  });

  return (
    <form className="max-w-2xl" onSubmit={(e: FormEvent) => { e.preventDefault(); setError(""); save.mutate(); }}>
      <h2 className="font-display text-2xl font-bold">Store settings</h2>
      {notice && <p role="status" className="mt-3 rounded-2xl bg-[var(--soft)] px-4 py-3 text-sm">{notice}</p>}
      <div className="mt-5 space-y-4">
        <label className="block font-medium">Announcement bar
          <input {...FIELDS.adminSaveSettings.announcement} aria-label="Announcement" value={form.announcement} onChange={(e) => setForm({ ...form, announcement: e.target.value })} className={inputCls} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block font-medium">WhatsApp number <span className="font-normal text-[var(--dim)]">(orders go here)</span>
            <input {...FIELDS.adminSaveSettings.whatsapp} aria-label="WhatsApp number" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className={inputCls} placeholder="919987950426" />
          </label>
          <label className="block font-medium">Phone number shown on site
            <input {...FIELDS.adminSaveSettings.phoneDisplay} aria-label="Phone display" value={form.phoneDisplay} onChange={(e) => setForm({ ...form, phoneDisplay: e.target.value })} className={inputCls} placeholder="+91 99879 50426" />
          </label>
        </div>
        <label className="block font-medium">Address
          <textarea {...FIELDS.adminSaveSettings.address} aria-label="Address" value={form.address} rows={2} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block font-medium">Hours / ordering note
            <input {...FIELDS.adminSaveSettings.hours} aria-label="Hours" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} className={inputCls} />
          </label>
          <label className="block font-medium">Pre-order notice (hours)
            <input {...FIELDS.adminSaveSettings.preorderHours} aria-label="Pre-order hours" type="number" value={form.preorderHours}
              onChange={(e) => setForm({ ...form, preorderHours: e.target.value })} className={inputCls} />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block font-medium">Instagram link
            <input {...FIELDS.adminSaveSettings.instagram} aria-label="Instagram link" value={form.instagram} onChange={(e) => setForm({ ...form, instagram: e.target.value })} className={inputCls} />
          </label>
          <label className="block font-medium">YouTube link
            <input {...FIELDS.adminSaveSettings.youtube} aria-label="YouTube link" value={form.youtube} onChange={(e) => setForm({ ...form, youtube: e.target.value })} className={inputCls} />
          </label>
        </div>
        <label className="block font-medium">Change admin PIN <span className="font-normal text-[var(--dim)]">(leave blank to keep current)</span>
          <input {...FIELDS.adminSaveSettings.newPin} aria-label="New admin PIN" type="password" value={form.newPin}
            onChange={(e) => setForm({ ...form, newPin: e.target.value })} className={inputCls} placeholder="New PIN (min 4 characters)" />
        </label>
      </div>
      {error && <p role="alert" className="mt-3 font-medium text-[var(--accent)]">{error}</p>}
      <button type="submit" disabled={save.isPending}
        className="mt-6 rounded-full bg-[var(--accent)] px-8 py-3.5 font-bold text-[var(--on-accent)] disabled:opacity-50">
        {save.isPending ? "Saving…" : "Save settings"}
      </button>
    </form>
  );
}

function ConfirmDelete({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [arming, setArming] = useState(false);
  if (!arming) {
    return (
      <button type="button" aria-label={label} onClick={() => setArming(true)}
        className="rounded-full bg-[var(--soft)] px-4 py-1.5 text-sm font-semibold text-[var(--accent)]">Delete</button>
    );
  }
  return (
    <span className="flex gap-2">
      <button type="button" aria-label={`Confirm ${label}`} onClick={onConfirm}
        className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-sm font-bold text-[var(--on-accent)]">Yes, delete</button>
      <button type="button" aria-label="Cancel delete" onClick={() => setArming(false)}
        className="rounded-full bg-[var(--soft)] px-4 py-1.5 text-sm font-semibold">Keep</button>
    </span>
  );
}
