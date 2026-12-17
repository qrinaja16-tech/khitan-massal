import { NextRequest, NextResponse } from "next/server";
import {
  attachVisitorCookie,
  getOrCreateDeviceVisitor,
} from "@/lib/visitor-auth";

export async function GET(request: NextRequest) {
  try {
    const { visitor, token } = await getOrCreateDeviceVisitor(request);
    const response = NextResponse.json({ visitor });
    attachVisitorCookie(response, token);
    return response;
  } catch (error) {
    console.error("[VISITOR_DEVICE_ID_ERROR]", error);
    return NextResponse.json({ visitor: null }, { status: 200 });
  }
}
