import { NextRequest, NextResponse } from "next/server";
import { saveBillingPeriod } from "@/lib/db";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { client, summary_text, total_hours, period_start, period_end } = body;
  if (!client || !summary_text || total_hours == null || !period_start || !period_end) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  const id = saveBillingPeriod(client, summary_text, total_hours, period_start, period_end);
  return NextResponse.json({ id });
}
