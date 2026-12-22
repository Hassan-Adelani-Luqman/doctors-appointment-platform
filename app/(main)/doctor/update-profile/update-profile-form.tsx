"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DoctorProfileForm } from "@/components/doctor-profile-form";
import { resubmitDoctorApplication } from "@/actions/onboarding";
import useFetch from "@/hooks/use-fetch";
import type { DoctorFormValues } from "@/lib/schema";

export function UpdateProfileForm({
  defaultValues,
}: {
  defaultValues: Partial<DoctorFormValues>;
}) {
  const router = useRouter();
  const { loading, fn: resubmit } = useFetch(resubmitDoctorApplication);

  const submit = async (formData: FormData) => {
    const result = await resubmit(formData);
    if (result) {
      toast.success("Application resubmitted for review");
      router.push(result.redirect);
    }
  };

  return (
    <DoctorProfileForm
      defaultValues={defaultValues}
      onSubmit={submit}
      loading={loading}
      submitLabel="Resubmit for Verification"
      backButton={
        <Button
          asChild
          type="button"
          variant="outline"
          className="border-emerald-900/30"
        >
          <Link href="/doctor/verification">Back</Link>
        </Button>
      }
    />
  );
}
