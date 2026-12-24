import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();
import { Admin } from "./Admin";
import { BOMBOLONI_IMG, CHOCOLATES_IMG, HERO_IMG, fmtKg, imgSrc, inr, waLink } from "./shared";

type Store = ApiResponse<typeof api, "getStore">;
type Product = Store["products"][number];

type BagItem = {
  key: string; productId: number; name: string; category: string; unit: string;
  imageUrl: string | null; kg: number | null; qty: number; flavour: string;
  cakeMessage: string; pricePerKg: number | null; flatPrice: number | null;
};

type ThankYou = {
  code: string; name: string; phone: string; lines: string[];
  urgent: boolean; waUrl: string; estimate: number | null; discount: number;
  kind: "order" | "enquiry";
};

const CATEGORIES = ["All", "Custom Cakes", "Chocolates", "Bomboloni & Bakes", "Snack Boxes & Savoury", "Favours & Gifting"];
const OCCASIONS = ["Birthday", "Anniversary", "Bride-to-be", "Wedding / Nikah", "Baby shower", "Festival", "Just because", "Other"];

function unitEstimate(it: Pick<BagItem, "pricePerKg" | "flatPrice" | "kg">): number | null {
  if (it.pricePerKg !== null && it.kg !== null) return Math.round(it.pricePerKg * it.kg);
  if (it.flatPrice !== null) return it.flatPrice;
  return null;
}
function priceLabel(p: Product): string {
  if (p.pricePerKg !== null) return `${inr(p.pricePerKg)} / kg`;
  if (p.flatPrice !== null) return `${inr(p.flatPrice)} / ${p.unit}`;
  return "Price on enquiry";
}
function itemLine(it: BagItem): string {
  const bits = [it.name];
  if (it.kg !== null) bits.push(fmtKg(it.kg));
  if (it.qty > 1) bits.push(`× ${it.qty}`);
  if (it.flavour) bits.push(it.flavour);
  return bits.join(" · ");
}

function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll(".reveal:not(.in)");
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) e.target.classList.add("in"); }),
      { threshold: 0.08 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  });
}

export function App() {
  const queryClient = useQueryClient();
  const store = useQuery({ queryKey: ["store"], queryFn: () => api.getStore({}) });
  const [admin, setAdmin] = useState(false);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("featured");
  const [quick, setQuick] = useState<Product | null>(null);
  const [bag, setBag] = useState<BagItem[]>(() => {
    try { return JSON.parse(localStorage.getItem("sk-bag") ?? "[]") as BagItem[]; } catch { return []; }
  });
  const [wishlist, setWishlist] = useState<number[]>(() => {
    try { return JSON.parse(localStorage.getItem("sk-wishlist") ?? "[]") as number[]; } catch { return []; }
  });
  const [showWishlistOnly, setShowWishlistOnly] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [thankYou, setThankYou] = useState<ThankYou | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => { localStorage.setItem("sk-bag", JSON.stringify(bag)); }, [bag]);
  useEffect(() => { localStorage.setItem("sk-wishlist", JSON.stringify(wishlist)); }, [wishlist]);
  useReveal();

  const products = useMemo(() => store.data?.products ?? [], [store.data]);
  const settings = store.data?.settings;
  const whatsapp = settings?.whatsapp ?? "919987950426";

  const visible = useMemo(() => {
    let list = products.filter((p) =>
      (category === "All" || p.category === category) &&
      (!showWishlistOnly || wishlist.includes(p.id)) &&
      (p.name + p.category + p.description).toLowerCase().includes(search.trim().toLowerCase()));
    if (sort === "name") list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "price-low") list = [...list].sort((a, b) => (a.pricePerKg ?? a.flatPrice ?? Infinity) - (b.pricePerKg ?? b.flatPrice ?? Infinity));
    if (sort === "price-high") list = [...list].sort((a, b) => (b.pricePerKg ?? b.flatPrice ?? -1) - (a.pricePerKg ?? a.flatPrice ?? -1));
    return list;
  }, [products, category, search, sort, showWishlistOnly, wishlist]);

  const bagCount = bag.reduce((a, i) => a + i.qty, 0);
  const bagEstimate = useMemo(() => {
    let total: number | null = 0;
    for (const it of bag) {
      const u = unitEstimate(it);
      if (u === null) total = null;
      else if (total !== null) total += u * it.qty;
    }
    return total;
  }, [bag]);

  const trackView = useMutation({ mutationFn: (productId: number) => api.trackView({ productId }), onError: () => {} });

  function addToBag(item: Omit<BagItem, "key">) {
    const key = `${item.productId}|${item.kg ?? ""}|${item.flavour}|${item.cakeMessage}`;
    setBag((prev) => {
      const found = prev.find((i) => i.key === key);
      if (found) return prev.map((i) => (i.key === key ? { ...i, qty: i.qty + item.qty } : i));
      return [...prev, { ...item, key }];
    });
    setNotice(`${itemLine({ ...item, key })} added to your order bag.`);
  }

  if (admin) {
    return (
      <Admin
        onExit={() => { setAdmin(false); queryClient.invalidateQueries({ queryKey: ["store"] }); }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      {settings?.announcement && (
        <p className="bg-[var(--text)] px-4 py-2 text-center text-xs font-medium tracking-wide text-[var(--bg)]">
          {settings.announcement}
        </p>
      )}

      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/92 pt-safe backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3">
          <a href="#top" className="min-w-0 flex-1">
            <span className="font-display block truncate text-xl font-bold leading-tight">SK Home Baker</span>
            <span className="block text-[11px] italic text-[var(--dim)]">Making Edible Incredible · Malad East</span>
          </a>
          <button type="button" aria-label={showWishlistOnly ? "Show all products" : "Show wishlist"}
            onClick={() => setShowWishlistOnly((v) => !v)}
            className={`rounded-full px-3 py-2 text-sm ${showWishlistOnly ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--soft)]"}`}>
            ♥ {wishlist.length}
          </button>
          <button type="button" aria-label="Open order bag" onClick={() => setBagOpen(true)}
            className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">
            Bag{bagCount > 0 ? ` (${bagCount})` : ""}
          </button>
          <button type="button" aria-label="Admin mode" onClick={() => setAdmin(true)}
            className="rounded-full bg-[var(--soft)] px-3 py-2 text-sm">⚙</button>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-6xl px-4 pb-28">
        {/* Hero */}
        <section className="grid items-center gap-6 py-6 md:grid-cols-2 md:py-10">
          <div className="reveal">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--gold)]">Fresh cakes & homemade chocolates</p>
            <h1 className="font-display mt-2 text-4xl font-bold leading-[1.08] md:text-5xl">
              Making Edible <span className="italic text-[var(--accent)]">Incredible</span>
            </h1>
            <p className="mt-4 max-w-md text-base text-[var(--dim)]">
              Home-baked with love in Malad East, Mumbai. Custom celebration cakes, homemade
              chocolates and our famous pistachio bomboloni — every order is confirmed personally
              on WhatsApp. No online payment, ever.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
              {["100% Eggless", "FSSAI Approved", "Pre-order · 48 hrs prior", "★ 4.9 on Google (64 reviews)"].map((b) => (
                <span key={b} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5">{b}</span>
              ))}
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#menu" className="rounded-full bg-[var(--accent)] px-6 py-3 font-semibold text-[var(--on-accent)]">
                Order a cake
              </a>
              <a href={waLink(whatsapp, "Hello SK Home Baker! I would like to enquire about a cake order.")}
                target="_blank" rel="noreferrer"
                className="rounded-full bg-[var(--wa)] px-6 py-3 font-semibold text-white">
                WhatsApp us
              </a>
            </div>
            <p className="mt-4 text-sm text-[var(--dim)]">
              Call / WhatsApp <a className="font-semibold text-[var(--text)] underline" href={`tel:+${whatsapp}`}>{settings?.phoneDisplay ?? "+91 99879 50426"}</a>
              {" · "}@sk_home_baker on Instagram
            </p>
          </div>
          <div className="reveal relative">
            <img src={HERO_IMG} alt="Blush-pink eggless celebration cake with piped roses and a cut slice"
              className="aspect-[4/5] w-full rounded-[2rem] object-cover shadow-xl md:aspect-[5/6]" />
            <div className="absolute bottom-4 left-4 rounded-2xl bg-[var(--surface)]/95 px-4 py-3 shadow">
              <p className="font-display text-lg font-bold">★ 4.9 / 5</p>
              <p className="text-xs text-[var(--dim)]">64 Google reviews · Malad East</p>
            </div>
          </div>
        </section>

        {/* How ordering works */}
        <section className="reveal grid gap-3 py-4 sm:grid-cols-3" aria-label="How ordering works">
          {[
            ["1 · Pick your cake & kg", "Choose a design, weight (0.5–3 kg or custom), flavour and the message for the top."],
            ["2 · Leave your number", "Add your name and mobile number so we can confirm price and availability with you."],
            ["3 · Confirm on WhatsApp", "Your order opens in WhatsApp to SK Home Baker. Pay only as agreed there — nothing to pay on this site."],
          ].map(([t, d]) => (
            <div key={t} className="rounded-3xl bg-[var(--soft)] p-5">
              <h2 className="font-display text-lg font-bold">{t}</h2>
              <p className="mt-1 text-sm text-[var(--dim)]">{d}</p>
            </div>
          ))}
        </section>

        {/* Menu */}
        <section id="menu" className="scroll-mt-24 py-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl font-bold">The Menu</h2>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Everything is made to order, 100% eggless. Prices are confirmed on WhatsApp unless an estimate is shown.
                Photos show the styles we bake — see our real cakes on Instagram @sk_home_baker.
              </p>
            </div>
            <label className="text-sm">
              <span className="sr-only">Sort products</span>
              <select aria-label="Sort products" value={sort} onChange={(e) => setSort(e.target.value)}
                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2">
                <option value="featured">Featured</option>
                <option value="name">Name A–Z</option>
                <option value="price-low">Estimate: low to high</option>
                <option value="price-high">Estimate: high to low</option>
              </select>
            </label>
          </div>

          <div className="mt-4">
            <label htmlFor="search" className="sr-only">Search cakes and bakes</label>
            <input id="search" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Search cakes, bomboloni, chocolates…"
              className="w-full rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-3" />
          </div>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Menu sections">
            {CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)}
                className={`rounded-full px-4 py-2 text-sm font-medium ${category === c ? "bg-[var(--text)] text-[var(--bg)]" : "bg-[var(--soft)]"}`}>
                {c}
              </button>
            ))}
          </div>

          {notice && <p role="status" className="mt-4 rounded-2xl bg-[var(--soft)] px-4 py-3 text-sm">{notice}</p>}
          {store.isPending && <p className="py-10 text-center text-[var(--dim)]">Loading the menu…</p>}
          {store.error && (
            <div className="py-10 text-center">
              <p className="text-[var(--dim)]">The menu couldn't load.</p>
              <button type="button" onClick={() => store.refetch()} className="mt-3 rounded-full bg-[var(--accent)] px-5 py-2 font-semibold text-[var(--on-accent)]">Try again</button>
            </div>
          )}
          {store.data && visible.length === 0 && (
            <p className="py-10 text-center text-[var(--dim)]">
              {showWishlistOnly ? "Your wishlist is empty — tap ♥ on any cake to save it here." : "Nothing matches that search yet. Try “cake” or “bomboloni”, or ask us on WhatsApp — custom designs are our speciality."}
            </p>
          )}

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((p) => {
              const src = imgSrc(p.imageUrl);
              const wished = wishlist.includes(p.id);
              return (
                <article key={p.id} className="reveal overflow-hidden rounded-[1.6rem] bg-[var(--surface)] shadow-sm ring-1 ring-[var(--border)]">
                  <div className="relative">
                    {src
                      ? <img src={src} alt={p.name} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                      : <div className="flex aspect-[4/3] w-full items-center justify-center bg-[var(--soft)] font-display text-2xl italic">SK Home Baker</div>}
                    {p.badge && (
                      <span className="absolute left-3 top-3 rounded-full bg-[var(--gold)] px-3 py-1 text-xs font-bold text-white">{p.badge}</span>
                    )}
                    <button type="button" aria-label={wished ? `Remove ${p.name} from wishlist` : `Save ${p.name} to wishlist`}
                      onClick={() => setWishlist((w) => (wished ? w.filter((i) => i !== p.id) : [...w, p.id]))}
                      className={`absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-lg shadow ${wished ? "bg-[var(--accent)] text-white" : "bg-white/95 text-[var(--accent)]"}`}>
                      ♥
                    </button>
                  </div>
                  <div className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--gold)]">{p.category}</p>
                    <h3 className="font-display mt-1 text-xl font-bold leading-snug">{p.name}</h3>
                    <p className="mt-1 line-clamp-3 text-sm text-[var(--dim)]">{p.description}</p>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="font-semibold">{priceLabel(p)}</span>
                      {p.kgOptions.length > 0 && (
                        <span className="text-xs text-[var(--dim)]">{p.kgOptions.map(fmtKg).join(" · ")}</span>
                      )}
                    </div>
                    <button type="button"
                      onClick={() => { setQuick(p); trackView.mutate(p.id); }}
                      className="mt-4 w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)]">
                      {p.kgOptions.length > 0 ? "Choose kg & order" : "Order / enquire"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Bestsellers strip */}
        <section className="reveal grid gap-5 py-6 md:grid-cols-2">
          <div className="relative overflow-hidden rounded-[2rem]">
            <img src={BOMBOLONI_IMG} alt="Pistachio cream bomboloni dusted with sugar" className="aspect-[16/10] w-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-5 pt-14 text-white">
              <h2 className="font-display text-2xl font-bold">Pistachio Bomboloni</h2>
              <p className="text-sm text-white/85">Our bestseller — pillowy, sugar-dusted, filled with pistachio cream.</p>
            </div>
          </div>
          <div className="relative overflow-hidden rounded-[2rem]">
            <img src={CHOCOLATES_IMG} alt="Gift box of homemade chocolates and truffles" className="aspect-[16/10] w-full object-cover" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-5 pt-14 text-white">
              <h2 className="font-display text-2xl font-bold">Homemade Chocolates</h2>
              <p className="text-sm text-white/85">Gift boxes, return gifts and Nikah favours, made by hand.</p>
            </div>
          </div>
        </section>

        {/* Reviews */}
        <section className="reveal rounded-[2rem] bg-[var(--soft)] p-6 py-8 md:p-10" aria-label="Reviews">
          <h2 className="font-display text-3xl font-bold">Loved in Malad East</h2>
          <p className="mt-2 max-w-2xl text-[var(--dim)]">
            <strong className="text-[var(--text)]">4.9 out of 5 on Google</strong> from 64 reviews.
            Customers keep coming back for cakes that are moist, delicious and perfectly baked —
            and for custom designs that look exactly like the photo they sent.
          </p>
          <div className="mt-5 flex flex-wrap gap-2 text-sm font-medium">
            {["Moist & delicious", "Perfectly baked", "Custom designs nailed", "100% eggless", "Homemade chocolates"].map((t) => (
              <span key={t} className="rounded-full bg-[var(--surface)] px-4 py-2">★ {t}</span>
            ))}
          </div>
          <a className="mt-5 inline-block font-semibold underline"
            href="https://www.google.com/maps/search/?api=1&query=SK+Home+Baker+Malad+East+Mumbai"
            target="_blank" rel="noreferrer">
            Read reviews & get directions on Google Maps →
          </a>
        </section>

        <EnquiryForm whatsapp={whatsapp} onDone={setThankYou} />

        {/* FAQ + visit */}
        <section className="grid gap-8 py-10 md:grid-cols-2">
          <div className="reveal">
            <h2 className="font-display text-3xl font-bold">Good to know</h2>
            <div className="mt-4 space-y-3">
              {[
                ["Are all cakes really eggless?", "Yes — 100% eggless, always, and FSSAI approved. Every cake, bake and chocolate is made without egg."],
                ["How early should I order?", `Pre-order only, ${settings?.preorderHours ?? 48} hours prior, so your cake is baked fresh for your day. Need it sooner? Message us on WhatsApp and we will try our best.`],
                ["Can you copy a design from Instagram?", "Absolutely — custom designs are our speciality. Send the photo on WhatsApp with your kg, flavour and message, and we will recreate it."],
                ["How do I pay?", "There is no payment on this website. Your order goes to WhatsApp, where price, availability and payment are confirmed directly with SK Home Baker."],
                ["Pickup or delivery?", "Pickup from Malad East (near Bharat Medical, Pathan Wadi), or ask about delivery in and around Malad when you confirm on WhatsApp."],
              ].map(([q, a]) => (
                <details key={q} className="rounded-2xl bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
                  <summary className="cursor-pointer font-semibold">{q}</summary>
                  <p className="mt-2 text-sm text-[var(--dim)]">{a}</p>
                </details>
              ))}
            </div>
          </div>
          <div className="reveal">
            <h2 className="font-display text-3xl font-bold">Visit / pickup</h2>
            <p className="mt-4 text-[var(--dim)]">{settings?.address}</p>
            <p className="mt-2 text-[var(--dim)]">{settings?.hours}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a className="rounded-full bg-[var(--text)] px-5 py-3 font-semibold text-[var(--bg)]"
                href="https://www.google.com/maps/search/?api=1&query=SK+Home+Baker+near+Bharat+Medical+Pathan+Wadi+Malad+East+Mumbai+400097"
                target="_blank" rel="noreferrer">Directions</a>
              <a className="rounded-full bg-[var(--soft)] px-5 py-3 font-semibold" href={`tel:+${whatsapp}`}>Call {settings?.phoneDisplay}</a>
              {settings?.instagram && (
                <a className="rounded-full bg-[var(--soft)] px-5 py-3 font-semibold" href={settings.instagram} target="_blank" rel="noreferrer">Instagram</a>
              )}
              {settings?.youtube && (
                <a className="rounded-full bg-[var(--soft)] px-5 py-3 font-semibold" href={settings.youtube} target="_blank" rel="noreferrer">YouTube</a>
              )}
            </div>
            <p className="mt-6 text-sm text-[var(--dim)]">
              718 posts and 2,294 followers on Instagram — see the latest cakes, snack boxes,
              bomboloni and cake reviews at @sk_home_baker.
            </p>
          </div>
        </section>

        <footer className="border-t border-[var(--border)] py-8 text-center text-sm text-[var(--dim)]">
          <p className="font-display text-lg font-bold text-[var(--text)]">SK Home Baker</p>
          <p className="mt-1 italic">Bake with love · Making Edible Incredible</p>
          <p className="mt-2">Malad East, Mumbai · {settings?.phoneDisplay} · Pre-order {settings?.preorderHours ?? 48} hours prior</p>
        </footer>
      </main>

      <a href={waLink(whatsapp, "Hello SK Home Baker! I would like to order / enquire.")}
        target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp"
        className="fixed bottom-safe-offset-4 right-4 z-40 flex items-center gap-2 rounded-full bg-[var(--wa)] px-4 py-3.5 font-semibold text-white shadow-lg sm:px-5">
        <span aria-hidden>💬</span><span className="hidden sm:inline">WhatsApp</span>
      </a>

      {quick && (
        <QuickView
          product={quick}
          onClose={() => setQuick(null)}
          onAdd={(item, openBag) => {
            addToBag(item);
            setQuick(null);
            if (openBag) setBagOpen(true);
          }}
        />
      )}
      {bagOpen && (
        <BagDrawer
          bag={bag} setBag={setBag} estimate={bagEstimate}
          whatsapp={whatsapp} preorderHours={settings?.preorderHours ?? 48}
          onClose={() => setBagOpen(false)}
          onDone={(t) => { setBagOpen(false); setBag([]); setThankYou(t); }}
        />
      )}
      {thankYou && <ThankYouScreen data={thankYou} onClose={() => setThankYou(null)} />}
    </div>
  );
}

function QuickView({ product, onClose, onAdd }: {
  product: Product;
  onClose: () => void;
  onAdd: (item: Omit<BagItem, "key">, openBag: boolean) => void;
}) {
  const hasKg = product.kgOptions.length > 0;
  const [kgChoice, setKgChoice] = useState<number | "custom">(product.kgOptions[1] ?? product.kgOptions[0] ?? "custom");
  const [customKg, setCustomKg] = useState("1");
  const [flavour, setFlavour] = useState(product.flavours[0] ?? "");
  const [cakeMessage, setCakeMessage] = useState("");
  const [qty, setQty] = useState(1);
  const [error, setError] = useState("");
  const src = imgSrc(product.imageUrl);
  const kg = hasKg ? (kgChoice === "custom" ? parseFloat(customKg) : kgChoice) : null;
  const estimate = unitEstimate({ pricePerKg: product.pricePerKg, flatPrice: product.flatPrice, kg: kg ?? null });

  function submit(openBag: boolean) {
    if (hasKg && (!kg || Number.isNaN(kg) || kg < 0.1 || kg > 50)) {
      setError("Please choose a weight — pick a kg option or enter a custom weight like 2.5.");
      return;
    }
    onAdd({
      productId: product.id, name: product.name, category: product.category, unit: product.unit,
      imageUrl: product.imageUrl, kg: kg ?? null, qty, flavour, cakeMessage: cakeMessage.trim(),
      pricePerKg: product.pricePerKg, flatPrice: product.flatPrice,
    }, openBag);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={product.name}>
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] bg-[var(--bg)] pb-safe sm:rounded-[2rem]">
        {src && <img src={src} alt={product.name} className="aspect-[16/10] w-full object-cover" />}
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--gold)]">{product.category} · 100% eggless</p>
              <h2 className="font-display mt-1 text-2xl font-bold">{product.name}</h2>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="rounded-full bg-[var(--soft)] px-3 py-1.5 text-lg">✕</button>
          </div>
          <p className="mt-2 text-sm text-[var(--dim)]">{product.description}</p>
          <p className="mt-3 font-semibold">{priceLabel(product)}
            {estimate !== null && <span className="text-[var(--dim)]"> · estimate {inr(estimate * qty)}</span>}
          </p>

          {hasKg && (
            <fieldset className="mt-5">
              <legend className="font-semibold">Weight</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {product.kgOptions.map((k) => (
                  <button key={k} type="button" aria-pressed={kgChoice === k} onClick={() => setKgChoice(k)}
                    className={`rounded-full px-4 py-2 font-medium ${kgChoice === k ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--soft)]"}`}>
                    {fmtKg(k)}
                  </button>
                ))}
                <button type="button" aria-pressed={kgChoice === "custom"} onClick={() => setKgChoice("custom")}
                  className={`rounded-full px-4 py-2 font-medium ${kgChoice === "custom" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--soft)]"}`}>
                  Custom kg
                </button>
              </div>
              {kgChoice === "custom" && (
                <label className="mt-3 block text-sm">
                  Custom weight in kg
                  <input {...FIELDS.placeOrder.items.kg} aria-label="Custom weight in kg" type="number" step="0.1"
                    value={customKg} onChange={(e) => setCustomKg(e.target.value)}
                    className="mt-1 w-32 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2" />
                </label>
              )}
            </fieldset>
          )}

          {product.flavours.length > 0 && (
            <label className="mt-5 block">
              <span className="font-semibold">Flavour</span>
              <select aria-label="Flavour" value={flavour} onChange={(e) => setFlavour(e.target.value)}
                className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                {product.flavours.map((f) => <option key={f} value={f}>{f}</option>)}
                <option value="">Other — will tell on WhatsApp</option>
              </select>
            </label>
          )}

          <label className="mt-4 block">
            <span className="font-semibold">Message on the cake <span className="font-normal text-[var(--dim)]">(optional)</span></span>
            <input {...FIELDS.placeOrder.items.cakeMessage} aria-label="Message on the cake" value={cakeMessage}
              onChange={(e) => setCakeMessage(e.target.value)} placeholder="e.g. Happy Birthday Aisha!"
              className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5" />
          </label>

          <div className="mt-4 flex items-center gap-3">
            <span className="font-semibold">Quantity</span>
            <button type="button" aria-label="Decrease quantity" onClick={() => setQty((q) => Math.max(1, q - 1))}
              className="h-10 w-10 rounded-full bg-[var(--soft)] text-lg">−</button>
            <span aria-label="Quantity" className="min-w-8 text-center font-bold">{qty}</span>
            <button type="button" aria-label="Increase quantity" onClick={() => setQty((q) => Math.min(200, q + 1))}
              className="h-10 w-10 rounded-full bg-[var(--soft)] text-lg">+</button>
            <span className="text-sm text-[var(--dim)]">{product.unit === "kg" ? "cake(s)" : `${product.unit}(s)`}</span>
          </div>

          {error && <p role="alert" className="mt-3 text-sm font-medium text-[var(--accent)]">{error}</p>}
          <div className="mt-6 grid grid-cols-2 gap-3">
            <button type="button" onClick={() => submit(false)}
              className="rounded-full bg-[var(--soft)] py-3.5 font-semibold">Add to bag</button>
            <button type="button" onClick={() => submit(true)}
              className="rounded-full bg-[var(--wa)] py-3.5 font-semibold text-white">Order on WhatsApp</button>
          </div>
          <p className="mt-3 text-center text-xs text-[var(--dim)]">No payment here — price & availability confirmed on WhatsApp.</p>
        </div>
      </div>
    </div>
  );
}

function BagDrawer({ bag, setBag, estimate, whatsapp, preorderHours, onClose, onDone }: {
  bag: BagItem[];
  setBag: (fn: (prev: BagItem[]) => BagItem[]) => void;
  estimate: number | null;
  whatsapp: string;
  preorderHours: number;
  onClose: () => void;
  onDone: (t: ThankYou) => void;
}) {
  const minDate = useMemo(() => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), []);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [fulfilment, setFulfilment] = useState<"pickup" | "delivery">("pickup");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("17:00");
  const [occasion, setOccasion] = useState("Birthday");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [coupon, setCoupon] = useState("");
  const [couponMsg, setCouponMsg] = useState("");
  const [discount, setDiscount] = useState(0);
  const [appliedCoupon, setAppliedCoupon] = useState("");
  const [error, setError] = useState("");

  const urgent = useMemo(() => {
    if (!date) return false;
    const needed = new Date(`${date}T${time || "12:00"}:00+05:30`).getTime();
    return Number.isFinite(needed) && needed - Date.now() < preorderHours * 3600_000;
  }, [date, time, preorderHours]);

  const checkCoupon = useMutation({
    mutationFn: () => api.validateCoupon({ code: coupon.trim(), subtotal: estimate ?? 0 }),
    onSuccess: (r) => {
      setCouponMsg(r.message);
      setDiscount(r.ok ? r.discount : 0);
      setAppliedCoupon(r.ok || (estimate === null && coupon.trim()) ? coupon.trim().toUpperCase() : "");
    },
    onError: (e) => setCouponMsg(e instanceof Error ? e.message : "Couldn't check that coupon."),
  });

  const place = useMutation({
    mutationFn: () => api.placeOrder({
      items: bag.map((i) => ({
        productId: i.productId, kg: i.kg, qty: i.qty, flavour: i.flavour, cakeMessage: i.cakeMessage,
      })),
      customerName: name.trim(), phone: phone.trim(), fulfilment,
      neededDate: date, neededTime: time, occasion, address: address.trim(),
      couponCode: appliedCoupon || undefined, note: note.trim(),
    }),
    onSuccess: (r) => {
      if (!r.ok || !r.orderCode) { setError(r.message); return; }
      const lines = bag.map(itemLine);
      const msg = [
        `Hello SK Home Baker! I would like to order (Order ${r.orderCode}):`,
        ...bag.map((i) => {
          const bits = [`• ${itemLine(i)}`];
          if (i.cakeMessage) bits.push(`  Message on cake: “${i.cakeMessage}”`);
          const u = unitEstimate(i);
          if (u !== null) bits.push(`  Estimate: ${inr(u * i.qty)}`);
          return bits.join("\n");
        }),
        `Occasion: ${occasion}`,
        `Needed: ${date}${time ? ` at ${time}` : ""}${r.urgent ? " (short notice — please let me know if possible)" : ""}`,
        fulfilment === "delivery" ? `Delivery to: ${address.trim()}` : "Pickup from Malad East",
        r.estimate !== null ? `Estimated total: ${inr(r.estimate - r.discount)}${r.discount ? ` (after coupon saving ${inr(r.discount)})` : ""} — please confirm final price.` : "Please confirm the price.",
        appliedCoupon ? `Coupon: ${appliedCoupon}` : "",
        note.trim() ? `Note: ${note.trim()}` : "",
        `Name: ${name.trim()}`,
        `My phone: ${phone.trim()}`,
      ].filter(Boolean).join("\n");
      const url = waLink(r.whatsapp || whatsapp, msg);
      window.open(url, "_blank");
      onDone({
        code: r.orderCode, name: name.trim(), phone: phone.trim(), lines,
        urgent: r.urgent, waUrl: url, estimate: r.estimate, discount: r.discount, kind: "order",
      });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't save your order. Please try again or WhatsApp us directly."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (bag.length === 0) { setError("Your bag is empty — add a cake first."); return; }
    if (name.trim().length < 2) { setError("Please enter your name."); return; }
    const digits = phone.replace(/\D/g, "");
    const ten = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
    if (!/^[6-9]\d{9}$/.test(ten)) { setError("Please enter a valid 10-digit Indian mobile number — we need it to confirm your order."); return; }
    if (!date) { setError("Please pick the date you need your cake."); return; }
    if (fulfilment === "delivery" && address.trim().length < 8) { setError("Please enter your full delivery address, or choose pickup."); return; }
    place.mutate();
  }

  const inputCls = "mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5";

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label="Your order bag">
      <form onSubmit={submit} className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] bg-[var(--bg)] p-5 pb-safe sm:rounded-[2rem]">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold">Your order</h2>
          <button type="button" aria-label="Close bag" onClick={onClose} className="rounded-full bg-[var(--soft)] px-3 py-1.5 text-lg">✕</button>
        </div>

        {bag.length === 0 ? (
          <p className="py-8 text-center text-[var(--dim)]">Your bag is empty. Pick a cake from the menu and choose your kg.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {bag.map((it) => {
              const src = imgSrc(it.imageUrl);
              const u = unitEstimate(it);
              return (
                <li key={it.key} className="flex gap-3 rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--border)]">
                  {src && <img src={src} alt="" className="h-16 w-16 rounded-xl object-cover" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug">{itemLine(it)}</p>
                    {it.cakeMessage && <p className="text-sm italic text-[var(--dim)]">“{it.cakeMessage}”</p>}
                    <p className="text-sm text-[var(--dim)]">{u !== null ? `Estimate ${inr(u * it.qty)}` : "Price on enquiry"}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <button type="button" aria-label={`Decrease quantity of ${it.name}`}
                        onClick={() => setBag((prev) => prev.map((i) => i.key === it.key ? { ...i, qty: Math.max(1, i.qty - 1) } : i))}
                        className="h-8 w-8 rounded-full bg-[var(--soft)]">−</button>
                      <span className="min-w-6 text-center font-bold">{it.qty}</span>
                      <button type="button" aria-label={`Increase quantity of ${it.name}`}
                        onClick={() => setBag((prev) => prev.map((i) => i.key === it.key ? { ...i, qty: Math.min(200, i.qty + 1) } : i))}
                        className="h-8 w-8 rounded-full bg-[var(--soft)]">+</button>
                      <button type="button" aria-label={`Remove ${it.name} from bag`}
                        onClick={() => setBag((prev) => prev.filter((i) => i.key !== it.key))}
                        className="ml-auto text-sm font-medium text-[var(--accent)]">Remove</button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {bag.length > 0 && (
          <>
            <div className="mt-4 rounded-2xl bg-[var(--soft)] p-4 text-sm">
              {estimate !== null ? (
                <>
                  <p className="flex justify-between"><span>Estimated total</span><strong>{inr(estimate)}</strong></p>
                  {discount > 0 && <p className="mt-1 flex justify-between"><span>Coupon saving</span><strong>−{inr(discount)}</strong></p>}
                  {discount > 0 && <p className="mt-1 flex justify-between text-base"><span>Estimate after coupon</span><strong>{inr(estimate - discount)}</strong></p>}
                </>
              ) : (
                <p><strong>Price on enquiry</strong> — final price is confirmed on WhatsApp before anything is baked.</p>
              )}
              <p className="mt-1 text-[var(--dim)]">No payment on this website.</p>
            </div>

            <div className="mt-4 flex gap-2">
              <label className="flex-1">
                <span className="sr-only">Coupon code</span>
                <input {...FIELDS.placeOrder.couponCode} aria-label="Coupon code" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())}
                  placeholder="Coupon code (if any)" className={inputCls} />
              </label>
              <button type="button" disabled={!coupon.trim() || checkCoupon.isPending}
                onClick={() => checkCoupon.mutate()}
                className="mt-1.5 rounded-xl bg-[var(--text)] px-4 font-semibold text-[var(--bg)] disabled:opacity-40">
                Apply
              </button>
            </div>
            {couponMsg && <p role="status" className="mt-2 text-sm">{couponMsg}</p>}

            <div className="mt-5 space-y-4">
              <label className="block font-medium">Your name *
                <input {...FIELDS.placeOrder.customerName} aria-label="Your name" value={name} onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Priya Sharma" autoComplete="name" className={inputCls} />
              </label>
              <label className="block font-medium">Your mobile number *
                <input {...FIELDS.placeOrder.phone} aria-label="Your mobile number" value={phone} onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile, e.g. 98765 43210" inputMode="tel" autoComplete="tel" className={inputCls} />
                <span className="mt-1 block text-xs font-normal text-[var(--dim)]">SK Home Baker will confirm your order on this number.</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-medium">Date needed *
                  <input aria-label="Date needed" type="date" min={minDate} value={date}
                    onChange={(e) => setDate(e.target.value)} className={inputCls} />
                </label>
                <label className="block font-medium">Time
                  <input aria-label="Time needed" type="time" value={time}
                    onChange={(e) => setTime(e.target.value)} className={inputCls} />
                </label>
              </div>
              {urgent && (
                <p role="alert" className="rounded-2xl bg-[var(--soft)] p-3 text-sm">
                  Heads up: we usually need <strong>{preorderHours} hours</strong> notice to bake fresh.
                  You can still send this — we will confirm on WhatsApp if a slot is possible.
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-medium">Occasion
                  <select aria-label="Occasion" value={occasion} onChange={(e) => setOccasion(e.target.value)} className={inputCls}>
                    {OCCASIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </label>
                <fieldset>
                  <legend className="font-medium">Pickup / delivery</legend>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {(["pickup", "delivery"] as const).map((f) => (
                      <button key={f} type="button" aria-pressed={fulfilment === f} onClick={() => setFulfilment(f)}
                        className={`rounded-xl py-2.5 font-medium capitalize ${fulfilment === f ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--soft)]"}`}>
                        {f}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
              {fulfilment === "delivery" && (
                <label className="block font-medium">Delivery address *
                  <textarea {...FIELDS.placeOrder.address} aria-label="Delivery address" value={address} onChange={(e) => setAddress(e.target.value)}
                    placeholder="Flat, building, area, landmark, pincode" rows={2} className={inputCls} />
                </label>
              )}
              <label className="block font-medium">Anything else? <span className="font-normal text-[var(--dim)]">(design photo, colours, allergies…)</span>
                <textarea {...FIELDS.placeOrder.note} aria-label="Order note" value={note} onChange={(e) => setNote(e.target.value)} rows={2}
                  placeholder="You can also send a reference photo in the WhatsApp chat." className={inputCls} />
              </label>
            </div>

            {error && <p role="alert" className="mt-4 font-medium text-[var(--accent)]">{error}</p>}
            <button type="submit" disabled={place.isPending}
              className="mt-6 w-full rounded-full bg-[var(--wa)] py-4 text-lg font-bold text-white disabled:opacity-50">
              {place.isPending ? "Saving your order…" : "Send order on WhatsApp"}
            </button>
            <p className="mt-2 pb-2 text-center text-xs text-[var(--dim)]">
              Opens WhatsApp to SK Home Baker with your cake, kg and phone number filled in.
            </p>
          </>
        )}
      </form>
    </div>
  );
}

function EnquiryForm({ whatsapp, onDone }: { whatsapp: string; onDone: (t: ThankYou) => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [topic, setTopic] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const inputCls = "mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5";

  const send = useMutation({
    mutationFn: () => api.sendEnquiry({ customerName: name.trim(), phone: phone.trim(), topic: topic.trim(), neededDate: date }),
    onSuccess: (r) => {
      if (!r.ok || !r.orderCode) { setError(r.message); return; }
      const msg = [
        `Hello SK Home Baker! I have an enquiry (${r.orderCode}):`,
        topic.trim(),
        date ? `Date needed: ${date}` : "",
        `Name: ${name.trim()}`,
        `My phone: ${phone.trim()}`,
      ].filter(Boolean).join("\n");
      const url = waLink(r.whatsapp || whatsapp, msg);
      window.open(url, "_blank");
      onDone({
        code: r.orderCode, name: name.trim(), phone: phone.trim(), lines: [topic.trim()],
        urgent: false, waUrl: url, estimate: null, discount: 0, kind: "enquiry",
      });
      setTopic("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't send your enquiry. Please WhatsApp us directly."),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (name.trim().length < 2) { setError("Please enter your name."); return; }
    const digits = phone.replace(/\D/g, "");
    const ten = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits;
    if (!/^[6-9]\d{9}$/.test(ten)) { setError("Please enter a valid 10-digit Indian mobile number."); return; }
    if (topic.trim().length < 3) { setError("Tell us what you'd like to enquire about — cake design, kg, price, delivery…"); return; }
    send.mutate();
  }

  return (
    <section className="reveal py-10" aria-label="Send an enquiry">
      <div className="grid gap-6 rounded-[2rem] bg-[var(--surface)] p-6 ring-1 ring-[var(--border)] md:grid-cols-[1fr_1.2fr] md:p-10">
        <div>
          <h2 className="font-display text-3xl font-bold">Ask us anything</h2>
          <p className="mt-2 text-[var(--dim)]">
            Custom design in mind? Bulk chocolates for an event? Not sure how many kg you need?
            Send an enquiry with your number and it opens straight in WhatsApp — we reply personally.
          </p>
          <p className="mt-4 text-sm text-[var(--dim)]">
            Prefer to just chat?{" "}
            <a className="font-semibold text-[var(--wa)] underline" target="_blank" rel="noreferrer"
              href={waLink(whatsapp, "Hello SK Home Baker! I have a question.")}>
              Message on WhatsApp
            </a>
          </p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block font-medium">Your name *
              <input {...FIELDS.sendEnquiry.customerName} aria-label="Enquiry name" value={name} onChange={(e) => setName(e.target.value)}
                placeholder="Your name" autoComplete="name" className={inputCls} />
            </label>
            <label className="block font-medium">Your mobile number *
              <input {...FIELDS.sendEnquiry.phone} aria-label="Enquiry mobile number" value={phone} onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile" inputMode="tel" autoComplete="tel" className={inputCls} />
            </label>
          </div>
          <label className="block font-medium">What would you like to enquire about? *
            <textarea {...FIELDS.sendEnquiry.topic} aria-label="Enquiry details" value={topic} onChange={(e) => setTopic(e.target.value)} rows={3}
              placeholder="e.g. Price for a 2 kg chocolate truffle cake for Saturday, and do you deliver to Malad West?"
              className={inputCls} />
          </label>
          <label className="block font-medium">Date needed <span className="font-normal text-[var(--dim)]">(optional)</span>
            <input aria-label="Enquiry date needed" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </label>
          {error && <p role="alert" className="font-medium text-[var(--accent)]">{error}</p>}
          <button type="submit" disabled={send.isPending}
            className="w-full rounded-full bg-[var(--wa)] py-3.5 font-bold text-white disabled:opacity-50">
            {send.isPending ? "Sending…" : "Send enquiry on WhatsApp"}
          </button>
        </form>
      </div>
    </section>
  );
}

function ThankYouScreen({ data, onClose }: { data: ThankYou; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-label="Thank you">
      <div ref={ref} tabIndex={-1} className="w-full max-w-md rounded-[2rem] bg-[var(--bg)] p-7 text-center shadow-2xl outline-none">
        <p className="text-5xl" aria-hidden>🎂</p>
        <h2 className="font-display mt-3 text-3xl font-bold">Thank you, {data.name.split(" ")[0]}!</h2>
        {data.kind === "order" ? (
          <p className="mt-3 text-[var(--dim)]">
            Your order enquiry for{" "}
            <strong className="text-[var(--text)]">{data.lines.join(", ")}</strong>{" "}
            has been sent to SK Home Baker on WhatsApp. She will confirm the price and
            availability on your number <strong className="text-[var(--text)]">{data.phone}</strong>.
            Please remember we bake pre-order only, 48 hours in advance.
          </p>
        ) : (
          <p className="mt-3 text-[var(--dim)]">
            Your enquiry has been sent to SK Home Baker on WhatsApp. She will reply on your
            number <strong className="text-[var(--text)]">{data.phone}</strong> shortly.
          </p>
        )}
        {data.urgent && (
          <p className="mt-3 rounded-2xl bg-[var(--soft)] p-3 text-sm">
            Your date is inside our usual 48-hour window — we have flagged it as short notice
            and will confirm on WhatsApp if we can bake it in time.
          </p>
        )}
        {data.estimate !== null && (
          <p className="mt-3 text-sm text-[var(--dim)]">
            Estimated total {inr(data.estimate - data.discount)}
            {data.discount > 0 ? ` (coupon saving ${inr(data.discount)} applied)` : ""} — final price confirmed on WhatsApp.
          </p>
        )}
        <p className="mt-4 inline-block rounded-full bg-[var(--soft)] px-4 py-1.5 text-sm font-bold">
          {data.kind === "order" ? "Order" : "Enquiry"} ID: {data.code}
        </p>
        <div className="mt-6 space-y-3">
          <a href={data.waUrl} target="_blank" rel="noreferrer"
            className="block rounded-full bg-[var(--wa)] py-3.5 font-bold text-white">
            Open WhatsApp again
          </a>
          <button type="button" onClick={onClose}
            className="w-full rounded-full bg-[var(--soft)] py-3.5 font-semibold">
            Back to the menu
          </button>
        </div>
        <p className="mt-4 text-xs italic text-[var(--dim)]">Bake with love · SK Home Baker, Malad East</p>
      </div>
    </div>
  );
}
