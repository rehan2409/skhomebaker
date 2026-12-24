// Replacements for the Hatch space SDK client helpers, so the same
// App/Admin components run on plain Cloudflare Pages.

/** Top safe-area scrim for notched phones (visual only). */
export function SafeAreaTopScrim({ backgroundColor }: { backgroundColor?: string }) {
  return (
    <div
      aria-hidden
      style={{
        position: "fixed", top: 0, left: 0, right: 0,
        height: "env(safe-area-inset-top, 0px)",
        background: backgroundColor ?? "transparent",
        zIndex: 40, pointerEvents: "none",
      }}
    />
  );
}

/** Read a device photo as base64 for the adminSaveProduct action. */
export async function fileToBase64(
  file: File,
): Promise<{ dataBase64: string; mimeType: string }> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) {
    binary += String.fromCharCode(...buf.subarray(i, i + chunk));
  }
  return { dataBase64: btoa(binary), mimeType: file.type };
}

/**
 * Form-field attribute spreads. The original build generated validation
 * attributes from the server schema; validation now happens server-side in
 * the Pages Function, so these spreads are intentionally empty.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const FIELDS: any = new Proxy(
  {},
  { get: () => new Proxy({}, { get: () => ({}) }) },
);
