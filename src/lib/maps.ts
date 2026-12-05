/**
 * Google Maps (JavaScript API) loader + Places Autocomplete + Directions.
 * The API key comes ONLY from NEXT_PUBLIC_GOOGLE_MAPS_API_KEY — never
 * hardcoded. If no key is set, no map is faked: callers show a plain
 * notice instead of a demo map.
 */

declare global {
  interface Window {
    google?: typeof google;
    __waMapsLoading?: Promise<void>;
  }
}

export function hasMapsKey(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
}

export function loadGoogleMaps(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("No window."));
  if (window.google?.maps) return Promise.resolve();
  if (window.__waMapsLoading) return window.__waMapsLoading;
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key) return Promise.reject(new Error("Google Maps API key is not set (NEXT_PUBLIC_GOOGLE_MAPS_API_KEY)."));
  window.__waMapsLoading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&v=weekly`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google Maps."));
    document.head.appendChild(script);
  });
  return window.__waMapsLoading;
}

export interface RouteInfo {
  distanceKm: number;
  durationMin: number;
  originLatLng?: { lat: number; lng: number };
  destLatLng?: { lat: number; lng: number };
}

/** Distance + duration between two Sydney addresses via the Directions service. */
export async function getRoute(origin: string, destination: string): Promise<RouteInfo> {
  await loadGoogleMaps();
  const google = window.google!;
  const service = new google.maps.DirectionsService();
  const result = await service.route({
    origin,
    destination,
    travelMode: google.maps.TravelMode.DRIVING,
    region: "AU",
  });
  const leg = result.routes[0]?.legs[0];
  if (!leg) throw new Error("No route found between those addresses.");
  return {
    distanceKm: (leg.distance?.value ?? 0) / 1000,
    durationMin: Math.round((leg.duration?.value ?? 0) / 60),
    originLatLng: leg.start_location ? { lat: leg.start_location.lat(), lng: leg.start_location.lng() } : undefined,
    destLatLng: leg.end_location ? { lat: leg.end_location.lat(), lng: leg.end_location.lng() } : undefined,
  };
}

/** Attach Places Autocomplete (Sydney-biased) to an address input. Returns a cleanup fn. */
export function attachAutocomplete(
  input: HTMLInputElement,
  onPlace: (address: string, place: google.maps.places.PlaceResult) => void,
): Promise<() => void> {
  return loadGoogleMaps().then(() => {
    const google = window.google!;
    const ac = new google.maps.places.Autocomplete(input, {
      componentRestrictions: { country: "au" },
      bounds: new google.maps.LatLngBounds(
        { lat: -34.2, lng: 150.4 },
        { lat: -33.4, lng: 151.4 },
      ),
      strictBounds: false,
      fields: ["formatted_address", "geometry", "name"],
    });
    const listener = ac.addListener("place_changed", () => {
      const place = ac.getPlace();
      const address = place.formatted_address ?? place.name ?? input.value;
      if (address) onPlace(address, place);
    });
    return () => {
      google.maps.event.removeListener(listener);
    };
  });
}

/** Reverse-geocode the device's current position into a Sydney street address. */
export async function currentLocationAddress(): Promise<string> {
  if (!navigator.geolocation) throw new Error("Location is not available on this device.");
  const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 }),
  );
  await loadGoogleMaps();
  const google = window.google!;
  const geocoder = new google.maps.Geocoder();
  const res = await geocoder.geocode({ location: { lat: pos.coords.latitude, lng: pos.coords.longitude } });
  const address = res.results[0]?.formatted_address;
  if (!address) throw new Error("Could not find an address for your location.");
  return address;
}

/** Render a real map with pickup/drop-off markers into an element. */
export async function renderMap(
  el: HTMLElement,
  origin?: { lat: number; lng: number },
  destination?: { lat: number; lng: number },
): Promise<void> {
  await loadGoogleMaps();
  const google = window.google!;
  const sydney = { lat: -33.8688, lng: 151.2093 };
  const map = new google.maps.Map(el, {
    center: origin ?? sydney,
    zoom: origin ? 13 : 12,
    disableDefaultUI: true,
    zoomControl: true,
    styles: [
      { elementType: "geometry", stylers: [{ color: "#0b1226" }] },
      { elementType: "labels.text.fill", stylers: [{ color: "#9aa7c7" }] },
      { elementType: "labels.text.stroke", stylers: [{ color: "#0b1226" }] },
      { featureType: "road", elementType: "geometry", stylers: [{ color: "#1b2a4a" }] },
      { featureType: "water", elementType: "geometry", stylers: [{ color: "#0a1930" }] },
    ],
  });
  if (origin) new google.maps.Marker({ position: origin, map, title: "Pickup" });
  if (destination) new google.maps.Marker({ position: destination, map, title: "Drop-off" });
  if (origin && destination) {
    const bounds = new google.maps.LatLngBounds();
    bounds.extend(origin);
    bounds.extend(destination);
    map.fitBounds(bounds, 60);
  }
}
