import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { prescriptionsTable, doctorsTable, patientsTable, usersTable } from "@workspace/db";
import { eq, or } from "drizzle-orm";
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

async function enrichPrescription(rx: typeof prescriptionsTable.$inferSelect) {
  const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.id, rx.doctorId));
  const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.id, rx.patientId));
  const doctorUser = doctor ? (await db.select().from(usersTable).where(eq(usersTable.id, doctor.userId)))[0] : null;
  const patientUser = patient ? (await db.select().from(usersTable).where(eq(usersTable.id, patient.userId)))[0] : null;
  return {
    ...rx,
    doctor: doctor ? { ...doctor, user: doctorUser ? sanitizeUser(doctorUser) : null } : null,
    patient: patient ? { ...patient, user: patientUser ? sanitizeUser(patientUser) : null } : null,
  };
}

// List prescriptions
router.get("/prescriptions", requireAuth, async (req, res): Promise<void> => {
  const user = req.user!;
  let prescriptions: typeof prescriptionsTable.$inferSelect[] = [];

  if (user.role === "patient") {
    const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.userId, user.id));
    if (patient) {
      prescriptions = await db.select().from(prescriptionsTable).where(eq(prescriptionsTable.patientId, patient.id));
    }
  } else if (user.role === "doctor") {
    const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.userId, user.id));
    if (doctor) {
      prescriptions = await db.select().from(prescriptionsTable).where(eq(prescriptionsTable.doctorId, doctor.id));
    }
  } else {
    prescriptions = await db.select().from(prescriptionsTable);
  }

  prescriptions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const enriched = await Promise.all(prescriptions.map(enrichPrescription));
  res.json({ prescriptions: enriched, total: enriched.length });
});

// Create prescription (doctor only)
router.post("/prescriptions", requireAuth, requireRole("doctor"), async (req, res): Promise<void> => {
  const { patientId, appointmentId, diagnosis, medications, instructions, advice, tests, validUntil } = req.body;

  if (!patientId || !diagnosis || !medications) {
    res.status(400).json({ error: "patientId, diagnosis, and medications are required" });
    return;
  }

  const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.userId, req.user!.id));
  if (!doctor) { res.status(400).json({ error: "Doctor profile required" }); return; }

  const [rx] = await db.insert(prescriptionsTable).values({
    doctorId: doctor.id,
    patientId,
    appointmentId: appointmentId ?? null,
    diagnosis,
    medications,
    instructions,
    advice,
    tests,
    validUntil,
  }).returning();

  res.status(201).json(await enrichPrescription(rx));
});

// Get prescription by ID
router.get("/prescriptions/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [rx] = await db.select().from(prescriptionsTable).where(eq(prescriptionsTable.id, id));
  if (!rx) { res.status(404).json({ error: "Prescription not found" }); return; }

  res.json(await enrichPrescription(rx));
});

export default router;
