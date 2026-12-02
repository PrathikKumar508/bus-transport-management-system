import { useEffect, useState } from 'react';
import { apiUrl, authHeaders } from './api.js';

const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const emptySchedule = { busId: '', driverId: '', routeId: '', departureTime: '', arrivalTime: '', daysOfWeek: ['monday'], isActive: true };

function label(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default function ScheduleManagement() {
  const [schedules, setSchedules] = useState([]); const [buses, setBuses] = useState([]); const [drivers, setDrivers] = useState([]); const [routes, setRoutes] = useState([]);
  const [form, setForm] = useState(emptySchedule); const [editingId, setEditingId] = useState(null); const [message, setMessage] = useState(''); const [loading, setLoading] = useState(true);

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

  function toggleDay(day) {
    setForm((current) => ({ ...current, daysOfWeek: current.daysOfWeek.includes(day) ? current.daysOfWeek.filter((item) => item !== day) : [...current.daysOfWeek, day] }));
  }

  async function saveSchedule(event) {
    event.preventDefault(); setMessage('Saving schedule...');
    try {
      const response = await fetch(apiUrl(`/schedules${editingId ? `/${editingId}` : ''}`), { method: editingId ? 'PUT' : 'POST', headers: authHeaders(true), body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to save schedule');
      await loadData();
      window.dispatchEvent(new Event('ctms:schedules-updated'));
      setForm(emptySchedule); setEditingId(null); setMessage('Schedule saved successfully.');
    } catch (error) { setMessage(error.message); }
  }

  async function deactivateSchedule(id) {
    if (!window.confirm('Deactivate this schedule?')) return;
    const response = await fetch(apiUrl(`/schedules/${id}`), { method: 'DELETE', headers: authHeaders() }); const data = await response.json();
    if (!response.ok) { setMessage(data.message || 'Unable to deactivate schedule'); return; }
    await loadData();
    window.dispatchEvent(new Event('ctms:schedules-updated'));
    setMessage('Schedule deactivated successfully.');
  }

  function editSchedule(schedule) {
    setEditingId(schedule._id);
    setForm({ busId: schedule.busId?._id || schedule.busId, driverId: schedule.driverId?._id || schedule.driverId, routeId: schedule.routeId?._id || schedule.routeId, departureTime: schedule.departureTime, arrivalTime: schedule.arrivalTime, daysOfWeek: schedule.daysOfWeek, isActive: schedule.isActive });
  }

  return <section className="bus-section schedule-section"><div><p className="eyebrow">Daily operations</p><h2>Schedule management</h2></div><form className="schedule-form" onSubmit={saveSchedule}><select value={form.busId} onChange={(event) => setForm({ ...form, busId: event.target.value })} required><option value="">Select bus</option>{buses.map((bus) => <option key={bus._id} value={bus._id}>{bus.busNumber} · {bus.status}</option>)}</select><select value={form.driverId} onChange={(event) => setForm({ ...form, driverId: event.target.value })} required><option value="">Select driver</option>{drivers.filter((driver) => driver.status !== 'inactive').map((driver) => <option key={driver._id} value={driver._id}>{driver.name} · {driver.status}</option>)}</select><select value={form.routeId} onChange={(event) => setForm({ ...form, routeId: event.target.value })} required><option value="">Select route</option>{routes.filter((route) => route.isActive !== false).map((route) => <option key={route._id} value={route._id}>{route.name}</option>)}</select><label>Departure<input type="time" value={form.departureTime} onChange={(event) => setForm({ ...form, departureTime: event.target.value })} required /></label><label>Arrival<input type="time" value={form.arrivalTime} onChange={(event) => setForm({ ...form, arrivalTime: event.target.value })} required /></label><div className="weekday-picker"><span>Days</span><div>{weekdays.map((day) => <label key={day}><input type="checkbox" checked={form.daysOfWeek.includes(day)} onChange={() => toggleDay(day)} />{label(day).slice(0, 3)}</label>)}</div></div><button type="submit">{editingId ? 'Update schedule' : 'Add schedule'}</button></form>{message && <p className="status-message">{message}</p>}<div className="table-wrap"><table><thead><tr><th>Bus</th><th>Driver</th><th>Route</th><th>Time</th><th>Days</th><th>Status</th><th>Action</th></tr></thead><tbody>{loading ? <tr><td colSpan="7" className="empty-cell">Loading schedules...</td></tr> : schedules.map((schedule) => <tr key={schedule._id}><td>{schedule.busId?.busNumber || 'Unknown bus'}</td><td>{schedule.driverId?.name || 'Unknown driver'}</td><td>{schedule.routeId?.name || 'Unknown route'}</td><td>{schedule.departureTime}–{schedule.arrivalTime}</td><td>{schedule.daysOfWeek.map(label).join(', ')}</td><td>{schedule.isActive ? 'Active' : 'Inactive'}</td><td><button className="secondary-button" onClick={() => editSchedule(schedule)}>Edit</button>{schedule.isActive && <> <button className="danger-button" onClick={() => deactivateSchedule(schedule._id)}>Deactivate</button></>}</td></tr>)}{!loading && !schedules.length && <tr><td colSpan="7" className="empty-cell">No schedules have been added yet.</td></tr>}</tbody></table></div></section>;
}
