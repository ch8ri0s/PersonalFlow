const path = require('path');
const assert = require('assert');
const { Application } = require('spectron');
const electronPath = require('electron');

describe('ContactService IPC CRUD E2E Test', function () {
  this.timeout(20000);
  let app;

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
    // Create a new contact
    const newContact = {
      user_id: 'testUser',
      org_id: 'testOrg',
      firstName: 'Test',
      lastName: 'User',
    };
    const created = await app.electron.ipcRenderer.invoke(
      'contact:create',
      newContact
    );
    assert.ok(created.id, 'Contact creation failed to return an id');

    // Get all contacts and verify the new one is present
    const all = await app.electron.ipcRenderer.invoke('contact:getAll');
    assert.ok(Array.isArray(all), 'getAll did not return an array');
    assert.ok(
      all.find((c) => c.id === created.id),
      'Created contact not found in getAll'
    );

    // Get by ID
    const fetched = await app.electron.ipcRenderer.invoke(
      'contact:getById',
      created.id
    );
    assert.strictEqual(
      fetched.id,
      created.id,
      'getById did not return the correct contact'
    );

    // Update the contact
    const updated = await app.electron.ipcRenderer.invoke(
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

    // Delete the contact
    const deleted = await app.electron.ipcRenderer.invoke(
      'contact:delete',
      created.id
    );
    assert.strictEqual(deleted, true, 'contact:delete did not return true');

    // Verify deletion
    const postDelete = await app.electron.ipcRenderer.invoke('contact:getAll');
    assert.ok(
      !postDelete.find((c) => c.id === created.id),
      'Deleted contact still returned by getAll'
    );
  });
});
