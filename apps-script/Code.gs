/**
 * Vidhya Vidhai Daily Records — Google Apps Script Backend
 *
 * Zero OAuth Playground, zero 7-day token expiry, zero custom-domain block.
 * Runs directly as the Sheet owner inside your Google Sheet.
 *
 * Setup (one time, ~2 minutes):
 *   1. Open your Google Sheet -> Extensions -> Apps Script.
 *   2. Replace Code.gs with this file (and enable appsscript.json in Project Settings if desired).
 *   3. Click Run -> setupDatabase (approve the Google prompt once).
 *   4. Click Deploy -> New deployment -> Web app:
 *        - Execute as: Me
 *        - Who has access: Anyone
 *   5. Copy the Web app URL (ends in /exec) into your site's VITE_APPS_SCRIPT_URL setting.
 *
 * Optional: In the "Settings" tab, set DRIVE_MASTER_FOLDER_ID to store uploaded files privately
 * inside Facilitator Name / YYYY-MM-DD / Type_date_time. Files are NEVER made public.
 */

var VV_TIMEZONE = 'Asia/Kolkata';
var VV_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7-day user login session (backend itself never expires)
var VV_HASH_ROUNDS = 500;
var VV_MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB per file (protects Drive quota & Apps Script limits)

var VV_TABS = {
  RECORDS: 'Records',
  USERS: 'Users',
  SCHOOLS: 'Schools',
  SETTINGS: 'Settings',
};

var VV_RECORD_HEADERS = [
  'Submission ID',
  'Record Date',
  'Facilitator Name',
  'Facilitator Email',
  'District',
  'School Name',
  'UDISE Code',
  'Activity Type',
  'Grade / Class',
  'Students / Participants',
  'Language',
  'Summary / Notes',
  'Follow-up Needed',
  'Follow-up Details',
  'Attachment Link(s)',
  'External Link',
  'Submitted at (IST)',
  'Status',
  'Client Submission Key',
];

var VV_USER_HEADERS = [
  'Email',
  'Name',
  'Role',
  'Active',
  'Salt',
  'Password Hash',
  'Created At (IST)',
  'Updated At (IST)',
  'Last Login (IST)',
];

var VV_SCHOOL_HEADERS = [
  'UDISE Code',
  'School Name',
  'District',
  'School Type',
  'PIN Code',
];

var VV_SETTINGS_HEADERS = ['Key', 'Value', 'Description'];

var VV_ALLOWED_MIME_PREFIXES = [
  'image/',
  'audio/',
  'video/',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.',
  'text/plain',
  'text/csv',
];

/* -------------------------------------------------------------------------- */
/* Sheet Menu & One-Time Setup                                                */
/* -------------------------------------------------------------------------- */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Vidhya Vidhai')
    .addItem('1. Setup / Repair Database Tabs', 'setupDatabase')
    .addItem('2. Check Health & Counts', 'showHealthDialog')
    .addToUi();
}

function setupDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Open this script from inside your target Google Sheet (Extensions -> Apps Script).');
  }

  ensureTab_(ss, VV_TABS.RECORDS, VV_RECORD_HEADERS, [1, 2, 4, 7, 9, 17, 19]);
  ensureTab_(ss, VV_TABS.USERS, VV_USER_HEADERS, [1, 2, 3, 5, 6, 7, 8, 9]);
  ensureTab_(ss, VV_TABS.SCHOOLS, VV_SCHOOL_HEADERS, [1, 5]);
  var settingsSheet = ensureTab_(ss, VV_TABS.SETTINGS, VV_SETTINGS_HEADERS, [1, 2]);

  seedDefaultSettings_(settingsSheet);
  getSessionSecret_(); // Ensures HMAC secret exists in Script Properties

  return {
    ok: true,
    tabs: [VV_TABS.RECORDS, VV_TABS.USERS, VV_TABS.SCHOOLS, VV_TABS.SETTINGS],
    message: 'Database tabs ready.',
  };
}

function showHealthDialog() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var recCount = Math.max(0, (ss.getSheetByName(VV_TABS.RECORDS)?.getLastRow() || 1) - 1);
  var userCount = Math.max(0, (ss.getSheetByName(VV_TABS.USERS)?.getLastRow() || 1) - 1);
  var schoolCount = Math.max(0, (ss.getSheetByName(VV_TABS.SCHOOLS)?.getLastRow() || 1) - 1);
  SpreadsheetApp.getUi().alert(
    'Vidhya Vidhai Daily Records',
    'Records: ' + recCount + '\nUsers: ' + userCount + '\nSchools: ' + schoolCount + '\nTime zone: ' + VV_TIMEZONE,
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

/**
 * Optional manual helper: run from Apps Script editor to set/reset an admin password directly.
 */
function setAdminPasswordManual(email, fullName, password) {
  var normEmail = normalizeEmail_(email);
  if (!normEmail || !password || String(password).length < 6) {
    throw new Error('Provide a valid email and a password of at least 6 characters.');
  }
  setupDatabase();
  var res = upsertUserInternal_(normEmail, fullName || normEmail.split('@')[0], 'admin', true, String(password));
  return res;
}

function ensureTab_(ss, name, headers, textColIndexes1Based) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else {
    var existing = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    var headerMatches = headers.every(function (h, i) {
      return String(existing[i] || '').trim() === h;
    });
    if (!headerMatches && existing.every(function (v) { return String(v || '').trim() === ''; })) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
  }

  var headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange
    .setBackground('#0A1B2C')
    .setFontColor('#FAF8F2')
    .setFontWeight('bold')
    .setVerticalAlignment('middle');
  sheet.setFrozenRows(1);
  if (!sheet.getFilter()) {
    sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 1), headers.length).createFilter();
  }

  var maxRows = Math.max(sheet.getMaxRows(), 2);
  for (var i = 0; i < (textColIndexes1Based || []).length; i++) {
    sheet.getRange(2, textColIndexes1Based[i], maxRows - 1, 1).setNumberFormat('@');
  }
  return sheet;
}

function seedDefaultSettings_(settingsSheet) {
  var rows = settingsSheet.getDataRange().getValues();
  var existingKeys = {};
  for (var r = 1; r < rows.length; r++) {
    existingKeys[String(rows[r][0] || '').trim()] = true;
  }
  var defaults = [
    ['PROGRAMME_NAME', 'Vidhya Vidhai Daily Records', 'Display name shown in the web app'],
    ['DRIVE_MASTER_FOLDER_ID', '', 'Optional private Google Drive folder ID for uploaded photos/docs/audio'],
    ['MAX_UPLOAD_MB', '15', 'Maximum single attachment size in MB'],
  ];
  for (var i = 0; i < defaults.length; i++) {
    if (!existingKeys[defaults[i][0]]) {
      settingsSheet.appendRow(defaults[i]);
    }
  }
}

/* -------------------------------------------------------------------------- */
/* HTTP Router                                                                */
/* -------------------------------------------------------------------------- */

function doGet(e) {
  var action = String((e && e.parameter && e.parameter.action) || 'ping');
  if (action === 'ping') {
    return jsonResponse_(handlePing_());
  }
  return jsonResponse_({ ok: false, error: 'Unsupported GET action. Use POST.' });
}

function doPost(e) {
  var body;
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    body = JSON.parse(raw);
  } catch (err) {
    return jsonResponse_({ ok: false, error: 'Invalid JSON request body.' });
  }

  var action = String(body.action || '').trim();
  try {
    switch (action) {
      case 'ping':
        return jsonResponse_(handlePing_());
      case 'bootstrapAdmin':
        return jsonResponse_(handleBootstrapAdmin_(body));
      case 'login':
        return jsonResponse_(handleLogin_(body));
      case 'me':
        return jsonResponse_(handleMe_(body));
      case 'changePassword':
        return jsonResponse_(handleChangePassword_(body));
      case 'submitRecord':
        return jsonResponse_(handleSubmitRecord_(body));
      case 'listRecords':
        return jsonResponse_(handleListRecords_(body));
      case 'archiveRecord':
        return jsonResponse_(handleArchiveRecord_(body));
      case 'listSchools':
        return jsonResponse_(handleListSchools_(body));
      case 'listUsers':
        return jsonResponse_(handleListUsers_(body));
      case 'upsertUser':
        return jsonResponse_(handleUpsertUser_(body));
      case 'bulkAddUsers':
        return jsonResponse_(handleBulkAddUsers_(body));
      case 'getSettings':
        return jsonResponse_(handleGetSettings_(body));
      case 'updateSettings':
        return jsonResponse_(handleUpdateSettings_(body));
      default:
        return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
    }
  } catch (err) {
    var code = err && err.code ? String(err.code) : 'SERVER_ERROR';
    var msg = err && err.message ? String(err.message) : 'Unexpected server error.';
    return jsonResponse_({ ok: false, code: code, error: msg });
  }
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function makeError_(code, message) {
  var err = new Error(message);
  err.code = code;
  return err;
}

/* -------------------------------------------------------------------------- */
/* Auth & Session Helpers                                                     */
/* -------------------------------------------------------------------------- */

function getSessionSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('VV_SESSION_SECRET');
  if (!secret || secret.length < 32) {
    secret = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('VV_SESSION_SECRET', secret);
  }
  return secret;
}

function generateSaltHex_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 24);
}

function bytesToHex_(bytes) {
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var v = (bytes[i] < 0 ? bytes[i] + 256 : bytes[i]);
    hex += (v < 16 ? '0' : '') + v.toString(16);
  }
  return hex;
}

function hashPassword_(password, saltHex) {
  var digest = saltHex + ':' + String(password);
  for (var i = 0; i < VV_HASH_ROUNDS; i++) {
    var sig = Utilities.computeHmacSha256Signature(digest, saltHex, Utilities.Charset.UTF_8);
    digest = bytesToHex_(sig);
  }
  return digest;
}

function constantTimeEquals_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  if (sa.length !== sb.length) return false;
  var diff = 0;
  for (var i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function base64UrlEncode_(str) {
  return Utilities.base64EncodeWebSafe(str, Utilities.Charset.UTF_8).replace(/=+$/g, '');
}

function base64UrlDecode_(b64) {
  var padded = String(b64).replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4 !== 0) padded += '=';
  var bytes = Utilities.base64Decode(padded);
  return Utilities.newBlob(bytes).getDataAsString('UTF-8');
}

function createSessionToken_(user) {
  var nowSec = Math.floor(Date.now() / 1000);
  var payloadObj = {
    email: user.email,
    name: user.name,
    role: user.role,
    iat: nowSec,
    exp: nowSec + VV_TOKEN_TTL_SECONDS,
  };
  var payloadStr = base64UrlEncode_(JSON.stringify(payloadObj));
  var sigBytes = Utilities.computeHmacSha256Signature(payloadStr, getSessionSecret_(), Utilities.Charset.UTF_8);
  var sigStr = Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/g, '');
  return payloadStr + '.' + sigStr;
}

function verifySession_(token) {
  if (!token || typeof token !== 'string' || token.indexOf('.') === -1) {
    throw makeError_('UNAUTHORIZED', 'Please sign in to continue.');
  }
  var parts = token.split('.');
  if (parts.length !== 2) {
    throw makeError_('UNAUTHORIZED', 'Invalid session token.');
  }
  var expectedSigBytes = Utilities.computeHmacSha256Signature(parts[0], getSessionSecret_(), Utilities.Charset.UTF_8);
  var expectedSig = Utilities.base64EncodeWebSafe(expectedSigBytes).replace(/=+$/g, '');
  if (!constantTimeEquals_(parts[1], expectedSig)) {
    throw makeError_('UNAUTHORIZED', 'Session verification failed. Please sign in again.');
  }
  var payload;
  try {
    payload = JSON.parse(base64UrlDecode_(parts[0]));
  } catch (err) {
    throw makeError_('UNAUTHORIZED', 'Corrupted session token.');
  }
  var nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < nowSec) {
    throw makeError_('UNAUTHORIZED', 'Your session expired. Please sign in again.');
  }
  var user = findUserByEmail_(payload.email);
  if (!user || !user.active) {
    throw makeError_('UNAUTHORIZED', 'Account is inactive or removed. Contact your administrator.');
  }
  return user;
}

function requireAdmin_(token) {
  var user = verifySession_(token);
  if (user.role !== 'admin') {
    throw makeError_('FORBIDDEN', 'Administrator access is required for this action.');
  }
  return user;
}

/* -------------------------------------------------------------------------- */
/* Health & Auth Handlers                                                     */
/* -------------------------------------------------------------------------- */

function handlePing_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var recSheet = ss.getSheetByName(VV_TABS.RECORDS);
  var userSheet = ss.getSheetByName(VV_TABS.USERS);
  var users = userSheet ? readUsers_() : [];
  var hasConfiguredAdmin = users.some(function (u) {
    return u.role === 'admin' && u.active && Boolean(u.passwordHash);
  });
  var settings = getSettingsMap_();
  return {
    ok: true,
    service: 'vidhyavidhai-daily-records',
    timezone: VV_TIMEZONE,
    programmeName: settings.PROGRAMME_NAME || 'Vidhya Vidhai Daily Records',
    driveConfigured: Boolean(getDriveMasterFolderId_(settings)),
    maxUploadMb: Number(settings.MAX_UPLOAD_MB || 15),
    recordCount: recSheet ? Math.max(0, recSheet.getLastRow() - 1) : 0,
    userCount: users.length,
    needsAdminBootstrap: !hasConfiguredAdmin,
    serverTimeIst: nowIst_(),
  };
}

function handleBootstrapAdmin_(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    setupDatabase();
    var users = readUsers_();
    var hasConfiguredAdmin = users.some(function (u) {
      return u.role === 'admin' && u.active && Boolean(u.passwordHash);
    });
    if (hasConfiguredAdmin) {
      throw makeError_('FORBIDDEN', 'Admin setup is already complete. Please sign in.');
    }

    var email = normalizeEmail_(body.email);
    var name = String(body.name || '').trim();
    var password = String(body.password || '');
    if (!isValidEmail_(email)) {
      throw makeError_('VALIDATION_ERROR', 'Enter a valid email address.');
    }
    if (!name || name.length < 2) {
      throw makeError_('VALIDATION_ERROR', 'Enter your full name.');
    }
    if (password.length < 6) {
      throw makeError_('VALIDATION_ERROR', 'Password must be at least 6 characters.');
    }

    var user = upsertUserInternal_(email, name, 'admin', true, password);
    var token = createSessionToken_(user);
    return {
      ok: true,
      token: token,
      user: publicUser_(user),
    };
  } finally {
    lock.releaseLock();
  }
}

function handleLogin_(body) {
  var email = normalizeEmail_(body.email);
  var password = String(body.password || '');
  if (!isValidEmail_(email) || !password) {
    throw makeError_('INVALID_CREDENTIALS', 'Enter both your email and password.');
  }

  var user = findUserByEmail_(email);
  if (!user || !user.active || !user.salt || !user.passwordHash) {
    throw makeError_('INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  var computed = hashPassword_(password, user.salt);
  if (!constantTimeEquals_(computed, user.passwordHash)) {
    throw makeError_('INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  updateUserLastLogin_(email);
  var token = createSessionToken_(user);
  return {
    ok: true,
    token: token,
    user: publicUser_(user),
  };
}

function handleMe_(body) {
  var user = verifySession_(body.token);
  return { ok: true, user: publicUser_(user) };
}

function handleChangePassword_(body) {
  var user = verifySession_(body.token);
  var currentPassword = String(body.currentPassword || '');
  var newPassword = String(body.newPassword || '');
  if (!currentPassword || newPassword.length < 6) {
    throw makeError_('VALIDATION_ERROR', 'New password must be at least 6 characters.');
  }
  var computed = hashPassword_(currentPassword, user.salt);
  if (!constantTimeEquals_(computed, user.passwordHash)) {
    throw makeError_('INVALID_CREDENTIALS', 'Current password is incorrect.');
  }
  upsertUserInternal_(user.email, user.name, user.role, user.active, newPassword);
  return { ok: true, message: 'Password updated successfully.' };
}

/* -------------------------------------------------------------------------- */
/* Records Handlers                                                           */
/* -------------------------------------------------------------------------- */

function handleSubmitRecord_(body) {
  var user = verifySession_(body.token);
  var payload = body.record || {};

  var recordDate = String(payload.recordDate || '').trim();
  var district = String(payload.district || '').trim();
  var schoolName = String(payload.schoolName || '').trim();
  var udiseCode = String(payload.udiseCode || '').replace(/\s+/g, '').trim();
  var activityType = String(payload.activityType || '').trim();
  var gradeClass = String(payload.gradeClass || '').trim();
  var participantsRaw = String(payload.participants === undefined || payload.participants === null ? '' : payload.participants).trim();
  var language = String(payload.language || '').trim();
  var summary = String(payload.summary || '').trim();
  var followUpNeeded = String(payload.followUpNeeded || 'No').trim() === 'Yes' ? 'Yes' : 'No';
  var followUpDetails = String(payload.followUpDetails || '').trim();
  var externalLink = String(payload.externalLink || '').trim();
  var clientKey = String(payload.clientSubmissionKey || '').trim();
  var attachments = Array.isArray(payload.attachments) ? payload.attachments : [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(recordDate)) {
    throw makeError_('VALIDATION_ERROR', 'Record date must be in YYYY-MM-DD format.');
  }
  if (!district) {
    throw makeError_('VALIDATION_ERROR', 'Select a district.');
  }
  if (!schoolName) {
    throw makeError_('VALIDATION_ERROR', 'Enter or select a school name.');
  }
  if (udiseCode && !/^\d{11}$/.test(udiseCode)) {
    throw makeError_('VALIDATION_ERROR', 'UDISE code must be exactly 11 digits (or leave blank).');
  }
  if (!activityType) {
    throw makeError_('VALIDATION_ERROR', 'Select an activity type.');
  }
  var participants = participantsRaw === '' ? 0 : Number(participantsRaw);
  if (!Number.isInteger(participants) || participants < 0 || participants > 10000) {
    throw makeError_('VALIDATION_ERROR', 'Students / Participants must be a whole number (0–10000).');
  }
  if (!summary || summary.length < 5) {
    throw makeError_('VALIDATION_ERROR', 'Enter a short summary (at least 5 characters).');
  }
  if (followUpNeeded === 'Yes' && !followUpDetails) {
    throw makeError_('VALIDATION_ERROR', 'Add follow-up details when Follow-up Needed is Yes.');
  }
  if (externalLink && !/^https?:\/\//i.test(externalLink)) {
    throw makeError_('VALIDATION_ERROR', 'External link must start with https:// or http://.');
  }
  if (attachments.length > 5) {
    throw makeError_('VALIDATION_ERROR', 'Attach at most 5 files per record (use External Link for more).');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(VV_TABS.RECORDS);
    if (!sheet) {
      setupDatabase();
      sheet = ss.getSheetByName(VV_TABS.RECORDS);
    }

    // Idempotency check so double-taps on mobile never duplicate a row
    if (clientKey) {
      var existingValues = sheet.getDataRange().getValues();
      for (var r = 1; r < existingValues.length; r++) {
        if (String(existingValues[r][18] || '').trim() === clientKey) {
          return {
            ok: true,
            duplicatePrevented: true,
            record: rowToRecord_(existingValues[r]),
          };
        }
      }
    }

    var attachmentUrls = [];
    if (attachments.length > 0) {
      var settings = getSettingsMap_();
      var folderId = getDriveMasterFolderId_(settings);
      var maxMb = Math.min(Number(settings.MAX_UPLOAD_MB || 15), 25);
      var maxBytes = maxMb * 1024 * 1024;
      for (var a = 0; a < attachments.length; a++) {
        var fileObj = attachments[a] || {};
        var savedUrl = savePrivateAttachment_(folderId, user.name, recordDate, activityType, fileObj, maxBytes);
        attachmentUrls.push(savedUrl);
      }
    }

    var submittedAt = nowIst_();
    var submissionId = generateNextSubmissionId_(sheet, recordDate);

    var row = [
      submissionId,
      recordDate,
      safeCell_(user.name),
      user.email,
      safeCell_(district),
      safeCell_(schoolName),
      udiseCode,
      safeCell_(activityType),
      safeCell_(gradeClass),
      participants,
      safeCell_(language),
      safeCell_(summary),
      followUpNeeded,
      safeCell_(followUpDetails),
      attachmentUrls.join('\n'),
      safeCell_(externalLink),
      submittedAt,
      'SUBMITTED',
      clientKey,
    ];

    var targetRow = sheet.getLastRow() + 1;
    var range = sheet.getRange(targetRow, 1, 1, VV_RECORD_HEADERS.length);
    sheet.getRange(targetRow, 1, 1, 2).setNumberFormat('@');
    sheet.getRange(targetRow, 7).setNumberFormat('@');
    sheet.getRange(targetRow, 9).setNumberFormat('@');
    sheet.getRange(targetRow, 17).setNumberFormat('@');
    sheet.getRange(targetRow, 19).setNumberFormat('@');
    range.setValues([row]);

    return {
      ok: true,
      record: rowToRecord_(row),
    };
  } finally {
    lock.releaseLock();
  }
}

function handleListRecords_(body) {
  var user = verifySession_(body.token);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(VV_TABS.RECORDS);
  if (!sheet || sheet.getLastRow() < 2) {
    return { ok: true, records: [] };
  }

  var values = sheet.getDataRange().getValues();
  var records = [];
  for (var r = 1; r < values.length; r++) {
    var rec = rowToRecord_(values[r]);
    if (!rec.submissionId || rec.status === 'ARCHIVED') continue;
    // Strict facilitator isolation enforced server-side
    if (user.role !== 'admin' && normalizeEmail_(rec.facilitatorEmail) !== user.email) {
      continue;
    }
    records.push(rec);
  }

  records.sort(function (a, b) {
    var cmpDate = String(b.recordDate).localeCompare(String(a.recordDate));
    if (cmpDate !== 0) return cmpDate;
    return String(b.submittedAtIst).localeCompare(String(a.submittedAtIst));
  });

  return { ok: true, records: records };
}

function handleArchiveRecord_(body) {
  var user = verifySession_(body.token);
  var submissionId = String(body.submissionId || '').trim();
  if (!submissionId) {
    throw makeError_('VALIDATION_ERROR', 'Submission ID is required.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(VV_TABS.RECORDS);
    if (!sheet || sheet.getLastRow() < 2) {
      throw makeError_('NOT_FOUND', 'Record not found.');
    }
    var values = sheet.getDataRange().getValues();
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][0] || '').trim() === submissionId) {
        var owner = normalizeEmail_(values[r][3]);
        if (user.role !== 'admin' && owner !== user.email) {
          throw makeError_('FORBIDDEN', 'You can only archive your own records.');
        }
        sheet.getRange(r + 1, 18).setValue('ARCHIVED');
        return { ok: true, submissionId: submissionId };
      }
    }
    throw makeError_('NOT_FOUND', 'Record not found.');
  } finally {
    lock.releaseLock();
  }
}

/* -------------------------------------------------------------------------- */
/* Private Drive Attachment Saving                                            */
/* -------------------------------------------------------------------------- */

function savePrivateAttachment_(masterFolderId, facilitatorName, recordDate, activityType, fileObj, maxBytes) {
  if (!masterFolderId) {
    throw makeError_(
      'DRIVE_NOT_CONFIGURED',
      'File uploads are not enabled yet. Set DRIVE_MASTER_FOLDER_ID in the Settings tab, or paste an External Link instead.'
    );
  }
  var fileName = String(fileObj.fileName || 'attachment').replace(/[^\w.\- ]+/g, '_').slice(0, 80);
  var mimeType = String(fileObj.mimeType || 'application/octet-stream').toLowerCase();
  var base64Data = String(fileObj.base64Data || '');
  if (!base64Data) {
    throw makeError_('VALIDATION_ERROR', 'Empty file data for ' + fileName);
  }

  var allowed = VV_ALLOWED_MIME_PREFIXES.some(function (prefix) {
    return mimeType.indexOf(prefix) === 0;
  });
  if (!allowed) {
    throw makeError_('VALIDATION_ERROR', 'Unsupported file type: ' + mimeType);
  }

  var bytes = Utilities.base64Decode(base64Data);
  if (bytes.length > maxBytes) {
    var mb = Math.round(maxBytes / (1024 * 1024));
    throw makeError_(
      'FILE_TOO_LARGE',
      fileName + ' exceeds ' + mb + ' MB. Upload large videos to Google Drive and paste the link in External Link.'
    );
  }

  var rootFolder = DriveApp.getFolderById(masterFolderId);
  var safeFacFolder = sanitizeFolderName_(facilitatorName || 'Facilitator');
  var facFolder = getOrCreateSubfolder_(rootFolder, safeFacFolder);
  var dateFolder = getOrCreateSubfolder_(facFolder, recordDate);

  var stamp = Utilities.formatDate(new Date(), VV_TIMEZONE, 'yyyyMMdd_HHmmss');
  var safeType = sanitizeFolderName_(activityType || 'Record').replace(/\s+/g, '_');
  var finalName = safeType + '_' + stamp + '_' + fileName;

  var blob = Utilities.newBlob(bytes, mimeType, finalName);
  var createdFile = dateFolder.createFile(blob);
  // Deliberately NEVER call setSharing() — files remain private inside the master folder.
  return createdFile.getUrl();
}

function getOrCreateSubfolder_(parent, name) {
  var iter = parent.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parent.createFolder(name);
}

function sanitizeFolderName_(raw) {
  return String(raw || 'Item').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Item';
}

/* -------------------------------------------------------------------------- */
/* Schools & Users Handlers                                                   */
/* -------------------------------------------------------------------------- */

function handleListSchools_(body) {
  verifySession_(body.token);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(VV_TABS.SCHOOLS);
  if (!sheet || sheet.getLastRow() < 2) {
    return { ok: true, schools: [] };
  }
  var values = sheet.getDataRange().getValues();
  var schools = [];
  for (var r = 1; r < values.length; r++) {
    var name = String(values[r][1] || '').trim();
    if (!name) continue;
    schools.push({
      udiseCode: String(values[r][0] || '').trim(),
      schoolName: name,
      district: String(values[r][2] || '').trim(),
      schoolType: String(values[r][3] || '').trim(),
      pinCode: String(values[r][4] || '').trim(),
    });
  }
  return { ok: true, schools: schools };
}

function handleListUsers_(body) {
  requireAdmin_(body.token);
  return { ok: true, users: readUsers_().map(publicUser_) };
}

function handleUpsertUser_(body) {
  requireAdmin_(body.token);
  var email = normalizeEmail_(body.email);
  var name = String(body.name || '').trim();
  var role = String(body.role || 'facilitator').trim() === 'admin' ? 'admin' : 'facilitator';
  var active = body.active !== false;
  var password = body.password ? String(body.password) : '';

  if (!isValidEmail_(email)) {
    throw makeError_('VALIDATION_ERROR', 'Enter a valid email address.');
  }
  if (!name) {
    throw makeError_('VALIDATION_ERROR', 'Enter a full name.');
  }
  if (password && password.length < 6) {
    throw makeError_('VALIDATION_ERROR', 'Password must be at least 6 characters.');
  }

  var user = upsertUserInternal_(email, name, role, active, password);
  return { ok: true, user: publicUser_(user) };
}

function handleBulkAddUsers_(body) {
  requireAdmin_(body.token);
  var list = Array.isArray(body.users) ? body.users : [];
  var defaultPassword = String(body.defaultPassword || '');
  if (defaultPassword.length < 6) {
    throw makeError_('VALIDATION_ERROR', 'Default temporary password must be at least 6 characters.');
  }
  var added = 0;
  var skipped = 0;
  for (var i = 0; i < list.length; i++) {
    var item = list[i] || {};
    var email = normalizeEmail_(item.email);
    var name = String(item.name || email.split('@')[0] || '').trim();
    var role = String(item.role || 'facilitator').trim() === 'admin' ? 'admin' : 'facilitator';
    if (!isValidEmail_(email)) {
      skipped++;
      continue;
    }
    var existing = findUserByEmail_(email);
    if (existing && existing.passwordHash) {
      skipped++;
      continue;
    }
    upsertUserInternal_(email, name, role, true, defaultPassword);
    added++;
  }
  return { ok: true, added: added, skipped: skipped };
}

function handleGetSettings_(body) {
  requireAdmin_(body.token);
  return { ok: true, settings: getSettingsMap_() };
}

function handleUpdateSettings_(body) {
  requireAdmin_(body.token);
  var updates = body.settings || {};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(VV_TABS.SETTINGS);
  if (!sheet) {
    setupDatabase();
    sheet = ss.getSheetByName(VV_TABS.SETTINGS);
  }
  var allowedKeys = ['PROGRAMME_NAME', 'DRIVE_MASTER_FOLDER_ID', 'MAX_UPLOAD_MB'];
  var rows = sheet.getDataRange().getValues();
  for (var k = 0; k < allowedKeys.length; k++) {
    var key = allowedKeys[k];
    if (updates[key] === undefined) continue;
    var val = String(updates[key]).trim();
    var found = false;
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][0] || '').trim() === key) {
        sheet.getRange(r + 1, 2).setNumberFormat('@').setValue(val);
        found = true;
        break;
      }
    }
    if (!found) {
      sheet.appendRow([key, val, '']);
    }
  }
  return { ok: true, settings: getSettingsMap_() };
}

/* -------------------------------------------------------------------------- */
/* Internal Helpers                                                           */
/* -------------------------------------------------------------------------- */

function readUsers_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(VV_TABS.USERS);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getDataRange().getValues();
  var users = [];
  for (var r = 1; r < values.length; r++) {
    var email = normalizeEmail_(values[r][0]);
    if (!email) continue;
    var activeRaw = String(values[r][3] === '' ? 'TRUE' : values[r][3]).toUpperCase();
    users.push({
      rowIndex: r + 1,
      email: email,
      name: String(values[r][1] || '').trim(),
      role: String(values[r][2] || 'facilitator').trim().toLowerCase() === 'admin' ? 'admin' : 'facilitator',
      active: activeRaw !== 'FALSE' && activeRaw !== 'NO' && activeRaw !== '0',
      salt: String(values[r][4] || '').trim(),
      passwordHash: String(values[r][5] || '').trim(),
      createdAt: formatCellDate_(values[r][6]),
      updatedAt: formatCellDate_(values[r][7]),
      lastLoginAt: formatCellDate_(values[r][8]),
    });
  }
  return users;
}

function findUserByEmail_(email) {
  var target = normalizeEmail_(email);
  var users = readUsers_();
  for (var i = 0; i < users.length; i++) {
    if (users[i].email === target) return users[i];
  }
  return null;
}

function upsertUserInternal_(email, name, role, active, plainPassword) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(VV_TABS.USERS);
  if (!sheet) {
    setupDatabase();
    sheet = ss.getSheetByName(VV_TABS.USERS);
  }
  var now = nowIst_();
  var existing = findUserByEmail_(email);

  var salt = existing ? existing.salt : '';
  var passwordHash = existing ? existing.passwordHash : '';
  if (plainPassword) {
    salt = generateSaltHex_();
    passwordHash = hashPassword_(plainPassword, salt);
  } else if (!existing) {
    throw makeError_('VALIDATION_ERROR', 'Set an initial password (min 6 characters) for new users.');
  }

  var rowValues = [
    email,
    safeCell_(name),
    role,
    active ? 'TRUE' : 'FALSE',
    salt,
    passwordHash,
    existing ? existing.createdAt : now,
    now,
    existing ? existing.lastLoginAt : '',
  ];

  if (existing) {
    sheet.getRange(existing.rowIndex, 1, 1, VV_USER_HEADERS.length).setValues([rowValues]);
  } else {
    var nextRow = sheet.getLastRow() + 1;
    sheet.getRange(nextRow, 5, 1, 2).setNumberFormat('@');
    sheet.getRange(nextRow, 7, 1, 3).setNumberFormat('@');
    sheet.getRange(nextRow, 1, 1, VV_USER_HEADERS.length).setValues([rowValues]);
  }

  return {
    email: email,
    name: name,
    role: role,
    active: active,
    salt: salt,
    passwordHash: passwordHash,
    createdAt: rowValues[6],
    updatedAt: rowValues[7],
    lastLoginAt: rowValues[8],
  };
}

function updateUserLastLogin_(email) {
  var existing = findUserByEmail_(email);
  if (!existing) return;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(VV_TABS.USERS);
  sheet.getRange(existing.rowIndex, 9).setNumberFormat('@').setValue(nowIst_());
}

function publicUser_(u) {
  return {
    email: u.email,
    name: u.name,
    role: u.role,
    active: u.active,
    hasPassword: Boolean(u.passwordHash),
    createdAt: u.createdAt || '',
    lastLoginAt: u.lastLoginAt || '',
  };
}

function getSettingsMap_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(VV_TABS.SETTINGS);
  var map = {};
  if (!sheet || sheet.getLastRow() < 2) return map;
  var rows = sheet.getDataRange().getValues();
  for (var r = 1; r < rows.length; r++) {
    var key = String(rows[r][0] || '').trim();
    if (key) map[key] = String(rows[r][1] || '').trim();
  }
  return map;
}

function getDriveMasterFolderId_(settings) {
  var fromSheet = settings && settings.DRIVE_MASTER_FOLDER_ID ? String(settings.DRIVE_MASTER_FOLDER_ID).trim() : '';
  if (fromSheet) return parseFolderId_(fromSheet);
  var fromProps = PropertiesService.getScriptProperties().getProperty('DRIVE_MASTER_FOLDER_ID') || '';
  return parseFolderId_(fromProps);
}

function parseFolderId_(input) {
  var raw = String(input || '').trim();
  if (!raw) return '';
  var match = /\/folders\/([a-zA-Z0-9-_]{10,})/.exec(raw);
  return match && match[1] ? match[1] : raw;
}

function generateNextSubmissionId_(sheet, recordDate) {
  var compactDate = recordDate.replace(/-/g, '');
  var prefix = 'VV-' + compactDate + '-';
  var lastRow = sheet.getLastRow();
  var maxSeq = 0;
  if (lastRow >= 2) {
    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      var id = String(ids[i][0] || '').trim();
      if (id.indexOf(prefix) === 0) {
        var seq = Number(id.slice(prefix.length));
        if (Number.isInteger(seq) && seq > maxSeq) maxSeq = seq;
      }
    }
  }
  var next = String(maxSeq + 1);
  while (next.length < 3) next = '0' + next;
  return prefix + next;
}

function rowToRecord_(row) {
  var linksRaw = String(row[14] || '').trim();
  var attachmentLinks = linksRaw
    ? linksRaw.split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean)
    : [];
  return {
    submissionId: String(row[0] || '').trim(),
    recordDate: formatCellDateOnly_(row[1]),
    facilitatorName: String(row[2] || '').trim(),
    facilitatorEmail: normalizeEmail_(row[3]),
    district: String(row[4] || '').trim(),
    schoolName: String(row[5] || '').trim(),
    udiseCode: String(row[6] || '').trim(),
    activityType: String(row[7] || '').trim(),
    gradeClass: String(row[8] || '').trim(),
    participants: Number(row[9] || 0),
    language: String(row[10] || '').trim(),
    summary: String(row[11] || '').trim(),
    followUpNeeded: String(row[12] || 'No').trim() === 'Yes' ? 'Yes' : 'No',
    followUpDetails: String(row[13] || '').trim(),
    attachmentLinks: attachmentLinks,
    externalLink: String(row[15] || '').trim(),
    submittedAtIst: formatCellDate_(row[16]),
    status: String(row[17] || 'SUBMITTED').trim() || 'SUBMITTED',
    clientSubmissionKey: String(row[18] || '').trim(),
  };
}

function safeCell_(val) {
  var str = String(val === undefined || val === null ? '' : val).trim();
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail_(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

function nowIst_() {
  return Utilities.formatDate(new Date(), VV_TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

function formatCellDateOnly_(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, VV_TIMEZONE, 'yyyy-MM-dd');
  }
  var s = String(val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

function formatCellDate_(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, VV_TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  }
  return String(val || '').trim();
}
