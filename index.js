import {
  geocodeCity,
  generateGrid,
  getNearbyResultsForPoint,
  dedupePlaces,
  enrichPlacesWithDetails,
  generateExcel,
} from "./nearbySearchGrid.js";
import { enrichWithDetails, getAllTextSearchResults } from "./textSearch.js";
import express from "express";
import dotenv from "dotenv";
import ExcelJS from "exceljs";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GOOGLE_API_KEY;

// ===== BUSCA POR ÁREA =====
app.get("/gridSearch", async (req, res) => {
  try {
    const { city, grid = "5", max = "100" } = req.query;

    if (!city) return res.status(400).send("City is required.");

    const gridSize = parseInt(grid, 10);
    const maxResults = parseInt(max, 10);

    // 1. Geocode city
    const geo = await geocodeCity(city, API_KEY);

    // 2. Generate grid points
    const points = generateGrid(geo.viewport, gridSize);

    let all = [];

    // 3. Query grid points **with early-stop**
    for (const p of points) {
      const results = await getNearbyResultsForPoint(p, API_KEY);
      all.push(...results);

      // Stop as soon as we have enough
      if (all.length >= maxResults * 2) {
        // x2 = buffer to cover dedupe loss
        break;
      }
    }

    // 4. Deduplicate
    let unique = dedupePlaces(all);

    // 5. Slice down to the requested max
    unique = unique.slice(0, maxResults);

    // 6. Fetch place details only for the needed ones
    const enriched = await enrichPlacesWithDetails(unique, API_KEY);

    // 7. Generate Excel
    const buffer = await generateExcel(enriched);

    // 8. Send file
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=empresas_${encodeURIComponent(city)}.xlsx`
    );

    res.send(buffer);
  } catch (err) {
    console.error(err);
    res.status(500).send("Failed to retrieve city data.");
  }
});

// ===== BUSCA POR SEGMENTO =====
app.get("/textSearch", async (req, res) => {
  try {
    const { query, city, max } = req.query;
    if (!query) {
      return res
        .status(400)
        .send(
          "Parâmetro 'query' é obrigatório. Ex: ?query=padaria&city=Porto Alegre&max=150"
        );
    }
    const maxResults = Math.min(parseInt(max || "200", 10) || 200, 600); // trava de segurança

    // 1) Paginação de Text Search
    const baseResults = await getAllTextSearchResults({
      query,
      city,
      maxResults,
    });
    if (!baseResults.length) {
      return res
        .status(404)
        .send("Nenhuma empresa encontrada para os critérios informados.");
    }

    console.log("ETAPA 1: CERTO");

    // 2) Enriquecimento com Details (telefone/website) com concorrência controlada
    const detailed = await enrichWithDetails(baseResults, { concurrency: 10 });
    console.log("ETAPA 2: CERTO");

    // 3) Excel de download (stream)
    const workbook = new ExcelJS.Workbook();
    const ws = workbook.addWorksheet("Empresas");
    console.log("ETAPA 1: CERTO");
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
      `attachment; filename=empresas_${encodeURIComponent(
        query
      )}_${encodeURIComponent(city || "global")}.xlsx`
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error(err);
    res
      .status(500)
      .send(
        "Erro ao processar a busca. Verifique a chave, a API habilitada e os parâmetros."
      );
  }
});

app.listen(PORT, () => {
  console.log(`✅ Server on http://localhost:${PORT}`);
});
