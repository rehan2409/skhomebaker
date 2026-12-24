import heroCake from "./assets/hero-cake.webp";
import heartCake from "./assets/heart-cake.webp";
import kidsCake from "./assets/kids-cake.webp";
import coffeeCake from "./assets/coffee-cake.webp";
import chocolates from "./assets/chocolates.webp";
import bomboloni from "./assets/bomboloni.webp";
import snackBox from "./assets/snack-box.webp";
import favours from "./assets/favours.webp";

export const ASSETS: Record<string, string> = {
  "asset:hero-cake": heroCake,
  "asset:heart-cake": heartCake,
  "asset:kids-cake": kidsCake,
  "asset:coffee-cake": coffeeCake,
  "asset:chocolates": chocolates,
  "asset:bomboloni": bomboloni,
  "asset:snack-box": snackBox,
  "asset:favours": favours,
};

export const HERO_IMG = heroCake;
export const BOMBOLONI_IMG = bomboloni;
export const CHOCOLATES_IMG = chocolates;

export function imgSrc(imageUrl: string | null): string | null {
  if (!imageUrl) return null;
  return ASSETS[imageUrl] ?? imageUrl;
}

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export const fmtKg = (kg: number) => `${Number.isInteger(kg) ? kg : kg.toFixed(1)} kg`;

export function waLink(whatsapp: string, message: string): string {
  return `https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
