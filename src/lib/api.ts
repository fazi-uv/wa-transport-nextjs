/**
 * WA Transport API client.
 * Talks to the EXISTING Node.js backend on Render. No demo data: every
 * function here hits a real endpoint and returns the backend's own answer.
 *
 * Known live state (verified 5 Dec 2026):
 * - GET  /api/health        -> { ok, service, storage: "mongodb", emailConfigured }
 * - GET  /api/fares         -> { ok, fares: {Standard|Comfort|XL|Premium}, minFare: 9 }
 * - POST /api/auth/request-otp { email }  -> validates email, then sends a 6-digit code
 * - POST /api/auth/verify-otp  { email, code } -> verifies the code
 * - GET  /api/rides/available (auth) -> rides waiting for a driver
 * - GET  /api/rides/mine      (auth) -> the signed-in customer's rides
 * - GET  /api/rides/:id       (auth) -> one ride / status
 * - GET/POST /api/rides/:id/chat (auth) -> private chat with the matched driver
 * - POST /api/rides          (auth) -> create a ride
 *
 * OPEN ISSUE (do not hide): email OTP sending currently fails on the
 * backend with "Could not send the email. Check the Gmail SMTP settings
 * in Render" — Gmail SMTP times out from Render. requestOtp() surfaces
 * that exact backend error to the UI. There is intentionally NO skip-code
 * or demo bypass anywhere in this app.
 */

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "https://wa-transport-api.onrender.com";

export type CarClass = "Standard" | "Comfort" | "XL" | "Premium";

export const CAR_CLASSES: CarClass[] = ["Standard", "Comfort", "XL", "Premium"];

export interface Fare {
  base: number;
  perKm: number;
  perMin: number;
}

export interface FaresResponse {
  ok: boolean;
  fares: Record<CarClass, Fare>;
  minFare: number;
  error?: string;
}

export interface UserProfile {
  name: string;
  /** Email is absent for guest sessions (name + phone only, no OTP). */
  email?: string;
  phone: string;
  role: "customer" | "driver";
  /** True for a "Continue as a Guest" session: no email, no OTP, no auth token. */
  guest?: boolean;
}

export interface Ride {
  id?: string;
  _id?: string;
  pickup?: string;
  pickupAddress?: string;
  dropoff?: string;
  dropoffAddress?: string;
  carClass?: CarClass;
  status?: string;
  fare?: number;
  amount?: number;
  distanceKm?: number;
  durationMin?: number;
  scheduledFor?: string;
  createdAt?: string;
  customerName?: string;
  customerPhone?: string;
  driverName?: string;
  driverPhone?: string;
  driver?: { name?: string; phone?: string; car?: string; plate?: string; etaMin?: number };
  etaMin?: number;
  [key: string]: unknown;
}

export interface ChatMessage {
  id?: string;
  _id?: string;
  from?: string;
  sender?: string;
  text?: string;
  message?: string;
  createdAt?: string;
  at?: string;
  [key: string]: unknown;
}

interface ApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  raw?: unknown;
}

const TOKEN_KEY = "wa_token";
const PROFILE_KEY = "wa_profile";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
}

export function getProfile(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

export function setProfile(profile: UserProfile | null) {
  if (typeof window === "undefined") return;
  if (profile) window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  else window.localStorage.removeItem(PROFILE_KEY);
}

async function call<T>(
  path: string,
  opts: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error. Check your connection." };
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    return { ok: false, error: `Server returned HTTP ${res.status} with no JSON body.` };
  }
  const obj = (json ?? {}) as Record<string, unknown>;
  if (obj.ok === false) {
    return { ok: false, error: typeof obj.error === "string" ? obj.error : "Request failed.", raw: json };
  }
  return { ok: true, data: json as T, raw: json };
}

/** Request a 6-digit email OTP. Returns the backend's own ok/error. */
export async function requestOtp(email: string): Promise<ApiResult<unknown>> {
  return call("/api/auth/request-otp", { method: "POST", body: { email } });
}

/** Verify the 6-digit code. On success stores the session token if the backend returns one. */
export async function verifyOtp(
  email: string,
  code: string,
): Promise<ApiResult<{ token?: string; sessionToken?: string; user?: Partial<UserProfile> }>> {
  const result = await call<{ token?: string; sessionToken?: string; user?: Partial<UserProfile> }>(
    "/api/auth/verify-otp",
    { method: "POST", body: { email, code } },
  );
  if (result.ok && result.data) {
    const token = result.data.token ?? result.data.sessionToken;
    if (token) setToken(token);
  }
  return result;
}

export async function getFares(): Promise<ApiResult<FaresResponse>> {
  return call<FaresResponse>("/api/fares");
}

export async function createRide(payload: {
  pickup: string;
  dropoff: string;
  carClass: CarClass;
  scheduledFor?: string;
  distanceKm?: number;
  durationMin?: number;
  fare?: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
}): Promise<ApiResult<{ ride?: Ride } & Record<string, unknown>>> {
  return call("/api/rides", { method: "POST", auth: true, body: payload });
}

export async function listAvailableRides(): Promise<ApiResult<{ rides?: Ride[] } & Record<string, unknown>>> {
  return call("/api/rides/available", { auth: true });
}

export async function myRides(): Promise<ApiResult<{ rides?: Ride[] } & Record<string, unknown>>> {
  return call("/api/rides/mine", { auth: true });
}

export async function getRide(id: string): Promise<ApiResult<Ride>> {
  return call<Ride>(`/api/rides/${encodeURIComponent(id)}`, { auth: true });
}

/** Customer cancels their own ride — the backend lets a customer move a ride to 'cancelled' via the status endpoint. */
export async function cancelRide(id: string): Promise<ApiResult<unknown>> {
  return call(`/api/rides/${encodeURIComponent(id)}/status`, {
    method: "POST",
    auth: true,
    body: { status: "cancelled" },
  });
}

export async function getChat(rideId: string): Promise<ApiResult<{ messages?: ChatMessage[] } & Record<string, unknown>>> {
  return call(`/api/rides/${encodeURIComponent(rideId)}/chat`, { auth: true });
}

export async function sendChat(rideId: string, text: string): Promise<ApiResult<unknown>> {
  return call(`/api/rides/${encodeURIComponent(rideId)}/chat`, {
    method: "POST",
    auth: true,
    body: { text },
  });
}

export async function health(): Promise<ApiResult<{ storage?: string; emailConfigured?: boolean }>> {
  return call("/api/health");
}

/** Fare = base + km x perKm + min x perMin, with the backend's $9 minimum. */
export function calcFare(fare: Fare, distanceKm: number, durationMin: number, minFare: number): number {
  const raw = fare.base + distanceKm * fare.perKm + durationMin * fare.perMin;
  return Math.max(minFare, Math.round(raw * 100) / 100);
}

/** Australian mobile: 04XX XXX XXX, +61 4XX XXX XXX, or 4XX XXX XXX. */
export function isValidAuMobile(phone: string): boolean {
  const digits = phone.replace(/[\s-]/g, "");
  return /^(\+614\d{8}|04\d{8}|4\d{8})$/.test(digits);
}

export function rideId(ride: Ride): string {
  return String(ride.id ?? ride._id ?? "");
}

const CONFIRMED = new Set(["accepted", "confirmed", "driver_assigned", "driverassigned", "matched", "ongoing", "ontrip", "on_trip", "arriving", "arrived", "picked_up"]);
const DONE = new Set(["completed", "done", "cancelled", "canceled", "no_show"]);

export function isRideConfirmed(ride: Ride): boolean {
  return CONFIRMED.has(String(ride.status ?? "").toLowerCase().replace(/[\s-]/g, "_"));
}

export function isRideFinished(ride: Ride): boolean {
  return DONE.has(String(ride.status ?? "").toLowerCase());
}

export function rideStatusLabel(status?: string): string {
  const s = String(status ?? "requested").toLowerCase();
  if (s === "requested" || s === "pending" || s === "scheduled") return "Waiting for a driver";
  if (isRideConfirmed({ status } as Ride)) return "Driver accepted — confirmed";
  if (s === "completed" || s === "done") return "Completed";
  if (s === "cancelled" || s === "canceled") return "Cancelled";
  return s.replace(/_/g, " ");
}
