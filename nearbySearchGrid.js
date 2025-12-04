// nearbySearchGrid.js
import fetch from "node-fetch";
import ExcelJS from "exceljs";
import { CATEGORY_MAP, mapCategory } from "./categoryMap.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------
  1. Get city geolocation (lat/lng) using Geocoding API
-------------------------------------------------------------------*/
export async function geocodeCity(city, API_KEY) {
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
    city
  )}&key=${API_KEY}`;

  const resp = await fetch(url);
  const data = await resp.json();

  if (!data.results?.length) {
    throw new Error("City not found via Geocoding API.");
  }

  const loc = data.results[0].geometry.location;
  const viewport = data.results[0].geometry.viewport;

  return {
    lat: loc.lat,
    lng: loc.lng,
    viewport,
  };
}

/* ------------------------------------------------------------------
  2. Generate a grid covering the city bounding box
-------------------------------------------------------------------*/
export function generateGrid(viewport, gridSize = 5) {
  const { northeast, southwest } = viewport;

  const latStep = (northeast.lat - southwest.lat) / (gridSize - 1);
  const lngStep = (northeast.lng - southwest.lng) / (gridSize - 1);

  const points = [];

  for (let i = 0; i < gridSize; i++) {
    for (let j = 0; j < gridSize; j++) {
      points.push({
        lat: southwest.lat + latStep * i,
        lng: southwest.lng + lngStep * j,
      });
    }
  }

  return points;
}

/* ------------------------------------------------------------------
  3. Nearby Search (single page) for a grid point
-------------------------------------------------------------------*/
async function nearbySearchPage({ lat, lng, radius, pagetoken, API_KEY }) {
  const base = "https://maps.googleapis.com/maps/api/place/nearbysearch/json";

  const params = pagetoken
    ? `pagetoken=${pagetoken}`
    : `location=${lat},${lng}&radius=${radius}&type=establishment`;

  const url = `${base}?${params}&key=${API_KEY}`;

  const resp = await fetch(url);
  const data = await resp.json();

  if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
    throw new Error(`NearbySearch error: ${data.status}`);
  }

  return data;
}

/* ------------------------------------------------------------------
  4. Auto-pagination for Nearby Search (up to 60 results)
-------------------------------------------------------------------*/
export async function getNearbyResultsForPoint(point, API_KEY, radius = 1500) {
  let results = [];

  // page 1
  let page = await nearbySearchPage({
    lat: point.lat,
    lng: point.lng,
    radius,
    API_KEY,
  });

  results.push(...(page.results || []));
  let pagetoken = page.next_page_token;

  // pages 2–3
  while (pagetoken) {
    await sleep(2000); // required by Google
    page = await nearbySearchPage({ pagetoken, API_KEY });
    results.push(...(page.results || []));
    pagetoken = page.next_page_token;
  }

  return results;
}

/* ------------------------------------------------------------------
  5. Deduplicate places by place_id
-------------------------------------------------------------------*/
export function dedupePlaces(places) {
  const map = new Map();
  for (const p of places) {
    map.set(p.place_id, p);
  }
  return Array.from(map.values());
}

/* ------------------------------------------------------------------
  6. Fetch Place Details for each result
    Fields available:
  "name",
  "formatted_address",
  "formatted_phone_number",
  "website",
  "opening_hours",
  "rating",
  "user_ratings_total",
  "types",
  "geometry"
-------------------------------------------------------------------*/
async function getPlaceDetails(placeId, API_KEY) {
  const fields = [
    "name",
    "formatted_address",
    "formatted_phone_number",
    "website",
    "rating",
    "types",
  ].join(",");

  const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=${fields}&key=${API_KEY}`;

  const resp = await fetch(url);
  const data = await resp.json();

  if (data.status !== "OK") return {};

  return data.result || {};
}

/* concurrency helper */
async function asyncPool(items, limit, asyncFn) {
  const results = [];
  const executing = [];

  for (const item of items) {
    const p = asyncFn(item).then((r) => {
      executing.splice(executing.indexOf(p), 1);
      return r;
    });
    executing.push(p);
    results.push(p);
    if (executing.length >= limit) {
      await Promise.race(executing);
    }
  }

  return Promise.all(results);
}

/* ------------------------------------------------------------------
    HELPER TO GET PRIMARY TYPE OF BUSINESS
-------------------------------------------------------------------*/
function getPrimaryType(types = []) {
  // types we want to ignore
  const blacklist = new Set([
    "establishment",
    "point_of_interest",
    "premise",
    "food",
    "store",
  ]);

  // return the first specific/non-generic type
  for (const t of types) {
    if (!blacklist.has(t)) return t;
  }
  return types[0] || "unknown";
}

/* ------------------------------------------------------------------
  7. Enrich places with details
-------------------------------------------------------------------*/
export async function enrichPlacesWithDetails(
  places,
  API_KEY,
  concurrency = 10
) {
  return asyncPool(places, concurrency, async (p) => {
    const d = await getPlaceDetails(p.place_id, API_KEY);
    return {
      name: d.name || p.name || "",
      address: d.formatted_address || p.vicinity || "",
      phone: d.formatted_phone_number || "N/A",
      website: d.website || "N/A",
      rating: d.rating || "N/A",
      types: d.types ? d.types.join(", ") : "N/A",
      primary_type: getPrimaryType(d.types),
      businessCategory: mapCategory(d.types),
    };
  });
}

/* ------------------------------------------------------------------
  8. Generate Excel file buffer for download
-------------------------------------------------------------------*/
export async function generateExcel(data) {
  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet("Empresas");

  ws.columns = [
    { header: "Nome", key: "name", width: 40 },
    { header: "Endereço", key: "address", width: 50 },
    { header: "Telefone", key: "phone", width: 20 },
    { header: "Website", key: "website", width: 40 },
    { header: "Avaliação", key: "rating", width: 10 },
    { header: "Segmento de Negócio", key: "businessCategory", width: 30 },
    { header: "Tipo Primário", key: "primary_type", width: 20 },
    { header: "Tipos", key: "types", width: 50 },
  ];

  data.forEach((row) => ws.addRow(row));

  return workbook.xlsx.writeBuffer();
}
