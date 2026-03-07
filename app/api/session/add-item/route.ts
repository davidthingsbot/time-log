import { NextRequest, NextResponse } from "next/server";
import { addWorkItem } from "@/lib/db";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const description = body.description;
  if (!description) {
    return NextResponse.json({ error: "description is required" }, { status: 400 });
  }
  try {
    const result = addWorkItem(description);
    return NextResponse.json(result);
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
