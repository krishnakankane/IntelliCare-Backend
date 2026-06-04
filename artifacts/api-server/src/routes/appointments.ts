import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { appointmentsTable, doctorsTable, patientsTable, usersTable } from "@workspace/db";
import { eq, and, gte, lte } from "drizzle-orm";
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

async function enrichAppointment(appt: typeof appointmentsTable.$inferSelect) {
  const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.id, appt.doctorId));
  const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.id, appt.patientId));
  const doctorUser = doctor ? (await db.select().from(usersTable).where(eq(usersTable.id, doctor.userId)))[0] : null;
  const patientUser = patient ? (await db.select().from(usersTable).where(eq(usersTable.id, patient.userId)))[0] : null;

  return {
    ...appt,
    doctor: doctor ? { ...doctor, user: doctorUser ? sanitizeUser(doctorUser) : null } : null,
    patient: patient ? { ...patient, user: patientUser ? sanitizeUser(patientUser) : null } : null,
  };
}

// List appointments for current user
router.get("/appointments", requireAuth, async (req, res): Promise<void> => {
  const { status, from, to } = req.query as Record<string, string>;
  const user = req.user!;

  let allAppointments: typeof appointmentsTable.$inferSelect[] = [];

  if (user.role === "patient") {
    const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.userId, user.id));
    if (patient) {
      allAppointments = await db.select().from(appointmentsTable).where(eq(appointmentsTable.patientId, patient.id));
    }
  } else if (user.role === "doctor") {
    const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.userId, user.id));
    if (doctor) {
      allAppointments = await db.select().from(appointmentsTable).where(eq(appointmentsTable.doctorId, doctor.id));
    }
  } else {
    allAppointments = await db.select().from(appointmentsTable);
  }

  if (status) allAppointments = allAppointments.filter(a => a.status === status);
  if (from) allAppointments = allAppointments.filter(a => new Date(a.scheduledAt) >= new Date(from));
  if (to) allAppointments = allAppointments.filter(a => new Date(a.scheduledAt) <= new Date(to));

  const enriched = await Promise.all(allAppointments.map(enrichAppointment));
  res.json({ appointments: enriched, total: enriched.length });
});

// Book appointment
router.post("/appointments", requireAuth, async (req, res): Promise<void> => {
  const { doctorId, scheduledAt, durationMinutes, type, reason, symptoms } = req.body;

  if (!doctorId || !scheduledAt) {
    res.status(400).json({ error: "doctorId and scheduledAt are required" });
    return;
  }

  const [patient] = await db.select().from(patientsTable).where(eq(patientsTable.userId, req.user!.id));
  if (!patient) {
    res.status(400).json({ error: "Patient profile required to book appointment. Please complete your profile first." });
    return;
  }

  const [doctor] = await db.select().from(doctorsTable).where(eq(doctorsTable.id, doctorId));
  if (!doctor) { res.status(404).json({ error: "Doctor not found" }); return; }

  const [appt] = await db.insert(appointmentsTable)
    .values({
      patientId: patient.id,
      doctorId,
      scheduledAt: new Date(scheduledAt),
      durationMinutes: durationMinutes ?? 30,
      type: type ?? "in_person",
      reason,
      symptoms,
      fee: doctor.consultationFee ?? null,
    })
    .returning();

  res.status(201).json(await enrichAppointment(appt));
});

// Get appointment by ID
router.get("/appointments/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [appt] = await db.select().from(appointmentsTable).where(eq(appointmentsTable.id, id));
  if (!appt) { res.status(404).json({ error: "Appointment not found" }); return; }

  res.json(await enrichAppointment(appt));
});

// Update appointment
router.put("/appointments/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [appt] = await db.select().from(appointmentsTable).where(eq(appointmentsTable.id, id));
  if (!appt) { res.status(404).json({ error: "Appointment not found" }); return; }

  const { status, notes, doctorNotes, meetLink, cancelReason, fee } = req.body;

  const [updated] = await db.update(appointmentsTable)
    .set({ status, notes, doctorNotes, meetLink, cancelReason, fee })
    .where(eq(appointmentsTable.id, id))
    .returning();

  res.json(await enrichAppointment(updated));
});

// Cancel appointment
router.delete("/appointments/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }

  const [appt] = await db.select().from(appointmentsTable).where(eq(appointmentsTable.id, id));
  if (!appt) { res.status(404).json({ error: "Appointment not found" }); return; }

  await db.update(appointmentsTable).set({ status: "cancelled" }).where(eq(appointmentsTable.id, id));
  res.sendStatus(204);
});

export default router;
