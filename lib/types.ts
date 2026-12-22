import type { Appointment, User } from "@prisma/client";

/** The other party's details shown on an appointment card. */
export type AppointmentPatient = Pick<User, "id" | "name" | "email" | "imageUrl">;
export type AppointmentDoctor = Pick<User, "id" | "name" | "specialty" | "imageUrl">;

/**
 * An appointment as the dashboards load it: with the patient (doctor's
 * view) or the doctor (patient's view).
 */
export type AppointmentWithParties = Appointment & {
  patient?: AppointmentPatient;
  doctor?: AppointmentDoctor;
};

/** A bookable slot, as ISO strings. */
export type Slot = { startTime: string; endTime: string };

/** One day of bookable slots in the doctor's time zone. */
export type AvailableDay = {
  date: string;
  displayDate: string;
  slots: Slot[];
};
