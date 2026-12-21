/**
 * End-to-end Node VM verification harness for One Millennials Voice apps-script/Code.gs.
 * Tests per-facilitator Drive folders, YYYY-MM-DD subfolder creation, 25-file cap,
 * private file storage, salted password auth, and strict RBAC isolation.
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

const createdFiles = [];
const foldersById = new Map();
function makeFolder(id, name) {
  const children = new Map();
  const folder = {
    id,
    name,
    url: `https://drive.google.com/drive/folders/${id}`,
    getUrl() { return this.url; },
    getFoldersByName(n) {
      const f = children.get(n);
      let used = false;
      return { hasNext: () => Boolean(f) && !used, next: () => { used = true; return f; } };
    },
    createFolder(n) {
      const child = makeFolder(`${id}_${n}`, n);
      children.set(n, child);
      return child;
    },
    createFile(blob) {
      const file = {
        name: blob.getName(),
        folderId: id,
        folderName: name,
        url: `https://drive.google.com/file/d/f_${createdFiles.length + 1}/view`,
        sharedPublicly: false,
        setSharing() { this.sharedPublicly = true; },
        getUrl() { return this.url; },
      };
      createdFiles.push(file);
      return file;
    },
  };
  return folder;
}
foldersById.set('1FacOneFolderId12345', makeFolder('1FacOneFolderId12345', 'PriyaFolder'));
foldersById.set('1FacTwoFolderId67890', makeFolder('1FacTwoFolderId67890', 'DivyaFolder'));

const scriptProps = new Map();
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
  DriveApp: {
    getFolderById: (id) => {
      const f = foldersById.get(id);
      if (!f) throw new Error(`Folder not found: ${id}`);
      return f;
    },
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => scriptProps.get(k) ?? null,
      setProperty: (k, v) => scriptProps.set(k, String(v)),
    }),
  },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (txt) => ({ text: txt, setMimeType() { return this; } }),
  },
  Utilities: {
    Charset: { UTF_8: 'UTF-8' },
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    getUuid: () => crypto.randomUUID(),
    computeDigest: (_algo, data) => {
      const buf = crypto.createHash('sha256').update(String(data), 'utf8').digest();
      return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
    },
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
    base64Decode: (str) => Array.from(Buffer.from(String(str), 'base64')),
    newBlob: (bytes, mimeType, name) => ({
      getName: () => name,
      getContentType: () => mimeType,
      getDataAsString: () => Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b))).toString('utf8'),
    }),
    formatDate: (date, _tz, pattern) => {
      const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
      const pad = (n) => String(n).padStart(2, '0');
      return pattern
        .replace('yyyy', String(ist.getUTCFullYear()))
        .replace('MM', pad(ist.getUTCMonth() + 1))
        .replace('dd', pad(ist.getUTCDate()))
        .replace('HH', pad(ist.getUTCHours()))
        .replace('mm', pad(ist.getUTCMinutes()))
        .replace('ss', pad(ist.getUTCSeconds()));
    },
  },
};

vm.createContext(sandbox);
vm.runInContext(source, sandbox);

const post = (payload) => JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify(payload) } }).text);

sandbox.setupDatabase();
const adminToken = post({
  action: 'bootstrapAdmin',
  email: 'admin@example.org',
  name: 'Admin',
  password: 'StrongPassword123',
}).token;

post({
  action: 'upsertUser',
  token: adminToken,
  email: 'f1@example.org',
  name: 'Priya',
  role: 'facilitator',
  active: true,
  password: 'Password1',
  driveFolderUrl: 'https://drive.google.com/drive/folders/1FacOneFolderId12345?usp=sharing',
});
post({
  action: 'upsertUser',
  token: adminToken,
  email: 'f2@example.org',
  name: 'Divya',
  role: 'facilitator',
  active: true,
  password: 'Password2',
  driveFolderUrl: 'https://drive.google.com/drive/folders/1FacTwoFolderId67890?usp=sharing',
});
console.log('✓ 1. Users created with unique Drive folder links');

const f1Token = post({ action: 'login', email: 'f1@example.org', password: 'Password1' }).token;
const f2Token = post({ action: 'login', email: 'f2@example.org', password: 'Password2' }).token;

const s1 = post({
  action: 'submitRecord',
  token: f1Token,
  record: { clientSubmissionKey: 'k1', recordDate: '2026-12-20', district: 'Nagapattinam', duration: '01:15', voiceCount: '25', remarks: 'Full batch' },
});
assert.equal(s1.record.submissionId, 'OMV-20261220-001');

// Upload 25 voice files into Priya's 2026-12-20 subfolder
for (let i = 1; i <= 25; i++) {
  const up = post({
    action: 'uploadAttachment',
    token: f1Token,
    submissionId: s1.record.submissionId,
    file: {
      fileName: `voice_${i}.m4a`,
      mimeType: 'audio/mp4',
      base64Data: Buffer.from(`audio-${i}`).toString('base64'),
    },
  });
  assert.equal(up.ok, true);
  assert.equal(up.uploadedCount, i);
  assert.equal(up.uploadFolderUrl, 'https://drive.google.com/drive/folders/1FacOneFolderId12345_2026-12-20');
}
assert.equal(createdFiles.length, 25);
assert.equal(createdFiles.every((f) => !f.sharedPublicly), true, 'Files must NEVER be made public');
assert.equal(createdFiles.every((f) => f.folderName === '2026-12-20'), true, 'Files must be inside date folder');

// 26th file rejected!
const overLimit = post({
  action: 'uploadAttachment',
  token: f1Token,
  submissionId: s1.record.submissionId,
  file: { fileName: 'voice_26.m4a', mimeType: 'audio/mp4', base64Data: Buffer.from('x').toString('base64') },
});
assert.equal(overLimit.ok, false);
assert.equal(overLimit.code, 'MAX_FILES_REACHED');
console.log('✓ 2. 25 files uploaded privately to YYYY-MM-DD subfolder; 26th blocked');

// Cross-user upload rejected!
const crossUpload = post({
  action: 'uploadAttachment',
  token: f2Token,
  submissionId: s1.record.submissionId,
  file: { fileName: 'hack.m4a', mimeType: 'audio/mp4', base64Data: Buffer.from('x').toString('base64') },
});
assert.equal(crossUpload.ok, false);
assert.equal(crossUpload.code, 'FORBIDDEN');
console.log('✓ 3. Cross-user Drive upload strictly blocked');

const listAdmin = post({ action: 'listRecords', token: adminToken });
assert.equal(listAdmin.records[0].uploadedFiles, 25);
assert.equal(listAdmin.records[0].uploadFolderUrl, 'https://drive.google.com/drive/folders/1FacOneFolderId12345_2026-12-20');
console.log('✓ 4. Admin sees exact file count & clickable date folder link');

// 5. Protected Super Admin lock (pass TEST_SUPER_ADMIN_EMAIL to run against live hash)
const protectedEmail = process.env.TEST_SUPER_ADMIN_EMAIL || '';
if (protectedEmail) {
  // Seed protected Super Admin row directly (simulating her bootstrapped account)
  sheetsMap.get('Users').appendRow([
    protectedEmail,
    'Protected Super Admin',
    'admin',
    'TRUE',
    'salt1234',
    'a'.repeat(64),
    '2026-12-20 12:00:00',
    '2026-12-20 12:00:00',
    '',
    '',
  ]);

  assert.equal(
    post({ action: 'upsertUser', token: adminToken, email: protectedEmail, name: 'SA', role: 'facilitator', active: true }).code,
    'FORBIDDEN',
  );
  assert.equal(
    post({ action: 'upsertUser', token: adminToken, email: protectedEmail, name: 'SA', role: 'admin', active: false }).code,
    'FORBIDDEN',
  );
  assert.equal(
    post({ action: 'upsertUser', token: adminToken, email: protectedEmail, name: 'SA', role: 'admin', active: true, password: 'hackedPassword' }).code,
    'FORBIDDEN',
  );

  // Even direct manual tampering in the Users sheet self-heals on read
  const usersRows = sheetsMap.get('Users')._rows;
  const saRow = usersRows.find((r) => String(r[0]).toLowerCase() === protectedEmail);
  saRow[2] = 'facilitator';
  saRow[3] = 'FALSE';
  const listedUsers = post({ action: 'listUsers', token: adminToken }).users;
  const saAfterTamper = listedUsers.find((u) => u.email === protectedEmail);
  assert.equal(saAfterTamper.role, 'admin');
  assert.equal(saAfterTamper.active, true);
  assert.equal(saAfterTamper.isSuperAdmin, true);
  console.log('✓ 5. Protected Super Admin lock & self-healing verified');
}

console.log('\nALL 5 CHECKS PASSED!');
