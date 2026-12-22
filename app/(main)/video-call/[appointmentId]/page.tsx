import Link from "next/link";
import { getVideoCallAccess } from "@/lib/video";
import { Button } from "@/components/ui/button";
import VideoCall from "../video-call-ui";

export const metadata = {
  title: "Video Consultation - MediMeet",
};

/**
 * Video call for one appointment. Access is checked and the call token is
 * generated here on the server, so the token never appears in a URL.
 */
export default async function VideoCallPage({
  params,
}: {
  params: Promise<{ appointmentId: string }>;
}) {
  const { appointmentId } = await params;
  const access = await getVideoCallAccess(appointmentId);

  if (access.error !== undefined) {
    return (
      <div className="container mx-auto px-4 py-12 text-center">
        <h1 className="text-3xl font-bold text-white mb-4">
          Unable to join this call
        </h1>
        <p className="text-muted-foreground mb-6">{access.error}</p>
        <Button asChild className="bg-emerald-600 hover:bg-emerald-700">
          <Link href={access.backHref ?? "/"}>Back to Appointments</Link>
        </Button>
      </div>
    );
  }

  return (
    <VideoCall
      appId={access.appId}
      sessionId={access.sessionId}
      token={access.token}
      backHref={access.backHref}
    />
  );
}
