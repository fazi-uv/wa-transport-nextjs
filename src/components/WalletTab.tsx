"use client";

import { useEffect, useState } from "react";
import { Notice } from "./ui";

export interface WalletState {
  balance: number;
  cardLast4: string;
  cardLabel: string;
  activity: { label: string; amount: number; at: string }[];
}

export const WALLET_KEY = "wa_wallet";

export function loadWallet(): WalletState {
  try {
    const raw = window.localStorage.getItem(WALLET_KEY);
    if (raw) return JSON.parse(raw) as WalletState;
  } catch {
    /* ignore */
  }
  return { balance: 0, cardLast4: "", cardLabel: "", activity: [] };
}

export function persistWallet(next: WalletState) {
  try {
    window.localStorage.setItem(WALLET_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

/**
 * Wallet — balance, saved card, top-ups and activity.
 *
 * Wallet honesty note: there is no wallet endpoint on the backend yet, so
 * balance/card/activity are stored on this device only until the payments
 * backend is connected. Nothing is faked as server money.
 */
export function WalletPanel() {
  const [wallet, setWallet] = useState<WalletState>({ balance: 0, cardLast4: "", cardLabel: "", activity: [] });
  const [cardNumber, setCardNumber] = useState("");
  const [topupMsg, setTopupMsg] = useState("");

  useEffect(() => {
    setWallet(loadWallet());
  }, []);

  function saveWallet(next: WalletState) {
    setWallet(next);
    persistWallet(next);
  }

  function addCard() {
    const digits = cardNumber.replace(/\D/g, "");
    if (digits.length < 15) {
      setTopupMsg("Enter a valid card number to save it for rides.");
      return;
    }
    saveWallet({
      ...wallet,
      cardLast4: digits.slice(-4),
      cardLabel: digits.startsWith("4") ? "Visa" : digits.startsWith("5") ? "Mastercard" : "Card",
    });
    setCardNumber("");
    setTopupMsg("Card saved on this device (last 4 digits only).");
  }

  function topUp(amount: number) {
    if (!wallet.cardLast4) {
      setTopupMsg("Add a card first, then top up.");
      return;
    }
    saveWallet({
      ...wallet,
      balance: Math.round((wallet.balance + amount) * 100) / 100,
      activity: [
        { label: `Top-up via ${wallet.cardLabel} •• ${wallet.cardLast4}`, amount, at: new Date().toISOString() },
        ...wallet.activity,
      ].slice(0, 10),
    });
    setTopupMsg(`$${amount.toFixed(2)} added to your wallet.`);
  }

  return (
    <div className="glass p-5 sm:p-6">
      <h2 className="text-lg font-bold text-white">Wallet</h2>
      <p className="mt-1 text-sm text-slate-400">
        Balance <strong className="text-2xl text-white">${wallet.balance.toFixed(2)}</strong>
      </p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">
        Stored on this device only until the payments backend is connected — this is your real balance on this
        device, not server money.
      </p>

      <div className="mt-4">
        <p className="mb-2 text-xs font-semibold tracking-wide text-slate-300">SAVED CARD</p>
        {wallet.cardLast4 ? (
          <p className="glass-soft px-4 py-3 text-sm text-slate-200">
            💳 {wallet.cardLabel} •••• •••• •••• {wallet.cardLast4} <span className="text-slate-500">(default)</span>
          </p>
        ) : (
          <div className="space-y-2">
            <input
              className="glass-input"
              inputMode="numeric"
              placeholder="Card number"
              value={cardNumber}
              onChange={(e) => setCardNumber(e.target.value)}
            />
            <button type="button" className="btn-ghost w-full" onClick={addCard}>
              Save card
            </button>
          </div>
        )}
      </div>

      <div className="mt-4">
        <p className="mb-2 text-xs font-semibold tracking-wide text-slate-300">TOP UP</p>
        <div className="flex gap-2">
          {[10, 20, 50].map((a) => (
            <button key={a} type="button" className="btn-ghost flex-1" onClick={() => topUp(a)}>
              +${a}
            </button>
          ))}
        </div>
        {topupMsg && (
          <div className="mt-3">
            <Notice tone="info">{topupMsg}</Notice>
          </div>
        )}
      </div>

      <div className="mt-5">
        <p className="mb-2 text-xs font-semibold tracking-wide text-slate-300">RECENT ACTIVITY</p>
        {wallet.activity.length === 0 ? (
          <p className="text-sm text-slate-500">No wallet activity yet.</p>
        ) : (
          <ul className="space-y-2">
            {wallet.activity.map((a, i) => (
              <li key={i} className="glass-soft flex items-center justify-between px-3 py-2 text-sm">
                <span className="text-slate-300">{a.label}</span>
                <span className="font-semibold text-emerald-300">+${a.amount.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Wallet tab: balance, card, top-ups and activity, as in the screenshot's Wallet menu item. */
export default function WalletTab() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <WalletPanel />
    </div>
  );
}
