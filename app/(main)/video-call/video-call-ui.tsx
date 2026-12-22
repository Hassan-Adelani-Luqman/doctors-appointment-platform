"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Loader2,
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  User,
} from "lucide-react";
import { toast } from "sonner";
import type VonageVideo from "@vonage/client-sdk-video";

const VIDEO_OPTIONS: VonageVideo.WidgetProperties = {
  insertMode: "append",
  width: "100%",
  height: "100%",
};

function Placeholder({ label }: { label?: string }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none">
      <div className="bg-muted/20 rounded-full p-8">
        <User className="h-12 w-12 text-emerald-400" />
      </div>
      {label && <p className="text-muted-foreground text-sm">{label}</p>}
    </div>
  );
}

export default function VideoCall({
  appId,
  sessionId,
  token,
  backHref,
}: {
  appId: string;
  sessionId: string;
  token: string;
  backHref: string;
}) {
  // loading -> connecting -> connected | failed
  const [status, setStatus] = useState<
    "loading" | "connecting" | "connected" | "failed"
  >("loading");
  const [publisherReady, setPublisherReady] = useState(false);
  const [hasSubscriber, setHasSubscriber] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);

  // Empty containers owned by the Vonage SDK (React renders no children in
  // them, so the SDK's DOM changes never conflict with React's)
  const publisherElRef = useRef<HTMLDivElement>(null);
  const subscriberElRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<VonageVideo.Session | null>(null);
  const publisherRef = useRef<VonageVideo.Publisher | null>(null);

  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    async function start() {
      let OT: typeof VonageVideo;
      try {
        // Load the SDK from the installed package, in the browser only
        OT = (await import("@vonage/client-sdk-video")).default;
      } catch {
        if (!cancelled) {
          toast.error("Failed to load video call components");
          setStatus("failed");
        }
        return;
      }

      if (cancelled) return;
      setStatus("connecting");

      const session = OT.initSession(appId, sessionId);
      sessionRef.current = session;

      // Show the other participant when they publish
      session.on("streamCreated", (event) => {
        session.subscribe(
          event.stream,
          subscriberElRef.current ?? undefined,
          VIDEO_OPTIONS,
          (error) => {
            if (error) {
              toast.error("Error connecting to the other participant's stream");
            } else if (!cancelled) {
              setHasSubscriber(true);
            }
          }
        );
      });

      session.on("streamDestroyed", () => {
        if (!cancelled) setHasSubscriber(false);
      });

      // Create the local camera/microphone publisher, connect, then publish
      // (the order recommended by the Vonage Video API)
      const publisher = OT.initPublisher(
        publisherElRef.current ?? undefined,
        VIDEO_OPTIONS,
        (error) => {
          if (error) {
            toast.error("Error accessing your camera and microphone");
          } else if (!cancelled) {
            setPublisherReady(true);
          }
        }
      );
      publisherRef.current = publisher;

      session.connect(token, (error) => {
        if (cancelled) return;

        if (error) {
          toast.error("Error connecting to the video session");
          setStatus("failed");
          return;
        }

        setStatus("connected");
        session.publish(publisher, (publishError) => {
          if (publishError) {
            toast.error("Error publishing your stream");
          }
        });
      });
    }

    start();

    // Leave the call when the page unmounts
    return () => {
      cancelled = true;
      publisherRef.current?.destroy();
      publisherRef.current = null;
      sessionRef.current?.disconnect();
      sessionRef.current = null;
    };
  }, [appId, sessionId, token]);

  const toggleVideo = () => {
    if (!publisherRef.current) return;
    publisherRef.current.publishVideo(!isVideoEnabled);
    setIsVideoEnabled((prev) => !prev);
  };

  const toggleAudio = () => {
    if (!publisherRef.current) return;
    publisherRef.current.publishAudio(!isAudioEnabled);
    setIsAudioEnabled((prev) => !prev);
  };

  const endCall = () => {
    publisherRef.current?.destroy();
    publisherRef.current = null;
    sessionRef.current?.disconnect();
    sessionRef.current = null;
    router.push(backHref);
  };

  const statusText = {
    loading: "Loading video call components...",
    connecting: "Connecting...",
    connected: "Connected",
    failed: "Connection failed",
  }[status];

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="text-center mb-6">
        <h1 className="text-3xl font-bold text-white mb-2">
          Video Consultation
        </h1>
        <p className="text-muted-foreground flex items-center justify-center gap-2">
          {(status === "loading" || status === "connecting") && (
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
          )}
          {statusText}
        </p>
      </div>

      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Publisher (Your video) */}
          <div className="border border-emerald-900/20 rounded-lg overflow-hidden">
            <div className="bg-emerald-900/10 px-3 py-2 text-emerald-400 text-sm font-medium">
              You
            </div>
            <div className="relative w-full h-[300px] md:h-[400px] bg-muted/30">
              <div ref={publisherElRef} className="absolute inset-0" />
              {!publisherReady && <Placeholder />}
            </div>
          </div>

          {/* Subscriber (Other person's video) */}
          <div className="border border-emerald-900/20 rounded-lg overflow-hidden">
            <div className="bg-emerald-900/10 px-3 py-2 text-emerald-400 text-sm font-medium">
              Other Participant
            </div>
            <div className="relative w-full h-[300px] md:h-[400px] bg-muted/30">
              <div ref={subscriberElRef} className="absolute inset-0" />
              {!hasSubscriber && (
                <Placeholder
                  label={
                    status === "connected"
                      ? "Waiting for the other participant to join..."
                      : undefined
                  }
                />
              )}
            </div>
          </div>
        </div>

        {/* Video controls */}
        <div className="flex justify-center space-x-4">
          <Button
            variant="outline"
            size="lg"
            onClick={toggleVideo}
            className={`rounded-full p-4 h-14 w-14 ${
              isVideoEnabled
                ? "border-emerald-900/30"
                : "bg-red-900/20 border-red-900/30 text-red-400"
            }`}
            disabled={!publisherReady}
            aria-label={isVideoEnabled ? "Turn camera off" : "Turn camera on"}
          >
            {isVideoEnabled ? <Video /> : <VideoOff />}
          </Button>

          <Button
            variant="outline"
            size="lg"
            onClick={toggleAudio}
            className={`rounded-full p-4 h-14 w-14 ${
              isAudioEnabled
                ? "border-emerald-900/30"
                : "bg-red-900/20 border-red-900/30 text-red-400"
            }`}
            disabled={!publisherReady}
            aria-label={
              isAudioEnabled ? "Turn microphone off" : "Turn microphone on"
            }
          >
            {isAudioEnabled ? <Mic /> : <MicOff />}
          </Button>

          <Button
            variant="destructive"
            size="lg"
            onClick={endCall}
            className="rounded-full p-4 h-14 w-14 bg-red-600 hover:bg-red-700"
            aria-label="End call"
          >
            <PhoneOff />
          </Button>
        </div>

        <div className="text-center">
          <p className="text-muted-foreground text-sm">
            {isVideoEnabled ? "Camera on" : "Camera off"} •
            {isAudioEnabled ? " Microphone on" : " Microphone off"}
          </p>
          <p className="text-muted-foreground text-sm mt-1">
            When you&apos;re finished with your consultation, click the red
            button to end the call
          </p>
        </div>
      </div>
    </div>
  );
}
