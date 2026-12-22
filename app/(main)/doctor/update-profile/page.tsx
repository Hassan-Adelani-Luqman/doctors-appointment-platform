import { redirect } from "next/navigation";
import { getCurrentUser } from "@/actions/onboarding";
import {
  Card,
  CardContent,
  CardDescription,
  CardTitle,
} from "@/components/ui/card";
import { UpdateProfileForm } from "./update-profile-form";

export const metadata = {
  title: "Update Application - MediMeet",
};

export default async function UpdateDoctorProfilePage() {
  const user = await getCurrentUser();

  if (user?.role !== "DOCTOR") {
    redirect("/onboarding");
  }

  if (user.verificationStatus === "VERIFIED") {
    redirect("/doctor");
  }

  // Only pending or rejected applications can be edited
  if (
    user.verificationStatus !== "PENDING" &&
    user.verificationStatus !== "REJECTED"
  ) {
    redirect("/doctor/verification");
  }

  return (
    <div className="max-w-3xl mx-auto">
      <Card className="border-emerald-900/20">
        <CardContent className="pt-6">
          <div className="mb-6">
            <CardTitle className="text-2xl font-bold text-white mb-2">
              Update Your Application
            </CardTitle>
            <CardDescription>
              Correct or add to your professional details. Saving sends your
              application back to our team for review.
            </CardDescription>
          </div>

          <UpdateProfileForm
            defaultValues={{
              specialty: user.specialty ?? "",
              experience: user.experience ?? undefined,
              credentialUrl: user.credentialUrl ?? "",
              description: user.description ?? "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
