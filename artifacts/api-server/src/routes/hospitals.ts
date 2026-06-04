import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { hospitalsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth, requireRole } from "../middlewares/auth";
import { haversineDistance } from "../lib/geo";

const router: IRouter = Router();

function parseId(raw: string | string[]): number | null {
  const str = Array.isArray(raw) ? raw[0] : raw;
  const n = parseInt(str, 10);
  return isNaN(n) ? null : n;
}

// List hospitals (public)
router.get("/hospitals", async (req, res): Promise<void> => {
  const { city, specialty, hasEmergency, hasBloodBank, search } = req.query as Record<string, string>;

  let hospitals = await db.select().from(hospitalsTable);

  if (city) hospitals = hospitals.filter(h => h.city.toLowerCase().includes(city.toLowerCase()));
  if (specialty) hospitals = hospitals.filter(h => h.specialties?.some(s => s.toLowerCase().includes(specialty.toLowerCase())));
  if (hasEmergency === "true") hospitals = hospitals.filter(h => h.hasEmergency);
  if (hasBloodBank === "true") hospitals = hospitals.filter(h => h.hasBloodBank);
  if (search) {
    const q = search.toLowerCase();
    hospitals = hospitals.filter(h =>
      h.name.toLowerCase().includes(q) ||
      h.city.toLowerCase().includes(q) ||
      h.address.toLowerCase().includes(q)
    );
  }

  res.json({ hospitals, total: hospitals.length });
});

// Get nearest hospitals (public)
router.get("/hospitals/nearest", async (req, res): Promise<void> => {
  const lat = parseFloat(req.query.lat as string);
  const lng = parseFloat(req.query.lng as string);
  const limit = parseInt(req.query.limit as string ?? "5", 10);
  const hasEmergency = req.query.hasEmergency === "true";

  if (isNaN(lat) || isNaN(lng)) {
    res.status(400).json({ error: "lat and lng are required" });
    return;
  }

  let hospitals = await db.select().from(hospitalsTable);
  if (hasEmergency) hospitals = hospitals.filter(h => h.hasEmergency);

  const withDistance = hospitals
    .map(h => ({
      ...h,
      distanceKm: Math.round(haversineDistance(lat, lng, h.lat, h.lng) * 10) / 10,
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);

  res.json({ hospitals: withDistance, total: withDistance.length });
});

// Create hospital (admin only)
router.post("/hospitals", requireAuth, requireRole("admin"), async (req, res): Promise<void> => {
  const { name, address, city, state, country, lat, lng, phone, emergencyPhone, email, website, specialties, totalBeds, hasEmergency, hasICU, hasBloodBank, type } = req.body;

  if (!name || !address || !city || !state || !lat || !lng || !phone) {
    res.status(400).json({ error: "name, address, city, state, lat, lng, and phone are required" });
    return;
  }

  const [hospital] = await db.insert(hospitalsTable)
    .values({ name, address, city, state, country: country ?? "India", lat, lng, phone, emergencyPhone, email, website, specialties, totalBeds, hasEmergency: hasEmergency ?? true, hasICU: hasICU ?? false, hasBloodBank: hasBloodBank ?? false, type: type ?? "general" })
    .returning();

  res.status(201).json(hospital);
});

// Get hospital by ID (public)
router.get("/hospitals/:id", async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [hospital] = await db.select().from(hospitalsTable).where(eq(hospitalsTable.id, id));
  if (!hospital) { res.status(404).json({ error: "Hospital not found" }); return; }

  res.json(hospital);
});

export default router;
