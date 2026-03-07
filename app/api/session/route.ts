import { NextResponse } from "next/server";
import { getActiveSession } from "@/lib/db";

export const dynamic = "force-dynamic";

export function GET() {
  const session = getActiveSession();
  return NextResponse.json({ session });
}
