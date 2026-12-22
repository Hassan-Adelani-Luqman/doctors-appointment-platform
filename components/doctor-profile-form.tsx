"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { doctorFormSchema, type DoctorFormValues } from "@/lib/schema";
import { SPECIALTIES } from "@/lib/specialities";

/**
 * Doctor application form, used at onboarding and when a doctor updates and
 * resubmits their application. Calls onSubmit with a FormData holding
 * specialty, experience, credentialUrl and description.
 */
export function DoctorProfileForm({
  defaultValues,
  onSubmit,
  loading,
  submitLabel = "Submit for Verification",
  backButton,
}: {
  defaultValues?: Partial<DoctorFormValues>;
  onSubmit: (formData: FormData) => Promise<unknown>;
  loading: boolean;
  submitLabel?: string;
  backButton?: React.ReactNode;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    control,
  } = useForm<DoctorFormValues>({
    resolver: zodResolver(doctorFormSchema),
    defaultValues: {
      specialty: "",
      experience: undefined,
      credentialUrl: "",
      description: "",
      ...defaultValues,
    },
  });

  // Watch specialty value for controlled select component
  const specialtyValue = useWatch({ control, name: "specialty" });

  const submit = async (data: DoctorFormValues) => {
    if (loading) return;

    const formData = new FormData();
    formData.append("specialty", data.specialty);
    formData.append("experience", data.experience.toString());
    formData.append("credentialUrl", data.credentialUrl);
    formData.append("description", data.description);

    await onSubmit(formData);
  };

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="specialty">Medical Specialty</Label>
        <Select
          value={specialtyValue}
          onValueChange={(value) =>
            setValue("specialty", value, { shouldValidate: true })
          }
        >
          <SelectTrigger id="specialty">
            <SelectValue placeholder="Select your specialty" />
          </SelectTrigger>
          <SelectContent>
            {SPECIALTIES.map((spec) => (
              <SelectItem
                key={spec.name}
                value={spec.name}
                className="flex items-center gap-2"
              >
                <span className="text-emerald-400">{spec.icon}</span>
                {spec.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.specialty && (
          <p className="text-sm font-medium text-red-500 mt-1">
            {errors.specialty.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="experience">Years of Experience</Label>
        <Input
          id="experience"
          type="number"
          placeholder="e.g. 5"
          {...register("experience", { valueAsNumber: true })}
        />
        {errors.experience && (
          <p className="text-sm font-medium text-red-500 mt-1">
            {errors.experience.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="credentialUrl">Link to Credential Document</Label>
        <Input
          id="credentialUrl"
          type="url"
          placeholder="https://example.com/my-medical-degree.pdf"
          {...register("credentialUrl")}
        />
        {errors.credentialUrl && (
          <p className="text-sm font-medium text-red-500 mt-1">
            {errors.credentialUrl.message}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          Please provide a link to your medical degree or certification
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description of Your Services</Label>
        <Textarea
          id="description"
          placeholder="Describe your expertise, services, and approach to patient care..."
          rows={4}
          {...register("description")}
        />
        {errors.description && (
          <p className="text-sm font-medium text-red-500 mt-1">
            {errors.description.message}
          </p>
        )}
      </div>

      <div className="pt-2 flex items-center justify-between">
        {backButton ?? <span />}
        <Button
          type="submit"
          className="bg-emerald-600 hover:bg-emerald-700"
          disabled={loading}
        >
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Submitting...
            </>
          ) : (
            submitLabel
          )}
        </Button>
      </div>
    </form>
  );
}
