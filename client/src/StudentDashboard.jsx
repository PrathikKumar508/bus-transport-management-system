import { useEffect, useState } from 'react';
import { apiUrl, authHeaders } from './api.js';
import {
  formatServiceStatusLabel,
  formatUpdatedTimestamp,
  serviceStatusBadgeClass,
} from './serviceStatusMeta.js';
import './serviceStatus.css';

export default function StudentDashboard({ user, onLogout }) {
  const [dashboard, setDashboard] = useState(null);
  const [serviceStatus, setServiceStatus] = useState(null);
  const [message, setMessage] = useState('');
  const [statusNoticeError, setStatusNoticeError] = useState('');
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [loading, setLoading] = useState(true);

  async function loadServiceStatus() {
    setRefreshingStatus(true);
    setStatusNoticeError('');
    try {
      const response = await fetch(apiUrl('/student/service-status'), { headers: authHeaders() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to load service status');
      setServiceStatus(data.serviceStatus || null);
    } catch (error) {
      setStatusNoticeError(error.message || 'Unable to load service status');
    } finally {
      setRefreshingStatus(false);
    }
  }

  useEffect(() => {
    Promise.all([
      fetch(apiUrl('/student/dashboard'), { headers: authHeaders() }).then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Unable to load dashboard');
        return data;
      }),
      fetch(apiUrl('/student/service-status'), { headers: authHeaders() })
        .then(async (response) => {
          const data = await response.json();
          return response.ok ? (data.serviceStatus || null) : null;
        })
        .catch(() => null),
    ])
      .then(([dashboardData, liveStatus]) => {
        setDashboard(dashboardData);
        setServiceStatus(liveStatus);
      })
      .catch((error) => setMessage(error.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <main className="role-dashboard"><p className="dashboard-loading">Loading student dashboard...</p></main>;
  if (message) {
    return (
      <main className="role-dashboard">
        <section className="role-card-panel">
          <p className="eyebrow">Student dashboard</p>
          <h1>Unable to load your dashboard.</h1>
          <p className="status-message">{message}</p>
          <button className="form-action" onClick={onLogout}>Sign out</button>
        </section>
      </main>
    );
  }

  const student = dashboard?.student || {};
  const allocation = dashboard?.allocation || null;
  const scheduleTime = allocation?.schedule?.departureTime && allocation?.schedule?.arrivalTime
    ? `${allocation.schedule.departureTime}–${allocation.schedule.arrivalTime}`
    : 'Schedule unavailable';
  const scheduleDays = allocation?.schedule?.daysOfWeek?.length
    ? allocation.schedule.daysOfWeek.join(', ')
    : 'Operating days unavailable';

  return (
    <main className="role-dashboard">
      <header className="role-topbar">
        <div>
          <p className="eyebrow">Student workspace</p>
          <h1>Welcome, {student.name || user?.name || 'Student'}.</h1>
          <p className="role-muted">Your personal transport information.</p>
        </div>
        <button className="role-secondary-button" onClick={onLogout}>Sign out</button>
      </header>

      <section className="role-profile-grid">
        <article className="role-card-panel">
          <p className="eyebrow">Profile</p>
          <h2>{student.studentId || '—'}</h2>
          <p>{student.department || '—'} · Year {student.year || '—'}</p>
          <p>{student.email || '—'}</p>
          {student.phone && <p>{student.phone}</p>}
        </article>
        <article className="role-card-panel allocation-status-panel">
          <p className="eyebrow">Allocation status</p>
          <strong>{allocation ? 'Allocated' : 'Not allocated'}</strong>
          <p>{allocation ? 'Your transport details are ready below.' : 'An administrator has not assigned a bus yet.'}</p>
        </article>
      </section>

      {allocation ? (
        <section className="role-card-panel transport-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Your journey</p>
              <h2>{allocation.route?.name || 'Assigned route'}</h2>
            </div>
            <span className="role-status">Active allocation</span>
          </div>

          <div className="transport-detail-grid">
            <div>
              <small>Bus</small>
              <strong>{allocation.bus?.busNumber || '—'}</strong>
              <span>{allocation.bus?.registrationNumber || 'Registration unavailable'}</span>
            </div>
            <div>
              <small>Pickup stop</small>
              <strong>{allocation.stop?.name || '—'}</strong>
              <span>{allocation.stop?.pickupTime ? `Pickup at ${allocation.stop.pickupTime}` : 'Pickup time unavailable'}</span>
            </div>
            <div>
              <small>Schedule</small>
              <strong>{scheduleTime}</strong>
              <span>{scheduleDays}</span>
            </div>
            <div>
              <small>Driver</small>
              <strong>{allocation.driver?.name || '—'}</strong>
              <span>{allocation.driver?.phone || 'Contact unavailable'}</span>
            </div>
          </div>

          <div className="service-status-card" aria-live="polite">
            <div className="service-status-header">
              <div>
                <p className="eyebrow">Live service update</p>
                <h3>Bus status &amp; delay notice</h3>
              </div>
              <div className="service-status-actions">
                <span className={serviceStatusBadgeClass(serviceStatus?.status)}>
                  {formatServiceStatusLabel(serviceStatus)}
                </span>
                <button
                  className="role-secondary-button"
                  type="button"
                  onClick={loadServiceStatus}
                  disabled={refreshingStatus}
                >
                  {refreshingStatus ? 'Refreshing...' : 'Refresh status'}
                </button>
              </div>
            </div>
            {statusNoticeError && <p className="status-message">{statusNoticeError}</p>}
            {serviceStatus ? (
              <>
                <p className="service-status-note">
                  {serviceStatus.message || 'No additional remarks from transport staff.'}
                </p>
                <p className="service-status-meta">
                  Updated by {serviceStatus.updatedByName || 'Staff'} ({serviceStatus.updatedByRole})
                  {serviceStatus.updatedAt ? ` · ${formatUpdatedTimestamp(serviceStatus.updatedAt)}` : ''}
                </p>
              </>
            ) : (
              <p className="service-status-note">
                No delay or service alerts have been posted for your trip. Buses are expected to run as scheduled.
              </p>
            )}
          </div>
        </section>
      ) : (
        <section className="role-card-panel empty-dashboard-panel">
          <p className="eyebrow">Transport allocation</p>
          <h2>No active allocation yet.</h2>
          <p>Please contact the college transport administrator when you need a bus assignment.</p>
        </section>
      )}
    </main>
  );
}
