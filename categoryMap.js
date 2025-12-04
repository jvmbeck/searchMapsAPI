export const CATEGORY_MAP = [
  {
    category: "Alimentação & Bebidas",
    matches: [
      "restaurant",
      "bar",
      "cafe",
      "meal_takeaway",
      "meal_delivery",
      "bakery",
    ],
  },
  {
    category: "Varejo",
    matches: [
      "store",
      "clothing_store",
      "shoe_store",
      "jewelry_store",
      "department_store",
      "electronics_store",
      "furniture_store",
      "supermarket",
      "convenience_store",
      "grocery_or_supermarket",
      "hardware_store",
    ],
  },
  {
    category: "Saúde & Bem-Estar",
    matches: [
      "gym",
      "spa",
      "physiotherapist",
      "doctor",
      "dentist",
      "pharmacy",
      "health",
    ],
  },
  {
    category: "Beleza & Cuidados Pessoais",
    matches: ["beauty_salon", "hair_care"],
  },
  {
    category: "Automotivo",
    matches: ["car_dealer", "car_repair", "car_wash", "gas_station", "parking"],
  },
  {
    category: "Finanças & Seguros",
    matches: ["bank", "atm", "finance", "insurance_agency"],
  },
  {
    category: "Hospitalidade & Alojamento",
    matches: ["lodging", "hotel", "motel", "hostel", "guest_house"],
  },
  {
    category: "Educação",
    matches: [
      "school",
      "university",
      "secondary_school",
      "primary_school",
      "library",
    ],
  },
  {
    category: "Imobiliário",
    matches: ["real_estate_agency"],
  },
  {
    category: "Serviços Profissionais",
    matches: [
      "lawyer",
      "accounting",
      "plumber",
      "electrician",
      "general_contractor",
      "moving_company",
      "storage",
    ],
  },
  {
    category: "Entretenimento & Artes",
    matches: [
      "movie_theater",
      "museum",
      "art_gallery",
      "stadium",
      "casino",
      "bowling_alley",
    ],
  },
  {
    category: "Turismo & Atrações",
    matches: [
      "tourist_attraction",
      "amusement_park",
      "aquarium",
      "zoo",
      "park",
    ],
  },
];

export function mapCategory(types = []) {
  const lower = types.map((t) => t.toLowerCase());

  for (const group of CATEGORY_MAP) {
    if (group.matches.some((m) => lower.includes(m))) {
      return group.category;
    }
  }

  return "Outros";
}
