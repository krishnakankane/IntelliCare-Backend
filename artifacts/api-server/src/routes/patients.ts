import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { patientsTable, usersTable } from "@workspace/db";
import { eq, ilike, or } from "drizzle-orm";
import { requireAuth, requireRole } from "../middlewares/auth";

const router: IRouter = Router();

function parseId(raw: string | string[]): number | null {
  const str = Array.isArray(raw) ? raw[0] : raw;
  const n = parseInt(str, 10);
  return isNaN(n) ? null : n;
}

async function getPatientWithUser(patientId: number) {
  const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.id, patientId));
  if (!patient) return null;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, patient.userId));
  return { ...patient, user: user ? sanitizeUser(user) : null };
}

function sanitizeUser(u: typeof usersTable.$inferSelect) {
  return { id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, preferredLanguage: u.preferredLanguage, profilePicture: u.profilePicture, createdAt: u.createdAt };
}

// List patients — doctor/admin only
router.get("/patients", requireAuth, requireRole("doctor", "admin"), async (req, res): Promise<void> => {
  const { search, city, bloodGroup } = req.query as Record<string, string>;
  let query = db.select().from(patientsTable);
  const results = await query;

  let filtered = results;
  if (city) filtered = filtered.filter(p => p.city?.toLowerCase().includes(city.toLowerCase()));
  if (bloodGroup) filtered = filtered.filter(p => p.bloodGroup === bloodGroup);

  const withUsers = await Promise.all(filtered.map(async (p) => {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, p.userId));
    if (search) {
      const q = search.toLowerCase();
      if (!user?.name?.toLowerCase().includes(q) && !user?.email?.toLowerCase().includes(q)) return null;
    }
    return { ...p, user: user ? sanitizeUser(user) : null };
  }));

  const final = withUsers.filter(Boolean);
  res.json({ patients: final, total: final.length });
});

// Get own patient profile
router.get("/patients/me", requireAuth, async (req, res): Promise<void> => {
  const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.userId, req.user!.id));
  if (!patient) {
    res.status(404).json({ error: "Patient profile not found. Please create your profile first." });
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, patient.userId));
  res.json({ ...patient, user: user ? sanitizeUser(user) : null });
});

// Create/update own patient profile
router.put("/patients/me", requireAuth, async (req, res): Promise<void> => {
  const {
    dateOfBirth, bloodGroup, allergies, chronicConditions, currentMedications,
    emergencyContactName, emergencyContactPhone, emergencyContactRelation,
    address, city, state,
  } = req.body;

  const existing = await db.select().from(patientsTable).where(eq(patientsTable.userId, req.user!.id));

  let patient;
  if (existing.length > 0) {
    [patient] = await db.update(patientsTable)
      .set({ dateOfBirth, bloodGroup, allergies, chronicConditions, currentMedications, emergencyContactName, emergencyContactPhone, emergencyContactRelation, address, city, state })
      .where(eq(patientsTable.userId, req.user!.id))
      .returning();
  } else {
    [patient] = await db.insert(patientsTable)
      .values({ userId: req.user!.id, dateOfBirth, bloodGroup, allergies, chronicConditions, currentMedications, emergencyContactName, emergencyContactPhone, emergencyContactRelation, address, city, state })
      .returning();
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, patient.userId));
  res.json({ ...patient, user: user ? sanitizeUser(user) : null });
});

// Get patient by ID
router.get("/patients/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  // Patients can only view their own profile; doctors/admins can view any
  const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.id, id));
  if (!patient) { res.status(404).json({ error: "Patient not found" }); return; }

  if (req.user!.role === "patient" && patient.userId !== req.user!.id) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, patient.userId));
  res.json({ ...patient, user: user ? sanitizeUser(user) : null });
});

export default router;
