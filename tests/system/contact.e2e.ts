// @ts-nocheck
const path = require('path');
const assert = require('assert').strict;
const { Application } = require('spectron');
const electronPath = require('electron');

// End-to-end Spectron E2E test for ContactService IPC CRUD
describe('ContactService IPC CRUD E2E Test', function () {
  this.timeout(20000);
  let app: any;

  before(async function () {
    app = new Application({
      path: electronPath,
      args: [path.join(__dirname, '..')],
      startTimeout: 10000,
      waitTimeout: 10000,
    });
    await app.start();
    await app.client.waitUntilWindowLoaded();
  });

  after(async function () {
    if (app && app.isRunning()) {
      await app.stop();
    }
  });

  it('should create, read, update, and delete a contact via IPC', async function () {
    const newContact = {
      user_id: 'testUser',
      org_id: 'testOrg',
      firstName: 'Test',
      lastName: 'User',
    };
    const created: any = await app.electron.ipcRenderer.invoke(
      'contact:create',
      newContact
    );
    assert.ok(created.id, 'Contact creation failed to return an id');

    const all: any[] = await app.electron.ipcRenderer.invoke('contact:getAll');
    assert.ok(Array.isArray(all), 'getAll did not return an array');
    assert.ok(
      all.find((c) => c.id === created.id),
      'Created contact not found in getAll'
    );

    const fetched: any = await app.electron.ipcRenderer.invoke(
      'contact:getById',
      created.id
    );
    assert.strictEqual(
      fetched.id,
      created.id,
      'getById did not return the correct contact'
    );

    const updated: any = await app.electron.ipcRenderer.invoke(
      'contact:update',
      created.id,
      {
        firstName: 'Updated',
        lastName: 'Name',
        user_id: 'testUser',
        org_id: 'testOrg',
      }
    );
    assert.strictEqual(
      updated.firstName,
      'Updated',
      'Contact firstName was not updated'
    );

    const deleted: boolean = await app.electron.ipcRenderer.invoke(
      'contact:delete',
      created.id
    );
    assert.strictEqual(deleted, true, 'contact:delete did not return true');

    const postDelete: any[] = await app.electron.ipcRenderer.invoke(
      'contact:getAll'
    );
    assert.ok(
      !postDelete.find((c) => c.id === created.id),
      'Deleted contact still returned by getAll'
    );
  });
});
