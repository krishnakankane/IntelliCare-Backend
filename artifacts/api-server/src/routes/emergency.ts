import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { emergencyRequestsTable, ambulancesTable, hospitalsTable, patientsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";
import { haversineDistance, estimateArrivalMinutes } from "../lib/geo";

const router: IRouter = Router();

function parseId(raw: string | string[]): number | null {
  const str = Array.isArray(raw) ? raw[0] : raw;
  const n = parseInt(str, 10);
  return isNaN(n) ? null : n;
}

async function enrichEmergency(emergency: typeof emergencyRequestsTable.$inferSelect) {
  let ambulance = null;
  if (emergency.ambulanceId) {
    const [a] = await db.select().from(ambulancesTable).where(eq(ambulancesTable.id, emergency.ambulanceId));
    ambulance = a ?? null;
  }

  const hospitals = await db.select().from(hospitalsTable);
  const nearestHospitals = hospitals
    .map(h => ({ ...h, distanceKm: Math.round(haversineDistance(emergency.patientLat, emergency.patientLng, h.lat, h.lng) * 10) / 10 }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 3);

  return { ...emergency, ambulance, nearestHospitals };
}

// Trigger emergency
router.post("/emergency", requireAuth, async (req, res): Promise<void> => {
  const { lat, lng, address, description } = req.body;

  if (lat == null || lng == null) {
    res.status(400).json({ error: "lat and lng are required" });
    return;
  }

  const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.userId, req.user!.id));
  if (!patient) {
    res.status(400).json({ error: "Patient profile required. Please complete your profile." });
    return;
  }

  // Find nearest available ambulance
  const availableAmbulances = await db.select().from(ambulancesTable)
    .where(eq(ambulancesTable.status, "available"));

  let nearestAmbulance: typeof ambulancesTable.$inferSelect | null = null;
  let minDistance = Infinity;

  for (const a of availableAmbulances) {
    if (a.lat != null && a.lng != null) {
      const dist = haversineDistance(lat, lng, a.lat, a.lng);
      if (dist < minDistance) {
        minDistance = dist;
        nearestAmbulance = a;
      }
    }
  }

  const estimatedArrival = nearestAmbulance ? estimateArrivalMinutes(minDistance) : null;

  // Create emergency request
  const [emergency] = await db.insert(emergencyRequestsTable).values({
    patientId: patient.id,
    ambulanceId: nearestAmbulance?.id ?? null,
    patientLat: lat,
    patientLng: lng,
    patientAddress: address ?? null,
    description: description ?? null,
    status: nearestAmbulance ? "dispatched" : "requested",
    ambulanceLat: nearestAmbulance?.lat ?? null,
    ambulanceLng: nearestAmbulance?.lng ?? null,
    estimatedArrivalMinutes: estimatedArrival,
    dispatchedAt: nearestAmbulance ? new Date() : null,
  }).returning();

  // Mark ambulance as dispatched
  if (nearestAmbulance) {
    await db.update(ambulancesTable)
      .set({ status: "dispatched" })
      .where(eq(ambulancesTable.id, nearestAmbulance.id));
  }

  res.status(201).json(await enrichEmergency(emergency));
});

// Emergency history
router.get("/emergency/history", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;
  let emergencies: typeof emergencyRequestsTable.$inferSelect[] = [];

  if (user.role === "patient") {
    const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.userId, user.id));
    if (patient) {
      emergencies = await db.select().from(emergencyRequestsTable).where(eq(emergencyRequestsTable.patientId, patient.id));
    }
  } else if (user.role === "ambulance") {
    const [ambulance] = await db.select().from(ambulancesTable).where(eq(ambulancesTable.userId, user.id));
    if (ambulance) {
      emergencies = await db.select().from(emergencyRequestsTable).where(eq(emergencyRequestsTable.ambulanceId, ambulance.id));
    }
  } else {
    emergencies = await db.select().from(emergencyRequestsTable);
  }

  emergencies.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const enriched = await Promise.all(emergencies.map(enrichEmergency));
  res.json({ emergencies: enriched, total: enriched.length });
});

// Get emergency by ID
router.get("/emergency/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [emergency] = await db.select().from(emergencyRequestsTable).where(eq(emergencyRequestsTable.id, id));
  if (!emergency) { res.status(404).json({ error: "Emergency request not found" }); return; }

  res.json(await enrichEmergency(emergency));
});

// Update emergency status (ambulance driver)
router.put("/emergency/:id/status", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [emergency] = await db.select().from(emergencyRequestsTable).where(eq(emergencyRequestsTable.id, id));
  if (!emergency) { res.status(404).json({ error: "Emergency not found" }); return; }

  const { status, ambulanceLat, ambulanceLng, estimatedArrivalMinutes, notes } = req.body;

  const now = new Date();
  const updates: Partial<typeof emergencyRequestsTable.$inferInsert> = {
    status,
    notes,
    ambulanceLat: ambulanceLat ?? emergency.ambulanceLat,
    ambulanceLng: ambulanceLng ?? emergency.ambulanceLng,
    estimatedArrivalMinutes: estimatedArrivalMinutes ?? emergency.estimatedArrivalMinutes,
  };

  if (status === "arrived") updates.arrivedAt = now;
  if (status === "resolved" || status === "cancelled") updates.resolvedAt = now;

  const [updated] = await db.update(emergencyRequestsTable)
    .set(updates)
    .where(eq(emergencyRequestsTable.id, id))
    .returning();

  // Free up ambulance when resolved
  if ((status === "resolved" || status === "cancelled") && updated.ambulanceId) {
    await db.update(ambulancesTable)
      .set({ status: "available" })
      .where(eq(ambulancesTable.id, updated.ambulanceId));
  }

  res.json(await enrichEmergency(updated));
});

export default router;
