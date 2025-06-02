import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

interface Migration {
  name: string;
}

const MigrationManager: React.FC = () => {
  const [pendingMigrations, setPendingMigrations] = useState<string[]>([]);
  const [executedMigrations, setExecutedMigrations] = useState<string[]>([]);
  const [migrationName, setMigrationName] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();

  // Load migrations on component mount
  useEffect(() => {
    fetchMigrationStatus();
  }, []);

  // Fetch current migration status
  const fetchMigrationStatus = async () => {
    setLoading(true);
    try {
      // Get pending migrations
      const pending = await window.api.invoke('migration:pending');
      setPendingMigrations(pending);

      // Get executed migrations
      const executed = await window.api.invoke('migration:executed');
      setExecutedMigrations(executed);

      setStatus('');
    } catch (error) {
      setStatus(
        `Error: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setLoading(false);
    }
  };

  // Run all pending migrations
  const runMigrations = async () => {
    setLoading(true);
    try {
      await window.api.invoke('migration:up');
      setStatus('Migrations completed successfully');
      fetchMigrationStatus();
    } catch (error) {
      setStatus(
        `Migration failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    } finally {
      setLoading(false);
    }
  };

  // Revert last migration
  const revertLastMigration = async () => {
    setLoading(true);
    try {
      await window.api.invoke('migration:down');
      setStatus('Last migration reverted successfully');
      fetchMigrationStatus();
    } catch (error) {
      setStatus(
        `Revert failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    } finally {
      setLoading(false);
    }
  };

  // Create a new migration
  const createMigration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!migrationName) {
      setStatus('Migration name is required');
      return;
    }

    setLoading(true);
    try {
      await window.api.invoke('migration:create', migrationName);
      setStatus(`Migration "${migrationName}" created successfully`);
      setMigrationName('');
      fetchMigrationStatus();
    } catch (error) {
      setStatus(
        `Create failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto p-4">
      <h1 className="text-2xl font-bold mb-4">Database Migration Manager</h1>

      {status && (
        <div
          className={`p-3 mb-4 rounded ${
            status.includes('Error') || status.includes('failed')
              ? 'bg-red-100 text-red-800'
              : 'bg-green-100 text-green-800'
          }`}
        >
          {status}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div className="border rounded p-4">
          <h2 className="text-xl font-semibold mb-2">Pending Migrations</h2>
          {loading && pendingMigrations.length === 0 ? (
            <p>Loading...</p>
          ) : pendingMigrations.length === 0 ? (
            <p>No pending migrations</p>
          ) : (
            <ul className="list-disc pl-5">
              {pendingMigrations.map((migration) => (
                <li key={migration}>{migration}</li>
              ))}
            </ul>
          )}
          <button
            onClick={runMigrations}
            disabled={loading || pendingMigrations.length === 0}
            className="mt-4 px-4 py-2 bg-blue-500 text-white rounded disabled:bg-gray-300"
          >
            Run Migrations
          </button>
        </div>

        <div className="border rounded p-4">
          <h2 className="text-xl font-semibold mb-2">Executed Migrations</h2>
          {loading && executedMigrations.length === 0 ? (
            <p>Loading...</p>
          ) : executedMigrations.length === 0 ? (
            <p>No executed migrations</p>
          ) : (
            <ul className="list-disc pl-5">
              {executedMigrations.map((migration) => (
                <li key={migration}>{migration}</li>
              ))}
            </ul>
          )}
          <button
            onClick={revertLastMigration}
            disabled={loading || executedMigrations.length === 0}
            className="mt-4 px-4 py-2 bg-yellow-500 text-white rounded disabled:bg-gray-300"
          >
            Revert Last Migration
          </button>
        </div>
      </div>

      <div className="border rounded p-4 mb-6">
        <h2 className="text-xl font-semibold mb-2">Create New Migration</h2>
        <form onSubmit={createMigration} className="space-y-4">
          <div>
            <label htmlFor="migrationName" className="block mb-1">
              Migration Name:
            </label>
            <input
              type="text"
              id="migrationName"
              value={migrationName}
              onChange={(e) => setMigrationName(e.target.value)}
              placeholder="e.g., add-user-preferences"
              className="w-full p-2 border rounded"
              disabled={loading}
            />
            <p className="text-xs text-gray-500 mt-1">
              Use descriptive kebab-case names like &quot;add-user-preferences&quot; or
              &quot;update-contact-schema&quot;.
            </p>
          </div>
          <button
            type="submit"
            disabled={loading || !migrationName}
            className="px-4 py-2 bg-green-500 text-white rounded disabled:bg-gray-300"
          >
            Create Migration
          </button>
        </form>
      </div>

      <button
        onClick={() => navigate('/settings')}
        className="px-4 py-2 border rounded hover:bg-gray-100"
      >
        Back to Settings
      </button>
    </div>
  );
};

export default MigrationManager;
