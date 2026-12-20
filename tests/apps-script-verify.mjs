/**
 * End-to-end Node VM verification harness for One Millennials Voice apps-script/Code.gs.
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
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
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
    base64Decode: (str) => Array.from(Buffer.from(String(str), 'base64')),
    newBlob: (bytes) => ({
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
const adminBoot = post({
  action: 'bootstrapAdmin',
  email: 'admin@example.org',
  name: 'Admin User',
  password: 'StrongPassword123',
});
assert.equal(adminBoot.ok, true);
const adminToken = adminBoot.token;

assert.equal(post({ action: 'bootstrapAdmin', email: 'x@y.com', name: 'X', password: 'password123' }).code, 'FORBIDDEN');
console.log('✓ 1. setupDatabase & locked admin bootstrap');

post({ action: 'upsertUser', token: adminToken, email: 'f1@example.org', name: 'Priya', role: 'facilitator', active: true, password: 'Password1' });
post({ action: 'upsertUser', token: adminToken, email: 'f2@example.org', name: 'Divya', role: 'facilitator', active: true, password: 'Password2' });

const f1Token = post({ action: 'login', email: 'f1@example.org', password: 'Password1' }).token;
const f2Token = post({ action: 'login', email: 'f2@example.org', password: 'Password2' }).token;

// Invalid district / duration rejected
assert.equal(
  post({ action: 'submitRecord', token: f1Token, record: { recordDate: '2026-12-20', district: 'Chennai', duration: '00:30', voiceCount: '5' } }).code,
  'VALIDATION_ERROR',
);
assert.equal(
  post({ action: 'submitRecord', token: f1Token, record: { recordDate: '2026-12-20', district: 'Cuddalore', duration: '00:75', voiceCount: '5' } }).code,
  'VALIDATION_ERROR',
);
console.log('✓ 2. District & HH:MM duration validation');

const s1 = post({
  action: 'submitRecord',
  token: f1Token,
  record: {
    clientSubmissionKey: 'k1',
    recordDate: '2026-12-20',
    district: 'Nagapattinam',
    duration: '1:45',
    voiceCount: '12',
    remarks: '=EVIL() collected smoothly',
  },
});
assert.equal(s1.ok, true);
assert.equal(s1.record.submissionId, 'OMV-20261220-001');
assert.equal(s1.record.duration, '01:45');
assert.equal(s1.record.voiceCount, 12);
assert.equal(sheetsMap.get('Records')._rows[1][7].startsWith("'="), true);

const s1Retry = post({
  action: 'submitRecord',
  token: f1Token,
  record: { clientSubmissionKey: 'k1', recordDate: '2026-12-20', district: 'Nagapattinam', duration: '01:45', voiceCount: '12' },
});
assert.equal(s1Retry.duplicatePrevented, true);

const s2 = post({
  action: 'submitRecord',
  token: f2Token,
  record: { clientSubmissionKey: 'k2', recordDate: '2026-12-20', district: 'Sivagangai', duration: '00:35', voiceCount: '7', remarks: 'Afternoon visit' },
});
assert.equal(s2.record.submissionId, 'OMV-20261220-002');
console.log('✓ 3. Auto IDs, HH:MM normalization, idempotency & formula neutralization');

assert.equal(post({ action: 'listRecords', token: f1Token }).records.length, 1);
assert.equal(post({ action: 'listRecords', token: adminToken }).records.length, 2);
assert.equal(post({ action: 'archiveRecord', token: f1Token, submissionId: 'OMV-20261220-002' }).code, 'FORBIDDEN');
assert.equal(post({ action: 'listUsers', token: f1Token }).code, 'FORBIDDEN');
console.log('✓ 4. Strict facilitator isolation & admin RBAC');

console.log('\nALL 4 VOICE RECORDING BACKEND CHECKS PASSED!');
