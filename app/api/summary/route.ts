import { NextRequest, NextResponse } from "next/server";
import { generateSummary } from "@/lib/db";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  const client = req.nextUrl.searchParams.get("client") || "AETH";
  const result = generateSummary(client);
  return NextResponse.json(result);
}
