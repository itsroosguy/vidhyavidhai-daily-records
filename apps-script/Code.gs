/**
 * One Millennials Voice · Daily Records — Google Apps Script Backend
 *
 * Clean 7-field daily voice recording collector + per-facilitator private Google Drive uploads
 * (up to 25 files per submission, automatically placed in a YYYY-MM-DD subfolder inside each
 * facilitator's unique Drive folder).
 *
 * Zero OAuth Playground, zero 7-day token expiry, zero custom-domain block.
 *
 * "Records" tab columns (13):
 *   1. Submission ID (OMV-YYYYMMDD-001)
 *   2. Date (YYYY-MM-DD)
 *   3. Facilitator Name (auto-filled from login)
 *   4. Facilitator Email (auto-filled from login)
 *   5. District (Nagapattinam | Cuddalore | Sivagangai)
 *   6. Duration (HH:MM)
 *   7. No. of Voice Recordings Collected
 *   8. Remarks
 *   9. Submitted Date (IST) (auto-fixed server-side)
 *  10. Status (SUBMITTED | ARCHIVED)
 *  11. Client Submission Key (idempotency)
 *  12. Upload Folder Link (facilitator's YYYY-MM-DD Drive folder URL)
 *  13. Uploaded Files (count uploaded, max 25)
 *
 * "Users" tab columns (10):
 *   1. Email
 *   2. Name
 *   3. Role (admin | facilitator)
 *   4. Active (TRUE | FALSE)
 *   5. Salt
 *   6. Password Hash
 *   7. Created At (IST)
 *   8. Updated At (IST)
 *   9. Last Login (IST)
 *  10. Drive Folder Link (unique Google Drive folder URL or ID for this user)
 */

var VV_TIMEZONE = 'Asia/Kolkata';
var VV_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
var VV_HASH_ROUNDS = 500;
var VV_MAX_FILES_PER_RECORD = 25;
var VV_MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB per file

var VV_TABS = {
  RECORDS: 'Records',
  USERS: 'Users',
  SETTINGS: 'Settings',
};

var VV_ALLOWED_DISTRICTS = ['Nagapattinam', 'Cuddalore', 'Sivagangai'];

var VV_RECORD_HEADERS = [
  'Submission ID',
  'Date',
  'Facilitator Name',
  'Facilitator Email',
  'District',
  'Duration (HH:MM)',
  'No. of Voice Recordings Collected',
  'Remarks',
  'Submitted Date (IST)',
  'Status',
  'Client Submission Key',
  'Upload Folder Link',
  'Uploaded Files',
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
  'Drive Folder Link',
];

var VV_SETTINGS_HEADERS = ['Key', 'Value', 'Description'];

// Immutable Super Admin SHA-256 email hash (keeps personal email out of public repo).
var VV_PROTECTED_SUPER_ADMIN_HASHES = [
  '73b3a25464eeeb9ebc7f29514d2843854cfc55dc6b060458f8d1a060ef6e3fbe',
];

var VV_ALLOWED_EXTENSIONS = [
  'mp3', 'm4a', 'wav', 'ogg', 'opus', 'aac', '3gp', 'amr', 'wma', 'flac', 'webm',
  'mp4', 'mov', 'mkv', 'avi',
  'jpg', 'jpeg', 'png', 'webp', 'heic', 'gif',
  'pdf', 'doc', 'docx', 'txt', 'csv', 'xls', 'xlsx',
];

/* -------------------------------------------------------------------------- */
/* Sheet Menu & One-Time Setup                                                */
/* -------------------------------------------------------------------------- */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('One Millennials Voice')
    .addItem('1. Setup / Repair Database Tabs', 'setupDatabase')
    .addItem('2. Check Health & Counts', 'showHealthDialog')
    .addToUi();
}

function setupDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Open this script from inside your target Google Sheet (Extensions -> Apps Script).');
  }

  ensureTab_(ss, VV_TABS.RECORDS, VV_RECORD_HEADERS, [1, 2, 4, 6, 9, 11]);
  ensureTab_(ss, VV_TABS.USERS, VV_USER_HEADERS, [1, 2, 3, 5, 6, 7, 8, 9, 10]);
  var settingsSheet = ensureTab_(ss, VV_TABS.SETTINGS, VV_SETTINGS_HEADERS, [1, 2]);

  seedDefaultSettings_(settingsSheet);
  getSessionSecret_();

  return {
    ok: true,
    tabs: [VV_TABS.RECORDS, VV_TABS.USERS, VV_TABS.SETTINGS],
    message: 'Database tabs ready.',
  };
}

function showHealthDialog() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var recCount = Math.max(0, ((ss.getSheetByName(VV_TABS.RECORDS) && ss.getSheetByName(VV_TABS.RECORDS).getLastRow()) || 1) - 1);
  var userCount = Math.max(0, ((ss.getSheetByName(VV_TABS.USERS) && ss.getSheetByName(VV_TABS.USERS).getLastRow()) || 1) - 1);
  SpreadsheetApp.getUi().alert(
    'One Millennials Voice · Daily Records',
    'Records: ' + recCount + '\nUsers: ' + userCount + '\nMax files per record: ' + VV_MAX_FILES_PER_RECORD + '\nTime zone: ' + VV_TIMEZONE,
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function ensureTab_(ss, name, headers, textColIndexes1Based) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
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
  if (!existingKeys.PROGRAMME_NAME) {
    settingsSheet.appendRow(['PROGRAMME_NAME', 'One Millennials Voice · Daily Records', 'Display name shown in the web app']);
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
      case 'uploadAttachment':
        return jsonResponse_(handleUploadAttachment_(body));
      case 'listRecords':
        return jsonResponse_(handleListRecords_(body));
      case 'archiveRecord':
        return jsonResponse_(handleArchiveRecord_(body));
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

function isProtectedSuperAdmin_(email) {
  var norm = normalizeEmail_(email);
  if (!norm) return false;
  var digestBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, norm, Utilities.Charset.UTF_8);
  var hex = bytesToHex_(digestBytes);
  return VV_PROTECTED_SUPER_ADMIN_HASHES.indexOf(hex) !== -1;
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
    service: 'one-millennials-voice',
    timezone: VV_TIMEZONE,
    programmeName: settings.PROGRAMME_NAME || 'One Millennials Voice · Daily Records',
    recordCount: recSheet ? Math.max(0, recSheet.getLastRow() - 1) : 0,
    userCount: users.length,
    maxFilesPerRecord: VV_MAX_FILES_PER_RECORD,
    maxFileSizeMb: Math.round(VV_MAX_FILE_BYTES / (1024 * 1024)),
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

    var user = upsertUserInternal_(email, name, 'admin', true, password, '');
    var token = createSessionToken_(user);
    return { ok: true, token: token, user: publicUser_(user) };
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
  return { ok: true, token: token, user: publicUser_(user) };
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
  upsertUserInternal_(user.email, user.name, user.role, user.active, newPassword, undefined);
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
  var duration = String(payload.duration || '').trim();
  var voiceCountRaw = String(payload.voiceCount === undefined || payload.voiceCount === null ? '' : payload.voiceCount).trim();
  var remarks = String(payload.remarks || '').trim();
  var clientKey = String(payload.clientSubmissionKey || '').trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(recordDate)) {
    throw makeError_('VALIDATION_ERROR', 'Date must be in YYYY-MM-DD format.');
  }
  if (VV_ALLOWED_DISTRICTS.indexOf(district) === -1) {
    throw makeError_('VALIDATION_ERROR', 'Select Nagapattinam, Cuddalore, or Sivagangai.');
  }
  if (!/^\d{1,2}:[0-5]\d$/.test(duration)) {
    throw makeError_('VALIDATION_ERROR', 'Enter duration as HH:MM (for example 00:45 or 01:30).');
  }
  var dParts = duration.split(':');
  duration = (dParts[0].length === 1 ? '0' + dParts[0] : dParts[0]) + ':' + dParts[1];

  var voiceCount = Number(voiceCountRaw);
  if (voiceCountRaw === '' || !Number.isInteger(voiceCount) || voiceCount < 0 || voiceCount > 10000) {
    throw makeError_('VALIDATION_ERROR', 'No. of Voice Recordings Collected must be a whole number (0–10000).');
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

    if (clientKey && sheet.getLastRow() >= 2) {
      var existingValues = sheet.getDataRange().getValues();
      for (var r = 1; r < existingValues.length; r++) {
        if (String(existingValues[r][10] || '').trim() === clientKey) {
          return {
            ok: true,
            duplicatePrevented: true,
            record: rowToRecord_(existingValues[r]),
          };
        }
      }
    }

    var submittedAt = nowIst_();
    var submissionId = generateNextSubmissionId_(sheet, recordDate);

    var row = [
      submissionId,
      recordDate,
      safeCell_(user.name),
      user.email,
      district,
      duration,
      voiceCount,
      safeCell_(remarks),
      submittedAt,
      'SUBMITTED',
      clientKey,
      '', // Upload Folder Link (populated as files upload)
      0,  // Uploaded Files count
    ];

    var targetRow = sheet.getLastRow() + 1;
    sheet.getRange(targetRow, 1, 1, 2).setNumberFormat('@');
    sheet.getRange(targetRow, 6).setNumberFormat('@');
    sheet.getRange(targetRow, 9).setNumberFormat('@');
    sheet.getRange(targetRow, 11).setNumberFormat('@');
    sheet.getRange(targetRow, 1, 1, VV_RECORD_HEADERS.length).setValues([row]);

    return { ok: true, record: rowToRecord_(row) };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Uploads ONE file at a time into the logged-in user's unique Google Drive folder
 * inside a subfolder named strictly as the record's Date (YYYY-MM-DD).
 * Files are NEVER made public. Max 25 files per submission, max 20 MB per file.
 */
function handleUploadAttachment_(body) {
  var user = verifySession_(body.token);
  var submissionId = String(body.submissionId || '').trim();
  var fileObj = body.file || {};
  var fileName = String(fileObj.fileName || 'recording').replace(/[^\w.\- ()]+/g, '_').trim().slice(0, 100);
  var mimeType = String(fileObj.mimeType || 'application/octet-stream').toLowerCase();
  var base64Data = String(fileObj.base64Data || '');

  if (!submissionId) {
    throw makeError_('VALIDATION_ERROR', 'Submission ID is required for upload.');
  }
  if (!base64Data) {
    throw makeError_('VALIDATION_ERROR', 'File data is empty for ' + fileName + '.');
  }

  var ext = fileName.indexOf('.') >= 0 ? fileName.split('.').pop().toLowerCase() : '';
  if (ext && VV_ALLOWED_EXTENSIONS.indexOf(ext) === -1) {
    throw makeError_('VALIDATION_ERROR', 'Unsupported file type: .' + ext);
  }

  var folderId = parseFolderId_(user.driveFolderUrl);
  if (!folderId) {
    throw makeError_(
      'DRIVE_FOLDER_MISSING',
      'No Google Drive folder is linked to your account yet. Ask your administrator to add your Drive folder link in Users.'
    );
  }

  var bytes = Utilities.base64Decode(base64Data);
  if (bytes.length > VV_MAX_FILE_BYTES) {
    var mb = Math.round(VV_MAX_FILE_BYTES / (1024 * 1024));
    throw makeError_('FILE_TOO_LARGE', fileName + ' exceeds ' + mb + ' MB.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(VV_TABS.RECORDS);
    if (!sheet || sheet.getLastRow() < 2) {
      throw makeError_('NOT_FOUND', 'Record ' + submissionId + ' not found.');
    }

    var values = sheet.getDataRange().getValues();
    var targetRowIdx = -1;
    var rowData = null;
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][0] || '').trim() === submissionId) {
        targetRowIdx = r + 1;
        rowData = values[r];
        break;
      }
    }
    if (targetRowIdx === -1) {
      throw makeError_('NOT_FOUND', 'Record ' + submissionId + ' not found.');
    }

    var ownerEmail = normalizeEmail_(rowData[3]);
    if (user.role !== 'admin' && ownerEmail !== user.email) {
      throw makeError_('FORBIDDEN', 'You can only upload files to your own submission.');
    }

    var currentCount = Number(rowData[12] || 0);
    if (currentCount >= VV_MAX_FILES_PER_RECORD) {
      throw makeError_('MAX_FILES_REACHED', 'Maximum ' + VV_MAX_FILES_PER_RECORD + ' files already uploaded for this entry.');
    }

    var recordDate = formatCellDateOnly_(rowData[1]) || Utilities.formatDate(new Date(), VV_TIMEZONE, 'yyyy-MM-dd');
    var rootFolder = DriveApp.getFolderById(folderId);
    var dateFolder = getOrCreateSubfolder_(rootFolder, recordDate);

    var blob = Utilities.newBlob(bytes, mimeType, fileName);
    var createdFile = dateFolder.createFile(blob);
    // Deliberately NEVER call setSharing() — stays private in the facilitator's folder!

    var folderUrl = dateFolder.getUrl();
    var nextCount = currentCount + 1;
    sheet.getRange(targetRowIdx, 12).setValue(folderUrl);
    sheet.getRange(targetRowIdx, 13).setValue(nextCount);

    return {
      ok: true,
      submissionId: submissionId,
      fileName: fileName,
      fileUrl: createdFile.getUrl(),
      uploadFolderUrl: folderUrl,
      uploadedCount: nextCount,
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
        sheet.getRange(r + 1, 10).setValue('ARCHIVED');
        return { ok: true, submissionId: submissionId };
      }
    }
    throw makeError_('NOT_FOUND', 'Record not found.');
  } finally {
    lock.releaseLock();
  }
}

/* -------------------------------------------------------------------------- */
/* Users & Settings Handlers                                                  */
/* -------------------------------------------------------------------------- */

function handleListUsers_(body) {
  requireAdmin_(body.token);
  return { ok: true, users: readUsers_().map(publicUser_) };
}

function handleUpsertUser_(body) {
  var actor = requireAdmin_(body.token);
  var email = normalizeEmail_(body.email);
  var name = String(body.name || '').trim();
  var role = String(body.role || 'facilitator').trim() === 'admin' ? 'admin' : 'facilitator';
  var active = body.active !== false;
  var password = body.password ? String(body.password) : '';
  var driveFolderUrl = body.driveFolderUrl !== undefined ? String(body.driveFolderUrl).trim() : undefined;

  if (!isValidEmail_(email)) {
    throw makeError_('VALIDATION_ERROR', 'Enter a valid email address.');
  }
  if (!name) {
    throw makeError_('VALIDATION_ERROR', 'Enter a full name.');
  }
  if (password && password.length < 6) {
    throw makeError_('VALIDATION_ERROR', 'Password must be at least 6 characters.');
  }
  if (driveFolderUrl && !parseFolderId_(driveFolderUrl)) {
    throw makeError_('VALIDATION_ERROR', 'Enter a valid Google Drive folder URL or ID.');
  }

  // Immutable Super Admin lock: no one can demote, disable, or reset her password.
  if (isProtectedSuperAdmin_(email)) {
    if (role !== 'admin') {
      throw makeError_('FORBIDDEN', 'Super Admin role cannot be changed or removed.');
    }
    if (!active) {
      throw makeError_('FORBIDDEN', 'Super Admin account cannot be disabled.');
    }
    if (password && actor.email !== email) {
      throw makeError_('FORBIDDEN', 'Only the Super Admin can change her own password.');
    }
    role = 'admin';
    active = true;
  }

  var user = upsertUserInternal_(email, name, role, active, password, driveFolderUrl);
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
    var driveFolderUrl = item.driveFolderUrl ? String(item.driveFolderUrl).trim() : '';
    if (!isValidEmail_(email)) {
      skipped++;
      continue;
    }
    var existing = findUserByEmail_(email);
    if (existing && existing.passwordHash) {
      // Update drive folder URL if missing on existing user
      if (driveFolderUrl && !existing.driveFolderUrl) {
        upsertUserInternal_(existing.email, existing.name, existing.role, existing.active, '', driveFolderUrl);
      }
      skipped++;
      continue;
    }
    upsertUserInternal_(email, name, role, true, defaultPassword, driveFolderUrl);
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
  var rows = sheet.getDataRange().getValues();
  if (updates.PROGRAMME_NAME !== undefined) {
    var val = String(updates.PROGRAMME_NAME).trim();
    var found = false;
    for (var r = 1; r < rows.length; r++) {
      if (String(rows[r][0] || '').trim() === 'PROGRAMME_NAME') {
        sheet.getRange(r + 1, 2).setNumberFormat('@').setValue(val);
        found = true;
        break;
      }
    }
    if (!found) {
      sheet.appendRow(['PROGRAMME_NAME', val, '']);
    }
  }
  return { ok: true, settings: getSettingsMap_() };
}

/* -------------------------------------------------------------------------- */
/* Internal Helpers                                                           */
/* -------------------------------------------------------------------------- */

function getOrCreateSubfolder_(parent, name) {
  var iter = parent.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parent.createFolder(name);
}

function parseFolderId_(input) {
  var raw = String(input || '').trim();
  if (!raw) return '';
  var match = /\/folders\/([a-zA-Z0-9-_]{10,})/.exec(raw);
  if (match && match[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{15,100}$/.test(raw)) return raw;
  return '';
}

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
    var isSuper = isProtectedSuperAdmin_(email);
    users.push({
      rowIndex: r + 1,
      email: email,
      name: String(values[r][1] || '').trim(),
      role: isSuper ? 'admin' : (String(values[r][2] || 'facilitator').trim().toLowerCase() === 'admin' ? 'admin' : 'facilitator'),
      active: isSuper ? true : (activeRaw !== 'FALSE' && activeRaw !== 'NO' && activeRaw !== '0'),
      isSuperAdmin: isSuper,
      salt: String(values[r][4] || '').trim(),
      passwordHash: String(values[r][5] || '').trim(),
      createdAt: formatCellDate_(values[r][6]),
      updatedAt: formatCellDate_(values[r][7]),
      lastLoginAt: formatCellDate_(values[r][8]),
      driveFolderUrl: String(values[r][9] || '').trim(),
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

function upsertUserInternal_(email, name, role, active, plainPassword, driveFolderUrl) {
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

  var finalDriveUrl = driveFolderUrl !== undefined
    ? String(driveFolderUrl).trim()
    : (existing ? existing.driveFolderUrl : '');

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
    finalDriveUrl,
  ];

  if (existing) {
    sheet.getRange(existing.rowIndex, 1, 1, VV_USER_HEADERS.length).setValues([rowValues]);
  } else {
    var nextRow = sheet.getLastRow() + 1;
    sheet.getRange(nextRow, 5, 1, 2).setNumberFormat('@');
    sheet.getRange(nextRow, 7, 1, 4).setNumberFormat('@');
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
    driveFolderUrl: finalDriveUrl,
  };
}

function updateUserLastLogin_(email) {
  var existing = findUserByEmail_(email);
  if (!existing) return;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(VV_TABS.USERS);
  sheet.getRange(existing.rowIndex, 9).setNumberFormat('@').setValue(nowIst_());
}

function publicUser_(u) {
  var isSuper = Boolean(u.isSuperAdmin || isProtectedSuperAdmin_(u.email));
  return {
    email: u.email,
    name: u.name,
    role: isSuper ? 'admin' : u.role,
    active: isSuper ? true : u.active,
    isSuperAdmin: isSuper,
    hasPassword: Boolean(u.passwordHash),
    driveFolderUrl: u.driveFolderUrl || '',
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

function generateNextSubmissionId_(sheet, recordDate) {
  var compactDate = recordDate.replace(/-/g, '');
  var prefix = 'OMV-' + compactDate + '-';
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
  return {
    submissionId: String(row[0] || '').trim(),
    recordDate: formatCellDateOnly_(row[1]),
    facilitatorName: String(row[2] || '').trim(),
    facilitatorEmail: normalizeEmail_(row[3]),
    district: String(row[4] || '').trim(),
    duration: String(row[5] || '').trim() || '00:00',
    voiceCount: Number(row[6] || 0),
    remarks: String(row[7] || '').trim(),
    submittedAtIst: formatCellDate_(row[8]),
    status: String(row[9] || 'SUBMITTED').trim() || 'SUBMITTED',
    clientSubmissionKey: String(row[10] || '').trim(),
    uploadFolderUrl: String(row[11] || '').trim(),
    uploadedFiles: Number(row[12] || 0),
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
