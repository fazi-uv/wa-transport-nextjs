import type { CarClass } from "@/lib/api";
import { CAR_CLASSES } from "@/lib/api";

/** WA Transport logo: blue car + location pin, as approved. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className="grid place-items-center rounded-2xl"
        style={{
          width: size,
          height: size,
          background: "linear-gradient(150deg,#38bdf8,#2563eb 70%)",
          boxShadow: "0 10px 24px rgba(37,99,235,.45), inset 0 1px 0 rgba(255,255,255,.4)",
        }}
      >
        <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M12 21s-6.5-5.4-6.5-10.2A6.5 6.5 0 1 1 18.5 10.8C18.5 15.6 12 21 12 21Z" fill="#fff" opacity="0.95" />
          <circle cx="12" cy="10.5" r="2.6" fill="#2563eb" />
        </svg>
      </span>
      <span className="leading-none">
        <span className="block text-[1.05rem] font-extrabold tracking-tight text-white">WA Transport</span>
        <span className="block text-[0.68rem] font-semibold tracking-[0.18em] text-sky-300/90 mt-1">SYDNEY · AUSTRALIA</span>
      </span>
    </span>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "ok"; children: React.ReactNode }) {
  const colors =
    tone === "error"
      ? "border-red-400/40 bg-red-500/10 text-red-200"
      : tone === "warn"
        ? "border-amber-400/40 bg-amber-500/10 text-amber-200"
        : tone === "ok"
          ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
          : "border-sky-400/40 bg-sky-500/10 text-sky-200";
  return <div className={`rounded-xl border px-3.5 py-3 text-sm leading-relaxed ${colors}`}>{children}</div>;
}

export const CAR_META: Record<CarClass, { seats: string; bags: string; note: string }> = {
  Standard: { seats: "4 seats", bags: "2 bags", note: "Everyday rides" },
  Comfort: { seats: "4 seats", bags: "3 bags", note: "Newer cars, extra space" },
  XL: { seats: "6 seats", bags: "4 bags", note: "Groups & extra luggage" },
  Premium: { seats: "4 seats", bags: "3 bags", note: "Luxury cars, top drivers" },
};

export function CarClassPicker({
  value,
  onChange,
  fares,
}: {
  value: CarClass;
  onChange: (c: CarClass) => void;
  fares?: Record<CarClass, { base: number; perKm: number; perMin: number }>;
}) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {CAR_CLASSES.map((c) => {
        const active = value === c;
        const fare = fares?.[c];
        return (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            className={`rounded-2xl border p-3 text-left transition ${
              active
                ? "border-sky-400/70 bg-sky-400/15 shadow-[0_0_0_3px_rgba(56,189,248,0.15)]"
                : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08]"
            }`}
          >
            <span className="block text-sm font-bold text-white">{c}</span>
            <span className="mt-0.5 block text-[0.72rem] text-slate-400">{CAR_META[c].note}</span>
            <span className="mt-1.5 block text-[0.72rem] text-slate-300">
              {CAR_META[c].seats} · {CAR_META[c].bags}
            </span>
            {fare && (
              <span className="mt-1 block text-[0.72rem] font-semibold text-sky-300">
                from ${fare.base.toFixed(2)} + ${fare.perKm.toFixed(2)}/km
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[0.72rem] text-slate-500">{hint}</span>}
    </label>
  );
}
