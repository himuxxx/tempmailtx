import { NextResponse } from "next/server";
import { getMessage } from "@/lib/providers";
import { extractOtps, extractLinks, stripHtml } from "@/lib/extract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const { account, id } = await req.json();
    if (!account?.provider || !id) {
      return NextResponse.json({ error: "bad request" }, { status: 400 });
    }
    const message = await getMessage(account, id);
    const plain = message.text || stripHtml(message.html);
    const otps = extractOtps(message.subject, plain, stripHtml(message.html));
    const links = extractLinks(message.text, message.html, stripHtml(message.html));
    return NextResponse.json({ message: { ...message, otps, links } });
  } catch (e) {
    return NextResponse.json(
      { error: e?.message || "fetch failed" },
      { status: 500 }
    );
  }
}
