import { NextResponse } from "next/server";
import { getModels } from "@/lib/openrouter/models";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const models = await getModels();
    return NextResponse.json({ models });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch models";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
