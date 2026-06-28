import axios from 'axios';

const api = axios.create({
  baseURL: '/api/v1',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('envmesh_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('envmesh_token');
      localStorage.removeItem('envmesh_user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;

export async function login(email: string, password: string) {
  const { data } = await api.post('/auth/login', { email, password });
  localStorage.setItem('envmesh_token', data.token);
  localStorage.setItem('envmesh_user', JSON.stringify(data.user));
  return data;
}

export async function register(email: string, password: string, displayName: string) {
  const { data } = await api.post('/auth/register', { email, password, displayName });
  localStorage.setItem('envmesh_token', data.token);
  localStorage.setItem('envmesh_user', JSON.stringify(data.user));
  return data;
}

export async function getProjects() {
  const { data } = await api.get('/projects');
  return data.projects;
}

export async function getProject(id: string) {
  const { data } = await api.get(`/projects/${id}`);
  return data.project;
}

export async function createProject(name: string, description?: string) {
  const { data } = await api.post('/projects', { name, description });
  return data.project;
}

export async function getEnvironments(projectId: string) {
  const { data } = await api.get(`/projects/${projectId}/environments`);
  return data.environments;
}

export async function getSecrets(projectId: string, envId: string) {
  const { data } = await api.get(`/projects/${projectId}/environments/${envId}/secrets`);
  return data.secrets;
}

export async function getSecretValue(projectId: string, envId: string, key: string) {
  const { data } = await api.get(`/projects/${projectId}/environments/${envId}/secrets/${key}`);
  return data.secret;
}

export async function createSecret(projectId: string, envId: string, key: string, value: string, rotationPolicy?: string) {
  const { data } = await api.post(`/projects/${projectId}/environments/${envId}/secrets`, { key, value, rotationPolicy });
  return data.secret;
}

export async function deleteSecret(projectId: string, envId: string, key: string) {
  await api.delete(`/projects/${projectId}/environments/${envId}/secrets/${key}`);
}

export async function pushSecrets(projectId: string, envId: string, storeConfigId?: string) {
  const { data } = await api.post(`/projects/${projectId}/environments/${envId}/secrets/push`, { storeConfigId });
  return data;
}

export async function pullSecrets(projectId: string, envId: string, storeConfigId?: string) {
  const { data } = await api.post(`/projects/${projectId}/environments/${envId}/secrets/pull`, { storeConfigId });
  return data;
}

export async function getAuditLogs(projectId: string, limit = 100) {
  const { data } = await api.get(`/projects/${projectId}/audit-logs?limit=${limit}`);
  return data.auditLogs;
}

export async function getStoreConfigs(projectId: string) {
  const { data } = await api.get(`/projects/${projectId}/store-configs`);
  return data.storeConfigs;
}

export async function createStoreConfig(projectId: string, storeType: string, config: any, isDefault = false) {
  const { data } = await api.post(`/projects/${projectId}/store-configs`, { storeType, config, isDefault });
  return data.storeConfig;
}
