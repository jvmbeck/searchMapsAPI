import dotenv from "dotenv";

dotenv.config();

const API_KEY = process.env.GOOGLE_API_KEY;

// ===== Helpers =====
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

// Chama Text Search (página única, por query ou city)
export async function textSearch({ query, city, pagetoken }) {
  const base = "https://maps.googleapis.com/maps/api/place/textsearch/json";
  const q = pagetoken
    ? `pagetoken=${encodeURIComponent(pagetoken)}`
    : `query=${encodeURIComponent(`${query} ${city ?? ""}`.trim())}`;
  const url = `${base}?${q}&key=${API_KEY}`;

  const resp = await fetch(url);
  const data = await resp.json();
  if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
    throw new Error(`TextSearch error: ${data.status}`);
  }
  return data;
}

// Pagina automaticamente até acabar ou atingir maxResults
export async function getAllTextSearchResults({
  query,
  city,
  maxResults = 200,
}) {
  let results = [];
  let pagetoken = undefined;

  // Primeira página
  let first = await textSearch({ query, city });
  results.push(...(first.results || []));
  pagetoken = first.next_page_token;

  // Demora ~2s para o token ficar válido
  while (pagetoken && results.length < maxResults) {
    await sleep(2000);
    const page = await textSearch({ pagetoken });
    results.push(...(page.results || []));
    pagetoken = page.next_page_token;
  }

  // Limita ao máximo solicitado
  if (results.length > maxResults) results = results.slice(0, maxResults);
  return results;
}

// Detalhes (telefone/website). Usa field mask para reduzir custo.
export async function getPlaceDetails(placeId) {
  const fields = [
    "name",
    "formatted_address",
    "formatted_phone_number",
    //"website",
  ].join(",");
  const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=${fields}&key=${API_KEY}`;

  const resp = await fetch(url);
  const data = await resp.json();
  if (data.status !== "OK") {
    // Retorna fallback básico se Details falhar
    return {};
  }
  return data.result || {};
}

// Busca detalhes em paralelo com limite de concorrência
export async function enrichWithDetails(places, { concurrency = 10 }) {
  const chunks = chunk(places, concurrency);
  const out = [];
  for (const group of chunks) {
    const batch = await Promise.all(
      group.map(async (p) => {
        const d = await getPlaceDetails(p.place_id);
        return {
          name: d.name || p.name || "",
          address: d.formatted_address || p.formatted_address || "",
          phone: d.formatted_phone_number || "N/A",
          //website: d.website || "N/A",
        };
      })
    );
    out.push(...batch);
  }
  return out;
}
