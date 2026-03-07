import { NextRequest, NextResponse } from "next/server";
import { endSession } from "@/lib/db";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const adjustMinutes = body.adjust_minutes || 0;
  try {
    const result = endSession(adjustMinutes);
    return NextResponse.json(result);
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
