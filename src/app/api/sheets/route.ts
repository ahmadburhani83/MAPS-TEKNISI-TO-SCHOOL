import { NextResponse } from "next/server";
import { z } from "zod";
import {
  APPS_SCRIPT_URL_PREFIX,
  DEFAULT_APPS_SCRIPT_URL,
} from "@/lib/apps-script-template";

const GetActionSchema = z.enum(["listTechnicians", "listSchools"]);

const SaveTechnicianSchema = z.object({
  action: z.literal("saveTechnician"),
  id: z.string().trim().max(120).optional(),
  technicianName: z.string().trim().min(1).max(100),
  address: z.string().trim().max(400).optional().default(""),
  lat: z.number().min(-90).max(90).nullable().optional().default(null),
  lng: z.number().min(-180).max(180).nullable().optional().default(null),
  coordSource: z.enum(["school", "desa", ""]).optional().default(""),
});

const DeleteTechnicianSchema = z.object({
  action: z.literal("deleteTechnician"),
  id: z.string().trim().min(1).max(120),
});

const SchoolPayloadSchema = z.object({
  npsn: z.string().trim().min(1).max(32),
  namaSekolah: z.string().trim().min(1).max(200),
  jenjang: z.string().trim().max(40).optional().default(""),
  status: z.string().trim().max(20).optional().default(""),
  alamat: z.string().trim().max(400).optional().default(""),
  kecamatan: z.string().trim().max(120).optional().default(""),
  kabupatenKota: z.string().trim().max(120).optional().default(""),
  kodeKabKota: z.string().trim().max(20).optional().default(""),
  lat: z.number().min(-90).max(90).nullable().optional().default(null),
  lng: z.number().min(-180).max(180).nullable().optional().default(null),
  coordSource: z.enum(["school", "desa", ""]).optional().default(""),
});

const SaveSchoolsSchema = z.object({
  action: z.literal("saveSchools"),
  schools: z.array(SchoolPayloadSchema).min(1).max(500),
});

const SaveRouteHistorySchema = z.object({
  action: z.literal("saveRouteHistory"),
  technicianName: z.string().trim().max(100).optional().default(""),
  homeAddress: z.string().trim().max(400).optional().default(""),
  homeLat: z.number().min(-90).max(90).nullable().optional().default(null),
  homeLng: z.number().min(-180).max(180).nullable().optional().default(null),
  totalSchools: z.number().int().min(1).max(100),
  totalDistanceKm: z.number().min(0),
  totalDurationMinutes: z.number().int().min(0),
  schoolsSummary: z.string().trim().max(4000),
  gmapsUrl: z.string().trim().max(4000).optional().default(""),
});

const ResetAllSchoolsSchema = z.object({
  action: z.literal("resetAllSchools"),
});

const PostBodySchema = z.discriminatedUnion("action", [
  SaveTechnicianSchema,
  DeleteTechnicianSchema,
  SaveSchoolsSchema,
  SaveRouteHistorySchema,
  ResetAllSchoolsSchema,
]);

function resolveAppsScriptUrl(request: Request): string | null {
  const candidate = (
    request.headers.get("x-apps-script-url") ||
    process.env.APPS_SCRIPT_URL ||
    process.env.NEXT_PUBLIC_APPS_SCRIPT_URL ||
    DEFAULT_APPS_SCRIPT_URL
  ).trim();

  if (!candidate || !candidate.startsWith(APPS_SCRIPT_URL_PREFIX)) {
    return null;
  }

  return candidate;
}

async function parseUpstreamJson(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(
      `Google Apps Script tidak mengembalikan JSON valid (status ${response.status}). Pastikan Web App di-deploy dengan akses "Anyone".`
    );
  }
}

export async function GET(request: Request) {
  const scriptUrl = resolveAppsScriptUrl(request);
  if (!scriptUrl) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "URL Google Apps Script belum dikonfigurasi atau tidak valid (harus diawali https://script.google.com/macros/s/).",
      },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(request.url);
  const actionResult = GetActionSchema.safeParse(searchParams.get("action"));
  if (!actionResult.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Parameter action GET harus listTechnicians atau listSchools.",
      },
      { status: 400 }
    );
  }

  const forwardUrl = new URL(scriptUrl);
  forwardUrl.searchParams.set("action", actionResult.data);

  const kabupaten = searchParams.get("kabupaten");
  if (kabupaten) {
    forwardUrl.searchParams.set("kabupaten", kabupaten);
  }

  const q = searchParams.get("q");
  if (q) {
    forwardUrl.searchParams.set("q", q);
  }

  try {
    const upstream = await fetch(forwardUrl.toString(), {
      method: "GET",
      redirect: "follow",
      signal: request.signal,
    });

    const data = await parseUpstreamJson(upstream);
    return NextResponse.json(data, { status: upstream.ok ? 200 : 502 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal menghubungi Google Apps Script.";
    return NextResponse.json(
      {
        ok: false,
        error: message,
      },
      { status: 502 }
    );
  }
}

export async function POST(request: Request) {
  const scriptUrl = resolveAppsScriptUrl(request);
  if (!scriptUrl) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "URL Google Apps Script belum dikonfigurasi atau tidak valid (harus diawali https://script.google.com/macros/s/).",
      },
      { status: 400 }
    );
  }

  let rawJson: unknown;
  try {
    rawJson = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Request body harus berupa JSON valid." },
      { status: 400 }
    );
  }

  const parsed = PostBodySchema.safeParse(rawJson);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Payload request tidak valid.",
      },
      { status: 400 }
    );
  }

  try {
    const upstream = await fetch(scriptUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(parsed.data),
      redirect: "follow",
      signal: request.signal,
    });

    const data = await parseUpstreamJson(upstream);
    return NextResponse.json(data, { status: upstream.ok ? 200 : 502 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal mengirim data ke Google Apps Script.";
    return NextResponse.json(
      {
        ok: false,
        error: message,
      },
      { status: 502 }
    );
  }
}
