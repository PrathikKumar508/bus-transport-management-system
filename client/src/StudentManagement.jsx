import { useEffect, useState } from 'react';
import { apiUrl, authHeaders } from './api.js';

const emptyStudent = { studentId: '', name: '', department: '', year: '', phone: '' };

export default function StudentManagement({ onDataChange = () => {} }) {
  const [students, setStudents] = useState([]); const [search, setSearch] = useState(''); const [form, setForm] = useState(emptyStudent); const [editingId, setEditingId] = useState(null); const [message, setMessage] = useState(''); const [loading, setLoading] = useState(true);

  async function loadStudents(searchTerm = search) {
    setLoading(true);
    try {
      const suffix = searchTerm.trim() ? `?search=${encodeURIComponent(searchTerm.trim())}` : '';
      const response = await fetch(apiUrl(`/students${suffix}`), { headers: authHeaders() }); const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to load students');
      setStudents(data.students);
    } catch (error) { setMessage(error.message); } finally { setLoading(false); }
  }

  useEffect(() => { loadStudents(''); }, []);

  async function saveStudent(event) {
    event.preventDefault(); setMessage('Saving student...');
    try {
      const response = await fetch(apiUrl(`/students/${editingId}`), { method: 'PUT', headers: authHeaders(true), body: JSON.stringify(form) }); const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to update student');
      await loadStudents(); await onDataChange(); window.dispatchEvent(new Event('ctms:students-updated')); setForm(emptyStudent); setEditingId(null); setMessage('Student updated successfully.');
    } catch (error) { setMessage(error.message || 'Unable to update student'); }
  }

  async function toggleStatus(student) {
    const active = student.user?.isActive !== false;
    const action = active ? 'deactivate' : 'activate';
    if (!window.confirm(`Are you sure you want to ${action} ${student.name}?`)) return;
    try {
      const response = await fetch(apiUrl(`/students/${student._id}/status`), { method: 'PATCH', headers: authHeaders(true), body: JSON.stringify({ isActive: !active }) }); const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to update student status');
      await loadStudents(); await onDataChange(); window.dispatchEvent(new Event('ctms:students-updated')); setMessage(`Student ${action}d successfully.`);
    } catch (error) { setMessage(error.message || 'Unable to update student status'); }
  }

  return <section className="bus-section student-section"><div><p className="eyebrow">People records</p><h2>Student management</h2></div><div className="student-search"><input placeholder="Search by name or student ID" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') loadStudents(); }} /><button className="secondary-button" type="button" onClick={() => loadStudents()}>Search</button></div>{editingId && <form className="student-edit-form" onSubmit={saveStudent}><input placeholder="Student ID" value={form.studentId} onChange={(event) => setForm({ ...form, studentId: event.target.value })} required /><input minLength="2" placeholder="Full name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /><input placeholder="Department" value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} required /><input placeholder="Year" value={form.year} onChange={(event) => setForm({ ...form, year: event.target.value })} required /><input placeholder="Phone (optional)" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /><button type="submit">Save student</button><button className="secondary-button" type="button" onClick={() => { setEditingId(null); setForm(emptyStudent); setMessage(''); }}>Cancel</button></form>}{message && <p className="status-message">{message}</p>}<div className="table-wrap"><table><thead><tr><th>Student ID</th><th>Name</th><th>Email</th><th>Department</th><th>Year</th><th>Phone</th><th>Status</th><th>Action</th></tr></thead><tbody>{loading ? <tr><td colSpan="8" className="empty-cell">Loading students...</td></tr> : students.map((student) => { const active = student.user?.isActive !== false; return <tr key={student._id}><td>{student.studentId}</td><td>{student.name}</td><td>{student.user?.email || '—'}</td><td>{student.department}</td><td>{student.year}</td><td>{student.phone || '—'}</td><td>{active ? 'Active' : 'Inactive'}</td><td><button className="secondary-button" onClick={() => { setEditingId(student._id); setForm({ studentId: student.studentId, name: student.name, department: student.department, year: student.year, phone: student.phone || '' }); setMessage(''); }}>Edit</button> <button className={active ? 'danger-button' : 'secondary-button'} onClick={() => toggleStatus(student)}>{active ? 'Deactivate' : 'Activate'}</button></td></tr>; })}{!loading && !students.length && <tr><td colSpan="8" className="empty-cell">No students found.</td></tr>}</tbody></table></div></section>;
}
