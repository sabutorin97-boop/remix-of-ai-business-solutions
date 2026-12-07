import { createFileRoute } from "@tanstack/react-router";
import { handleMoneclePartners } from "@/lib/monecle-partners.server";

export const Route = createFileRoute("/monecle-partners")({
  server: {
    handlers: {
      GET: ({ request }) => handleMoneclePartners(request),
      POST: ({ request }) => handleMoneclePartners(request),
    },
  },
});
