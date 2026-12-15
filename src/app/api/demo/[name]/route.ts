import { routeDemo } from "@/lib/demo/handlers";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return routeDemo(req);
}
export async function POST(req: Request) {
  return routeDemo(req);
}
