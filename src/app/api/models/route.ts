import { NextResponse } from "next/server";
import { getModels } from "@/lib/openrouter/models";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const models = await getModels();
    if (models.length === 0) {
      return NextResponse.json(
        { error: "OpenRouter returned no compatible models. Check the API response format." },
        { status: 502 }
      );
    }
    return NextResponse.json({ models });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch models";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
