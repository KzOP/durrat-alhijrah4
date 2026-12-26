import { createFileRoute } from "@tanstack/react-router";
import { handleLandTelegramNotify } from "@/durrat/server/land-telegram";

// Public path; the handler requires the staff member's Firebase sign-in token.
export const Route = createFileRoute("/api/public/send-land-telegram")({
  server: {
    handlers: {
      POST: ({ request }) => handleLandTelegramNotify(request),
    },
  },
});
