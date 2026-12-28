import * as data from "@/lib/data";
import { scopeData } from "@/components/home/scopeData";

// The sonar scope's dots as one small file, fetched when the scope comes into view, so the home
// page itself stays light.
export const dynamic = "force-static";

export function GET() {
  const r = data.radar();
  return Response.json(scopeData(r.ok ? r.data.rows : []));
}
