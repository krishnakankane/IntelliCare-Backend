import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { ambulancesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth, requireRole } from "../middlewares/auth";
import { haversineDistance, estimateArrivalMinutes } from "../lib/geo";

const router: IRouter = Router();

function parseId(raw: string | string[]): number | null {
  const str = Array.isArray(raw) ? raw[0] : raw;
  const n = parseInt(str, 10);
  return isNaN(n) ? null : n;
}

// List ambulances
router.get("/ambulances", requireAuth, async (req, res): Promise<void> => {
  const { status, city } = req.query as Record<string, string>;
  let ambulances = await db.select().from(ambulancesTable);
  if (status) ambulances = ambulances.filter(a => a.status === status);
  if (city) ambulances = ambulances.filter(a => a.city?.toLowerCase().includes(city.toLowerCase()));
  res.json({ ambulances, total: ambulances.length });
});

// Get nearest available ambulances (public for emergency use)
router.get("/ambulances/nearest", async (req, res): Promise<void> => {
  const lat = parseFloat(req.query.lat as string);
  const lng = parseFloat(req.query.lng as string);
  const limit = parseInt(req.query.limit as string ?? "5", 10);

  if (isNaN(lat) || isNaN(lng)) {
    res.status(400).json({ error: "lat and lng are required" });
    return;
  }

  const available = await db.select().from(ambulancesTable)
    .where(eq(ambulancesTable.status, "available"));

  const withDistance = available
    .filter(a => a.lat != null && a.lng != null)
    .map(a => ({
      ...a,
      distanceKm: haversineDistance(lat, lng, a.lat!, a.lng!),
      estimatedArrivalMinutes: estimateArrivalMinutes(haversineDistance(lat, lng, a.lat!, a.lng!)),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);

  res.json({ ambulances: withDistance, total: withDistance.length });
});

// Get own ambulance profile
router.get("/ambulances/me", requireAuth, requireRole("ambulance"), async (req, res): Promise<void> => {
  const [ambulance] = await db.select().from(ambulancesTable).where(eq(ambulancesTable.userId, req.user!.id));
  if (!ambulance) { res.status(404).json({ error: "Ambulance profile not found. Please create your profile first." }); return; }
  res.json(ambulance);
});

// Create/update own ambulance profile
router.put("/ambulances/me", requireAuth, requireRole("ambulance"), async (req, res): Promise<void> => {
  const { vehicleNumber, vehicleType, hospitalAffiliation, driverName, driverPhone, city, state, equipped, active } = req.body;

  const existing = await db.select().from(ambulancesTable).where(eq(ambulancesTable.userId, req.user!.id));

  let ambulance;
  if (existing.length > 0) {
    [ambulance] = await db.update(ambulancesTable)
      .set({ vehicleNumber, vehicleType, hospitalAffiliation, driverName, driverPhone, city, state, equipped, active })
      .where(eq(ambulancesTable.userId, req.user!.id))
      .returning();
  } else {
    if (!vehicleNumber || !driverName || !driverPhone) {
      res.status(400).json({ error: "vehicleNumber, driverName, and driverPhone are required" });
      return;
    }
    [ambulance] = await db.insert(ambulancesTable)
      .values({ userId: req.user!.id, vehicleNumber, vehicleType: vehicleType ?? "basic", hospitalAffiliation, driverName, driverPhone, city, state, equipped, active: active ?? true })
      .returning();
  }

  res.json(ambulance);
});

// Update GPS location
router.put("/ambulances/:id/location", requireAuth, requireRole("ambulance"), async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const { lat, lng } = req.body;
  if (lat == null || lng == null) {
    res.status(400).json({ error: "lat and lng are required" });
    return;
  }

  const [ambulance] = await db.select().from(ambulancesTable).where(eq(ambulancesTable.id, id));
  if (!ambulance) { res.status(404).json({ error: "Ambulance not found" }); return; }
  if (ambulance.userId !== req.user!.id) { res.status(403).json({ error: "Access denied" }); return; }

  const [updated] = await db.update(ambulancesTable)
    .set({ lat, lng, lastLocationUpdate: new Date() })
    .where(eq(ambulancesTable.id, id))
    .returning();

  res.json(updated);
});

// Update status
router.put("/ambulances/:id/status", requireAuth, requireRole("ambulance", "admin"), async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const { status } = req.body;
  const validStatuses = ["available", "dispatched", "busy", "offline"];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: `status must be one of: ${validStatuses.join(", ")}` });
    return;
  }

  const [ambulance] = await db.select().from(ambulancesTable).where(eq(ambulancesTable.id, id));
  if (!ambulance) { res.status(404).json({ error: "Ambulance not found" }); return; }

  if (req.user!.role === "ambulance" && ambulance.userId !== req.user!.id) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  const [updated] = await db.update(ambulancesTable)
    .set({ status })
    .where(eq(ambulancesTable.id, id))
    .returning();

  res.json(updated);
});

export default router;
