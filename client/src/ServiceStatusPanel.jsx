import { useEffect, useState } from 'react';
import { apiUrl, authHeaders } from './api.js';
import {
  SERVICE_STATUS_OPTIONS,
  formatServiceStatusLabel,
  formatUpdatedTimestamp,
  serviceStatusBadgeClass,
} from './serviceStatusMeta.js';
import './serviceStatus.css';

const emptyForm = { scheduleId: '', status: 'on_time', delayMinutes: '', message: '' };

export default function ServiceStatusPanel({ schedules = [] }) {
  const [statuses, setStatuses] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadStatuses() {
    setLoading(true);
    try {
      const response = await fetch(apiUrl('/allocations/service-statuses'), { headers: authHeaders() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to load service statuses');
      setStatuses(data.serviceStatuses || []);
    } catch (error) {
      setFeedback(error.message || 'Unable to load service statuses');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStatuses();
    const handleRefresh = () => loadStatuses();
    window.addEventListener('ctms:schedules-updated', handleRefresh);
    return () => window.removeEventListener('ctms:schedules-updated', handleRefresh);
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!form.scheduleId) return;
    setFeedback('Publishing service status...');
    try {
      const payload = {
        status: form.status,
        delayMinutes: form.status === 'delayed' ? Number(form.delayMinutes) : 0,
        message: form.message,
      };
      const response = await fetch(apiUrl(`/allocations/service-statuses/${form.scheduleId}`), {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to update service status');
      await loadStatuses();
      setForm(emptyForm);
      setFeedback('Service status published successfully.');
    } catch (error) {
      setFeedback(error.message || 'Unable to update service status');
    }
  }

  async function handleClear(scheduleId) {
    if (!window.confirm('Clear this live service status notice?')) return;
    try {
      const response = await fetch(apiUrl(`/allocations/service-statuses/${scheduleId}`), {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to clear service status');
      await loadStatuses();
      setFeedback('Service status cleared successfully.');
    } catch (error) {
      setFeedback(error.message || 'Unable to clear service status');
    }
  }

  return (
    <section className="bus-section service-status-section">
      <div className="service-status-header">
        <div>
          <p className="eyebrow">Live operations</p>
          <h2>Bus service status &amp; delay notices</h2>
        </div>
        <button className="secondary-button" type="button" onClick={loadStatuses}>Refresh</button>
      </div>

      <form className="admin-service-form" onSubmit={handleSubmit}>
        <select
          value={form.scheduleId}
          onChange={(event) => setForm({ ...form, scheduleId: event.target.value })}
          required
        >
          <option value="">Select active schedule</option>
          {schedules.map((schedule) => (
            <option key={schedule._id} value={schedule._id}>
              {schedule.busId?.busNumber} · {schedule.routeId?.name} · {schedule.departureTime}–{schedule.arrivalTime}
            </option>
          ))}
        </select>

        <select
          value={form.status}
          onChange={(event) => setForm({
            ...form,
            status: event.target.value,
            delayMinutes: event.target.value === 'delayed' ? form.delayMinutes : '',
          })}
        >
          {SERVICE_STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>

        <input
          type="number"
          min="1"
          max="240"
          placeholder="Delay (min)"
          value={form.delayMinutes}
          onChange={(event) => setForm({ ...form, delayMinutes: event.target.value })}
          disabled={form.status !== 'delayed'}
          required={form.status === 'delayed'}
        />

        <input
          maxLength={240}
          placeholder="Notice message (optional)"
          value={form.message}
          onChange={(event) => setForm({ ...form, message: event.target.value })}
        />

        <button type="submit">Publish status</button>
      </form>

      {feedback && <p className="status-message">{feedback}</p>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Bus &amp; route</th>
              <th>Schedule</th>
              <th>Status</th>
              <th>Notice</th>
              <th>Updated by</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="6" className="empty-cell">Loading service statuses...</td></tr>
            ) : statuses.map((item) => (
              <tr key={item._id || item.scheduleId}>
                <td>
                  {item.schedule?.bus?.busNumber || '—'} · {item.schedule?.route?.name || 'Route unavailable'}
                </td>
                <td>
                  {item.schedule?.departureTime && item.schedule?.arrivalTime
                    ? `${item.schedule.departureTime}–${item.schedule.arrivalTime}`
                    : '—'}
                </td>
                <td>
                  <span className={serviceStatusBadgeClass(item.status)}>
                    {formatServiceStatusLabel(item)}
                  </span>
                </td>
                <td>{item.message || '—'}</td>
                <td>
                  {item.updatedByName || '—'} ({item.updatedByRole})
                  {item.updatedAt ? ` · ${formatUpdatedTimestamp(item.updatedAt)}` : ''}
                </td>
                <td>
                  <button
                    className="danger-button"
                    type="button"
                    onClick={() => handleClear(item.scheduleId)}
                  >
                    Clear
                  </button>
                </td>
              </tr>
            ))}
            {!loading && !statuses.length && (
              <tr><td colSpan="6" className="empty-cell">No live service status notices published yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
