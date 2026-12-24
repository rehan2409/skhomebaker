// Shared API types — mirror the response shapes of functions/api/actions.ts.
export interface Product {
  id: number; name: string; category: string; description: string;
  badge: string; imageUrl: string | null;
  pricePerKg: number | null; flatPrice: number | null;
  unit: string; kgOptions: number[]; flavours: string[];
  stock: number | null; visible: boolean;
}
export interface Settings {
  announcement: string; whatsapp: string; phoneDisplay: string;
  address: string; hours: string; preorderHours: number;
  instagram: string; youtube: string;
}
export interface Coupon {
  id: number; code: string; type: "percent" | "flat"; value: number;
  cap: number | null; minOrder: number; expiry: string | null;
  usageLimit: number | null; usedCount: number; active: boolean;
}
export interface OrderItem {
  name: string; category: string; kg: number | null; qty: number;
  flavour: string; cakeMessage: string; unitEstimate: number | null;
}
export interface Order {
  id: number; code: string; kind: string; customerName: string;
  phone: string; fulfilment: string; neededDate: string; neededTime: string;
  occasion: string; address: string; note: string;
  estimate: number | null; discount: number; couponCode: string | null;
  urgent: boolean; status: string; createdAt: string;
  items: OrderItem[];
}
export interface Analytics {
  days: number; orderCount: number; enquiryCount: number;
  estimateTotal: number; pricedOrders: number; avgEstimate: number;
  totalKg: number; views: number; conversionPct: number;
  daily: { date: string; orders: number; estimate: number }[];
  byCategory: { category: string; orders: number; kg: number; estimate: number }[];
  topProducts: { name: string; orders: number; kg: number; views: number }[];
  needsAttention: { name: string; reason: string }[];
  couponStats: { code: string; usedCount: number; discountGiven: number }[];
  statusCounts: { status: string; count: number }[];
}

export interface OrderItemIn {
  productId: number; kg: number | null; qty: number;
  flavour: string; cakeMessage: string;
}

export interface Actions {
  seedStore: { req: Record<string, never>; res: { ok: boolean } };
  getStore: { req: Record<string, never>; res: { products: Product[]; settings: Settings } };
  trackView: { req: { productId: number }; res: { ok: boolean } };
  validateCoupon: {
    req: { code: string; subtotal: number };
    res: { ok: boolean; discount: number; message: string };
  };
  placeOrder: {
    req: {
      items: OrderItemIn[]; customerName: string; phone: string;
      fulfilment: "pickup" | "delivery"; neededDate: string; neededTime: string;
      occasion: string; address: string; couponCode?: string; note: string;
    };
    res: {
      ok: boolean; message: string; orderCode: string | null;
      estimate: number | null; discount: number; urgent: boolean; whatsapp: string;
    };
  };
  sendEnquiry: {
    req: { customerName: string; phone: string; topic: string; neededDate: string };
    res: { ok: boolean; message: string; orderCode: string | null; whatsapp: string };
  };
  adminLogin: { req: { pin: string }; res: { ok: boolean; needsSetup: boolean } };
  adminSetPin: {
    req: { pin: string; newPin: string; setupToken?: string };
    res: { ok: boolean };
  };
  adminData: {
    req: { pin: string; days: number };
    res: {
      products: Product[]; coupons: Coupon[]; orders: Order[];
      settings: Settings; analytics: Analytics;
    };
  };
  adminSaveProduct: {
    req: {
      pin: string; id: number | null; name: string; category: string;
      description: string; badge: string;
      pricePerKg: number | null; flatPrice: number | null; unit: string;
      kgOptions: number[]; flavours: string[]; stock: number | null;
      visible: boolean;
      image: { dataBase64: string; mimeType: string } | null;
    };
    res: { ok: boolean; id: number };
  };
  adminDeleteProduct: { req: { pin: string; id: number }; res: { ok: boolean } };
  adminSaveCoupon: {
    req: {
      pin: string; id: number | null; code: string;
      type: "percent" | "flat"; value: number; cap: number | null;
      minOrder: number; expiry: string | null;
      usageLimit: number | null; active: boolean;
    };
    res: { ok: boolean; id: number };
  };
  adminDeleteCoupon: { req: { pin: string; id: number }; res: { ok: boolean } };
  adminSetOrderStatus: {
    req: { pin: string; id: number; status: string };
    res: { ok: boolean };
  };
  adminSaveSettings: {
    req: {
      pin: string; announcement: string; whatsapp: string;
      phoneDisplay: string; address: string; hours: string;
      preorderHours: number; instagram: string; youtube: string;
      newPin: string | null;
    };
    res: { ok: boolean };
  };
}

export type ApiResponse<K extends keyof Actions> = Actions[K]["res"];
