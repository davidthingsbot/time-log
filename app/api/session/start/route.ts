import { NextRequest, NextResponse } from "next/server";
import { startSession } from "@/lib/db";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const client = body.client || "AETH";
  const adjustMinutes = body.adjust_minutes || 0;
  try {
    const result = startSession(client, adjustMinutes);
    return NextResponse.json(result);
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
