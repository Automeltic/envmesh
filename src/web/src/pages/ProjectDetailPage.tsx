import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  getProject, getEnvironments, getSecrets, getSecretValue,
  createSecret, deleteSecret, pushSecrets, pullSecrets,
  getAuditLogs, getStoreConfigs,
} from '../api/client';
import toast from 'react-hot-toast';

interface Project { id: string; name: string; description: string; }
interface Environment { id: string; name: string; isDefault: number; }
interface Secret { id: string; key: string; version: number; createdAt: string; updatedAt: string; }
interface AuditLog { id: string; action: string; targetType: string; details: string; createdAt: string; }
interface StoreConfig { id: string; storeType: string; isDefault: number; }

export default function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [activeEnv, setActiveEnv] = useState<string>('');
  const [secrets, setSecrets] = useState<Secret[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [storeConfigs, setStoreConfigs] = useState<StoreConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddSecret, setShowAddSecret] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [secretValues, setSecretValues] = useState<Record<string, string>>({});
  const [revealedSecrets, setRevealedSecrets] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<'secrets' | 'audit' | 'stores'>('secrets');

  useEffect(() => {
    if (projectId) loadData();
  }, [projectId]);

  const loadData = async () => {
    try {
      const [proj, envs] = await Promise.all([
        getProject(projectId!),
        getEnvironments(projectId!),
      ]);
      setProject(proj);
      setEnvironments(envs);
      if (envs.length > 0) {
        setActiveEnv(envs[0].id);
      }
    } catch (err) {
      toast.error('Failed to load project');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeEnv && projectId) {
      loadSecrets();
      loadAuditLogs();
      loadStoreConfigs();
    }
  }, [activeEnv, projectId]);

  const loadSecrets = async () => {
    try {
      const data = await getSecrets(projectId!, activeEnv);
      setSecrets(data);
    } catch { toast.error('Failed to load secrets'); }
  };

  const loadAuditLogs = async () => {
    try {
      const data = await getAuditLogs(projectId!);
      setAuditLogs(data);
    } catch { /* ignore */ }
  };

  const loadStoreConfigs = async () => {
    try {
      const data = await getStoreConfigs(projectId!);
      setStoreConfigs(data);
    } catch { /* ignore */ }
  };

  const handleAddSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createSecret(projectId!, activeEnv, newKey, newValue);
      toast.success('Secret added');
      setShowAddSecret(false);
      setNewKey('');
      setNewValue('');
      loadSecrets();
    } catch (err: any) {
      toast.error(err.response?.data?.error?.message || 'Failed to add secret');
    }
  };

  const handleDeleteSecret = async (key: string) => {
    if (!confirm(`Delete secret "${key}"?`)) return;
    try {
      await deleteSecret(projectId!, activeEnv, key);
      toast.success('Secret deleted');
      loadSecrets();
    } catch { toast.error('Failed to delete secret'); }
  };

  const handleRevealSecret = async (key: string) => {
    if (revealedSecrets.has(key)) {
      setRevealedSecrets(prev => { const n = new Set(prev); n.delete(key); return n; });
      return;
    }
    try {
      const secret = await getSecretValue(projectId!, activeEnv, key);
      setSecretValues(prev => ({ ...prev, [key]: secret.value }));
      setRevealedSecrets(prev => new Set(prev).add(key));
    } catch { toast.error('Failed to reveal secret'); }
  };

  const handlePush = async () => {
    try {
      const result = await pushSecrets(projectId!, activeEnv);
      toast.success(`Pushed ${result.pushedCount} secrets`);
    } catch (err: any) {
      toast.error(err.response?.data?.error?.message || 'Push failed');
    }
  };

  const handlePull = async () => {
    try {
      const result = await pullSecrets(projectId!, activeEnv);
      toast.success(`Pulled ${result.pulledCount} secrets`);
      loadSecrets();
    } catch (err: any) {
      toast.error(err.response?.data?.error?.message || 'Pull failed');
    }
  };

  if (loading) return <div className="text-center py-12 text-gray-500">Loading...</div>;
  if (!project) return <div className="text-center py-12 text-gray-500">Project not found</div>;

  return (
    <div>
      <div className="mb-6">
        <Link to="/projects" className="text-sm text-primary-600 hover:text-primary-500">&larr; Back to Projects</Link>
        <h1 className="text-2xl font-bold text-gray-900 mt-1">{project.name}</h1>
        {project.description && <p className="text-gray-500 mt-1">{project.description}</p>}
      </div>

      <div className="mb-4 flex space-x-1 border-b border-gray-200">
        {environments.map(env => (
          <button
            key={env.id}
            onClick={() => setActiveEnv(env.id)}
            className={`px-4 py-2 text-sm font-medium rounded-t-md ${
              activeEnv === env.id
                ? 'bg-white text-primary-600 border border-b-white border-gray-200'
                : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
            }`}
          >
            {env.name}{env.isDefault ? ' (default)' : ''}
          </button>
        ))}
      </div>

      <div className="mb-4 flex space-x-2">
        <button
          onClick={() => setShowAddSecret(!showAddSecret)}
          className="px-3 py-1.5 bg-primary-600 text-white rounded-md text-sm hover:bg-primary-700"
        >
          {showAddSecret ? 'Cancel' : 'Add Secret'}
        </button>
        <button onClick={handlePush} className="px-3 py-1.5 bg-green-600 text-white rounded-md text-sm hover:bg-green-700">
          Push
        </button>
        <button onClick={handlePull} className="px-3 py-1.5 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700">
          Pull
        </button>
      </div>

      <div className="mb-4 flex space-x-4 border-b border-gray-200">
        {(['secrets', 'audit', 'stores'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`pb-2 text-sm font-medium border-b-2 ${
              activeTab === tab ? 'border-primary-600 text-primary-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab === 'secrets' ? 'Secrets' : tab === 'audit' ? 'Audit Log' : 'Store Configs'}
          </button>
        ))}
      </div>

      {showAddSecret && (
        <form onSubmit={handleAddSecret} className="mb-4 p-4 bg-white rounded-lg shadow border border-gray-200">
          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700">Key</label>
              <input type="text" required value={newKey} onChange={e => setNewKey(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">Value</label>
              <input type="text" required value={newValue} onChange={e => setNewValue(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md" />
            </div>
            <button type="submit" className="px-4 py-2 bg-primary-600 text-white rounded-md text-sm">Save</button>
          </div>
        </form>
      )}

      {activeTab === 'secrets' && (
        <div className="bg-white rounded-lg shadow border border-gray-200">
          {secrets.length === 0 ? (
            <div className="p-6 text-center text-gray-500">No secrets in this environment.</div>
          ) : (
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Key</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Value</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Version</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {secrets.map(secret => (
                  <tr key={secret.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 text-sm font-medium text-gray-900">{secret.key}</td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {revealedSecrets.has(secret.key) ? (
                        <span className="font-mono text-xs">{secretValues[secret.key]}</span>
                      ) : (
                        <span className="text-gray-400">********</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">v{secret.version}</td>
                    <td className="px-6 py-4 text-right text-sm space-x-2">
                      <button onClick={() => handleRevealSecret(secret.key)}
                        className="text-primary-600 hover:text-primary-800">
                        {revealedSecrets.has(secret.key) ? 'Hide' : 'Reveal'}
                      </button>
                      <button onClick={() => handleDeleteSecret(secret.key)}
                        className="text-red-600 hover:text-red-800">Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="bg-white rounded-lg shadow border border-gray-200">
          {auditLogs.length === 0 ? (
            <div className="p-6 text-center text-gray-500">No audit log entries.</div>
          ) : (
            <div className="divide-y divide-gray-200">
              {auditLogs.map(log => (
                <div key={log.id} className="p-4">
                  <div className="flex justify-between">
                    <span className="text-sm font-medium text-gray-900">{log.action}</span>
                    <span className="text-xs text-gray-400">{new Date(log.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">Target: {log.targetType}</p>
                  {log.details && <pre className="text-xs text-gray-400 mt-1">{JSON.stringify(JSON.parse(log.details), null, 2)}</pre>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'stores' && (
        <div className="bg-white rounded-lg shadow border border-gray-200">
          {storeConfigs.length === 0 ? (
            <div className="p-6 text-center text-gray-500">
              No store configurations. Use the CLI to add one: envmesh config store add
            </div>
          ) : (
            <div className="divide-y divide-gray-200">
              {storeConfigs.map(sc => (
                <div key={sc.id} className="p-4">
                  <div className="flex items-center">
                    <span className="text-sm font-medium text-gray-900">{sc.storeType}</span>
                    {sc.isDefault ? <span className="ml-2 px-2 py-0.5 text-xs bg-green-100 text-green-800 rounded">default</span> : null}
                  </div>
                  <p className="text-xs text-gray-400 mt-1">ID: {sc.id}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
