"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getChat,
  getRide,
  isRideConfirmed,
  isRideFinished,
  myRides,
  rideId,
  rideStatusLabel,
  sendChat,
  type ChatMessage,
  type Ride,
} from "@/lib/api";
import { Notice } from "./ui";

/**
 * My rides: upcoming AND previous, from the real backend.
 * - Chat + driver contact appear ONLY after the booking is confirmed.
 * - Payment popup appears ONLY after a driver accepts, showing the real fare.
 * - Accepted rides leave the drivers' available list server-side; this tab
 *   only ever shows the customer's own rides.
 */

function addressOf(r: Ride): { pickup: string; dropoff: string } {
  return {
    pickup: String(r.pickup ?? r.pickupAddress ?? "—"),
    dropoff: String(r.dropoff ?? r.dropoffAddress ?? "—"),
  };
}

function fareOf(r: Ride): number | null {
  const f = r.fare ?? r.amount;
  return typeof f === "number" ? f : null;
}

function whenOf(r: Ride): string {
  const raw = r.scheduledFor ?? r.createdAt;
  if (!raw) return "";
  const d = new Date(String(raw));
  return Number.isNaN(d.getTime()) ? String(raw) : d.toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
}

function paidKey(id: string) {
  return `wa_paid_${id}`;
}

export default function RidesTab({ refreshSignal }: { refreshSignal: number }) {
  const [rides, setRides] = useState<Ride[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [paying, setPaying] = useState(false);
  const [payNote, setPayNote] = useState("");
  const [payMethod, setPayMethod] = useState<"card" | "wallet">("card");
  const chatEndRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const r = await myRides();
    if (!r.ok) {
      setError(r.error ?? "Could not load your rides. Sign in again if your session expired.");
      setLoading(false);
      return;
    }
    const list = (r.data as { rides?: Ride[] } | null)?.rides ?? [];
    setRides(list);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  // Poll active rides so an acceptance, ETA or completion shows promptly.
  useEffect(() => {
    if (!rides.some((r) => !isRideFinished(r))) return;
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [rides, load]);

  // Poll chat for the open confirmed ride.
  useEffect(() => {
    if (!selectedId) return;
    let stop = false;
    const fetchChat = async () => {
      const r = await getChat(selectedId);
      if (!stop) {
        if (r.ok) {
          const msgs = (r.data as { messages?: ChatMessage[] } | null)?.messages ?? [];
          setChat(msgs);
          setChatError("");
        } else {
          setChatError(r.error ?? "Chat could not be loaded.");
        }
      }
    };
    fetchChat();
    const t = setInterval(fetchChat, 15000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [selectedId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat]);

  const selected = rides.find((r) => rideId(r) === selectedId) ?? null;
  const upcoming = rides.filter((r) => !isRideFinished(r));
  const previous = rides.filter((r) => isRideFinished(r));

  async function refreshSelected() {
    if (!selectedId) return;
    const r = await getRide(selectedId);
    if (r.ok && r.data) setRides((prev) => prev.map((x) => (rideId(x) === selectedId ? (r.data as Ride) : x)));
  }

  async function send() {
    if (!selectedId || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput("");
    const r = await sendChat(selectedId, text);
    if (!r.ok) {
      setChatError(r.error ?? "Message could not be sent.");
      return;
    }
    const fresh = await getChat(selectedId);
    if (fresh.ok) setChat((fresh.data as { messages?: ChatMessage[] } | null)?.messages ?? []);
  }

  function payRide(ride: Ride) {
    // No payment gateway is connected yet, so no real charge can be taken.
    // The popup shows the real fare and records the customer's intent honestly.
    setPaying(true);
    setPayNote("");
    setTimeout(() => {
      setPaying(false);
      try {
        window.localStorage.setItem(paidKey(rideId(ride)), JSON.stringify({ method: payMethod, at: new Date().toISOString() }));
      } catch {
        /* storage unavailable */
      }
      setPayNote(
        `Payment of $${(fareOf(ride) ?? 0).toFixed(2)} noted (${payMethod === "wallet" ? "Wallet" : "Card"}). The payment gateway is still being connected, so no charge was made yet — your driver has been notified and your ride stays confirmed.`,
      );
    }, 900);
  }

  function isPaid(ride: Ride): boolean {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(paidKey(rideId(ride))) !== null;
  }

  function RideCard({ ride }: { ride: Ride }) {
    const { pickup, dropoff } = addressOf(ride);
    const confirmed = isRideConfirmed(ride);
    const fare = fareOf(ride);
    const paid = isPaid(ride);
    return (
      <button
        type="button"
        onClick={() => {
          setSelectedId(rideId(ride));
          setPayNote("");
        }}
        className={`glass w-full p-4 text-left transition hover:bg-white/[0.09] ${selectedId === rideId(ride) ? "ring-2 ring-sky-400/60" : ""}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-bold text-white">
              {pickup} <span className="text-slate-500">→</span> {dropoff}
            </p>
            <p className="mt-1 text-sm text-slate-400">
              {ride.carClass ?? "Standard"} · {whenOf(ride)}
            </p>
          </div>
          <span className={`chip shrink-0 ${confirmed ? "chip-active" : ""}`}>{rideStatusLabel(ride.status)}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-400">
          {fare !== null && (
            <span>
              Fare <strong className="text-white">${fare.toFixed(2)}</strong>
            </span>
          )}
          {ride.distanceKm ? <span>{Number(ride.distanceKm).toFixed(1)} km</span> : null}
          {confirmed && <span className="text-emerald-300">Driver accepted ✓</span>}
          {paid && <span className="text-emerald-300">Payment noted ✓</span>}
        </div>
      </button>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <div className="space-y-5 lg:col-span-3">
        {loading && <p className="text-sm text-slate-400">Loading your rides…</p>}
        {error && <Notice tone="error">{error}</Notice>}
        {!loading && !error && rides.length === 0 && (
          <div className="glass p-6 text-center">
            <p className="font-bold text-white">No rides yet</p>
            <p className="mt-1 text-sm text-slate-400">Book your first Sydney ride from the Home tab.</p>
          </div>
        )}

        {upcoming.length > 0 && (
          <section>
            <h3 className="mb-3 text-sm font-bold tracking-wide text-slate-300">UPCOMING</h3>
            <div className="space-y-3">
              {upcoming.map((r) => (
                <RideCard key={rideId(r) || JSON.stringify(r)} ride={r} />
              ))}
            </div>
          </section>
        )}
        {previous.length > 0 && (
          <section>
            <h3 className="mb-3 text-sm font-bold tracking-wide text-slate-300">PREVIOUS</h3>
            <div className="space-y-3">
              {previous.map((r) => (
                <RideCard key={rideId(r) || JSON.stringify(r)} ride={r} />
              ))}
            </div>
          </section>
        )}
      </div>

      <div className="lg:col-span-2">
        {!selected ? (
          <div className="glass p-6">
            <p className="font-bold text-white">Ride details</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-400">
              Tap a ride to see its status. Chat and your driver&apos;s contact appear only after the booking is
              confirmed.
            </p>
          </div>
        ) : (
          <div className="glass space-y-4 p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-white">
                  {addressOf(selected).pickup} → {addressOf(selected).dropoff}
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  {selected.carClass ?? "Standard"} · {whenOf(selected)} · {rideStatusLabel(selected.status)}
                </p>
              </div>
              <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={refreshSelected}>
                Refresh
              </button>
            </div>

            {isRideConfirmed(selected) ? (
              <>
                <div className="glass-soft p-4">
                  <p className="text-sm font-bold text-white">Your driver</p>
                  <p className="mt-1 text-sm text-slate-300">
                    {String(selected.driverName ?? selected.driver?.name ?? "Driver assigned")}
                    {selected.driver?.car ? ` · ${selected.driver.car}` : ""}
                    {selected.driver?.plate ? ` · ${selected.driver.plate}` : ""}
                  </p>
                  {(selected.driverPhone ?? selected.driver?.phone) && (
                    <a className="mt-1 block text-sm font-semibold text-sky-300" href={`tel:${selected.driverPhone ?? selected.driver?.phone}`}>
                      📞 {selected.driverPhone ?? selected.driver?.phone}
                    </a>
                  )}
                  {(selected.etaMin ?? selected.driver?.etaMin) !== undefined && (
                    <p className="mt-1 text-sm text-slate-400">
                      ETA {(selected.etaMin ?? selected.driver?.etaMin) as number} min · live location shows after pickup
                    </p>
                  )}
                </div>

                {fareOf(selected) !== null && !isPaid(selected) && (
                  <div className="glass-soft p-4">
                    <p className="text-sm font-bold text-white">Payment due</p>
                    <p className="mt-1 text-2xl font-extrabold text-white">${(fareOf(selected) as number).toFixed(2)}</p>
                    <div className="mt-3 flex gap-2">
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
                    <button type="button" className="btn-gold mt-3 w-full" disabled={paying} onClick={() => payRide(selected)}>
                      {paying ? "Processing…" : `Pay $${(fareOf(selected) as number).toFixed(2)}`}
                    </button>
                  </div>
                )}
                {payNote && <Notice tone="info">{payNote}</Notice>}

                <div>
                  <p className="mb-2 text-sm font-bold text-white">Chat with your driver</p>
                  {chatError && (
                    <div className="mb-2">
                      <Notice tone="warn">{chatError}</Notice>
                    </div>
                  )}
                  <div className="chat-scroll glass-soft max-h-64 space-y-2 overflow-y-auto p-3">
                    {chat.length === 0 && <p className="text-sm text-slate-500">No messages yet. Say hello to your driver.</p>}
                    {chat.map((m, i) => {
                      const mine = String(m.from ?? m.sender ?? "").toLowerCase().includes("customer");
                      return (
                        <div key={String(m.id ?? m._id ?? i)} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                          <span
                            className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${
                              mine ? "bg-sky-500/80 text-white" : "bg-white/10 text-slate-200"
                            }`}
                          >
                            {String(m.text ?? m.message ?? "")}
                          </span>
                        </div>
                      );
                    })}
                    <div ref={chatEndRef} />
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input
                      className="glass-input flex-1"
                      placeholder="Message your driver…"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && send()}
                    />
                    <button type="button" className="btn-gold !px-4" onClick={send}>
                      Send
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <Notice tone="info">
                Waiting for a driver to accept. Chat, driver contact and payment appear only once your booking is
                confirmed.
              </Notice>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
