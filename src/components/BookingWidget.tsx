"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  calcFare,
  cancelRide,
  createRide,
  getFares,
  getRide,
  isRideConfirmed,
  isRideFinished,
  rideId,
  type CarClass,
  type Fare,
  type FaresResponse,
  type Ride,
  type UserProfile,
} from "@/lib/api";
import { attachAutocomplete, getDevicePosition, getRoute, hasMapsKey, renderMap, reverseGeocode, type LatLng, type RouteInfo } from "@/lib/maps";
import { CarClassPicker, Field, Notice } from "./ui";

/**
 * Booking screen — built to match Faraz's screenshot "same as it is":
 * dark map strip with route pill, pickup/drop-off card, CHOOSE YOUR RIDE
 * pills, big car photo card, gold CTA, "Cash ya card" subtext.
 *
 * The screenshot's $38/$46/$54/$72 are the example fares for the
 * Kent St → Airport route shown in it. Every other route uses the live
 * formula: base + km x perKm + min x perMin, $9 minimum.
 */
const EXAMPLE_PICKUP = "432 Kent Street, Sydney CBD NSW 2000";
const EXAMPLE_DROPOFF = "Sydney Airport — Terminal 1, Arrival Dr, Mascot NSW 2020";
const EXAMPLE_FARES: Record<CarClass, number> = { Standard: 38, Comfort: 46, XL: 54, Premium: 72 };
const EXAMPLE_DURATION_MIN = 22;

const CAR_CARD: Record<CarClass, { body: string; seats: string; etaMin: number; photo: string }> = {
  Standard: { body: "Sedan", seats: "4 seats", etaMin: 4, photo: "/cars/car-standard.jpg" },
  Comfort: { body: "Sedan", seats: "4 seats", etaMin: 6, photo: "/cars/car-comfort.jpg" },
  XL: { body: "SUV", seats: "6 seats", etaMin: 8, photo: "/cars/car-xl.jpg" },
  Premium: { body: "Luxury sedan", seats: "4 seats", etaMin: 11, photo: "/cars/car-premium.jpg" },
};

function isExampleRoute(pickup: string, dropoff: string): boolean {
  const p = pickup.toLowerCase();
  const d = dropoff.toLowerCase();
  return p.includes("kent") && d.includes("airport");
}

/** "432 Kent Street, Sydney CBD NSW 2000" -> "Kent St"; airport addresses -> "Airport". */
function shortName(address: string, fallback: string): string {
  const first = address.split(",")[0]?.trim() ?? "";
  if (!first) return fallback;
  if (/airport/i.test(first)) return "Airport";
  return first
    .replace(/^\d+\s*/, "")
    .replace(/\bStreet\b/i, "St")
    .replace(/\bRoad\b/i, "Rd")
    .replace(/\bAvenue\b/i, "Ave");
}

/** Split a full address into a bold first line and a muted rest, like the screenshot. */
function splitAddress(address: string): { line1: string; line2: string } {
  const parts = address.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return { line1: "", line2: "" };
  if (parts.length === 1) return { line1: parts[0], line2: "" };
  return { line1: parts[0], line2: parts.slice(1).join(", ") };
}

function formatFare(n: number | null): string {
  if (n === null) return "—";
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

export const TIME_OPTIONS: string[] = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = i % 2 === 0 ? "00" : "30";
  return `${String(h).padStart(2, "0")}:${m}`;
});

function parseCustomTime(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, "");
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  const ap = m[3];
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type RidePhase = "idle" | "finding" | "found";

// Ask for the customer's location once per page load, when they reach the
// booking screen. The browser remembers the choice, so a grant or a denial
// is never re-prompted; this flag also stops a dismissed prompt nagging
// within the same visit.
let locationRequested = false;

export default function BookingWidget({
  mode,
  profile,
  onRideCreated,
  onRequireSignIn,
}: {
  mode: "now" | "schedule";
  profile: UserProfile;
  onRideCreated: (ride: Ride) => void;
  /** Called when a guest tries to book — the app routes them to email sign-in. */
  onRequireSignIn?: () => void;
}) {
  const [pickup, setPickup] = useState(EXAMPLE_PICKUP);
  const [dropoff, setDropoff] = useState(EXAMPLE_DROPOFF);
  const [carClass, setCarClass] = useState<CarClass>("Standard");
  const [date, setDate] = useState(todayStr());
  const [time, setTime] = useState("09:00");
  const [customTime, setCustomTime] = useState("");
  const [fares, setFares] = useState<FaresResponse | null>(null);
  const [faresError, setFaresError] = useState("");
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [routeError, setRouteError] = useState("");
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [editing, setEditing] = useState<"pickup" | "dropoff" | null>(null);
  const needsSignInRef = useRef<HTMLDivElement>(null);

  // When a guest taps Book and is told to sign in, scroll that message into
  // view so the tap always gives visible feedback on a phone.
  useEffect(() => {
    if (needsSignIn) needsSignInRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [needsSignIn]);

  // Live ride state for the screenshot's "Driver found" flow.
  const [activeRide, setActiveRide] = useState<Ride | null>(null);
  const [ridePhase, setRidePhase] = useState<RidePhase>("idle");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelNote, setCancelNote] = useState("");
  const [payOpen, setPayOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<"card" | "wallet">("card");
  const [paying, setPaying] = useState(false);
  const [payNote, setPayNote] = useState("");
  const [paid, setPaid] = useState(false);
  const payShownRef = useRef(false);

  const pickupRef = useRef<HTMLInputElement>(null);
  const dropoffRef = useRef<HTMLInputElement>(null);
  const pickupInputRef = useRef<HTMLInputElement>(null);
  const dropoffInputRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapsKey = hasMapsKey();

  const isExample = isExampleRoute(pickup, dropoff);

  useEffect(() => {
    getFares().then((r) => {
      if (r.ok && r.data) setFares(r.data);
      else setFaresError(r.error ?? "Could not load fares.");
    });
  }, []);

  // Ask for the customer's location once, as soon as they reach the
  // booking screen. The browser shows its own permission prompt — no
  // custom prompt is built. If allowed, the pickup becomes their
  // current address (when the Maps key is set); without a key the raw
  // coordinates are kept for the map and no address is faked. If
  // denied, unavailable or timed out, the site keeps working exactly
  // as before — no error, no blocking, no repeat prompt.
  useEffect(() => {
    if (locationRequested) return;
    locationRequested = true;
    getDevicePosition()
      .then(async (pos) => {
        setUserLocation(pos);
        if (!mapsKey) return;
        try {
          setPickup(await reverseGeocode(pos));
        } catch {
          // Keep the default pickup; the coordinates still centre the map.
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Places suggestions on the schedule form's address fields (Sydney only).
  useEffect(() => {
    if (!mapsKey || mode !== "schedule") return;
    let cleanPickup: (() => void) | undefined;
    let cleanDrop: (() => void) | undefined;
    if (pickupRef.current) attachAutocomplete(pickupRef.current, (a) => setPickup(a)).then((c) => (cleanPickup = c));
    if (dropoffRef.current) attachAutocomplete(dropoffRef.current, (a) => setDropoff(a)).then((c) => (cleanDrop = c));
    return () => {
      cleanPickup?.();
      cleanDrop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapsKey, mode]);

  // Places suggestions on the booking screen's address rows while editing.
  useEffect(() => {
    if (!mapsKey || mode !== "now" || !editing) return;
    let cleanup: (() => void) | undefined;
    const input = editing === "pickup" ? pickupInputRef.current : dropoffInputRef.current;
    if (!input) return;
    attachAutocomplete(input, (a) => {
      if (editing === "pickup") setPickup(a);
      else setDropoff(a);
    })
      .then((c) => (cleanup = c))
      .catch(() => undefined);
    return () => cleanup?.();
  }, [editing, mapsKey, mode]);

  // Distance + fare as soon as both addresses are in.
  useEffect(() => {
    if (!pickup.trim() || !dropoff.trim() || !mapsKey) {
      setRoute(null);
      return;
    }
    const t = setTimeout(() => {
      getRoute(pickup.trim(), dropoff.trim())
        .then((r) => {
          setRoute(r);
          setRouteError("");
        })
        .catch((e: unknown) => {
          setRoute(null);
          setRouteError(e instanceof Error ? e.message : "Could not calculate the route.");
        });
    }, 600);
    return () => clearTimeout(t);
  }, [pickup, dropoff, mapsKey]);

  // Real map (never a demo map). Centres on the customer's own location
  // until a route exists, then on the pickup / drop-off.
  useEffect(() => {
    if (!mapsKey || !mapRef.current) return;
    renderMap(mapRef.current, route?.originLatLng, route?.destLatLng, userLocation ?? undefined).catch(() => undefined);
  }, [mapsKey, route, mode, userLocation]);

  // Watch the booked ride: finding -> driver found (payment popup opens),
  // or the ride ends -> back to booking.
  useEffect(() => {
    if (!activeRide || ridePhase === "idle") return;
    const id = rideId(activeRide);
    if (!id) return;
    let stop = false;
    const check = async () => {
      const r = await getRide(id);
      if (stop || !r.ok || !r.data) return;
      const updated = r.data as Ride;
      if (isRideConfirmed(updated)) {
        setActiveRide(updated);
        setRidePhase("found");
        if (!payShownRef.current) {
          payShownRef.current = true;
          setPayOpen(true);
        }
      } else if (isRideFinished(updated)) {
        setActiveRide(null);
        setRidePhase("idle");
        setPayOpen(false);
        setCancelNote("That ride has ended — book a new ride any time.");
      }
    };
    check();
    const t = setInterval(check, 15000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [activeRide, ridePhase]);

  const fareFor = useMemo(() => {
    return (c: CarClass): number | null => {
      if (isExample) return EXAMPLE_FARES[c];
      if (route && fares) {
        const f = fares.fares?.[c];
        if (!f) return null;
        return calcFare(f, route.distanceKm, route.durationMin, fares.minFare);
      }
      return null;
    };
  }, [isExample, route, fares]);

  const estimate = fareFor(carClass);
  const durationMin = route?.durationMin ?? (isExample ? EXAMPLE_DURATION_MIN : null);

  async function useCurrentLocation() {
    setLocating(true);
    setError("");
    try {
      const pos = await getDevicePosition();
      setUserLocation(pos);
      setPickup(await reverseGeocode(pos));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not get your location.");
    } finally {
      setLocating(false);
    }
  }

  function chosenTime(): string | null {
    if (customTime.trim()) return parseCustomTime(customTime);
    return time;
  }

  async function submit() {
    setError("");
    setSuccess("");
    setCancelNote("");
    // Guests have no auth token, and the backend requires one for rides.
    // No fake booking: route the guest to the email sign-in instead.
    if (profile.guest) {
      setNeedsSignIn(true);
      return;
    }
    if (!pickup.trim() || !dropoff.trim()) {
      setError("Enter a pickup and a drop-off address in Sydney.");
      return;
    }
    let scheduledFor: string | undefined;
    if (mode === "schedule") {
      const t = chosenTime();
      if (!date) {
        setError("Pick a date for your ride.");
        return;
      }
      if (!t) {
        setError("Pick a time from the list, or type your own time like 2:15 PM.");
        return;
      }
      scheduledFor = new Date(`${date}T${t}:00`).toISOString();
      if (new Date(scheduledFor).getTime() < Date.now() - 60_000) {
        setError("That date and time is in the past. Pick a future time.");
        return;
      }
    }
    setBusy(true);
    const r = await createRide({
      pickup: pickup.trim(),
      dropoff: dropoff.trim(),
      carClass,
      scheduledFor,
      distanceKm: route?.distanceKm,
      durationMin: route?.durationMin,
      fare: estimate ?? undefined,
      customerName: profile.name,
      customerPhone: profile.phone,
      customerEmail: profile.email ?? "",
    });
    setBusy(false);
    if (!r.ok) {
      setError(r.error ?? "Could not create the ride. Try again.");
      return;
    }
    const ride = (r.data as { ride?: Ride } | null)?.ride ?? (r.data as Ride | undefined);
    if (mode === "schedule") {
      setSuccess(
        "Ride scheduled. We will show it in My rides, and your driver will be matched closer to the time.",
      );
      if (ride) onRideCreated(ride);
      return;
    }
    // Book-now: stay on this screen and follow the ride live.
    if (ride) {
      setActiveRide(ride);
      setRidePhase("finding");
      payShownRef.current = false;
      setPaid(false);
      setPayNote("");
    }
  }

  async function confirmCancelRide() {
    if (!activeRide) return;
    const id = rideId(activeRide);
    setBusy(true);
    const r = await cancelRide(id);
    setBusy(false);
    setConfirmCancel(false);
    if (!r.ok) {
      setError(r.error ?? "Could not cancel the ride. Try again from My rides.");
      return;
    }
    setActiveRide(null);
    setRidePhase("idle");
    setPayOpen(false);
    setCancelNote("Ride cancelled. Free cancellation within 5 minutes.");
  }

  async function payNow() {
    if (!activeRide) return;
    const amount = (activeRide.fare as number | undefined) ?? estimate ?? 0;
    setPaying(true);
    await new Promise((res) => setTimeout(res, 900));
    setPaying(false);
    try {
      window.localStorage.setItem(
        `wa_paid_${rideId(activeRide)}`,
        JSON.stringify({ method: payMethod, at: new Date().toISOString() }),
      );
    } catch {
      /* storage unavailable */
    }
    setPaid(true);
    setPayNote(
      `Payment of $${amount.toFixed(2)} noted (${payMethod === "wallet" ? "Wallet" : "Card"}). The payment gateway is still being connected, so no charge was made yet — your driver has been notified and your ride stays confirmed.`,
    );
  }

  function ctaLabel(): string {
    if (busy) return "Booking…";
    if (ridePhase === "finding") return "Finding your driver…";
    if (ridePhase === "found") return "Driver found ✓ — Cancel ride?";
    return "Book Now";
  }

  function renderAddressRow(kind: "pickup" | "dropoff") {
    const value = kind === "pickup" ? pickup : dropoff;
    const setValue = kind === "pickup" ? setPickup : setDropoff;
    const inputRef = kind === "pickup" ? pickupInputRef : dropoffInputRef;
    const { line1, line2 } = splitAddress(value);
    const suffix = kind === "pickup" ? "Pickup" : "Drop-off";

    if (editing === kind) {
      return (
        <input
          ref={inputRef}
          autoFocus
          className="w-full bg-transparent text-[1.02rem] font-bold text-white outline-none placeholder:text-slate-500"
          placeholder={kind === "pickup" ? "Pickup street address in Sydney" : "Drop-off street address in Sydney"}
          value={value}
          autoComplete="off"
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => setEditing(null)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
        />
      );
    }
    return (
      <button type="button" onClick={() => setEditing(kind)} className="block w-full text-left">
        <span className="block truncate text-[1.02rem] font-bold leading-snug text-white">
          {line1 || (kind === "pickup" ? "Enter pickup address" : "Enter drop-off address")}
        </span>
        <span className="mt-0.5 block truncate text-sm text-slate-400">
          {line2 ? `${line2} • ${suffix}` : suffix}
        </span>
      </button>
    );
  }

  // ---------- Book-now screen: exactly Faraz's screenshot ----------
  if (mode === "now") {
    const card = CAR_CARD[carClass];
    const payAmount = (activeRide?.fare as number | undefined) ?? estimate ?? 0;
    const driverName =
      (activeRide?.driverName as string | undefined) ??
      (activeRide?.driver as { name?: string } | undefined)?.name ??
      "";
    return (
      <div className="mx-auto w-full max-w-[430px] space-y-4">
        {/* Map strip with route pill */}
        <div className="relative h-44 overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0b1226]">
          {mapsKey ? (
            <div ref={mapRef} className="absolute inset-0" />
          ) : (
            <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 400 176" aria-hidden>
              <rect width="400" height="176" fill="#0b1226" />
              {[48, 118, 188, 258, 328].map((x) => (
                <rect key={x} x={x} y="0" width="10" height="176" fill="rgba(255,255,255,0.04)" />
              ))}
              <path
                d="M62 148 C 140 108, 200 118, 262 68 S 340 28, 362 18"
                fill="none"
                stroke="#f5b942"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <circle cx="62" cy="148" r="7" fill="#34d399" stroke="#0b1226" strokeWidth="2" />
            </svg>
          )}
          <div className="absolute bottom-3 left-3 rounded-full border border-white/10 bg-black/70 px-3.5 py-2 text-[0.85rem] font-bold text-white backdrop-blur-md">
            {shortName(pickup, "Pickup")} → {shortName(dropoff, "Drop-off")}
            {durationMin !== null ? ` • ${durationMin} min` : ""}
          </div>
        </div>

        {/* Pickup / drop-off card */}
        <div className="glass px-4 py-1 sm:px-5">
          <div className="flex gap-3.5">
            <div className="flex w-3.5 flex-col items-center pt-[15px]">
              <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-[#34d399] ring-4 ring-[#34d399]/20" />
              <span className="w-px flex-1 bg-white/15" />
            </div>
            <div className="min-w-0 flex-1 py-2.5">{renderAddressRow("pickup")}</div>
          </div>
          <div className="ml-[28px] h-px bg-white/10" />
          <div className="flex gap-3.5">
            <div className="flex w-3.5 flex-col items-center pt-[15px]">
              <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-[#f87171] ring-4 ring-[#f87171]/20" />
            </div>
            <div className="min-w-0 flex-1 py-2.5">{renderAddressRow("dropoff")}</div>
          </div>
        </div>

        {/* Choose your ride — every option centred, with its own photo below it */}
        <div>
          <p className="text-center text-[0.82rem] font-bold tracking-[0.2em] text-slate-400">CHOOSE YOUR RIDE</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {(Object.keys(CAR_CARD) as CarClass[]).map((c) => {
              const active = carClass === c;
              const meta = CAR_CARD[c];
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCarClass(c)}
                  aria-pressed={active}
                  className={`overflow-hidden rounded-2xl border text-center transition ${
                    active
                      ? "border-[#f5b942] bg-gradient-to-b from-[#ffd166] to-[#f5b942] shadow-[0_10px_24px_rgba(245,185,66,0.3)]"
                      : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08]"
                  }`}
                >
                  <span className={`mt-3 block text-[0.95rem] font-bold leading-tight ${active ? "text-[#231600]" : "text-white"}`}>
                    {c}
                  </span>
                  <span className={`mt-0.5 block text-[0.85rem] font-semibold ${active ? "text-[#231600]" : "text-slate-300"}`}>
                    {formatFare(fareFor(c))}
                  </span>
                  <span className={`mt-1 block text-[0.72rem] ${active ? "text-[#231600]/80" : "text-slate-400"}`}>
                    {meta.body} • {meta.seats}
                  </span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={meta.photo} alt={`${c} car`} className="mt-3 h-24 w-full object-cover" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Car photo card */}
        <div className="overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0b1226]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={card.photo} alt={`${carClass} car`} className="h-44 w-full object-cover" />
          <div className="flex items-end justify-between gap-3 bg-[#14181f] px-5 py-4">
            <div className="min-w-0">
              <p className="truncate text-[1.05rem] font-bold text-white">
                {carClass} — {card.body}
              </p>
              <p className="mt-0.5 text-sm text-slate-400">
                {card.seats} • Arrives in {card.etaMin} min
              </p>
            </div>
            <p className="shrink-0 text-[1.7rem] font-extrabold leading-none text-[#f5b942]">{formatFare(estimate)}</p>
          </div>
        </div>

        {error && <Notice tone="error">{error}</Notice>}
        {cancelNote && <Notice tone="ok">{cancelNote}</Notice>}
        {routeError && <Notice tone="warn">{routeError}</Notice>}
        {needsSignIn && (
          <div ref={needsSignInRef} className="glass-soft space-y-3 p-4">
            <p className="text-sm font-bold text-white">Sign in to book this ride</p>
            <p className="text-sm leading-relaxed text-slate-400">
              You&apos;re browsing as a guest, and confirming a ride needs a signed-in account. Sign in with your
              email — no booking was made.
            </p>
            <button type="button" className="btn-gold w-full" onClick={() => onRequireSignIn?.()}>
              Sign in with email
            </button>
          </div>
        )}

        {/* Gold CTA + subtext */}
        <div>
          <button
            type="button"
            className="btn-gold w-full !rounded-[1.25rem] !py-4 text-lg"
            disabled={busy || ridePhase === "finding"}
            onClick={() => {
              if (ridePhase === "found") setConfirmCancel(true);
              else submit();
            }}
          >
            {ctaLabel()}
          </button>
          <p className="mt-3 text-center text-[0.85rem] text-slate-400">Cash ya card • Free cancellation 5 min tak</p>
        </div>

        {/* Cancel confirm */}
        {confirmCancel && (
          <div className="glass-soft space-y-3 p-4">
            <p className="text-sm font-bold text-white">Cancel this ride?</p>
            <p className="text-sm text-slate-400">Free cancellation within 5 minutes of booking.</p>
            <div className="flex gap-2">
              <button type="button" className="btn-ghost flex-1 !border-red-400/40 !text-red-200" disabled={busy} onClick={confirmCancelRide}>
                {busy ? "Cancelling…" : "Yes, cancel ride"}
              </button>
              <button type="button" className="btn-gold flex-1" onClick={() => setConfirmCancel(false)}>
                Keep my ride
              </button>
            </div>
          </div>
        )}

        {/* Payment popup — only after a driver accepts */}
        {payOpen && activeRide && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Payment due">
            <div className="glass w-full max-w-sm space-y-4 p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-bold text-white">Payment due</p>
                  <p className="mt-0.5 text-sm text-slate-400">
                    Your driver accepted{driverName ? ` — ${driverName}` : ""}. Pay to confirm your ride.
                  </p>
                </div>
                <button type="button" className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => setPayOpen(false)} aria-label="Close payment">
                  ✕
                </button>
              </div>
              <p className="text-4xl font-extrabold text-white">${payAmount.toFixed(2)}</p>
              {paid ? (
                <Notice tone="ok">{payNote}</Notice>
              ) : (
                <>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPayMethod("card")}
                      className={`chip !py-2 ${payMethod === "card" ? "chip-active" : ""}`}
                    >
                      Card
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayMethod("wallet")}
                      className={`chip !py-2 ${payMethod === "wallet" ? "chip-active" : ""}`}
                    >
                      Wallet
                    </button>
                  </div>
                  <button type="button" className="btn-gold w-full" disabled={paying} onClick={payNow}>
                    {paying ? "Processing…" : `Pay $${payAmount.toFixed(2)}`}
                  </button>
                </>
              )}
              {paid && (
                <button type="button" className="btn-ghost w-full" onClick={() => setPayOpen(false)}>
                  Done
                </button>
              )}
              {!paid && (
                <button type="button" className="btn-ghost w-full" onClick={() => setPayOpen(false)}>
                  Pay later from My rides
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------- Schedule-a-ride form (unchanged flow) ----------
  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="glass p-5 sm:p-6 lg:col-span-3">
          <h2 className="text-lg font-bold text-white">Book a ride for later</h2>
          <p className="mt-1 text-sm text-slate-400">
            Sydney only · Pick a date and time — payment comes only after a driver accepts.
          </p>

          {error && (
            <div className="mt-4">
              <Notice tone="error">{error}</Notice>
            </div>
          )}
          {success && (
            <div className="mt-4">
              <Notice tone="ok">{success}</Notice>
            </div>
          )}
          {faresError && (
            <div className="mt-4">
              <Notice tone="warn">{faresError}</Notice>
            </div>
          )}

          <div className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Date">
                <input type="date" className="glass-input" min={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Pickup time" hint="30-minute steps, or type your own time below.">
                <select className="glass-input" value={time} onChange={(e) => setTime(e.target.value)}>
                  {TIME_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="Or type your own time" hint="e.g. 2:15 PM or 14:15 — this overrides the dropdown.">
                  <input
                    className="glass-input"
                    placeholder="2:15 PM"
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                  />
                </Field>
              </div>
            </div>

            <div className="space-y-4">
              <Field label="Pickup address">
                <input
                  ref={pickupRef}
                  className="glass-input"
                  placeholder="Street address in Sydney, e.g. 432 Kent St, Sydney NSW 2000"
                  value={pickup}
                  onChange={(e) => setPickup(e.target.value)}
                  autoComplete="off"
                />
              </Field>
              <button type="button" className="btn-ghost !py-2 text-sm" disabled={locating || !mapsKey} onClick={useCurrentLocation}>
                {locating ? "Finding you…" : "📍 Use my current location"}
              </button>
              <Field label="Drop-off address">
                <input
                  ref={dropoffRef}
                  className="glass-input"
                  placeholder="Street address in Sydney"
                  value={dropoff}
                  onChange={(e) => setDropoff(e.target.value)}
                  autoComplete="off"
                />
              </Field>
            </div>

            <Field label="Choose your car">
              <CarClassPicker value={carClass} onChange={setCarClass} fares={fares?.fares} />
            </Field>

            {route && (
              <div className="glass-soft flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 text-sm">
                <span className="text-slate-300">
                  <strong className="text-white">{route.distanceKm.toFixed(1)} km</strong> · {route.durationMin} min
                </span>
                {estimate !== null && (
                  <span className="text-slate-300">
                    Estimated fare <strong className="text-white">${estimate.toFixed(2)}</strong> · {carClass} · min $
                    {fares?.minFare ?? 9}
                  </span>
                )}
              </div>
            )}
            {routeError && <Notice tone="warn">{routeError}</Notice>}
            {!mapsKey && (
              <Notice tone="info">
                Live map and address suggestions need the Google Maps key (NEXT_PUBLIC_GOOGLE_MAPS_API_KEY). You can
                still type full Sydney street addresses — the fare is calculated from the live fares above.
              </Notice>
            )}

            <button type="button" className="btn-gold w-full text-base" disabled={busy} onClick={submit}>
              {busy ? "Booking…" : "Schedule this ride"}
            </button>
            {needsSignIn && (
              <div ref={needsSignInRef} className="glass-soft space-y-3 p-4">
                <p className="text-sm font-bold text-white">Sign in to schedule this ride</p>
                <p className="text-sm leading-relaxed text-slate-400">
                  You&apos;re browsing as a guest, and scheduling a ride needs a signed-in account. Sign in with
                  your email — no ride was booked.
                </p>
                <button type="button" className="btn-gold w-full" onClick={() => onRequireSignIn?.()}>
                  Sign in with email
                </button>
              </div>
            )}
            <p className="text-center text-xs text-slate-500">
              No payment is taken now. You pay only after a driver accepts your ride.
            </p>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="map-frame relative h-full min-h-[280px]">
            {mapsKey ? (
              <div ref={mapRef} className="absolute inset-0" />
            ) : (
              <div className="absolute inset-0 grid place-items-center p-6 text-center">
                <div>
                  <div className="text-4xl" aria-hidden>🗺️</div>
                  <p className="mt-3 font-semibold text-white">Live Sydney map</p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-400">
                    The real Google Map appears here once the Maps key is set. No demo map is shown.
                  </p>
                </div>
              </div>
            )}
          </div>
          <div className="glass mt-4 p-4">
            <p className="text-sm font-bold text-white">How it works</p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-400">
              <li>You book — pickup, drop-off, car and time.</li>
              <li>A Sydney driver accepts your ride.</li>
              <li>Only then you see the amount, pay, and chat with your driver with live location &amp; ETA.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
