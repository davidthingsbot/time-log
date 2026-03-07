import { NextResponse } from "next/server";
import { getBillingHistory } from "@/lib/db";

export const dynamic = "force-dynamic";

export function GET() {
  const history = getBillingHistory();
  return NextResponse.json({ history });
}
