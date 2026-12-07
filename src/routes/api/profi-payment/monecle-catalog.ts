import { createFileRoute } from "@tanstack/react-router";
import { handleMonecleCatalog } from "@/lib/profi-monecle-catalog.server";

export const Route = createFileRoute("/api/profi-payment/monecle-catalog")({
  server: { handlers: { POST: ({ request }) => handleMonecleCatalog(request) } },
});
