import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { doctorsTable, usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { requireAuth, requireRole } from "../middlewares/auth";

const router: IRouter = Router();

function parseId(raw: string | string[]): number | null {
  const str = Array.isArray(raw) ? raw[0] : raw;
  const n = parseInt(str, 10);
  return isNaN(n) ? null : n;
}

function sanitizeUser(u: typeof usersTable.$inferSelect) {
  return { id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, preferredLanguage: u.preferredLanguage, profilePicture: u.profilePicture, createdAt: u.createdAt };
}

async function getDoctorWithUser(doctor: typeof doctorsTable.$inferSelect) {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, doctor.userId));
  return { ...doctor, user: user ? sanitizeUser(user) : null };
}

// List / search doctors (public)
router.get("/doctors", async (req, res): Promise<void> => {
  const { specialization, city, language, available, availableOnline, search } = req.query as Record<string, string>;

  let doctors = await db.select().from(doctorsTable);

  if (specialization) doctors = doctors.filter(d => d.specialization.toLowerCase().includes(specialization.toLowerCase()));
  if (city) doctors = doctors.filter(d => d.city?.toLowerCase().includes(city.toLowerCase()));
  if (language) doctors = doctors.filter(d => d.languages?.some(l => l.toLowerCase().includes(language.toLowerCase())));
  if (available === "true") doctors = doctors.filter(d => d.available);
  if (availableOnline === "true") doctors = doctors.filter(d => d.availableOnline);

  const withUsers = await Promise.all(doctors.map(async (d) => {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, d.userId));
    if (search) {
      const q = search.toLowerCase();
      const nameMatch = user?.name?.toLowerCase().includes(q);
      const specMatch = d.specialization.toLowerCase().includes(q);
      const hospitalMatch = d.hospitalName?.toLowerCase().includes(q);
      if (!nameMatch && !specMatch && !hospitalMatch) return null;
    }
    return { ...d, user: user ? sanitizeUser(user) : null };
  }));

  const final = withUsers.filter(Boolean);
  res.json({ doctors: final, total: final.length });
});

// List distinct specializations (public)
router.get("/doctors/specializations", async (_req, res): Promise<void> => {
  const doctors = await db.select({ specialization: doctorsTable.specialization }).from(doctorsTable);
  const unique = [...new Set(doctors.map(d => d.specialization))].sort();
  res.json({ specializations: unique });
});

// Get own doctor profile
router.get("/doctors/me", requireAuth, requireRole("doctor"), async (req, res): Promise<void> => {
  const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.userId, req.user!.id));
  if (!doctor) { res.status(404).json({ error: "Doctor profile not found. Please create your profile first." }); return; }
  res.json(await getDoctorWithUser(doctor));
});

// Create/update own doctor profile
router.put("/doctors/me", requireAuth, requireRole("doctor"), async (req, res): Promise<void> => {
  const {
    specialization, subSpecializations, licenseNumber, qualifications,
    hospitalName, clinicName, clinicAddress, city, state, lat, lng,
    consultationFee, languages, experienceYears, available, availableOnline, bio,
  } = req.body;

  const existing = await db.select().from(doctorsTable).where(eq(doctorsTable.userId, req.user!.id));

  let doctor;
  if (existing.length > 0) {
    [doctor] = await db.update(doctorsTable)
      .set({ specialization, subSpecializations, licenseNumber, qualifications, hospitalName, clinicName, clinicAddress, city, state, lat, lng, consultationFee, languages, experienceYears, available, availableOnline, bio })
      .where(eq(doctorsTable.userId, req.user!.id))
      .returning();
  } else {
    if (!specialization || !licenseNumber) {
      res.status(400).json({ error: "specialization and licenseNumber are required" });
      return;
    }
    [doctor] = await db.insert(doctorsTable)
      .values({ userId: req.user!.id, specialization, subSpecializations, licenseNumber, qualifications, hospitalName, clinicName, clinicAddress, city, state, lat, lng, consultationFee, languages, experienceYears, available: available ?? true, availableOnline: availableOnline ?? false, bio })
      .returning();
  }

  res.json(await getDoctorWithUser(doctor));
});

// Get doctor by ID (public)
router.get("/doctors/:id", async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.id, id));
  if (!doctor) { res.status(404).json({ error: "Doctor not found" }); return; }

  res.json(await getDoctorWithUser(doctor));
});

export default router;
