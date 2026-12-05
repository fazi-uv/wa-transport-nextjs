"use client";

import { useEffect, useState, type ReactNode } from "react";
import AuthGate from "@/components/AuthGate";
import BookingWidget from "@/components/BookingWidget";
import ProfileTab from "@/components/ProfileTab";
import RidesTab from "@/components/RidesTab";
import WalletTab from "@/components/WalletTab";
import { Logo } from "@/components/ui";
import { getProfile, setProfile as saveProfile, setToken, type Ride, type UserProfile } from "@/lib/api";

/**
 * Bottom menu — exactly Faraz's screenshot: Home / Rides / Wallet / Profile.
 * The schedule-a-ride (Booking) flow lives inside the Rides section, not in
 * the bottom menu. The "schedule" tab is reachable only from Rides.
 */
type Tab = "home" | "rides" | "wallet" | "profile" | "schedule";

const NAV_TABS: { id: Exclude<Tab, "schedule">; label: string; icon: ReactNode }[] = [
  {
    id: "home",
    label: "Home",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 11.5 12 3l9 8.5" />
        <path d="M5.5 10.5V21h13V10.5" />
      </svg>
    ),
  },
  {
    id: "rides",
    label: "Rides",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </svg>
    ),
  },
  {
    id: "wallet",
    label: "Wallet",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="3" y="6" width="18" height="14" rx="2.5" />
        <path d="M3 10.5h18" />
        <path d="M16.5 15.5h.01" />
      </svg>
    ),
  },
  {
    id: "profile",
    label: "Profile",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 21c1.4-3.4 4.2-5 7.5-5s6.1 1.6 7.5 5" />
      </svg>
    ),
  },
];

export default function Home() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("home");
  const [ridesSignal, setRidesSignal] = useState(0);

  useEffect(() => {
    setProfile(getProfile());
    setReady(true);
  }, []);

  function handleRideCreated(_ride: Ride) {
    setRidesSignal((n) => n + 1);
    setTab("rides");
  }

  /** A guest tried to book: drop the guest session and show the email sign-in. */
  function handleRequireSignIn() {
    setToken(null);
    saveProfile(null);
    setProfile(null);
    setTab("home");
  }

  if (!ready) {
    return (
      <div className="grid min-h-screen place-items-center">
        <p className="text-sm text-slate-400">Loading WA Transport…</p>
      </div>
    );
  }

  if (!profile) {
    return (
      <main className="min-h-screen">
        <AuthGate onSignedIn={(p) => setProfile(p)} />
        <footer className="pb-10 text-center text-xs text-slate-600">
          WA Transport · Sydney, Australia · Rides in Sydney only
        </footer>
      </main>
    );
  }

  return (
    <main className="min-h-screen pb-28 pt-16 md:pb-10">
      {/* Desktop header — fixed so it never scrolls away (sticky + backdrop-blur is flaky on iOS Safari) */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-[#070b16]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                  tab === t.id ? "bg-white/12 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]" : "text-slate-400 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <span className="hidden text-right leading-tight sm:block">
              <span className="block text-sm font-bold text-white">
                {profile.name}
                {profile.guest && (
                  <span className="ml-2 rounded-full border border-sky-400/40 bg-sky-400/15 px-2 py-0.5 text-[0.65rem] font-bold tracking-wide text-sky-300">
                    GUEST
                  </span>
                )}
              </span>
              <span className="block text-xs text-slate-400">{profile.phone}</span>
            </span>
            <button
              type="button"
              className="btn-ghost !px-3 !py-2 text-sm"
              onClick={() => setTab("profile")}
              aria-label="Open profile"
            >
              👤
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 pt-6">
        {tab === "home" && (
          <BookingWidget mode="now" profile={profile} onRideCreated={handleRideCreated} onRequireSignIn={handleRequireSignIn} />
        )}

        {tab === "rides" && (
          <>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">My rides</h1>
                <p className="mt-1 text-sm text-slate-400">Your upcoming and previous rides, with live status.</p>
              </div>
              <button type="button" className="btn-gold !py-2.5 text-sm" onClick={() => setTab("schedule")}>
                📅 Schedule a ride
              </button>
            </div>
            <RidesTab refreshSignal={ridesSignal} />
          </>
        )}

        {tab === "schedule" && (
          <>
            <div className="mb-5">
              <button type="button" className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => setTab("rides")}>
                ‹ My rides
              </button>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Booking</h1>
              <p className="mt-1 text-sm text-slate-400">
                Schedule a ride for later — pick a date and time, and pay only after a driver accepts.
              </p>
            </div>
            <BookingWidget mode="schedule" profile={profile} onRideCreated={handleRideCreated} onRequireSignIn={handleRequireSignIn} />
          </>
        )}

        {tab === "wallet" && (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Wallet</h1>
              <p className="mt-1 text-sm text-slate-400">Your balance, saved card and top-ups.</p>
            </div>
            <WalletTab />
          </>
        )}

        {tab === "profile" && (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Profile</h1>
              <p className="mt-1 text-sm text-slate-400">Your details, wallet and rides — all in one place.</p>
            </div>
            <ProfileTab
              profile={profile}
              onProfileChange={setProfile}
              onSignOut={() => setProfile(null)}
              onRequireSignIn={handleRequireSignIn}
              onOpenRides={() => setTab("rides")}
              onOpenWallet={() => setTab("wallet")}
            />
          </>
        )}
      </div>

      {/* Mobile bottom glass tab bar — Home / Rides / Wallet / Profile.
          Sticky (in flow) instead of fixed: bottom-fixed bars jump on iOS Safari
          when the browser toolbar collapses/expands while scrolling; sticky stays put. */}
      <nav
        className="sticky bottom-3 z-40 mx-4 flex rounded-full border border-white/15 bg-[#0b1226]/85 p-1.5 shadow-[0_18px_40px_rgba(0,0,0,0.55)] backdrop-blur-xl md:hidden"
        aria-label="App"
      >
        {NAV_TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`tabbar-btn ${tab === t.id ? "active" : ""}`}>
            <span className="h-6 w-6 [&>svg]:h-full [&>svg]:w-full" aria-hidden>
              {t.icon}
            </span>
            {t.label}
            <span className="tabbar-dot" />
          </button>
        ))}
      </nav>
    </main>
  );
}
