import { NextResponse } from "next/server";
import { z } from "zod";

const DeleteDataRequestSchema = z.object({
  confirm: z.literal(true),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = DeleteDataRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Konfirmasi penghapusan wajib bernilai { confirm: true }.",
      },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      deleted: true,
      scope: "all-local-data",
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
