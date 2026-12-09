/**
 * Typical (median) starting price per plate at Indian venues, Dec 2026.
 * Source: VenueLook Venue Price Index, December 2026 — 35,845 priced listings in 40 cities,
 * median of live listing starting prices, taxes excluded.
 * https://www.venuelook.com/costs/venue-prices-in-india
 * These are listing starting prices, not final invoices. Non-veg city values are not published:
 * we use the national non-veg/veg ratio (1250/1050) and label it as derived.
 */
export interface City {
  id: string;
  name: string;
  lat: number;
  lon: number;
  vegPerPlate: number;
}

export const COST_SOURCE = {
  label: "VenueLook Venue Price Index, Dec 2026 (35,845 listings, median per plate)",
  url: "https://www.venuelook.com/costs/venue-prices-in-india",
  nationalVeg: 1050,
  nationalNonVeg: 1250,
};

export const CITIES: readonly City[] = [
  { id: "delhi", name: "Delhi", lat: 28.6139, lon: 77.209, vegPerPlate: 1300 },
  { id: "gurgaon", name: "Gurgaon", lat: 28.4595, lon: 77.0266, vegPerPlate: 1300 },
  { id: "noida", name: "Noida", lat: 28.5355, lon: 77.391, vegPerPlate: 1300 },
  { id: "ghaziabad", name: "Ghaziabad", lat: 28.6692, lon: 77.4538, vegPerPlate: 1200 },
  { id: "kolkata", name: "Kolkata", lat: 22.5726, lon: 88.3639, vegPerPlate: 1100 },
  { id: "mumbai", name: "Mumbai", lat: 19.076, lon: 72.8777, vegPerPlate: 1050 },
  { id: "lucknow", name: "Lucknow", lat: 26.8467, lon: 80.9462, vegPerPlate: 1050 },
  { id: "bangalore", name: "Bengaluru", lat: 12.9716, lon: 77.5946, vegPerPlate: 1000 },
  { id: "chennai", name: "Chennai", lat: 13.0827, lon: 80.2707, vegPerPlate: 1000 },
  { id: "jaipur", name: "Jaipur", lat: 26.9124, lon: 75.7873, vegPerPlate: 1000 },
  { id: "pune", name: "Pune", lat: 18.5204, lon: 73.8567, vegPerPlate: 950 },
  { id: "hyderabad", name: "Hyderabad", lat: 17.385, lon: 78.4867, vegPerPlate: 900 },
];

export const CITY_IDS = CITIES.map((c) => c.id) as [string, ...string[]];

export function getCity(id: string): City | undefined {
  return CITIES.find((c) => c.id === id);
}

/** Median per-plate price for the city; non-veg derived from the national ratio. */
export function medianPerPlate(city: City, food: "veg" | "nonveg"): number {
  if (food === "veg") return city.vegPerPlate;
  return Math.round((city.vegPerPlate * COST_SOURCE.nationalNonVeg) / COST_SOURCE.nationalVeg);
}
