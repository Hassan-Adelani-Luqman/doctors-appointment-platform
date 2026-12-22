import { notFound } from "next/navigation";
import { getVerifiedDoctor } from "@/lib/doctors";
import { PageHeader } from "@/components/page-header";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ specialty: string; id: string }>;
}) {
  const { id } = await params;
  const doctor = await getVerifiedDoctor(id);

  if (!doctor) {
    return { title: "Doctor not found - MediMeet" };
  }

  return {
    title: `Dr. ${doctor.name} - MediMeet`,
    description: `Book an appointment with Dr. ${doctor.name}, ${doctor.specialty} specialist with ${doctor.experience} years of experience.`,
  };
}

export default async function DoctorProfileLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ specialty: string; id: string }>;
}) {
  const { id } = await params;
  const doctor = await getVerifiedDoctor(id);

  if (!doctor) notFound();

  return (
    <div className="container mx-auto">
      <PageHeader
        title={"Dr. " + doctor.name}
        backLink={`/doctors/${encodeURIComponent(doctor.specialty ?? "")}`}
        backLabel={`Back to ${doctor.specialty}`}
      />

      {children}
    </div>
  );
}
