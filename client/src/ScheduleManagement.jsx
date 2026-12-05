import { useEffect, useMemo, useState } from 'react';
import { apiUrl, authHeaders } from './api.js';

const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const emptySchedule = {
  busId: '',
  driverId: '',
  routeId: '',
  departureTime: '',
  arrivalTime: '',
  daysOfWeek: ['monday'],
  isActive: true,
};

function label(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function referenceId(reference) {
  if (!reference) return '';
  if (typeof reference === 'string') return reference;
  return reference._id || '';
}

function sortDays(days) {
  return [...days].sort((left, right) => weekdays.indexOf(left) - weekdays.indexOf(right));
}

function minutes(time) {
  const [hours, mins] = time.split(':').map(Number);
  return hours * 60 + mins;
}

export default function ScheduleManagement() {
  const [schedules, setSchedules] = useState([]);
  const [buses, setBuses] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [form, setForm] = useState(emptySchedule);
  const [editingId, setEditingId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [routeFilter, setRouteFilter] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  async function loadData() {
    setLoading(true);
    const headers = authHeaders();
    const results = await Promise.all(['/schedules', '/buses', '/drivers', '/routes'].map(async (path) => {
      try {
        const response = await fetch(apiUrl(path), { headers });
        const body = await response.json();
        return { path, response, body };
      } catch (error) {
        return { path, error };
      }
    }));
    const failures = [];
    results.forEach(({ path, response, body, error }) => {
      if (error || !response?.ok) {
        failures.push(body?.message || error?.message || `Unable to load ${path}`);
        return;
      }
      if (path === '/schedules') setSchedules(body.schedules || []);
      if (path === '/buses') setBuses(body.buses || []);
      if (path === '/drivers') setDrivers(body.drivers || []);
      if (path === '/routes') setRoutes(body.routes || []);
    });
    setMessage(failures.length ? failures.join(' · ') : '');
    setLoading(false);
  }

  useEffect(() => {
    loadData();
    const refreshRoutes = () => {
      fetch(apiUrl('/routes'), { headers: authHeaders() })
        .then(async (response) => ({ response, body: await response.json() }))
        .then(({ response, body }) => {
          if (!response.ok) throw new Error(body.message || 'Unable to refresh routes');
          setRoutes(body.routes || []);
        })
        .catch((error) => setMessage(error.message));
    };
    window.addEventListener('ctms:routes-updated', refreshRoutes);
    return () => window.removeEventListener('ctms:routes-updated', refreshRoutes);
  }, []);

  const busOptions = useMemo(
    () => buses.filter((bus) => bus.status !== 'maintenance' || bus._id === form.busId),
    [buses, form.busId],
  );
  const driverOptions = useMemo(
    () => drivers.filter((driver) => driver.status !== 'inactive' || driver._id === form.driverId),
    [drivers, form.driverId],
  );
  const routeOptions = useMemo(
    () => routes.filter((route) => route.isActive !== false || route._id === form.routeId),
    [routes, form.routeId],
  );

  const visibleSchedules = useMemo(
    () => schedules.filter((schedule) => {
      if (statusFilter === 'active' && !schedule.isActive) return false;
      if (statusFilter === 'inactive' && schedule.isActive) return false;
      if (routeFilter && referenceId(schedule.routeId) !== routeFilter) return false;
      return true;
    }),
    [schedules, statusFilter, routeFilter],
  );

  function toggleDay(day) {
    setForm((current) => {
      const nextDays = current.daysOfWeek.includes(day)
        ? current.daysOfWeek.filter((item) => item !== day)
        : [...current.daysOfWeek, day];
      return { ...current, daysOfWeek: sortDays(nextDays) };
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(emptySchedule);
    setMessage('');
  }

  async function saveSchedule(event) {
    event.preventDefault();
    if (!form.daysOfWeek.length) {
      setMessage('Select at least one operating weekday.');
      return;
    }
    if (!timePattern.test(form.departureTime) || !timePattern.test(form.arrivalTime)) {
      setMessage('Departure and arrival times must use HH:mm format.');
      return;
    }
    if (minutes(form.arrivalTime) <= minutes(form.departureTime)) {
      setMessage('Arrival time must be later than departure time.');
      return;
    }
    if (editingId && form.isActive === false) {
      const existingSchedule = schedules.find((item) => item._id === editingId);
      if (existingSchedule?.isActive !== false && !window.confirm('Deactivate this schedule?')) {
        return;
      }
    }

    setSaving(true);
    setMessage('Saving schedule...');
    try {
      const response = await fetch(apiUrl(`/schedules${editingId ? `/${editingId}` : ''}`), {
        method: editingId ? 'PUT' : 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({
          ...form,
          daysOfWeek: sortDays(form.daysOfWeek),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to save schedule');
      await loadData();
      window.dispatchEvent(new Event('ctms:schedules-updated'));
      setForm(emptySchedule);
      setEditingId(null);
      setMessage(editingId ? 'Schedule updated successfully.' : 'Schedule saved successfully.');
    } catch (error) {
      setMessage(error.message || 'Unable to save schedule');
    } finally {
      setSaving(false);
    }
  }

  async function deactivateSchedule(id) {
    if (!window.confirm('Deactivate this schedule?')) return;
    try {
      const response = await fetch(apiUrl(`/schedules/${id}`), { method: 'DELETE', headers: authHeaders() });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.message || 'Unable to deactivate schedule');
        return;
      }
      if (editingId === id) {
        setEditingId(null);
        setForm(emptySchedule);
      }
      await loadData();
      window.dispatchEvent(new Event('ctms:schedules-updated'));
      setMessage('Schedule deactivated successfully.');
    } catch (error) {
      setMessage(error.message || 'Unable to deactivate schedule');
    }
  }

  async function activateSchedule(schedule) {
    setMessage('Activating schedule...');
    try {
      const response = await fetch(apiUrl(`/schedules/${schedule._id}`), {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify({
          busId: referenceId(schedule.busId),
          driverId: referenceId(schedule.driverId),
          routeId: referenceId(schedule.routeId),
          departureTime: schedule.departureTime,
          arrivalTime: schedule.arrivalTime,
          daysOfWeek: sortDays(schedule.daysOfWeek || []),
          isActive: true,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to activate schedule');
      if (editingId === schedule._id) {
        setForm((current) => ({ ...current, isActive: true }));
      }
      await loadData();
      window.dispatchEvent(new Event('ctms:schedules-updated'));
      setMessage('Schedule activated successfully.');
    } catch (error) {
      setMessage(error.message || 'Unable to activate schedule');
    }
  }

  function editSchedule(schedule) {
    setEditingId(schedule._id);
    setForm({
      busId: referenceId(schedule.busId),
      driverId: referenceId(schedule.driverId),
      routeId: referenceId(schedule.routeId),
      departureTime: schedule.departureTime,
      arrivalTime: schedule.arrivalTime,
      daysOfWeek: sortDays(schedule.daysOfWeek || []),
      isActive: schedule.isActive !== false,
    });
    setMessage('');
  }

  return (
    <section className="bus-section schedule-section">
      <div>
        <p className="eyebrow">Daily operations</p>
        <h2>Schedule management</h2>
      </div>
      <form className="schedule-form" onSubmit={saveSchedule}>
        <select
          aria-label="Bus"
          value={form.busId}
          onChange={(event) => setForm({ ...form, busId: event.target.value })}
          required
        >
          <option value="">Select bus</option>
          {busOptions.map((bus) => (
            <option key={bus._id} value={bus._id}>
              {bus.busNumber} · Cap {bus.capacity} · {bus.status}
              {bus.status === 'maintenance' ? ' (unavailable)' : ''}
            </option>
          ))}
        </select>
        <select
          aria-label="Driver"
          value={form.driverId}
          onChange={(event) => setForm({ ...form, driverId: event.target.value })}
          required
        >
          <option value="">Select driver</option>
          {driverOptions.map((driver) => (
            <option key={driver._id} value={driver._id}>
              {driver.name} · {driver.status}
              {driver.status === 'inactive' ? ' (unavailable)' : ''}
            </option>
          ))}
        </select>
        <select
          aria-label="Route"
          value={form.routeId}
          onChange={(event) => setForm({ ...form, routeId: event.target.value })}
          required
        >
          <option value="">Select route</option>
          {routeOptions.map((route) => (
            <option key={route._id} value={route._id}>
              {route.name}{route.isActive === false ? ' (Inactive)' : ''}
            </option>
          ))}
        </select>
        <label>
          Departure
          <input
            type="time"
            value={form.departureTime}
            onChange={(event) => setForm({ ...form, departureTime: event.target.value })}
            required
          />
        </label>
        <label>
          Arrival
          <input
            type="time"
            value={form.arrivalTime}
            onChange={(event) => setForm({ ...form, arrivalTime: event.target.value })}
            required
          />
        </label>
        <div className="weekday-picker">
          <span>Days</span>
          <div>
            {weekdays.map((day) => (
              <label key={day}>
                <input
                  type="checkbox"
                  checked={form.daysOfWeek.includes(day)}
                  onChange={() => toggleDay(day)}
                />
                {label(day).slice(0, 3)}
              </label>
            ))}
          </div>
        </div>
        {editingId && (
          <label>
            Status
            <select
              value={String(form.isActive)}
              onChange={(event) => setForm({ ...form, isActive: event.target.value === 'true' })}
            >
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </label>
        )}
        <button type="submit" disabled={saving}>
          {saving ? 'Saving...' : editingId ? 'Update schedule' : 'Add schedule'}
        </button>
        {editingId && (
          <div>
            <button type="button" className="secondary-button" onClick={cancelEdit}>
              Cancel
            </button>
          </div>
        )}
      </form>

      <div className="student-search">
        <select
          aria-label="Filter schedules by status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="active">Active schedules</option>
          <option value="inactive">Inactive schedules</option>
        </select>
        <select
          aria-label="Filter schedules by route"
          value={routeFilter}
          onChange={(event) => setRouteFilter(event.target.value)}
        >
          <option value="">All routes</option>
          {routes.map((route) => (
            <option key={route._id} value={route._id}>
              {route.name}{route.isActive === false ? ' (Inactive)' : ''}
            </option>
          ))}
        </select>
        <button type="button" className="secondary-button" onClick={loadData}>
          Refresh
        </button>
      </div>

      {message && <p className="status-message">{message}</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Bus</th>
              <th>Driver</th>
              <th>Route</th>
              <th>Time</th>
              <th>Days</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="7" className="empty-cell">Loading schedules...</td>
              </tr>
            ) : (
              visibleSchedules.map((schedule) => (
                <tr key={schedule._id}>
                  <td>{schedule.busId?.busNumber || 'Unknown bus'}</td>
                  <td>{schedule.driverId?.name || 'Unknown driver'}</td>
                  <td>{schedule.routeId?.name || 'Unknown route'}</td>
                  <td>{schedule.departureTime}–{schedule.arrivalTime}</td>
                  <td>{(schedule.daysOfWeek || []).map(label).join(', ')}</td>
                  <td>{schedule.isActive ? 'Active' : 'Inactive'}</td>
                  <td>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => editSchedule(schedule)}
                    >
                      Edit
                    </button>{' '}
                    {schedule.isActive ? (
                      <button
                        type="button"
                        className="danger-button"
                        onClick={() => deactivateSchedule(schedule._id)}
                      >
                        Deactivate
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => activateSchedule(schedule)}
                      >
                        Activate
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
            {!loading && !visibleSchedules.length && (
              <tr>
                <td colSpan="7" className="empty-cell">
                  {schedules.length ? 'No schedules match the selected filter.' : 'No schedules have been added yet.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
