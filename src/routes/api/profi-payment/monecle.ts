import { createFileRoute } from "@tanstack/react-router";
import { handleMonecleControl } from "@/lib/profi-monecle-control.server";

export const Route = createFileRoute("/api/profi-payment/monecle")({
  server: {
    handlers: {
      GET: ({ request }) => handleMonecleControl(request),
      POST: ({ request }) => handleMonecleControl(request),
    },
  },
});
