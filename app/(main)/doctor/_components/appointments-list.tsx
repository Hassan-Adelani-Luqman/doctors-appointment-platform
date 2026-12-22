import { AppointmentCard } from "@/components/appointment-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Calendar, CheckCircle } from "lucide-react";
import type { AppointmentWithParties } from "@/lib/types";

/**
 * The doctor's upcoming and recently completed appointments. Renders the
 * data the dashboard page loaded on the server; after an action the cards
 * refresh the route, which re-renders this with fresh data.
 */
export default function DoctorAppointmentsList({
  appointments = [],
}: {
  appointments?: AppointmentWithParties[];
}) {
  const upcoming = appointments.filter((a) => a.status === "SCHEDULED");
  const completed = appointments.filter((a) => a.status === "COMPLETED");

  return (
    <div className="space-y-6">
      <Card className="border-emerald-900/20">
        <CardHeader>
          <CardTitle className="text-xl font-bold text-white flex items-center">
            <Calendar className="h-5 w-5 mr-2 text-emerald-400" />
            Upcoming Appointments
          </CardTitle>
        </CardHeader>
        <CardContent>
          {upcoming.length > 0 ? (
            <div className="space-y-4">
              {upcoming.map((appointment) => (
                <AppointmentCard
                  key={appointment.id}
                  appointment={appointment}
                  userRole="DOCTOR"
                />
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <Calendar className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
              <h3 className="text-xl font-medium text-white mb-2">
                No upcoming appointments
              </h3>
              <p className="text-muted-foreground">
                You don&apos;t have any scheduled appointments yet. Make sure
                you&apos;ve set your availability to allow patients to book.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {completed.length > 0 && (
        <Card className="border-emerald-900/20">
          <CardHeader>
            <CardTitle className="text-xl font-bold text-white flex items-center">
              <CheckCircle className="h-5 w-5 mr-2 text-emerald-400" />
              Completed Appointments
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {completed.map((appointment) => (
                <AppointmentCard
                  key={appointment.id}
                  appointment={appointment}
                  userRole="DOCTOR"
                />
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
