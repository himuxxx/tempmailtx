import { NextResponse } from "next/server";
import { listMessages } from "@/lib/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const { account } = await req.json();
    if (!account?.provider || !account?.address) {
      return NextResponse.json({ error: "bad account" }, { status: 400 });
    }
    const messages = await listMessages(account);
    return NextResponse.json({ messages });
  } catch (e) {
    return NextResponse.json(
      { error: e?.message || "list failed" },
      { status: 500 }
    );
  }
}
