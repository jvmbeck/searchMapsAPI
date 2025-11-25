import express from "express";
import fetch from "node-fetch";
import ExcelJS from "exceljs";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GOOGLE_API_KEY;

// ===== Helpers =====
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

// Chama Text Search (página única, por query ou city)
async function textSearch({ query, city, pagetoken }) {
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
async function getAllTextSearchResults({ query, city, maxResults = 200 }) {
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
async function getPlaceDetails(placeId) {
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
async function enrichWithDetails(places, { concurrency = 10 }) {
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

// ===== Rota principal =====
app.get("/search", async (req, res) => {
  try {
    const { query, city, max } = req.query;
    if (!query) {
      return res.status(400).send("Parâmetro 'query' é obrigatório. Ex: ?query=padaria&city=Porto Alegre&max=150");
    }
    const maxResults = Math.min(parseInt(max || "200", 10) || 200, 600); // trava de segurança

    // 1) Paginação de Text Search
    const baseResults = await getAllTextSearchResults({ query, city, maxResults });
    if (!baseResults.length) {
      return res.status(404).send("Nenhuma empresa encontrada para os critérios informados.");
    }

    // 2) Enriquecimento com Details (telefone/website) com concorrência controlada
    const detailed = await enrichWithDetails(baseResults, { concurrency: 10 });

    // 3) Excel de download (stream)
    const workbook = new ExcelJS.Workbook();
    const ws = workbook.addWorksheet("Empresas");

    ws.columns = [
      { header: "Nome", key: "name", width: 40 },
      { header: "Endereço", key: "address", width: 50 },
      { header: "Telefone", key: "phone", width: 20 },
      //{ header: "Website", key: "website", width: 40 },
    ];
    detailed.forEach((r) => ws.addRow(r));

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=empresas_${encodeURIComponent(query)}_${encodeURIComponent(city || "global")}.xlsx`
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error(err);
    res.status(500).send("Erro ao processar a busca. Verifique a chave, a API habilitada e os parâmetros.");
  }
});

app.listen(PORT, () => {
  console.log(`✅ Server on http://localhost:${PORT}`);
});
