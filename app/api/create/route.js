import { NextResponse } from "next/server";
import { PROVIDERS, createInbox } from "@/lib/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const { provider, local } = await req.json();
    if (!PROVIDERS[provider]) {
      return NextResponse.json({ error: "unknown provider" }, { status: 400 });
    }
    const account = await createInbox(provider, local);
    return NextResponse.json({ account });
  } catch (e) {
    return NextResponse.json(
      { error: e?.message || "create failed" },
      { status: 500 }
    );
  }
}
