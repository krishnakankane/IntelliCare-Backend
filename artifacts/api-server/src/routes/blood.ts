import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { bloodRequestsTable, bloodDonorsTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

function parseId(raw: string | string[]): number | null {
  const str = Array.isArray(raw) ? raw[0] : raw;
  const n = parseInt(str, 10);
  return isNaN(n) ? null : n;
}

function sanitizeUser(u: typeof usersTable.$inferSelect) {
  return { id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, preferredLanguage: u.preferredLanguage, profilePicture: u.profilePicture, createdAt: u.createdAt };
}

// ─── Blood Requests ───────────────────────────────────────────────

// List blood requests (public)
router.get("/blood/requests", async (req, res): Promise<void> => {
  const { bloodGroup, city, urgency, status } = req.query as Record<string, string>;

  let requests = await db.select().from(bloodRequestsTable);

  if (bloodGroup) requests = requests.filter(r => r.bloodGroup === bloodGroup);
  if (city) requests = requests.filter(r => r.hospitalCity.toLowerCase().includes(city.toLowerCase()));
  if (urgency) requests = requests.filter(r => r.urgency === urgency);
  if (status) requests = requests.filter(r => r.status === status);

  requests.sort((a, b) => {
    const urgencyOrder = { critical: 0, urgent: 1, moderate: 2, low: 3 };
    return (urgencyOrder[a.urgency] ?? 4) - (urgencyOrder[b.urgency] ?? 4);
  });

  res.json({ requests, total: requests.length });
});

// Create blood request
router.post("/blood/requests", requireAuth, async (req, res): Promise<void> => {
  const { patientName, bloodGroup, unitsRequired, urgency, hospitalName, hospitalCity, contactPhone, notes, requiredBy } = req.body;

  if (!patientName || !bloodGroup || !hospitalName || !hospitalCity || !contactPhone) {
    res.status(400).json({ error: "patientName, bloodGroup, hospitalName, hospitalCity, and contactPhone are required" });
    return;
  }

  const [request] = await db.insert(bloodRequestsTable).values({
    requesterId: req.user!.id,
    patientName,
    bloodGroup,
    unitsRequired: unitsRequired ?? 1,
    urgency: urgency ?? "moderate",
    hospitalName,
    hospitalCity,
    contactPhone,
    notes,
    requiredBy,
  }).returning();

  res.status(201).json(request);
});

// Get blood request by ID (public)
router.get("/blood/requests/:id", async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [request] = await db.select().from(bloodRequestsTable).where(eq(bloodRequestsTable.id, id));
  if (!request) { res.status(404).json({ error: "Blood request not found" }); return; }

  res.json(request);
});

// Update blood request status
router.put("/blood/requests/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [request] = await db.select().from(bloodRequestsTable).where(eq(bloodRequestsTable.id, id));
  if (!request) { res.status(404).json({ error: "Blood request not found" }); return; }

  if (request.requesterId !== req.user!.id && req.user!.role !== "admin") {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  const { status } = req.body;
  const [updated] = await db.update(bloodRequestsTable)
    .set({ status })
    .where(eq(bloodRequestsTable.id, id))
    .returning();

  res.json(updated);
});

// ─── Blood Donors ────────────────────────────────────────────────

// List donors (public)
router.get("/blood/donors", async (req, res): Promise<void> => {
  const { bloodGroup, city, available } = req.query as Record<string, string>;

  let donors = await db.select().from(bloodDonorsTable);

  if (bloodGroup) donors = donors.filter(d => d.bloodGroup === bloodGroup);
  if (city) donors = donors.filter(d => d.city.toLowerCase().includes(city.toLowerCase()));
  if (available === "true") donors = donors.filter(d => d.available);

  const withUsers = await Promise.all(donors.map(async (d) => {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, d.userId));
    return { ...d, user: user ? sanitizeUser(user) : null };
  }));

  res.json({ donors: withUsers, total: withUsers.length });
});

// Register as donor
router.post("/blood/donors", requireAuth, async (req, res): Promise<void> => {
  const { bloodGroup, city, state, lastDonated, available } = req.body;

  if (!bloodGroup || !city || !state) {
    res.status(400).json({ error: "bloodGroup, city, and state are required" });
    return;
  }

  const existing = await db.select().from(bloodDonorsTable).where(eq(bloodDonorsTable.userId, req.user!.id));
  if (existing.length > 0) {
    res.status(409).json({ error: "You are already registered as a donor. Use PUT /blood/donors/me to update." });
    return;
  }

  const [donor] = await db.insert(bloodDonorsTable).values({
    userId: req.user!.id,
    bloodGroup,
    city,
    state,
    lastDonated,
    available: available ?? true,
  }).returning();

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, donor.userId));
  res.status(201).json({ ...donor, user: user ? sanitizeUser(user) : null });
});

// Update own donor profile
router.put("/blood/donors/me", requireAuth, async (req, res): Promise<void> => {
  const { bloodGroup, city, state, lastDonated, available } = req.body;

  const existing = await db.select().from(bloodDonorsTable).where(eq(bloodDonorsTable.userId, req.user!.id));
  if (existing.length === 0) {
    res.status(404).json({ error: "Donor profile not found. Register first via POST /blood/donors" });
    return;
  }

  const [donor] = await db.update(bloodDonorsTable)
    .set({ bloodGroup, city, state, lastDonated, available })
    .where(eq(bloodDonorsTable.userId, req.user!.id))
    .returning();

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, donor.userId));
  res.json({ ...donor, user: user ? sanitizeUser(user) : null });
});

export default router;
