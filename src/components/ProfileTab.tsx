"use client";

import { useEffect, useState } from "react";
import { setProfile, setToken, type UserProfile } from "@/lib/api";
import { Field, Notice } from "./ui";
import { loadWallet, WalletPanel } from "./WalletTab";

/**
 * Profile: name, number, account details — plus Wallet and My rides rows
 * on the Profile side (per the approved design). The Wallet tab in the
 * bottom menu opens the same wallet panel.
 */
export default function ProfileTab({
  profile,
  onProfileChange,
  onSignOut,
  onRequireSignIn,
  onOpenRides,
  onOpenWallet,
}: {
  profile: UserProfile;
  onProfileChange: (p: UserProfile) => void;
  onSignOut: () => void;
  onRequireSignIn?: () => void;
  onOpenRides: () => void;
  onOpenWallet: () => void;
}) {
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [saved, setSaved] = useState("");
  const [walletSummary, setWalletSummary] = useState("Balance $0.00 · no card saved");

  useEffect(() => {
    const w = loadWallet();
    setWalletSummary(
      `Balance $${w.balance.toFixed(2)}${w.cardLast4 ? ` · ${w.cardLabel} •• ${w.cardLast4}` : " · no card saved"}`,
    );
  }, []);

  function saveProfile() {
    const next = { ...profile, name: name.trim(), phone: phone.trim() };
    setProfile(next);
    onProfileChange(next);
    setSaved("Profile saved.");
  }

  function signOut() {
    setToken(null);
    setProfile(null);
    onSignOut();
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="glass p-5 sm:p-6">
        <h2 className="text-lg font-bold text-white">
          Profile
          {profile.guest && (
            <span className="ml-2 rounded-full border border-sky-400/40 bg-sky-400/15 px-2 py-0.5 align-middle text-[0.65rem] font-bold tracking-wide text-sky-300">
              GUEST
            </span>
          )}
        </h2>
        {profile.guest && (
          <div className="mt-4 space-y-3">
            <Notice tone="info">
              You&apos;re browsing as a guest — {profile.name}. Sign in with your email to book rides and see your
              rides.
            </Notice>
            <button type="button" className="btn-gold" onClick={() => onRequireSignIn?.()}>
              Sign in with email
            </button>
          </div>
        )}
        <div className="mt-4 space-y-4">
          <Field label="Name">
            <input className="glass-input" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Email">
            <input className="glass-input" value={profile.email ?? "No email — guest session"} disabled />
          </Field>
          <Field label="Australian mobile">
            <input className="glass-input" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          {saved && <Notice tone="ok">{saved}</Notice>}
          <button type="button" className="btn-gold" onClick={saveProfile}>
            Save profile
          </button>
        </div>

        <div className="mt-6 space-y-2">
          <button type="button" onClick={onOpenRides} className="glass-soft flex w-full items-center justify-between px-4 py-3 text-left">
            <span>
              <span className="block font-semibold text-white">🚕 My rides</span>
              <span className="block text-xs text-slate-400">Upcoming and previous rides</span>
            </span>
            <span className="text-slate-400">›</span>
          </button>
          <button
            type="button"
            onClick={onOpenWallet}
            className="glass-soft flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <span>
              <span className="block font-semibold text-white">👛 Wallet</span>
              <span className="block text-xs text-slate-400">{walletSummary}</span>
            </span>
            <span className="text-slate-400">›</span>
          </button>
        </div>

        <button type="button" className="btn-ghost mt-6" onClick={signOut}>
          Sign out
        </button>
      </div>

      <WalletPanel />
    </div>
  );
}
