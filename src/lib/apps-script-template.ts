export const APPS_SCRIPT_STORAGE_KEY = "maps_teknisi_apps_script_url";
export const APPS_SCRIPT_URL_PREFIX = "https://script.google.com/macros/s/";
export const DEFAULT_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbyVq8GGroOOF9TY5yCJC8WwdMWdQ5oenJvcLU1Rh7-v6TP7pvEWCiwdjZgHwwHJvvI/exec";

export function isValidAppsScriptUrl(url: string): boolean {
  return url.trim().startsWith(APPS_SCRIPT_URL_PREFIX);
}

export const APPS_SCRIPT_CODE_GS = `const SHEET_TEKNISI = "Teknisi";
const SHEET_SEKOLAH_FALLBACK = "Sekolah_Kemendikbud";
const SHEET_HISTORY = "History_Kunjungan";

const REGION_SHEET_MAP = {
  "050300": "Mojokerto",
  "056400": "Mojokerto",
  "050400": "Kab_Jombang",
  "050700": "Kab_Lamongan",
  "050100": "Kab_Gresik",
  "050200": "Kab_Sidoarjo",
  "056000": "Kota_Surabaya",
  "050500": "Kab_Bojonegoro",
};

const TEKNISI_HEADERS = [
  "id",
  "technicianName",
  "address",
  "lat",
  "lng",
  "updatedAt",
];

const SEKOLAH_HEADERS = [
  "npsn",
  "namaSekolah",
  "jenjang",
  "status",
  "alamat",
  "kecamatan",
  "kabupatenKota",
  "kodeKabKota",
  "lat",
  "lng",
  "updatedAt",
];

const HISTORY_HEADERS = [
  "id",
  "waktuWIB",
  "technicianName",
  "homeAddress",
  "homeLat",
  "homeLng",
  "totalSchools",
  "totalDistanceKm",
  "totalDurationMinutes",
  "schoolsList",
  "gmapsUrl",
];

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function getOrCreateSheet(name, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function resolveSchoolSheetName(kodeKabKota, kabupatenKota) {
  const code = String(kodeKabKota || "").trim();
  if (code && Object.prototype.hasOwnProperty.call(REGION_SHEET_MAP, code)) {
    return REGION_SHEET_MAP[code];
  }

  const label = String(kabupatenKota || "").trim().toLowerCase();
  if (label.indexOf("mojokerto") !== -1) return "Mojokerto";
  if (label.indexOf("jombang") !== -1) return "Kab_Jombang";
  if (label.indexOf("lamongan") !== -1) return "Kab_Lamongan";
  if (label.indexOf("gresik") !== -1) return "Kab_Gresik";
  if (label.indexOf("sidoarjo") !== -1) return "Kab_Sidoarjo";
  if (label.indexOf("surabaya") !== -1) return "Kota_Surabaya";
  if (label.indexOf("bojonegoro") !== -1) return "Kab_Bojonegoro";

  return SHEET_SEKOLAH_FALLBACK;
}

function toNumberOrNull(value) {
  if (value === "" || value === null || value === undefined) {
    return null;
  }
  const num = Number(value);
  return isNaN(num) ? null : num;
}

function normalizeKodeKabKota(val) {
  var s = String(val || "").trim();
  if (/^\\d{5}$/.test(s)) {
    return "0" + s;
  }
  return s;
}

function readSchoolsFromSheet(sheet) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const lastRow = sheet.getLastRow();
  const values = sheet
    .getRange(2, 1, lastRow - 1, SEKOLAH_HEADERS.length)
    .getValues();

  return values
    .filter(function (row) {
      return String(row[0] || "").trim() !== "";
    })
    .map(function (row) {
      return {
        npsn: String(row[0] || "").trim(),
        namaSekolah: String(row[1] || ""),
        jenjang: String(row[2] || ""),
        status: String(row[3] || ""),
        alamat: String(row[4] || ""),
        kecamatan: String(row[5] || ""),
        kabupatenKota: String(row[6] || ""),
        kodeKabKota: normalizeKodeKabKota(row[7]),
        lat: toNumberOrNull(row[8]),
        lng: toNumberOrNull(row[9]),
        updatedAt: String(row[10] || ""),
      };
    });
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = String(params.action || "").trim();

    if (action === "listTechnicians") {
      const sheet = getOrCreateSheet(SHEET_TEKNISI, TEKNISI_HEADERS);
      const lastRow = sheet.getLastRow();
      if (lastRow <= 1) {
        return jsonResponse({ ok: true, technicians: [] });
      }

      const values = sheet
        .getRange(2, 1, lastRow - 1, TEKNISI_HEADERS.length)
        .getValues();
      const technicians = values
        .filter(function (row) {
          return String(row[0] || "").trim() !== "" || String(row[1] || "").trim() !== "";
        })
        .map(function (row) {
          return {
            id: String(row[0] || ""),
            technicianName: String(row[1] || ""),
            address: String(row[2] || ""),
            lat: toNumberOrNull(row[3]),
            lng: toNumberOrNull(row[4]),
            updatedAt: String(row[5] || ""),
          };
        });

      return jsonResponse({ ok: true, technicians: technicians });
    }

    if (action === "listSchools") {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const kabupatenFilter = String(params.kabupaten || "").trim().toLowerCase();
      const queryFilter = String(params.q || "").trim().toLowerCase();

      const targetSheetNames = [];
      if (kabupatenFilter && Object.prototype.hasOwnProperty.call(REGION_SHEET_MAP, kabupatenFilter)) {
        targetSheetNames.push(REGION_SHEET_MAP[kabupatenFilter]);
        if (kabupatenFilter === "050300" || kabupatenFilter === "056400") {
          targetSheetNames.push("Kab_Mojokerto", "Kota_Mojokerto");
        }
        targetSheetNames.push(SHEET_SEKOLAH_FALLBACK);
      } else {
        const seenSheet = {};
        for (const code in REGION_SHEET_MAP) {
          if (Object.prototype.hasOwnProperty.call(REGION_SHEET_MAP, code)) {
            const sName = REGION_SHEET_MAP[code];
            if (!seenSheet[sName]) {
              seenSheet[sName] = true;
              targetSheetNames.push(sName);
            }
          }
        }
        targetSheetNames.push("Kab_Mojokerto", "Kota_Mojokerto", SHEET_SEKOLAH_FALLBACK);
      }

      const allSchools = [];
      const seenNpsn = {};
      for (let i = 0; i < targetSheetNames.length; i++) {
        const sheet = ss.getSheetByName(targetSheetNames[i]);
        const rows = readSchoolsFromSheet(sheet);
        for (let j = 0; j < rows.length; j++) {
          const s = rows[j];
          if (!s.npsn || seenNpsn[s.npsn]) continue;
          seenNpsn[s.npsn] = true;
          allSchools.push(s);
        }
      }

      const schools = allSchools.filter(function (school) {
        if (kabupatenFilter) {
          const normFilter = normalizeKodeKabKota(kabupatenFilter).toLowerCase();
          const isMojokertoFilter =
            normFilter === "050300" || normFilter === "056400";
          const schoolCode = normalizeKodeKabKota(school.kodeKabKota).toLowerCase();
          const matchesKode = isMojokertoFilter
            ? schoolCode === "050300" || schoolCode === "056400"
            : schoolCode === normFilter;
          const matchesName = isMojokertoFilter
            ? school.kabupatenKota.toLowerCase().indexOf("mojokerto") !== -1
            : school.kabupatenKota.toLowerCase().indexOf(normFilter) !== -1;
          if (!matchesKode && !matchesName) {
            return false;
          }
        }
        if (queryFilter) {
          const haystack = [
            school.npsn,
            school.namaSekolah,
            school.jenjang,
            school.alamat,
            school.kecamatan,
            school.kabupatenKota,
          ]
            .join(" ")
            .toLowerCase();
          if (haystack.indexOf(queryFilter) === -1) {
            return false;
          }
        }
        return true;
      });

      return jsonResponse({ ok: true, schools: schools });
    }

    return jsonResponse({
      ok: false,
      error: "Action GET tidak dikenal: " + action,
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function upsertSchoolsToSheet(sheet, incoming, now) {
  const lastRow = sheet.getLastRow();
  const existingMap = {};
  let existingRows = [];

  if (lastRow > 1) {
    existingRows = sheet
      .getRange(2, 1, lastRow - 1, SEKOLAH_HEADERS.length)
      .getValues();
    for (let i = 0; i < existingRows.length; i++) {
      const npsnKey = String(existingRows[i][0] || "").trim();
      if (npsnKey) {
        existingMap[npsnKey] = i;
      }
    }
  }

  let inserted = 0;
  let updated = 0;
  let unchanged = 0;
  const seenIncoming = {};
  const rowsToAppend = [];

  for (let i = 0; i < incoming.length; i++) {
    const item = incoming[i] || {};
    const npsn = String(item.npsn || "").trim();
    if (!npsn || seenIncoming[npsn]) {
      continue;
    }
    seenIncoming[npsn] = true;

    const lat = toNumberOrNull(item.lat);
    const lng = toNumberOrNull(item.lng);
    const rowData = [
      npsn,
      String(item.namaSekolah || "").trim(),
      String(item.jenjang || "").trim(),
      String(item.status || "").trim(),
      String(item.alamat || "").trim(),
      String(item.kecamatan || "").trim(),
      String(item.kabupatenKota || "").trim(),
      String(item.kodeKabKota || "").trim(),
      lat !== null ? lat : "",
      lng !== null ? lng : "",
      now,
    ];

    if (Object.prototype.hasOwnProperty.call(existingMap, npsn)) {
      const idx = existingMap[npsn];
      const prev = existingRows[idx];
      let hasChanged = false;
      for (let col = 1; col <= 7; col++) {
        if (String(prev[col] || "").trim() !== String(rowData[col] || "").trim()) {
          hasChanged = true;
          break;
        }
      }
      if (!hasChanged) {
        const prevLat = toNumberOrNull(prev[8]);
        const prevLng = toNumberOrNull(prev[9]);
        if (prevLat !== lat || prevLng !== lng) {
          hasChanged = true;
        }
      }
      if (hasChanged) {
        existingRows[idx] = rowData;
        updated++;
      } else {
        unchanged++;
      }
    } else {
      rowsToAppend.push(rowData);
      inserted++;
    }
  }

  if (updated > 0 && existingRows.length > 0) {
    sheet
      .getRange(2, 1, existingRows.length, SEKOLAH_HEADERS.length)
      .setValues(existingRows);
  }

  if (rowsToAppend.length > 0) {
    const startRow = sheet.getLastRow() + 1;
    sheet
      .getRange(startRow, 1, rowsToAppend.length, SEKOLAH_HEADERS.length)
      .setValues(rowsToAppend);
  }

  return {
    inserted: inserted,
    updated: updated,
    unchanged: unchanged,
    total: Math.max(0, sheet.getLastRow() - 1),
  };
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : "";
    if (!rawBody) {
      return jsonResponse({ ok: false, error: "Request body kosong." });
    }

    const body = JSON.parse(rawBody);
    const action = String(body.action || "").trim();
    const now = new Date().toISOString();

    if (action === "saveTechnician") {
      const technicianName = String(body.technicianName || "").trim();
      if (!technicianName) {
        return jsonResponse({
          ok: false,
          error: "Nama teknisi wajib diisi.",
        });
      }

      const sheet = getOrCreateSheet(SHEET_TEKNISI, TEKNISI_HEADERS);
      const lastRow = sheet.getLastRow();
      const inputId = String(body.id || "").trim();
      const normalizedName = technicianName.toLowerCase();
      const address = String(body.address || "").trim();
      const lat = toNumberOrNull(body.lat);
      const lng = toNumberOrNull(body.lng);

      let matchedRowIndex = -1;
      let existingId = "";

      if (lastRow > 1) {
        const existingRows = sheet
          .getRange(2, 1, lastRow - 1, TEKNISI_HEADERS.length)
          .getValues();
        for (let i = 0; i < existingRows.length; i++) {
          const rowId = String(existingRows[i][0] || "").trim();
          const rowName = String(existingRows[i][1] || "").trim().toLowerCase();
          if ((inputId && rowId === inputId) || rowName === normalizedName) {
            matchedRowIndex = i + 2;
            existingId = rowId;
            break;
          }
        }
      }

      const finalId = existingId || inputId || Utilities.getUuid();
      const rowValues = [
        finalId,
        technicianName,
        address,
        lat !== null ? lat : "",
        lng !== null ? lng : "",
        now,
      ];

      if (matchedRowIndex > 0) {
        sheet
          .getRange(matchedRowIndex, 1, 1, TEKNISI_HEADERS.length)
          .setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }

      return jsonResponse({
        ok: true,
        technician: {
          id: finalId,
          technicianName: technicianName,
          address: address,
          lat: lat,
          lng: lng,
          updatedAt: now,
        },
      });
    }

    if (action === "deleteTechnician") {
      const targetId = String(body.id || "").trim();
      if (!targetId) {
        return jsonResponse({ ok: false, error: "ID teknisi wajib diisi." });
      }

      const sheet = getOrCreateSheet(SHEET_TEKNISI, TEKNISI_HEADERS);
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0] || "").trim() === targetId) {
            sheet.deleteRow(i + 2);
            return jsonResponse({ ok: true });
          }
        }
      }

      return jsonResponse({
        ok: false,
        error: "Teknisi dengan ID tersebut tidak ditemukan.",
      });
    }

    if (action === "saveSchools") {
      const incoming = Array.isArray(body.schools) ? body.schools : [];
      if (incoming.length === 0) {
        return jsonResponse({
          ok: true,
          inserted: 0,
          updated: 0,
          total: 0,
        });
      }

      const grouped = {};
      for (let i = 0; i < incoming.length; i++) {
        const item = incoming[i] || {};
        const sheetName = resolveSchoolSheetName(
          item.kodeKabKota,
          item.kabupatenKota
        );
        if (!grouped[sheetName]) {
          grouped[sheetName] = [];
        }
        grouped[sheetName].push(item);
      }

      let totalInserted = 0;
      let totalUpdated = 0;
      let totalUnchanged = 0;
      let latestSheetTotal = 0;

      for (const sheetName in grouped) {
        if (!Object.prototype.hasOwnProperty.call(grouped, sheetName)) continue;
        const sheet = getOrCreateSheet(sheetName, SEKOLAH_HEADERS);
        const res = upsertSchoolsToSheet(sheet, grouped[sheetName], now);
        totalInserted += res.inserted;
        totalUpdated += res.updated;
        totalUnchanged += res.unchanged;
        latestSheetTotal = res.total;
      }

      return jsonResponse({
        ok: true,
        inserted: totalInserted,
        updated: totalUpdated,
        unchanged: totalUnchanged,
        total: latestSheetTotal,
      });
    }

    if (action === "saveRouteHistory") {
      const sheet = getOrCreateSheet(SHEET_HISTORY, HISTORY_HEADERS);
      const id = Utilities.getUuid();
      const waktuWIB = Utilities.formatDate(
        new Date(),
        "Asia/Jakarta",
        "yyyy-MM-dd HH:mm:ss"
      );
      const homeLat = toNumberOrNull(body.homeLat);
      const homeLng = toNumberOrNull(body.homeLng);

      sheet.appendRow([
        id,
        waktuWIB,
        String(body.technicianName || "").trim() || "(Tanpa Nama)",
        String(body.homeAddress || "").trim(),
        homeLat !== null ? homeLat : "",
        homeLng !== null ? homeLng : "",
        Number(body.totalSchools || 0),
        Number(body.totalDistanceKm || 0),
        Number(body.totalDurationMinutes || 0),
        String(body.schoolsSummary || "").trim(),
        String(body.gmapsUrl || "").trim(),
      ]);

      return jsonResponse({
        ok: true,
        id: id,
        waktuWIB: waktuWIB,
      });
    }

    return jsonResponse({
      ok: false,
      error: "Action POST tidak dikenal: " + action,
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  } finally {
    lock.releaseLock();
  }
}
`;