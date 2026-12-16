import { HealthCheckResponse } from "@/lib/api/zod";

export function GET() {
    return Response.json(HealthCheckResponse.parse({ status: "ok" }));
}
