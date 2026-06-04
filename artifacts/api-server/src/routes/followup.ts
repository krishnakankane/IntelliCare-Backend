import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { followUpCareTable, doctorsTable, patientsTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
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

async function enrichFollowUp(fu: typeof followUpCareTable.$inferSelect) {
  const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.id, fu.doctorId));
  const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.id, fu.patientId));
  const doctorUser = doctor ? (await db.select().from(usersTable).where(eq(usersTable.id, doctor.userId)))[0] : null;
  const patientUser = patient ? (await db.select().from(usersTable).where(eq(usersTable.id, patient.userId)))[0] : null;
  return {
    ...fu,
    doctor: doctor ? { ...doctor, user: doctorUser ? sanitizeUser(doctorUser) : null } : null,
    patient: patient ? { ...patient, user: patientUser ? sanitizeUser(patientUser) : null } : null,
  };
}

// List follow-ups for current user
router.get("/followup", requireAuth, async (req, res): Promise<void> => {
  const { completed } = req.query as Record<string, string>;
  const user = req.user!;

  let followUps: typeof followUpCareTable.$inferSelect[] = [];

  if (user.role === "patient") {
    const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.userId, user.id));
    if (patient) followUps = await db.select().from(followUpCareTable).where(eq(followUpCareTable.patientId, patient.id));
  } else if (user.role === "doctor") {
    const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.userId, user.id));
    if (doctor) followUps = await db.select().from(followUpCareTable).where(eq(followUpCareTable.doctorId, doctor.id));
  } else {
    followUps = await db.select().from(followUpCareTable);
  }

  if (completed === "true") followUps = followUps.filter(f => f.completed);
  if (completed === "false") followUps = followUps.filter(f => !f.completed);

  followUps.sort((a, b) => new Date(a.followUpDate).getTime() - new Date(b.followUpDate).getTime());
  const enriched = await Promise.all(followUps.map(enrichFollowUp));
  res.json({ followUps: enriched, total: enriched.length });
});

// Create follow-up (doctor only)
router.post("/followup", requireAuth, requireRole("doctor"), async (req, res): Promise<void> => {
  const { patientId, appointmentId, followUpDate, reason, instructions, medicationChanges, testsRequired } = req.body;

  if (!patientId || !followUpDate || !reason) {
    res.status(400).json({ error: "patientId, followUpDate, and reason are required" });
    return;
  }

  const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.userId, req.user!.id));
  if (!doctor) { res.status(400).json({ error: "Doctor profile required" }); return; }

  const [fu] = await db.insert(followUpCareTable).values({
    doctorId: doctor.id,
    patientId,
    appointmentId: appointmentId ?? null,
    followUpDate,
    reason,
    instructions,
    medicationChanges,
    testsRequired,
  }).returning();

  res.status(201).json(await enrichFollowUp(fu));
});

// Get follow-up by ID
router.get("/followup/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [fu] = await db.select().from(followUpCareTable).where(eq(followUpCareTable.id, id));
  if (!fu) { res.status(404).json({ error: "Follow-up not found" }); return; }

  res.json(await enrichFollowUp(fu));
});

// Update follow-up
router.put("/followup/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [fu] = await db.select().from(followUpCareTable).where(eq(followUpCareTable.id, id));
  if (!fu) { res.status(404).json({ error: "Follow-up not found" }); return; }

  const { completed, patientNotes, doctorNotes, instructions } = req.body;

  const [updated] = await db.update(followUpCareTable)
    .set({
      completed: completed ?? fu.completed,
      completedAt: completed === true && !fu.completed ? new Date() : fu.completedAt,
      patientNotes,
      doctorNotes,
      instructions,
    })
    .where(eq(followUpCareTable.id, id))
    .returning();

  res.json(await enrichFollowUp(updated));
});

export default router;
