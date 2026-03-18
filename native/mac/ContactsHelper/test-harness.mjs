#!/usr/bin/env node
/**
 * ContactsHelper Spike Test Harness
 * Exercises all RPC methods and logs results.
 * Run: node test-harness.mjs [path-to-binary]
 */

import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const binaryPath = process.argv[2] ||
  path.join(__dirname, '.build', 'debug', 'ContactsHelper');

console.log(`\n=== ContactsHelper Spike Test Harness ===`);
console.log(`Binary: ${binaryPath}\n`);

let helper;
let pending = new Map();
let buffer = '';

function start() {
  helper = spawn(binaryPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });

  helper.stdout.on('data', (buf) => {
    buffer += buf.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        const p = pending.get(msg.id);
        if (p) {
          pending.delete(msg.id);
          p.resolve(msg);
        }
      } catch (e) {
        console.error('  [parse error]', line);
      }
    }
  });

  helper.stderr.on('data', (buf) => {
    console.log(`  [stderr] ${buf.toString().trim()}`);
  });

  helper.on('exit', (code) => {
    console.log(`\n[helper exited with code ${code}]`);
  });
}

function call(method, params) {
  return new Promise((resolve, reject) => {
    const id = randomUUID();
    const req = { id, method, params };
    pending.set(id, { resolve, reject });
    helper.stdin.write(JSON.stringify(req) + '\n');
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`Timeout: ${method}`));
      }
    }, 30000);
  });
}

function pass(name) { console.log(`  PASS: ${name}`); }
function fail(name, err) { console.log(`  FAIL: ${name}: ${err}`); }
function info(name, detail) { console.log(`  INFO: ${name}: ${detail}`); }

async function runTests() {
  start();
  await new Promise(r => setTimeout(r, 500));

  let createdContactId = null;
  let changeToken = null;

  // --- Test 1: status ---
  console.log('\n--- Test: status ---');
  try {
    const res = await call('status');
    if (res.success) pass('status returns success');
    else fail('status', res.error);
    info('authorized', res.data?.authorized);
    info('connected', res.data?.connected);
  } catch (e) { fail('status', e.message); }

  // --- Test 2: authorize ---
  console.log('\n--- Test: authorize ---');
  try {
    const res = await call('authorize');
    if (res.success) pass('authorize returns success');
    else fail('authorize', res.error);
    info('authorized after request', res.data?.authorized);
    if (!res.data?.authorized) {
      console.log('\nWARNING: Not authorized. Grant Contacts permission and rerun.');
      helper.kill();
      process.exit(1);
    }
  } catch (e) { fail('authorize', e.message); }

  // --- Test 3: list ---
  console.log('\n--- Test: list ---');
  try {
    const res = await call('list');
    if (res.success) pass(`list returned ${res.data?.length || 0} contacts`);
    else fail('list', res.error);
    if (res.data?.length > 0) {
      info('first contact', `${res.data[0].first_name} ${res.data[0].last_name} (${res.data[0].id})`);
      info('fields present', Object.keys(res.data[0]).filter(k => res.data[0][k] != null).join(', '));
    }
  } catch (e) { fail('list', e.message); }

  // --- Test 4: search ---
  console.log('\n--- Test: search ---');
  try {
    const res = await call('search', { query: 'test' });
    if (res.success) pass(`search returned ${res.data?.length || 0} results`);
    else fail('search', res.error);
  } catch (e) { fail('search', e.message); }

  // --- Test 5: create ---
  console.log('\n--- Test: create ---');
  try {
    const res = await call('create', {
      contact: {
        first_name: 'Spike',
        last_name: 'TestContact',
        organization: 'PersonalFLOW Spike',
        job_title: 'Test Engineer',
        emails: [{ label: '_$!<Work>!$_', value: 'spike-test@personalflow.local' }],
        phones: [{ label: '_$!<Mobile>!$_', value: '+33600000000' }],
      }
    });
    if (res.success && res.data?.id) {
      pass(`created contact: ${res.data.id}`);
      createdContactId = res.data.id;
      info('created record', `${res.data.first_name} ${res.data.last_name}`);
    } else {
      fail('create', res.error || 'No ID returned');
    }
  } catch (e) { fail('create', e.message); }

  // --- Test 6: getById (created contact) ---
  if (createdContactId) {
    console.log('\n--- Test: getById ---');
    try {
      const res = await call('getById', { id: createdContactId });
      if (res.success && res.data?.id === createdContactId) pass('getById found created contact');
      else fail('getById', res.error || 'Contact not found');
    } catch (e) { fail('getById', e.message); }
  }

  // --- Test 7: update ---
  if (createdContactId) {
    console.log('\n--- Test: update ---');
    try {
      const res = await call('update', {
        id: createdContactId,
        fields: {
          job_title: 'Senior Test Engineer',
          note: 'Updated by spike test harness',
        }
      });
      if (res.success && res.data?.job_title === 'Senior Test Engineer') {
        pass('update succeeded, job_title updated');
      } else {
        fail('update', res.error || `job_title is ${res.data?.job_title}`);
      }
    } catch (e) { fail('update', e.message); }
  }

  // --- Test 8: getChanges (full sync - no token) ---
  console.log('\n--- Test: getChanges (full sync) ---');
  try {
    const res = await call('getChanges', {});
    if (res.success) {
      pass(`getChanges full sync returned ${res.data?.contacts?.length || 0} contacts`);
      info('token returned', res.data?.token ? `yes (${res.data.token_size_bytes} bytes)` : 'NO - nil token bug!');
      info('full_sync flag', res.data?.full_sync);
      changeToken = res.data?.token;
      if (!changeToken) {
        fail('getChanges', 'currentHistoryToken is nil - known Apple bug not mitigated');
      }
    } else {
      fail('getChanges full sync', res.error);
    }
  } catch (e) { fail('getChanges full sync', e.message); }

  // --- Test 9: getChanges (incremental - with token) ---
  if (changeToken) {
    console.log('\n--- Test: getChanges (incremental) ---');
    if (createdContactId) {
      await call('update', { id: createdContactId, fields: { note: 'change detection test' } });
    }
    try {
      const res = await call('getChanges', { token: changeToken });
      if (res.success) {
        pass(`getChanges incremental returned ${res.data?.changes?.length || 0} changes`);
        info('new token', res.data?.token ? `yes (${res.data.token_size_bytes} bytes)` : 'nil');
        if (res.data?.changes?.length > 0) {
          for (const c of res.data.changes) {
            info('change', `${c.type}: ${c.contact_id}`);
          }
        }
      } else {
        fail('getChanges incremental', res.error);
      }
    } catch (e) { fail('getChanges incremental', e.message); }
  }

  // --- Test 10: delete (cleanup) ---
  if (createdContactId) {
    console.log('\n--- Test: delete ---');
    try {
      const res = await call('delete', { id: createdContactId });
      if (res.success) pass(`deleted contact ${createdContactId}`);
      else fail('delete', res.error);
    } catch (e) { fail('delete', e.message); }

    try {
      const res = await call('getById', { id: createdContactId });
      if (!res.success) pass('getById confirms deletion');
      else fail('getById after delete', 'Contact still exists');
    } catch (e) { pass('getById after delete threw (expected)'); }
  }

  console.log('\n=== Spike Test Complete ===\n');
  helper.kill();
}

runTests().catch((err) => {
  console.error('Test harness error:', err);
  if (helper) helper.kill();
  process.exit(1);
});
