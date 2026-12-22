import { notFound, redirect } from "next/navigation";
import { SPECIALTIES } from "@/lib/specialities";
import { getDoctorsBySpecialty } from "@/actions/doctors-listing";
import { DoctorCard } from "../components/doctor-card";
import { PageHeader } from "@/components/page-header";

/** Decodes a URL segment; malformed encodings are returned unchanged. */
function decodeSegment(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ specialty: string }>;
}) {
  const { specialty } = await params;
  return { title: `${decodeSegment(specialty)} Doctors - MediMeet` };
}

export default async function DoctorSpecialtyPage({
  params,
}: {
  params: Promise<{ specialty: string }>;
}) {
  const { specialty: segment } = await params;

  // Redirect to main doctors page if no specialty is provided
  if (!segment) {
    redirect("/doctors");
  }

  // e.g. "Obstetrics%20%26%20Gynecology" -> "Obstetrics & Gynecology"
  const specialty = decodeSegment(segment);

  if (!SPECIALTIES.some((s) => s.name === specialty)) {
    notFound();
  }

  // Fetch doctors by specialty
  const { doctors, error } = await getDoctorsBySpecialty(specialty);

  if (error) {
    console.error("Error fetching doctors:", error);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={specialty}
        backLink="/doctors"
        backLabel="All Specialties"
      />

      {doctors && doctors.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {doctors.map((doctor) => (
            <DoctorCard key={doctor.id} doctor={doctor} />
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <h3 className="text-xl font-medium text-white mb-2">
            No doctors available
          </h3>
          <p className="text-muted-foreground">
            There are currently no verified doctors in this specialty. Please
            check back later or choose another specialty.
          </p>
        </div>
      )}
    </div>
  );
}
