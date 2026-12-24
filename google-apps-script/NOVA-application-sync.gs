/**
 * NOVA Racing — one-way Google Sheets → Supabase application sync.
 *
 * Setup:
 * 1. Open the linked Google Sheet, Extensions → Apps Script.
 * 2. Paste this file into Code.gs and save.
 * 3. Apps Script → Project Settings → Script Properties:
 *      SUPABASE_URL = https://YOUR_PROJECT.supabase.co
 *      SUPABASE_SERVICE_ROLE_KEY = YOUR_SERVICE_ROLE_KEY
 * 4. Run setupNovaApplicationSync once and approve permissions.
 *
 * Keep the service-role key ONLY in Script Properties. Never put it in the
 * public GitHub app or in a spreadsheet cell.
 */
const NOVA_SHEET_ID = '1Ja9zHdu-DzsrKTISrNuFfFfkovNI5FVJAC56LwHN-QA';
const NOVA_SHEET_GID = 1120283776;

function setupNovaApplicationSync() {
  const ss = SpreadsheetApp.openById(NOVA_SHEET_ID);
  const sheet = ss.getSheets().find(s => s.getSheetId() === NOVA_SHEET_GID);
  if (!sheet) throw new Error('Could not find the configured sheet tab (gid).');

  // Avoid duplicate triggers if setup is run more than once.
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'handleNovaFormSubmit')
    .forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('handleNovaFormSubmit')
    .forSpreadsheet(ss)
    .onFormSubmit()
    .create();

  // Initial import of all existing submissions.
  syncAllNovaApplications();
}

function handleNovaFormSubmit(e) {
  if (!e || !e.range) throw new Error('This function runs from a spreadsheet form-submit trigger.');
  const sheet = e.range.getSheet();
  if (sheet.getSheetId() !== NOVA_SHEET_GID) return;
  syncNovaRow_(sheet, e.range.getRow());
}

function syncAllNovaApplications() {
  const ss = SpreadsheetApp.openById(NOVA_SHEET_ID);
  const sheet = ss.getSheets().find(s => s.getSheetId() === NOVA_SHEET_GID);
  if (!sheet) throw new Error('Could not find the configured sheet tab (gid).');
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  for (let row = 2; row <= lastRow; row++) syncNovaRow_(sheet, row);
}

function syncNovaRow_(sheet, rowNumber) {
  const lastColumn = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
  const values = sheet.getRange(rowNumber, 1, 1, lastColumn).getValues()[0];
  const displayValues = sheet.getRange(rowNumber, 1, 1, lastColumn).getDisplayValues()[0];

  const rawAnswers = {};
  headers.forEach((header, i) => {
    const key = String(header || '').replace(/\s+/g, ' ').trim();
    if (!key || /^Kolom\s*29$/i.test(key)) return;
    const value = values[i];
    rawAnswers[key] = value instanceof Date
      ? Utilities.formatDate(value, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss")
      : (value === null || value === undefined ? '' : String(displayValues[i] || '').trim());
  });

  const get = name => {
    const index = headers.findIndex(h => String(h || '').replace(/\s+/g, ' ').trim().toLowerCase() === name.toLowerCase());
    return index < 0 ? '' : displayValues[index];
  };

  const fullName = String(get('Full Name') || '').trim();
  if (!fullName) return;

  const timestamp = values[0] instanceof Date ? values[0] : new Date(values[0]);
  const applicationDate = isNaN(timestamp.getTime())
    ? Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd')
    : Utilities.formatDate(timestamp, Session.getScriptTimeZone(), 'yyyy-MM-dd');

  const iratingText = String(get('Current Sports Car iRating') || '').replace(/[^0-9]/g, '');
  const irating = iratingText ? Number(iratingText) : null;

  const payload = {
    external_id: NOVA_SHEET_ID + ':' + NOVA_SHEET_GID + ':' + rowNumber,
    source: 'google_sheets',
    name: fullName,
    irating: irating,
    category: String(get('Main Racing Category') || '').trim(),
    date: applicationDate,
    raw_answers: rawAnswers
  };

  const props = PropertiesService.getScriptProperties();
  const supabaseUrl = props.getProperty('SUPABASE_URL');
  const serviceKey = props.getProperty('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Apps Script Project Settings → Script Properties.');
  }

  const url = supabaseUrl.replace(/\/$/, '') +
    '/rest/v1/applications?on_conflict=external_id';
  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    headers: {
      apikey: serviceKey,
      Authorization: 'Bearer ' + serviceKey,
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    muteHttpExceptions: true
  });

  const code = response.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('Supabase sync failed for row ' + rowNumber + ': ' +
      code + ' ' + response.getContentText());
  }
}
