import z from "zod";

export const doctorFormSchema = z.object({
  specialty: z.string().min(1, "Specialty is required"),
  experience: z
    .number({ error: "Experience must be a number" })
    .int()
    .min(1, "Experience must be at least 1 year")
    .max(70, "Experience must be less than 70 years"),
  credentialUrl: z
    .string()
    .min(1, "Credential URL is required")
    .url("Please enter a valid URL")
    .refine((url) => /^https?:\/\//i.test(url), {
      message: "URL must start with http:// or https://",
    }),
  description: z
    .string()
    .min(20, "Description must be at least 20 characters")
    .max(1000, "Description cannot exceed 1000 characters"),
});

export type DoctorFormValues = z.infer<typeof doctorFormSchema>;
