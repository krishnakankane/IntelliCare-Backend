import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import patientsRouter from "./patients";
import doctorsRouter from "./doctors";
import ambulancesRouter from "./ambulances";
import hospitalsRouter from "./hospitals";
import appointmentsRouter from "./appointments";
import symptomsRouter from "./symptoms";
import prescriptionsRouter from "./prescriptions";
import reportsRouter from "./reports";
import emergencyRouter from "./emergency";
import bloodRouter from "./blood";
import followupRouter from "./followup";
import aiRouter from "./ai";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(patientsRouter);
router.use(doctorsRouter);
router.use(ambulancesRouter);
router.use(hospitalsRouter);
router.use(appointmentsRouter);
router.use(symptomsRouter);
router.use(prescriptionsRouter);
router.use(reportsRouter);
router.use(emergencyRouter);
router.use(bloodRouter);
router.use(followupRouter);
router.use(aiRouter);

export default router;
