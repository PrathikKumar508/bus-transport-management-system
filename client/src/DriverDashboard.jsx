import { useEffect, useState } from 'react';
import { apiUrl, authHeaders } from './api.js';
import {
  SERVICE_STATUS_OPTIONS,
  formatServiceStatusLabel,
  formatUpdatedTimestamp,
  serviceStatusBadgeClass,
} from './serviceStatusMeta.js';
import './serviceStatus.css';

function draftFromStatus(record) {
  return {
    status: record?.status || 'on_time',
    delayMinutes: record?.delayMinutes ? String(record.delayMinutes) : '',
    message: record?.message || '',
  };
}

export default function DriverDashboard({ user, onLogout }) {
  const [dashboard, setDashboard] = useState(null);
  const [serviceStatuses, setServiceStatuses] = useState({});
  const [drafts, setDrafts] = useState({});
  const [statusFeedback, setStatusFeedback] = useState({});
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadDriverData() {
    try {
      const [dashboardRes, statusRes] = await Promise.all([
        fetch(apiUrl('/driver/dashboard'), { headers: authHeaders() }),
        fetch(apiUrl('/driver/service-statuses'), { headers: authHeaders() }).catch(() => null),
      ]);
      const dashboardData = await dashboardRes.json();
      if (!dashboardRes.ok) throw new Error(dashboardData.message || 'Unable to load dashboard');
      setDashboard(dashboardData);

      if (statusRes && statusRes.ok) {
        const statusData = await statusRes.json();
        const mapped = {};
        const nextDrafts = {};
        for (const item of statusData.serviceStatuses || []) {
          mapped[item.scheduleId] = item;
          nextDrafts[item.scheduleId] = draftFromStatus(item);
        }
        setServiceStatuses(mapped);
        setDrafts((current) => ({ ...nextDrafts, ...current }));
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDriverData();
  }, []);

  function updateDraft(scheduleId, patch) {
    setDrafts((current) => {
      const base = current[scheduleId] || draftFromStatus(serviceStatuses[scheduleId]);
      return { ...current, [scheduleId]: { ...base, ...patch } };
    });
  }

  async function handleStatusSubmit(event, scheduleId) {
    event.preventDefault();
    const draft = drafts[scheduleId] || draftFromStatus(serviceStatuses[scheduleId]);
    setStatusFeedback((current) => ({ ...current, [scheduleId]: 'Updating live status...' }));
    try {
      const payload = {
        status: draft.status,
        delayMinutes: draft.status === 'delayed' ? Number(draft.delayMinutes) : 0,
        message: draft.message,
      };
      const response = await fetch(apiUrl(`/driver/schedules/${scheduleId}/service-status`), {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to update service status');
      setServiceStatuses((current) => ({ ...current, [scheduleId]: data.serviceStatus }));
      setDrafts((current) => ({ ...current, [scheduleId]: draftFromStatus(data.serviceStatus) }));
      setStatusFeedback((current) => ({ ...current, [scheduleId]: 'Live status updated for students.' }));
    } catch (error) {
      setStatusFeedback((current) => ({ ...current, [scheduleId]: error.message || 'Unable to update service status' }));
    }
  }

  async function handleStatusClear(scheduleId) {
    if (!window.confirm('Clear the live service status notice for this trip?')) return;
    try {
      const response = await fetch(apiUrl(`/driver/schedules/${scheduleId}/service-status`), {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to clear service status');
      setServiceStatuses((current) => {
        const next = { ...current };
        delete next[scheduleId];
        return next;
      });
      setDrafts((current) => ({ ...current, [scheduleId]: draftFromStatus(null) }));
      setStatusFeedback((current) => ({ ...current, [scheduleId]: 'Service status notice cleared.' }));
    } catch (error) {
      setStatusFeedback((current) => ({ ...current, [scheduleId]: error.message || 'Unable to clear service status' }));
    }
  }

  if (loading) return <main className="role-dashboard"><p className="dashboard-loading">Loading driver dashboard...</p></main>;
  if (message) {
    return (
      <main className="role-dashboard">
        <section className="role-card-panel">
          <p className="eyebrow">Driver dashboard</p>
          <h1>Unable to load your dashboard.</h1>
          <p className="status-message">{message}</p>
          <button className="form-action" onClick={onLogout}>Sign out</button>
        </section>
      </main>
    );
  }

  const driver = dashboard?.driver || {};
  const schedules = Array.isArray(dashboard?.schedules) ? dashboard.schedules : [];

  return (
    <main className="role-dashboard">
      <header className="role-topbar">
        <div>
          <p className="eyebrow">Driver workspace</p>
          <h1>Welcome, {driver.name || user?.name || 'Driver'}.</h1>
          <p className="role-muted">Your assigned trips and passenger list.</p>
        </div>
        <button className="role-secondary-button" onClick={onLogout}>Sign out</button>
      </header>

      <section className="role-profile-grid">
        <article className="role-card-panel">
          <p className="eyebrow">Driver profile</p>
          <h2>{driver.licenseNumber || '—'}</h2>
          <p>{driver.phone || '—'}</p>
          <p>{driver.email || '—'}</p>
          <span className="role-status">{driver.status || 'available'}</span>
        </article>
        <article className="role-card-panel allocation-status-panel">
          <p className="eyebrow">Active schedules</p>
          <strong>{schedules.length}</strong>
          <p>{schedules.length ? 'Review your routes and passengers below.' : 'No active schedules are assigned to you.'}</p>
        </article>
      </section>

      {schedules.length ? (
        <div className="driver-schedule-list">
          {schedules.map((schedule) => {
            const days = schedule.daysOfWeek || [];
            const stops = schedule.stops || [];
            const students = schedule.students || [];
            const liveStatus = serviceStatuses[schedule._id] || null;
            const draft = drafts[schedule._id] || draftFromStatus(liveStatus);
            const feedback = statusFeedback[schedule._id] || '';

            return (
              <section className="role-card-panel transport-panel" key={schedule._id}>
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">Assigned trip</p>
                    <h2>{schedule.route?.name || 'Assigned route'}</h2>
                  </div>
                  <span className="role-status">{schedule.departureTime}–{schedule.arrivalTime}</span>
                </div>

                <div className="transport-detail-grid">
                  <div>
                    <small>Bus</small>
                    <strong>{schedule.bus?.busNumber || '—'}</strong>
                    <span>{schedule.bus?.registrationNumber || 'Registration unavailable'}</span>
                  </div>
                  <div>
                    <small>Operating days</small>
                    <strong>{days.length ? days.join(', ') : '—'}</strong>
                    <span>Departure {schedule.departureTime || '—'}</span>
                  </div>
                  <div>
                    <small>Route stops</small>
                    <strong>{stops.length}</strong>
                    <span>{stops.map((stop) => stop.name).join(' · ') || 'No stops configured'}</span>
                  </div>
                  <div>
                    <small>Allocated students</small>
                    <strong>{students.length}</strong>
                    <span>{students.length ? 'Passenger list below' : 'No students allocated'}</span>
                  </div>
                </div>

                <div className="service-status-card">
                  <div className="service-status-header">
                    <div>
                      <p className="eyebrow">Trip service update</p>
                      <h3>Notify students of trip status</h3>
                    </div>
                    <span className={serviceStatusBadgeClass(liveStatus?.status)}>
                      {formatServiceStatusLabel(liveStatus)}
                    </span>
                  </div>
                  {liveStatus?.updatedAt && (
                    <p className="service-status-meta">
                      Last updated by {liveStatus.updatedByName} ({liveStatus.updatedByRole}) · {formatUpdatedTimestamp(liveStatus.updatedAt)}
                    </p>
                  )}
                  <form className="service-status-form" onSubmit={(event) => handleStatusSubmit(event, schedule._id)}>
                    <select
                      aria-label="Trip service status"
                      value={draft.status}
                      onChange={(event) => updateDraft(schedule._id, {
                        status: event.target.value,
                        delayMinutes: event.target.value === 'delayed' ? draft.delayMinutes : '',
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
                      aria-label="Delay in minutes"
                      placeholder="Delay (min)"
                      value={draft.delayMinutes}
                      onChange={(event) => updateDraft(schedule._id, { delayMinutes: event.target.value })}
                      disabled={draft.status !== 'delayed'}
                      required={draft.status === 'delayed'}
                    />

                    <input
                      maxLength={240}
                      aria-label="Service notice message"
                      placeholder="Optional notice (e.g. Heavy traffic near Main Gate)"
                      value={draft.message}
                      onChange={(event) => updateDraft(schedule._id, { message: event.target.value })}
                    />

                    <button type="submit">Update status</button>
                    {liveStatus && (
                      <button
                        className="role-secondary-button"
                        type="button"
                        onClick={() => handleStatusClear(schedule._id)}
                      >
                        Clear
                      </button>
                    )}
                  </form>
                  {feedback && <p className="status-message">{feedback}</p>}
                </div>

                <div className="driver-lower-grid">
                  <div>
                    <h3>Ordered stops</h3>
                    {stops.length ? (
                      <ol className="stop-list">
                        {stops.map((stop) => (
                          <li key={stop._id}>
                            <span>{stop.sequence}</span>
                            <div>
                              <strong>{stop.name}</strong>
                              <small>{stop.pickupTime || 'Pickup time unavailable'}</small>
                            </div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="role-muted">No stops are configured for this route.</p>
                    )}
                  </div>
                  <div>
                    <h3>Allocated students</h3>
                    {students.length ? (
                      <div className="passenger-list">
                        {students.map((student, index) => (
                          <div className="passenger-row" key={student._id || student.studentId || index}>
                            <div>
                              <strong>{student.studentId || '—'} · {student.name || 'Student'}</strong>
                              <small>{student.department || 'Department unavailable'}</small>
                            </div>
                            <span>
                              {student.pickupStop?.name || 'Stop unavailable'}
                              {student.pickupStop?.pickupTime ? ` · ${student.pickupStop.pickupTime}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="role-muted">No students are allocated to this schedule.</p>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <section className="role-card-panel empty-dashboard-panel">
          <p className="eyebrow">Trip schedule</p>
          <h2>No active schedules yet.</h2>
          <p>Your administrator will assign schedules when you are rostered for service.</p>
        </section>
      )}
    </main>
  );
}
