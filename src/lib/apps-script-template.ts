export const APPS_SCRIPT_STORAGE_KEY = "maps_teknisi_apps_script_url";
export const APPS_SCRIPT_URL_PREFIX = "https://script.google.com/macros/s/";
export const DEFAULT_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbyVq8GGroOOF9TY5yCJC8WwdMWdQ5oenJvcLU1Rh7-v6TP7pvEWCiwdjZgHwwHJvvI/exec";

export function isValidAppsScriptUrl(url: string): boolean {
  return url.trim().startsWith(APPS_SCRIPT_URL_PREFIX);
}

export const APPS_SCRIPT_CODE_GS = `const SHEET_TEKNISI = "Teknisi";
const SHEET_SEKOLAH = "Sekolah_Kemendikbud";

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

function toNumberOrNull(value) {
  if (value === "" || value === null || value === undefined) {
    return null;
  }
  const num = Number(value);
  return isNaN(num) ? null : num;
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
      const sheet = getOrCreateSheet(SHEET_SEKOLAH, SEKOLAH_HEADERS);
      const lastRow = sheet.getLastRow();
      if (lastRow <= 1) {
        return jsonResponse({ ok: true, schools: [] });
      }

      const kabupatenFilter = String(params.kabupaten || "").trim().toLowerCase();
      const queryFilter = String(params.q || "").trim().toLowerCase();

      const values = sheet
        .getRange(2, 1, lastRow - 1, SEKOLAH_HEADERS.length)
        .getValues();

      const schools = values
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
            kodeKabKota: String(row[7] || "").trim(),
            lat: toNumberOrNull(row[8]),
            lng: toNumberOrNull(row[9]),
            updatedAt: String(row[10] || ""),
          };
        })
        .filter(function (school) {
          if (kabupatenFilter) {
            const matchesKode = school.kodeKabKota.toLowerCase() === kabupatenFilter;
            const matchesName =
              school.kabupatenKota.toLowerCase().indexOf(kabupatenFilter) !== -1;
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

      const sheet = getOrCreateSheet(SHEET_SEKOLAH, SEKOLAH_HEADERS);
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
          existingRows[idx] = rowData;
          updated++;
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

      const totalRows = Math.max(0, sheet.getLastRow() - 1);
      return jsonResponse({
        ok: true,
        inserted: inserted,
        updated: updated,
        total: totalRows,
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
}`;
