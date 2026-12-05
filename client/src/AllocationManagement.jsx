import { useEffect, useMemo, useRef, useState } from 'react';
import { apiUrl, authHeaders } from './api.js';
import ServiceStatusPanel from './ServiceStatusPanel.jsx';

const emptyAllocation = { studentId: '', scheduleId: '', routeId: '', stopId: '' };

function referenceId(reference) {
  if (!reference) return '';
  if (typeof reference === 'string') return reference;
  if (typeof reference === 'object') {
    const id = reference._id ?? reference.id;
    if (typeof id === 'string') return id;
    if (id && typeof id.toString === 'function') return id.toString();
  }
  return '';
}

export default function AllocationManagement({ onDataChange = () => {} }) {
  const [students, setStudents] = useState([]); const [schedules, setSchedules] = useState([]); const [stops, setStops] = useState([]); const [allocations, setAllocations] = useState([]);
  const [form, setForm] = useState(emptyAllocation); const [studentSearch, setStudentSearch] = useState(''); const [message, setMessage] = useState(''); const [loading, setLoading] = useState(true);
  const searchRef = useRef('');
  searchRef.current = studentSearch;

  async function loadData(searchTerm = searchRef.current) {
    setLoading(true);
    try {
      const suffix = searchTerm.trim() ? `?search=${encodeURIComponent(searchTerm.trim())}` : '';
      const responses = await Promise.all([`/students${suffix}`, '/schedules', '/allocations?status=active']);
      const data = await Promise.all(responses.map((path) => fetch(apiUrl(path), { headers: authHeaders() }).then(async (response) => ({ response, body: await response.json() }))));
      const failed = data.find(({ response }) => !response.ok);
      if (failed) throw new Error(failed.body.message || 'Unable to load allocation data');
      setStudents(data[0].body.students || []);
      setSchedules((data[1].body.schedules || []).filter((schedule) => schedule.isActive !== false));
      setAllocations(data[2].body.allocations || []);
    } catch (error) { setMessage(error.message || 'Unable to load allocation data'); } finally { setLoading(false); }
  }

  async function loadStops(scheduleId) {
    if (!scheduleId) { setStops([]); return; }
    try {
      const response = await fetch(apiUrl(`/schedules/${scheduleId}/stops`), { headers: authHeaders() }); const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to load stops');
      setStops(data.stops || []);
    } catch (error) { setMessage(error.message || 'Unable to load stops'); setStops([]); }
  }

  useEffect(() => {
    loadData('');
    const refreshData = () => loadData(searchRef.current);
    window.addEventListener('ctms:schedules-updated', refreshData);
    window.addEventListener('ctms:students-updated', refreshData);
    return () => {
      window.removeEventListener('ctms:schedules-updated', refreshData);
      window.removeEventListener('ctms:students-updated', refreshData);
    };
  }, []);

  useEffect(() => {
    const schedule = schedules.find((item) => item._id === form.scheduleId);
    const routeId = referenceId(schedule?.routeId);
    setForm((current) => ({ ...current, routeId, stopId: '' }));
    loadStops(form.scheduleId);
  }, [form.scheduleId]);

  useEffect(() => {
    if (!form.scheduleId) return;
    const schedule = schedules.find((item) => item._id === form.scheduleId);
    if (!schedule) {
      setForm((current) => ({ ...current, scheduleId: '', routeId: '', stopId: '' }));
      setStops([]);
      return;
    }
    const nextRouteId = referenceId(schedule.routeId);
    if (nextRouteId !== form.routeId) {
      setForm((current) => ({ ...current, routeId: nextRouteId, stopId: '' }));
      loadStops(form.scheduleId);
    }
  }, [schedules]);

  const selectedSchedule = schedules.find((schedule) => schedule._id === form.scheduleId);
  const activeBusCount = useMemo(() => {
    const busId = referenceId(selectedSchedule?.busId);
    return busId ? allocations.filter((allocation) => referenceId(allocation.scheduleId?.busId) === busId).length : 0;
  }, [allocations, selectedSchedule]);

  async function createAllocation(event) {
    event.preventDefault(); setMessage('Creating allocation...');
    try {
      const response = await fetch(apiUrl('/allocations'), { method: 'POST', headers: authHeaders(true), body: JSON.stringify(form) }); const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to create allocation');
      await loadData(); await onDataChange(); setForm(emptyAllocation); setStops([]); setMessage('Student allocated successfully.');
    } catch (error) { setMessage(error.message || 'Unable to create allocation'); }
  }

  async function cancelAllocation(id) {
    if (!window.confirm('Cancel this student allocation?')) return;
    try {
      const response = await fetch(apiUrl(`/allocations/${id}/cancel`), { method: 'PATCH', headers: authHeaders() }); const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to cancel allocation');
      await loadData(); await onDataChange(); setMessage('Allocation cancelled successfully.');
    } catch (error) { setMessage(error.message || 'Unable to cancel allocation'); }
  }

  return <>
    <section className="bus-section allocation-section"><div><p className="eyebrow">Student transport</p><h2>Allocation management</h2></div><div className="student-search"><input placeholder="Search students by name or ID" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') loadData(); }} /><button className="secondary-button" type="button" onClick={() => loadData()}>Search</button></div><form className="allocation-form" onSubmit={createAllocation}><select value={form.studentId} onChange={(event) => setForm({ ...form, studentId: event.target.value })} required><option value="">Select student</option>{students.filter((student) => student.user?.isActive !== false).map((student) => <option key={student._id} value={student._id}>{student.studentId} · {student.name}</option>)}</select><select value={form.scheduleId} onChange={(event) => setForm({ ...form, scheduleId: event.target.value })} required><option value="">Select active schedule</option>{schedules.map((schedule) => <option key={schedule._id} value={schedule._id}>{schedule.busId?.busNumber} · {schedule.routeId?.name} · {schedule.departureTime}–{schedule.arrivalTime}</option>)}</select><select value={form.stopId} onChange={(event) => setForm({ ...form, stopId: event.target.value })} required><option value="">Select stop</option>{stops.map((stop) => <option key={stop._id} value={stop._id}>{stop.sequence}. {stop.name}</option>)}</select><div className="capacity-summary">Bus capacity: <strong>{selectedSchedule?.busId?.capacity ?? '—'}</strong><br />Active allocations: <strong>{selectedSchedule ? `${activeBusCount} / ${selectedSchedule.busId?.capacity ?? '—'}` : '—'}</strong></div><button type="submit">Allocate student</button></form>{message && <p className="status-message">{message}</p>}<div className="table-wrap"><table><thead><tr><th>Student</th><th>Bus</th><th>Route</th><th>Stop</th><th>Schedule</th><th>Status</th><th>Action</th></tr></thead><tbody>{loading ? <tr><td colSpan="7" className="empty-cell">Loading allocations...</td></tr> : allocations.map((allocation) => <tr key={allocation._id}><td>{allocation.studentId?.studentId} · {allocation.studentId?.name}</td><td>{allocation.scheduleId?.busId?.busNumber || '—'}</td><td>{allocation.routeId?.name || allocation.scheduleId?.routeId?.name || '—'}</td><td>{allocation.stopId?.name || '—'}</td><td>{allocation.scheduleId?.departureTime}–{allocation.scheduleId?.arrivalTime}</td><td>{allocation.status}</td><td>{allocation.status === 'active' && <button className="danger-button" onClick={() => cancelAllocation(allocation._id)}>Cancel</button>}</td></tr>)}{!loading && !allocations.length && <tr><td colSpan="7" className="empty-cell">No active allocations found.</td></tr>}</tbody></table></div></section>
    <ServiceStatusPanel schedules={schedules} />
  </>;
}
