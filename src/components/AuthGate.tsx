"use client";

import { useEffect, useRef, useState } from "react";
import { health, isValidAuMobile, requestOtp, setProfile, verifyOtp, type UserProfile } from "@/lib/api";
import { Field, Logo, Notice } from "./ui";

/**
 * Customer sign-in — ONE page, in this order:
 *   name -> Australian mobile -> email -> "Send a code to my email"
 *   -> 6-digit code boxes appear on the SAME page -> "Verify & continue to booking"
 * Name, mobile and email are all validated BEFORE the code is sent, and
 * Verify stays disabled until every field and all 6 digits are complete.
 * The code is the REAL 6-digit OTP from the backend (requestOtp/verifyOtp).
 * Driver option is shown (per the approved login screen) but driver onboarding
 * is not open yet — customer side only for now.
 */
export default function AuthGate({ onSignedIn }: { onSignedIn: (p: UserProfile) => void }) {
  const [role, setRole] = useState<"customer" | "driver" | "guest" | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [apiStatus, setApiStatus] = useState<string>("Checking server…");
  const digitRefs = useRef<(HTMLInputElement | null)[]>([]);

  const code = digits.join("");
  const nameValid = name.trim().length >= 2;
  const phoneValid = isValidAuMobile(phone);
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase());
  const detailsValid = nameValid && phoneValid && emailValid;
  const canVerify = detailsValid && codeSent && code.length === 6 && !busy;

  useEffect(() => {
    health()
      .then((r) =>
        setApiStatus(
          r.ok
            ? `Server live · storage: ${r.data?.storage ?? "?"} · email ${r.data?.emailConfigured ? "configured" : "not configured"}`
            : `Server unreachable: ${r.error ?? "unknown error"}`,
        ),
      )
      .catch(() => setApiStatus("Server unreachable."));
  }, []);

  function setDigit(index: number, value: string) {
    const d = value.replace(/\D/g, "").slice(-1);
    setDigits((prev) => {
      const next = [...prev];
      next[index] = d;
      return next;
    });
    if (d && index < 5) digitRefs.current[index + 1]?.focus();
  }

  function handleDigitKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      digitRefs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!text) return;
    e.preventDefault();
    const next = ["", "", "", "", "", ""];
    for (let i = 0; i < text.length; i++) next[i] = text[i];
    setDigits(next);
    digitRefs.current[Math.min(text.length, 5)]?.focus();
  }

  async function sendCode() {
    setError("");
    setInfo("");
    if (!nameValid) {
      setError("Enter your full name.");
      return;
    }
    if (!phoneValid) {
      setError("Enter a valid Australian mobile, e.g. 0412 345 678 or +61 412 345 678.");
      return;
    }
    if (!emailValid) {
      setError("Enter a valid email address.");
      return;
    }
    const clean = email.trim().toLowerCase();
    setBusy(true);
    const r = await requestOtp(clean);
    setBusy(false);
    if (!r.ok) {
      // The backend's own error, shown as-is (e.g. Gmail SMTP timeout from Render).
      setError(r.error ?? "Could not send the code. Try again.");
      return;
    }
    setEmail(clean);
    setCodeSent(true);
    setInfo(`Code sent to ${clean}. It expires in 10 minutes.`);
    digitRefs.current[0]?.focus();
  }

  async function verify() {
    setError("");
    if (!detailsValid) {
      setError("Check your name, mobile number and email first.");
      return;
    }
    if (code.length !== 6) {
      setError("Enter all 6 digits of the code from your email.");
      return;
    }
    setBusy(true);
    const r = await verifyOtp(email, code);
    setBusy(false);
    if (!r.ok) {
      setError(r.error ?? "That code did not work. Try again.");
      return;
    }
    const profile: UserProfile = { name: name.trim(), email, phone: phone.trim(), role: "customer" };
    setProfile(profile);
    onSignedIn(profile);
  }

  function continueAsGuest() {
    setError("");
    if (!nameValid) {
      setError("Please enter your name.");
      return;
    }
    if (!phoneValid) {
      setError("Enter a valid Australian mobile, e.g. 0412 345 678 or +61 412 345 678.");
      return;
    }
    // Guest: name + phone only. No email, no OTP, no code — straight to the homepage.
    const profile: UserProfile = { name: name.trim(), phone: phone.trim(), role: "customer", guest: true };
    setProfile(profile);
    onSignedIn(profile);
  }

  function resetCustomer() {
    setRole(null);
    setDigits(["", "", "", "", "", ""]);
    setCodeSent(false);
    setError("");
    setInfo("");
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-10 sm:pt-16">
      <div className="text-center">
        <div className="flex justify-center">
          <Logo size={52} />
        </div>
        <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          Rides across Sydney, on your schedule.
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-[0.95rem] leading-relaxed text-slate-400">
          Book a car in Sydney — Standard, Comfort, XL or Premium. Sign in on one page: your name, mobile and email,
          then a 6-digit code we send to your email. Or continue as a guest with just your name and mobile. Pay only
          after your driver accepts.
        </p>
        <p className="mt-3 text-xs text-slate-500">{apiStatus}</p>
      </div>

      {!role && (
        <>
          <div className="mx-auto mt-10 grid max-w-2xl gap-4 sm:grid-cols-2">
            <button type="button" onClick={() => setRole("customer")} className="glass p-6 text-left transition hover:bg-white/[0.09]">
              <span className="text-3xl" aria-hidden>🧑‍🤝‍🧑</span>
              <span className="mt-3 block text-lg font-bold text-white">I&apos;m a Customer</span>
              <span className="mt-1 block text-sm leading-relaxed text-slate-400">
                Book rides, schedule ahead, track your driver and pay in the app.
              </span>
              <span className="mt-4 inline-block text-sm font-semibold text-sky-300">Continue →</span>
            </button>
            <button type="button" onClick={() => setRole("driver")} className="glass p-6 text-left transition hover:bg-white/[0.09]">
              <span className="text-3xl" aria-hidden>🚗</span>
              <span className="mt-3 block text-lg font-bold text-white">I&apos;m a Driver</span>
              <span className="mt-1 block text-sm leading-relaxed text-slate-400">
                Drive with WA Transport in Sydney and pick the rides you want.
              </span>
              <span className="mt-4 inline-block text-sm font-semibold text-sky-300">Continue →</span>
            </button>
          </div>
          <div className="mx-auto mt-4 max-w-2xl">
            <button type="button" onClick={() => setRole("guest")} className="glass w-full p-5 text-left transition hover:bg-white/[0.09]">
              <span className="text-2xl" aria-hidden>👋</span>
              <span className="mt-2 block text-lg font-bold text-white">Continue as a Guest</span>
              <span className="mt-1 block text-sm leading-relaxed text-slate-400">
                No email, no code. Just your name and mobile number, then straight to the homepage.
              </span>
              <span className="mt-3 inline-block text-sm font-semibold text-sky-300">Continue as a Guest →</span>
            </button>
          </div>
        </>
      )}

      {role === "driver" && (
        <div className="glass mx-auto mt-10 max-w-xl p-6">
          <h2 className="text-lg font-bold text-white">Driver sign-up is coming soon</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            The customer app is live first. Drivers will apply with their full name, mobile, driving licence number
            and licence photo, and the owner reviews each application before a driver can sign in. Check back soon —
            or book a ride as a customer in the meantime.
          </p>
          <button type="button" className="btn-ghost mt-5" onClick={() => setRole("customer")}>
            Continue as a customer
          </button>
          <button type="button" className="btn-ghost mt-5 ml-2" onClick={() => setRole(null)}>
            Back
          </button>
        </div>
      )}

      {role === "guest" && (
        <div className="glass mx-auto mt-10 max-w-xl p-6 sm:p-8">
          <h2 className="text-lg font-bold text-white">Continue as a Guest</h2>
          <p className="mt-1 text-sm text-slate-400">
            Please enter your name and phone number — no email, no code. You go straight to the homepage.
          </p>

          {error && (
            <div className="mt-4">
              <Notice tone="error">{error}</Notice>
            </div>
          )}

          <div className="mt-5 space-y-4">
            <Field label="Please enter your name">
              <input
                className="glass-input"
                placeholder="Full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
              />
            </Field>

            <Field
              label="Phone number"
              hint="Australian mobile, e.g. 0412 345 678 or +61 412 345 678."
            >
              <input
                className="glass-input"
                inputMode="tel"
                placeholder="04XX XXX XXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
              />
            </Field>

            <button
              type="button"
              className="btn-gold w-full"
              disabled={!nameValid || !phoneValid}
              onClick={continueAsGuest}
            >
              Continue to booking →
            </button>

            <p className="text-center text-xs text-slate-500">
              Guest browsing only — to confirm a ride you will sign in with your email.
            </p>
          </div>

          <button
            type="button"
            className="mt-5 w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-300"
            onClick={() => setRole(null)}
          >
            ← Back to Customer / Driver
          </button>
        </div>
      )}

      {role === "customer" && (
        <div className="glass mx-auto mt-10 max-w-xl p-6 sm:p-8">
          <h2 className="text-lg font-bold text-white">Sign in</h2>
          <p className="mt-1 text-sm text-slate-400">
            One page — no password. We email you a 6-digit code, no SMS charges.
          </p>

          {error && (
            <div className="mt-4">
              <Notice tone="error">{error}</Notice>
            </div>
          )}
          {info && (
            <div className="mt-4">
              <Notice tone="ok">{info}</Notice>
            </div>
          )}

          <div className="mt-5 space-y-4">
            <Field label="Your name">
              <input
                className="glass-input"
                placeholder="Full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
              />
            </Field>

            <Field
              label="Australian mobile number"
              hint="Compulsory — your driver sees it only after accepting your ride. e.g. 0412 345 678"
            >
              <input
                className="glass-input"
                inputMode="tel"
                placeholder="04XX XXX XXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
              />
            </Field>

            <Field label="Email address">
              <input
                className="glass-input"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </Field>

            <button
              type="button"
              className="btn-gold w-full"
              disabled={busy || !detailsValid}
              onClick={sendCode}
            >
              {busy && !codeSent ? "Sending code…" : codeSent ? "Send the code again" : "Send a code to my email"}
            </button>

            {codeSent && (
              <div>
                <Field label="6-digit code" hint={`Sent to ${email}. Check spam if you don't see it.`}>
                  <div className="flex justify-between gap-2">
                    {digits.map((d, i) => (
                      <input
                        key={i}
                        ref={(el) => {
                          digitRefs.current[i] = el;
                        }}
                        className="glass-input w-11 px-0 text-center text-xl font-bold sm:w-12"
                        inputMode="numeric"
                        maxLength={1}
                        placeholder="•"
                        value={d}
                        onChange={(e) => setDigit(i, e.target.value)}
                        onKeyDown={(e) => handleDigitKeyDown(i, e)}
                        onPaste={i === 0 ? handlePaste : undefined}
                        onKeyUp={(e) => e.key === "Enter" && canVerify && verify()}
                        autoComplete={i === 0 ? "one-time-code" : "off"}
                        aria-label={`Digit ${i + 1} of the 6-digit code`}
                      />
                    ))}
                  </div>
                </Field>
                <button
                  type="button"
                  className="btn-gold mt-4 w-full"
                  disabled={!canVerify}
                  onClick={verify}
                >
                  {busy ? "Verifying…" : "Verify & continue to booking"}
                </button>
                <button
                  type="button"
                  className="btn-ghost mt-2 w-full"
                  disabled={busy}
                  onClick={sendCode}
                >
                  Didn&apos;t get the code? Send it again
                </button>
              </div>
            )}

            <button
              type="button"
              className="mt-3 w-full text-center text-xs font-semibold text-sky-300/90 hover:text-sky-200"
              onClick={() => setRole("guest")}
            >
              No email handy? Continue as a guest instead
            </button>

            <p className="text-center text-xs text-slate-500">
              By continuing you agree to ride in Sydney, Australia only.
            </p>
          </div>

          <button
            type="button"
            className="mt-5 w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-300"
            onClick={resetCustomer}
          >
            ← Back to Customer / Driver
          </button>
        </div>
      )}
    </div>
  );
}
