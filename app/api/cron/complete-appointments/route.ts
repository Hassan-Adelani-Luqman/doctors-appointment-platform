import { autoCompleteAppointments } from "@/lib/appointments";

/**
 * Daily cron job (see vercel.json): completes appointments the doctor
 * forgot to mark, a day after they ended. Vercel calls it with
 * "Authorization: Bearer <CRON_SECRET>"; any other caller is refused.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    console.error("CRON_SECRET is not set; refusing to run the cron job.");
    return Response.json({ error: "Not configured" }, { status: 503 });
  }

  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const completed = await autoCompleteAppointments();
    return Response.json({ completed });
  } catch (error) {
    console.error("Failed to auto-complete appointments:", error);
    return Response.json({ error: "Failed" }, { status: 500 });
  }
}
