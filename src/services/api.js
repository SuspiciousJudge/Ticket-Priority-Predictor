import axios from 'axios';

const API_URL = import.meta.env.VITE_API_BASE_URL || '/api';

const api = axios.create({ baseURL: API_URL, withCredentials: true });

/**
 * Store token in localStorage (remember me) or sessionStorage (session only).
 */
export const setAuthToken = (token, remember = true) => {
  if (token) {
    api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    if (remember) {
      localStorage.setItem('token', token);
    } else {
      sessionStorage.setItem('token', token);
    }
  } else {
    delete api.defaults.headers.common['Authorization'];
    localStorage.removeItem('token');
    sessionStorage.removeItem('token');
  }
};

export const getStoredToken = () => {
  return localStorage.getItem('token') || sessionStorage.getItem('token');
};

// Response interceptor
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const data = err.response?.data || {};
    const message = data.message || err.message;

    if (err.response?.status === 401) {
      localStorage.removeItem('token');
      sessionStorage.removeItem('token');
      delete api.defaults.headers.common['Authorization'];
    }

    return Promise.reject({
      status: err.response?.status,
      message,
      fieldErrors: data.fieldErrors || null,
      data,
    });
  }
);

export const authAPI = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  getMe: () => api.get('/auth/me'),
  logout: () => api.post('/auth/logout'),
  forgotPassword: (data) => api.post('/auth/forgot-password', data),
  resetPassword: (token, data) => api.post(`/auth/reset-password/${token}`, data),
};

export const ticketsAPI = {
  getAll: (params) => api.get('/tickets', { params }),
  getById: (id) => api.get(`/tickets/${id}`),
  create: (data) => api.post('/tickets', data),
  update: (id, data) => api.put(`/tickets/${id}`, data),
  delete: (id) => api.delete(`/tickets/${id}`),
  addComment: (id, data) => api.post(`/tickets/${id}/comments`, data),
  getStats: (params) => api.get('/tickets/stats', { params }),
  getSimilar: (id) => api.get(`/tickets/${id}/similar`),
  search: (query) => api.post('/tickets/search', { query }),
  submitFeedback: (id, feedback) => api.put(`/tickets/${id}`, { predictionFeedback: feedback }),
  exportCsv: () => api.get('/tickets/export-csv', { responseType: 'blob' }),
  exportExecutiveSnapshot: () => api.get('/tickets/executive-snapshot', { responseType: 'blob' }),
  getArchaeology: (id) => api.get(`/tickets/${id}/archaeology`),
  getSlaDomino: (id, extraHours = 2) => api.get(`/tickets/${id}/sla-domino`, { params: { extraHours } }),
  setTimebox: (id, durationMin) => api.patch(`/tickets/${id}/timebox`, { durationMin }),
  cancelTimebox: (id) => api.patch(`/tickets/${id}/timebox`, { action: 'cancel' }),
};

export const pingsAPI = {
  send: (data) => api.post('/pings', data),
  getMy: () => api.get('/pings/my'),
  getForTicket: (ticketId) => api.get(`/pings/ticket/${ticketId}`),
  acknowledge: (id) => api.patch(`/pings/${id}/acknowledge`),
  reply: (id, reply) => api.patch(`/pings/${id}/reply`, { reply }),
};

export const peerReviewAPI = {
  request: (ticketId) => api.post(`/peer-review/request/${ticketId}`),
  submit: (ticketId, verdict, note) => api.patch(`/peer-review/${ticketId}/submit`, { verdict, note }),
  getPending: () => api.get('/peer-review/pending'),
};

export const teamsAPI = {
  getAll: () => api.get('/teams'),
  getById: (id) => api.get(`/teams/${id}`),
  create: (data) => api.post('/teams', data),
  update: (id, data) => api.put(`/teams/${id}`, data),
  remove: (id) => api.delete(`/teams/${id}`),
  addMember: (teamId, data) => api.post(`/teams/${teamId}/members`, data),
  removeMember: (teamId, userId) => api.delete(`/teams/${teamId}/members/${userId}`),
};

export const usersAPI = {
  getAll: () => api.get('/users'),
  getById: (id) => api.get(`/users/${id}`),
  update: (id, data) => api.put(`/users/${id}`, data),
  getTickets: (id) => api.get(`/users/${id}/tickets`),
  getPerformance: (id) => api.get(`/users/${id}/performance`),
};

// File upload API
export const uploadAPI = {
  upload: (formData) => api.post('/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
};

// AI Assistant API
export const aiAPI = {
  chat: (message, conversationHistory = []) =>
    api.post('/ai/chat', { message, conversationHistory }),
  suggestPriority: (title, description) =>
    api.post('/ai/suggest-priority', { title, description }),
  draftReply: (ticketTitle, ticketDescription, tone = 'professional', length = 'standard') =>
    api.post('/ai/draft-reply', { ticketTitle, ticketDescription, tone, length }),
  modelHealth: () => api.get('/ai/model-health'),
  explain: (title, description, customerTier = '') => api.post('/ai/explain', { title, description, customerTier }),
  circuitStatus: () => api.get('/ai/circuit-status'),
};

export const metricsAPI = {
  getSlo: (params) => api.get('/metrics/slo', { params }),
  getAuditSummary: () => api.get('/metrics/audit-summary'),
};

export default api;
