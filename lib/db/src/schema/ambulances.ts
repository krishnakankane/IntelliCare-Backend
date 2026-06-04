import { pgTable, text, serial, integer, timestamp, real, pgEnum, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const ambulanceStatusEnum = pgEnum("ambulance_status", ["available", "dispatched", "busy", "offline"]);
export const vehicleTypeEnum = pgEnum("vehicle_type", ["basic", "advanced", "neonatal", "air"]);

export const ambulancesTable = pgTable("ambulances", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().unique(),
  vehicleNumber: text("vehicle_number").notNull().unique(),
  vehicleType: vehicleTypeEnum("vehicle_type").notNull().default("basic"),
  hospitalAffiliation: text("hospital_affiliation"),
  driverName: text("driver_name").notNull(),
  driverPhone: text("driver_phone").notNull(),
  lat: real("lat"),
  lng: real("lng"),
  status: ambulanceStatusEnum("status").notNull().default("available"),
  city: text("city"),
  state: text("state"),
  equipped: text("equipped").array(),
  active: boolean("active").notNull().default(true),
  lastLocationUpdate: timestamp("last_location_update", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertAmbulanceSchema = createInsertSchema(ambulancesTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertAmbulance = z.infer<typeof insertAmbulanceSchema>;
export type Ambulance = typeof ambulancesTable.$inferSelect;
