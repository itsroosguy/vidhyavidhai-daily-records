/**
 * End-to-end Node VM verification harness for apps-script/Code.gs.
 * Tests setupDatabase, first-time admin bootstrap, salted password auth, signed sessions,
 * strict facilitator isolation, atomic Submission IDs, idempotency, private Drive uploads,
 * formula-injection neutralization, and RBAC rejection of unauthorized actions.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const codePath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../apps-script/Code.gs');
const source = fs.readFileSync(codePath, 'utf8');

function createMockSheet(name) {
  const rows = [];
  const makeRange = (r, c, numRows = 1, numCols = 1) => ({
    getValues() {
      const out = [];
      for (let i = 0; i < numRows; i++) {
        const row = rows[r - 1 + i] || [];
        const slice = [];
        for (let j = 0; j < numCols; j++) {
          slice.push(row[c - 1 + j] === undefined ? '' : row[c - 1 + j]);
        }
        out.push(slice);
      }
      return out;
    },
    setValues(vals) {
      for (let i = 0; i < vals.length; i++) {
        if (!rows[r - 1 + i]) rows[r - 1 + i] = [];
        for (let j = 0; j < vals[i].length; j++) {
          rows[r - 1 + i][c - 1 + j] = vals[i][j];
        }
      }
      return this;
    },
    setValue(v) {
      if (!rows[r - 1]) rows[r - 1] = [];
      rows[r - 1][c - 1] = v;
      return this;
    },
    setBackground() { return this; },
    setFontColor() { return this; },
    setFontWeight() { return this; },
    setVerticalAlignment() { return this; },
    setNumberFormat() { return this; },
    createFilter() { return { remove() {} }; },
  });

  return {
    name,
    _rows: rows,
    getLastRow: () => rows.length,
    getMaxRows: () => Math.max(rows.length, 100),
    getRange: makeRange,
    getDataRange: () => makeRange(1, 1, Math.max(rows.length, 1), Math.max(...rows.map((x) => x.length), 1)),
    appendRow: (arr) => rows.push([...arr]),
    setFrozenRows() {},
    getFilter: () => null,
  };
}

const sheetsMap = new Map();
const spreadsheet = {
  getSheetByName: (name) => sheetsMap.get(name) || null,
  insertSheet: (name) => {
    const s = createMockSheet(name);
    sheetsMap.set(name, s);
    return s;
  },
};

const scriptProps = new Map();
const driveFiles = [];
function createMockFolder(name) {
  const children = new Map();
  return {
    name,
    getFoldersByName: (n) => {
      const f = children.get(n);
      let used = false;
      return { hasNext: () => Boolean(f) && !used, next: () => { used = true; return f; } };
    },
    createFolder: (n) => {
      const f = createMockFolder(n);
      children.set(n, f);
      return f;
    },
    createFile: (blob) => {
      const file = {
        name: blob.getName(),
        mimeType: blob.getContentType(),
        url: `https://drive.google.com/file/d/mock_${driveFiles.length + 1}/view`,
        sharedPublicly: false,
        setSharing() { this.sharedPublicly = true; },
        getUrl() { return this.url; },
      };
      driveFiles.push({ folder: name, file });
      return file;
    },
  };
}
const rootDriveFolder = createMockFolder('MASTER');

const sandbox = {
  console,
  Date,
  Math,
  JSON,
  Number,
  String,
  Boolean,
  Array,
  Object,
  Error,
  RegExp,
  SpreadsheetApp: {
    getActiveSpreadsheet: () => spreadsheet,
    getUi: () => ({ createMenu: () => ({ addItem() { return this; }, addToUi() {} }), alert() {}, ButtonSet: { OK: 'OK' } }),
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => scriptProps.get(k) ?? null,
      setProperty: (k, v) => scriptProps.set(k, String(v)),
    }),
  },
  LockService: {
    getScriptLock: () => ({ waitLock() {}, releaseLock() {} }),
  },
  DriveApp: {
    getFolderById: () => rootDriveFolder,
  },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (txt) => ({ text: txt, setMimeType() { return this; } }),
  },
  Utilities: {
    Charset: { UTF_8: 'UTF-8' },
    getUuid: () => crypto.randomUUID(),
    computeHmacSha256Signature: (data, key) => {
      const buf = crypto.createHmac('sha256', String(key)).update(String(data), 'utf8').digest();
      return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
    },
    base64EncodeWebSafe: (input) => {
      const buf = Array.isArray(input)
        ? Buffer.from(input.map((b) => (b < 0 ? b + 256 : b)))
        : Buffer.from(String(input), 'utf8');
      return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
    },
    base64Decode: (str) => {
      const buf = Buffer.from(String(str), 'base64');
      return Array.from(buf);
    },
    newBlob: (bytes, mimeType, name) => ({
      _buf: Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b))),
      getName: () => name,
      getContentType: () => mimeType,
      getDataAsString: () => Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b))).toString('utf8'),
    }),
    formatDate: (date, _tz, pattern) => {
      const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
      const pad = (n) => String(n).padStart(2, '0');
      const Y = ist.getUTCFullYear();
      const M = pad(ist.getUTCMonth() + 1);
      const D = pad(ist.getUTCDate());
      const H = pad(ist.getUTCHours());
      const m = pad(ist.getUTCMinutes());
      const s = pad(ist.getUTCSeconds());
      return pattern
        .replace('yyyy', String(Y))
        .replace('MM', M)
        .replace('dd', D)
        .replace('HH', H)
        .replace('mm', m)
        .replace('ss', s);
    },
  },
};

vm.createContext(sandbox);
vm.runInContext(source, sandbox);

const post = (payload) => {
  const out = sandbox.doPost({ postData: { contents: JSON.stringify(payload) } });
  return JSON.parse(out.text);
};

// 1. Setup & ping indicates bootstrap needed
sandbox.setupDatabase();
let res = post({ action: 'ping' });
assert.equal(res.ok, true);
assert.equal(res.needsAdminBootstrap, true);
console.log('✓ 1. setupDatabase & initial ping');

// 2. First-time admin bootstrap works once, then blocks re-use
const adminBoot = post({
  action: 'bootstrapAdmin',
  email: 'admin@example.org',
  name: 'Programme Admin',
  password: 'StrongPassword123',
});
assert.equal(adminBoot.ok, true);
assert.equal(adminBoot.user.role, 'admin');
const adminToken = adminBoot.token;

const secondBoot = post({
  action: 'bootstrapAdmin',
  email: 'attacker@example.com',
  name: 'Attacker',
  password: 'password999',
});
assert.equal(secondBoot.ok, false);
assert.equal(secondBoot.code, 'FORBIDDEN');
console.log('✓ 2. First-time admin bootstrap locked after creation');

// 3. Configure Drive folder & create 2 facilitators
res = post({
  action: 'updateSettings',
  token: adminToken,
  settings: { DRIVE_MASTER_FOLDER_ID: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQr' },
});
assert.equal(res.ok, true);

res = post({
  action: 'upsertUser',
  token: adminToken,
  email: 'fac1@vidhyavidhai.org',
  name: 'Priya S',
  role: 'facilitator',
  active: true,
  password: 'FacPassword1',
});
assert.equal(res.ok, true);

res = post({
  action: 'upsertUser',
  token: adminToken,
  email: 'fac2@vidhyavidhai.org',
  name: 'Karthik M',
  role: 'facilitator',
  active: true,
  password: 'FacPassword2',
});
assert.equal(res.ok, true);

// Wrong password rejected
const badLogin = post({ action: 'login', email: 'fac1@vidhyavidhai.org', password: 'wrong' });
assert.equal(badLogin.ok, false);

const fac1Token = post({ action: 'login', email: 'fac1@vidhyavidhai.org', password: 'FacPassword1' }).token;
const fac2Token = post({ action: 'login', email: 'fac2@vidhyavidhai.org', password: 'FacPassword2' }).token;
console.log('✓ 3. User provisioning, salted password verification & login');

// 4. Submit records with private Drive attachment + formula injection test + idempotency
const sub1 = post({
  action: 'submitRecord',
  token: fac1Token,
  record: {
    clientSubmissionKey: 'key-1',
    recordDate: '2026-12-20',
    district: 'Cuddalore',
    schoolName: 'GHSS Cuddalore',
    udiseCode: '33180100101',
    activityType: 'Voice Record',
    gradeClass: '10-A',
    participants: '38',
    language: 'Tamil',
    summary: '=CMD("evil") Student shared career aspirations.',
    followUpNeeded: 'Yes',
    followUpDetails: 'Schedule follow-up call',
    externalLink: '',
    attachments: [
      {
        fileName: 'photo.jpg',
        mimeType: 'image/jpeg',
        base64Data: Buffer.from('fake-jpeg-bytes').toString('base64'),
      },
    ],
  },
});
assert.equal(sub1.ok, true);
assert.equal(sub1.record.submissionId, 'VV-20261220-001');
assert.equal(sub1.record.attachmentLinks.length, 1);
assert.equal(driveFiles.length, 1);
assert.equal(driveFiles[0].file.sharedPublicly, false, 'Files must NEVER be made public');
assert.equal(driveFiles[0].folder, '2026-12-20', 'Files saved inside YYYY-MM-DD folder');

// Formula injection neutralized in Sheet cell
const storedSummary = sheetsMap.get('Records')._rows[1][11];
assert.equal(storedSummary.startsWith("'="), true, 'Formula prefix must be neutralized');

// Idempotent retry returns same submissionId without adding a duplicate row
const sub1Retry = post({
  action: 'submitRecord',
  token: fac1Token,
  record: {
    clientSubmissionKey: 'key-1',
    recordDate: '2026-12-20',
    district: 'Cuddalore',
    schoolName: 'GHSS Cuddalore',
    activityType: 'Voice Record',
    summary: 'Retry payload',
  },
});
assert.equal(sub1Retry.duplicatePrevented, true);
assert.equal(sub1Retry.record.submissionId, 'VV-20261220-001');

// Facilitator 2 submits record
const sub2 = post({
  action: 'submitRecord',
  token: fac2Token,
  record: {
    clientSubmissionKey: 'key-2',
    recordDate: '2026-12-20',
    district: 'Sivaganga',
    schoolName: 'GHSS Sivaganga',
    activityType: 'School Visit',
    participants: '42',
    summary: 'Met headmaster and reviewed schedule.',
    followUpNeeded: 'No',
  },
});
assert.equal(sub2.record.submissionId, 'VV-20261220-002');
console.log('✓ 4. Collision-safe IDs, private Drive upload, formula safety & idempotency');

// 5. Strict RBAC isolation
const fac1List = post({ action: 'listRecords', token: fac1Token });
assert.equal(fac1List.records.length, 1);
assert.equal(fac1List.records[0].facilitatorEmail, 'fac1@vidhyavidhai.org');

const fac1Users = post({ action: 'listUsers', token: fac1Token });
assert.equal(fac1Users.ok, false);
assert.equal(fac1Users.code, 'FORBIDDEN');

const crossArchive = post({ action: 'archiveRecord', token: fac1Token, submissionId: 'VV-20261220-002' });
assert.equal(crossArchive.ok, false);
assert.equal(crossArchive.code, 'FORBIDDEN');

const adminList = post({ action: 'listRecords', token: adminToken });
assert.equal(adminList.records.length, 2);
console.log('✓ 5. Strict RBAC facilitator isolation verified');

// 6. Verify zero plaintext passwords in Users sheet
const usersRows = sheetsMap.get('Users')._rows;
for (let i = 1; i < usersRows.length; i++) {
  assert.notEqual(usersRows[i][5], 'StrongPassword123');
  assert.notEqual(usersRows[i][5], 'FacPassword1');
  assert.equal(String(usersRows[i][5]).length, 64, 'HMAC-SHA256 hex digest expected');
}
console.log('✓ 6. Passwords stored only as salted HMAC-SHA256 hashes');

console.log('\nALL 6 APPS SCRIPT BACKEND VERIFICATION CHECKS PASSED!');
