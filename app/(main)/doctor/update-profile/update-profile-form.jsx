"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DoctorProfileForm } from "@/components/doctor-profile-form";
import { resubmitDoctorApplication } from "@/actions/onboarding";
import useFetch from "@/hooks/use-fetch";

export function UpdateProfileForm({ defaultValues }) {
  const router = useRouter();
  const { loading, data, fn: submit } = useFetch(resubmitDoctorApplication);

  useEffect(() => {
    if (data?.success) {
      toast.success("Application resubmitted for review");
      router.push(data.redirect);
    }
  }, [data, router]);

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
