import { notFound } from "next/navigation";
import { getAvailableTimeSlots } from "@/actions/appointments";
import { getVerifiedDoctor } from "@/lib/doctors";
import { DoctorProfile } from "./_components/doctor-profile";

export default async function DoctorProfilePage({
  params,
}: {
  params: Promise<{ specialty: string; id: string }>;
}) {
  const { id } = await params;

  // Cached: shares the layout's query
  const doctor = await getVerifiedDoctor(id);

  if (!doctor) notFound();

  const { days } = await getAvailableTimeSlots(id);

  return <DoctorProfile doctor={doctor} availableDays={days} />;
}
