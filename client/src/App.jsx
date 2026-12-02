import { useEffect, useState } from 'react';
import { apiUrl, authHeaders } from './api.js';
import RouteStopManagement from './RouteStopManagement.jsx';
import ScheduleManagement from './ScheduleManagement.jsx';
import StudentManagement from './StudentManagement.jsx';
import AllocationManagement from './AllocationManagement.jsx';
import StudentDashboard from './StudentDashboard.jsx';
import DriverDashboard from './DriverDashboard.jsx';

const stats = ['Total buses', 'Total drivers', 'Total students', 'Active allocations'];
const emptyBus = { busNumber: '', registrationNumber: '', capacity: '', status: 'available' };
const emptyDriver = { name: '', licenseNumber: '', phone: '', email: '', password: '', status: 'available' };

function ArrowUpRight() {
  return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13 13 3M5 3h8v8" /></svg>;
}

function BusMark() {
  return <span className="brand-mark" aria-hidden="true"><span /></span>;
}

function Landing({ onShowRoles, onRoleSelect }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [spotlightX, setSpotlightX] = useState(null);
  const [activeNav, setActiveNav] = useState(0);

  useEffect(() => {
    const sectionIndexes = [
      { id: 'about', index: 1 },
      { id: 'roles', index: 2 },
      { id: 'how-it-works', index: 3 },
    ];

    function updateActiveSection() {
      if (window.scrollY < 260) {
        setActiveNav(0);
        return;
      }

      const marker = window.scrollY + window.innerHeight * 0.35;
      let currentIndex = 0;
      sectionIndexes.forEach(({ id, index }) => {
        const section = document.getElementById(id);
        if (section && section.offsetTop <= marker) currentIndex = index;
      });
      setActiveNav(currentIndex);
    }

    updateActiveSection();
    window.addEventListener('scroll', updateActiveSection, { passive: true });
    return () => window.removeEventListener('scroll', updateActiveSection);
  }, []);

  function scrollToSection(id) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    setMenuOpen(false);
  }

  return <div className="landing-page">
    <nav className="landing-nav spotlight-nav" aria-label="Main navigation" style={{ '--spotlight-x': spotlightX === null ? '50%' : `${spotlightX}px` }} onMouseMove={(event) => { const rect = event.currentTarget.getBoundingClientRect(); setSpotlightX(event.clientX - rect.left); }} onMouseLeave={() => setSpotlightX(null)}>
      <span className="nav-spotlight" aria-hidden="true" />
      <button className="brand-button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
        <BusMark /><span>CTMS</span>
      </button>
      <button className="mobile-menu-button" aria-label="Toggle menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>☰</button>
      <div className={`nav-links ${menuOpen ? 'nav-links-open' : ''}`}>
        <button className={activeNav === 0 ? 'nav-active' : ''} onClick={() => { setActiveNav(0); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Home</button>
        <button className={activeNav === 1 ? 'nav-active' : ''} onClick={() => { setActiveNav(1); scrollToSection('about'); }}>About</button>
        <button className={activeNav === 2 ? 'nav-active' : ''} onClick={() => { setActiveNav(2); scrollToSection('roles'); }}>Features</button>
        <button className={activeNav === 3 ? 'nav-active' : ''} onClick={() => { setActiveNav(3); scrollToSection('how-it-works'); }}>How it works</button>
        <button className="nav-login" onClick={onShowRoles}>Login <ArrowUpRight /></button>
      </div>
    </nav>

    <main>
      <section className="hero-section">
        <div className="hero-copy">
          <p className="kicker"><span className="kicker-dot" /> College bus transport management</p>
          <h1>College transportation.<br /><em>Simplified.</em></h1>
          <p className="hero-description">One centralized platform to manage college transportation for administrators, students and drivers.</p>
          <div className="hero-actions">
            <button className="primary-button" onClick={onShowRoles}>Get started <ArrowUpRight /></button>
            <button className="text-button" onClick={() => scrollToSection('roles')}>Explore features <span>↓</span></button>
          </div>
        </div>
        <div className="hero-visual" aria-label="Connected college transport overview">
          <div className="visual-glow" />
          <div className="route-line route-line-one" />
          <div className="route-line route-line-two" />
          <div className="route-node node-one"><span className="node-icon">◈</span><small>Routes</small></div>
          <div className="route-node node-two"><span className="node-icon">●</span><small>Students</small></div>
          <div className="route-node node-three"><span className="node-icon">▰</span><small>Buses</small></div>
          <div className="visual-core"><BusMark /><strong>CTMS</strong><span>Connected transport</span></div>
          <p className="visual-caption">One system. Every journey.</p>
        </div>
        <div className="hero-footnote"><span>01</span><span>Centralized operations</span><span className="footnote-line" /><span>Scroll to explore</span></div>
      </section>

      <section className="intro-strip" id="about">
        <div className="about-visual" aria-hidden="true">
          <div className="about-orbit orbit-one" />
          <div className="about-orbit orbit-two" />
          <div className="about-orbit orbit-three" />
          <div className="about-center"><BusMark /><span>CTMS</span></div>
          <div className="about-spark spark-one" />
          <div className="about-spark spark-two" />
          <div className="about-spark spark-three" />
          <div className="about-visual-caption">One connected workspace</div>
        </div>
        <div className="about-copy">
          <p className="section-label">/ About CTMS</p>
          <h2>Transport operations, <span>made clearer.</span></h2>
          <p>CTMS brings the essential parts of college transportation into one dependable workspace—helping teams stay organized while keeping transport information easy to access.</p>
          <div className="about-benefits">
            <div><span className="benefit-number">01</span><div><h3>Centralized Management</h3><p>Keep core transport records together and easy to manage.</p></div></div>
            <div><span className="benefit-number">02</span><div><h3>Organized Scheduling</h3><p>Give every assignment a clear place in the daily operation.</p></div></div>
            <div><span className="benefit-number">03</span><div><h3>Role-Based Access</h3><p>Show each user the information relevant to their role.</p></div></div>
          </div>
        </div>
      </section>

      <section className="roles-section" id="roles">
        <div className="section-heading"><div><p className="section-label">/ Built for every journey</p><h2>One platform.<br /><span>Three perspectives.</span></h2></div><p>Designed around the people who keep college transportation moving.</p></div>
        <div className="role-grid">
          <RoleCard number="01" title="Admin" accent="admin" description="Manage the complete transport operation from one central dashboard." items={['Buses and drivers', 'Routes and stops', 'Schedules and allocations']} onSelect={() => onRoleSelect('admin')} />
          <RoleCard number="02" title="Student" accent="student" description="Find the transport details that matter to your college day." items={['Allocated bus', 'Route and stop information', 'Personal schedule']} onSelect={() => onRoleSelect('student')} />
          <RoleCard number="03" title="Driver" accent="driver" description="See every assignment clearly before heading out on the road." items={['Assigned bus details', 'Routes and stops', 'Trip schedules']} onSelect={() => onRoleSelect('driver')} />
        </div>
      </section>

      <section className="steps-section" id="how-it-works">
        <div className="section-heading"><div><p className="section-label">/ How it works</p><h2>From planning<br /><span>to the road.</span></h2></div><p>A simple flow that keeps everyone informed and every allocation accountable.</p></div>
        <div className="steps-grid"><Step number="01" title="Admin sets the system" text="The administrator manages buses, drivers, routes, stops and schedules." /><Step number="02" title="Students get allocated" text="Students are registered and assigned to the right bus, route and stop." /><Step number="03" title="Everyone stays informed" text="Students and drivers log in to view the transport information relevant to them." /></div>
      </section>
    </main>

    <footer className="landing-footer"><div className="footer-brand"><BusMark /><strong>CTMS</strong><p>Clearer transport management<br />for every college journey.</p></div><div className="footer-links"><div><span>Explore</span><button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>Home</button><button onClick={() => scrollToSection('about')}>About</button><button onClick={() => scrollToSection('roles')}>Features</button></div><div><span>Access</span><button onClick={onShowRoles}>Login</button><button onClick={() => scrollToSection('how-it-works')}>How it works</button></div></div><div className="footer-bottom"><span>College project attribution placeholder</span><span>© 2025 CTMS. Built for better journeys.</span></div></footer>
  </div>;
}

function RoleCard({ number, title, accent, description, items, onSelect }) {
  return <article className={`role-card role-${accent}`} role="link" tabIndex="0" onClick={onSelect} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(); } }}><div className="card-top"><span>{number}</span><ArrowUpRight /></div><div className="role-icon">{accent === 'admin' ? '⌘' : accent === 'student' ? '◌' : '↗'}</div><h3>{title}</h3><p>{description}</p><ul>{items.map((item) => <li key={item}><span>+</span>{item}</li>)}</ul></article>;
}

function Step({ number, title, text }) {
  return <article className="step-card"><span className="step-number">{number}</span><div><h3>{title}</h3><p>{text}</p></div><ArrowUpRight /></article>;
}

const roleLabels = { admin: 'Admin', student: 'Student', driver: 'Driver' };

function Login({ role, onLogin, onBack, onRegister }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage('Signing in...');
    try {
      const response = await fetch(apiUrl('/auth/login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, role }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to sign in');
      localStorage.setItem('transport_token', data.token);
      onLogin(data.user);
    } catch (error) { setMessage(error.message); }
  }

  return <main className="auth-page"><button className="back-button" onClick={onBack}>← Back to roles</button><section className="auth-card"><p className="eyebrow">{roleLabels[role]} access</p><h1>{roleLabels[role]} Login</h1><p className="muted">Sign in to your CTMS {roleLabels[role].toLowerCase()} dashboard.</p><form onSubmit={handleSubmit} className="form-stack"><label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label><label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label><button type="submit">Login as {roleLabels[role]}</button></form>{role === 'student' && <p className="auth-note">Need an account? <button className="auth-link" type="button" onClick={onRegister}>Create a student account</button></p>}{role === 'driver' && <p className="auth-note">Driver accounts are created by an administrator.</p>}{role === 'admin' && <p className="auth-note">Admin accounts are provisioned privately.</p>}{message && <p className="status-message">{message}</p>}</section></main>;
}

function StudentRegister({ onRegistered, onBack }) {
  const [form, setForm] = useState({ name: '', studentId: '', department: '', year: '', phone: '', email: '', password: '' });
  const [message, setMessage] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage('Creating account...');
    try {
      const response = await fetch(apiUrl('/auth/register'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, role: 'student' }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to create account');
      localStorage.setItem('transport_token', data.token);
      onRegistered(data.user);
    } catch (error) { setMessage(error.message); }
  }

  return <main className="auth-page"><button className="back-button" onClick={onBack}>← Back to student login</button><section className="auth-card register-card"><p className="eyebrow">Student registration</p><h1>Create account</h1><p className="muted">Register your student transport profile.</p><form onSubmit={handleSubmit} className="form-stack"><label>Full name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label><label>Student ID<input value={form.studentId} onChange={(event) => setForm({ ...form, studentId: event.target.value })} required /></label><div className="form-row"><label>Department<input value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} required /></label><label>Year<input value={form.year} onChange={(event) => setForm({ ...form, year: event.target.value })} required /></label></div><label>Phone<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label><label>Email<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></label><label>Password<input type="password" minLength="8" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required /></label><button type="submit">Create student account</button></form>{message && <p className="status-message">{message}</p>}</section></main>;
}

function AdminDashboard({ user, onLogout }) {
  const [buses, setBuses] = useState([]); const [busForm, setBusForm] = useState(emptyBus); const [editingId, setEditingId] = useState(null); const [drivers, setDrivers] = useState([]); const [driverForm, setDriverForm] = useState(emptyDriver); const [editingDriverId, setEditingDriverId] = useState(null); const [driverMessage, setDriverMessage] = useState(''); const [busMessage, setBusMessage] = useState(''); const [dashboardStats, setDashboardStats] = useState(null); const [statsMessage, setStatsMessage] = useState('');
  async function loadBuses() { const response = await fetch(apiUrl('/buses'), { headers: authHeaders() }); const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Unable to load buses'); setBuses(data.buses); }
  async function loadStats() { setStatsMessage(''); const response = await fetch(apiUrl('/admin/stats'), { headers: authHeaders() }); const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Unable to load dashboard statistics'); setDashboardStats(data.stats); }
  async function handleBusSubmit(event) { event.preventDefault(); setBusMessage('Saving bus...'); try { const response = await fetch(apiUrl(`/buses${editingId ? `/${editingId}` : ''}`), { method: editingId ? 'PUT' : 'POST', headers: authHeaders(true), body: JSON.stringify(busForm) }); const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Unable to save bus'); setBuses((current) => (editingId ? current.map((bus) => (bus._id === editingId ? data.bus : bus)) : [...current, data.bus]).sort((a, b) => a.busNumber.localeCompare(b.busNumber))); await loadStats(); setBusForm(emptyBus); setEditingId(null); setBusMessage(editingId ? 'Bus updated successfully.' : 'Bus added successfully.'); } catch (error) { setBusMessage(error.message); } }
  async function handleBusDelete(id) { if (!window.confirm('Delete this bus?')) return; const response = await fetch(apiUrl(`/buses/${id}`), { method: 'DELETE', headers: authHeaders() }); const data = await response.json(); if (!response.ok) { setBusMessage(data.message || 'Unable to delete bus'); return; } setBuses((current) => current.filter((bus) => bus._id !== id)); await loadStats(); }
  async function loadDrivers() { const response = await fetch(apiUrl('/drivers'), { headers: authHeaders() }); const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Unable to load drivers'); setDrivers(data.drivers); }
  async function handleDriverSubmit(event) { event.preventDefault(); setDriverMessage('Saving driver...'); try { const response = await fetch(apiUrl(`/drivers${editingDriverId ? `/${editingDriverId}` : ''}`), { method: editingDriverId ? 'PUT' : 'POST', headers: authHeaders(true), body: JSON.stringify(driverForm) }); const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Unable to save driver'); setDrivers((current) => (editingDriverId ? current.map((driver) => (driver._id === editingDriverId ? data.driver : driver)) : [...current, data.driver]).sort((a, b) => a.name.localeCompare(b.name))); await loadStats(); setDriverForm(emptyDriver); setEditingDriverId(null); setDriverMessage(editingDriverId ? 'Driver updated successfully.' : 'Driver added successfully.'); } catch (error) { setDriverMessage(error.message); } }
  async function handleDriverDelete(id) { if (!window.confirm('Delete this driver?')) return; const response = await fetch(apiUrl(`/drivers/${id}`), { method: 'DELETE', headers: authHeaders() }); const data = await response.json(); if (!response.ok) { setDriverMessage(data.message || 'Unable to delete driver'); return; } setDrivers((current) => current.filter((driver) => driver._id !== id)); await loadStats(); }
  useEffect(() => { loadBuses().catch((error) => setBusMessage(error.message)); loadDrivers().catch((error) => setDriverMessage(error.message)); loadStats().catch((error) => setStatsMessage(error.message)); }, []);
  const stats = dashboardStats || { totalBuses: 0, totalDrivers: 0, totalStudents: 0, activeAllocations: 0 };
  const cards = [
    { label: 'Total buses', value: stats.totalBuses, detail: 'Live bus records' },
    { label: 'Total drivers', value: stats.totalDrivers, detail: 'Live driver records' },
    { label: 'Total students', value: stats.totalStudents, detail: 'Live student records' },
    { label: 'Active allocations', value: stats.activeAllocations, detail: 'Active allocation records' },
  ];
  return <main className="dashboard-page admin-dashboard"><header className="topbar"><div><p className="eyebrow">Admin workspace</p><h1>Transport dashboard</h1></div><div className="topbar-actions"><span>{user.name}</span><button className="secondary-button" onClick={onLogout}>Sign out</button></div></header><section className="welcome-panel"><div><p className="eyebrow">Overview</p><h2>Good to see you, {user.name}.</h2><p className="muted">Manage the college transport system from one place.</p></div><span className="role-badge">Administrator</span></section>{statsMessage && <p className="status-message">{statsMessage}</p>}<section className="stats-grid" aria-label="Transport statistics">{cards.map((stat) => <article className="stat-card" key={stat.label}><p className="muted">{stat.label}</p><strong>{dashboardStats ? stat.value : '…'}</strong><small>{stat.detail}</small></article>)}</section><section className="bus-section"><div><p className="eyebrow">Transport records</p><h2>Bus management</h2></div><form className="bus-form" onSubmit={handleBusSubmit}><input placeholder="Bus number" value={busForm.busNumber} onChange={(event) => setBusForm({ ...busForm, busNumber: event.target.value })} required /><input placeholder="Registration number" value={busForm.registrationNumber} onChange={(event) => setBusForm({ ...busForm, registrationNumber: event.target.value })} required /><input type="number" min="1" placeholder="Capacity" value={busForm.capacity} onChange={(event) => setBusForm({ ...busForm, capacity: event.target.value })} required /><select value={busForm.status} onChange={(event) => setBusForm({ ...busForm, status: event.target.value })}><option value="available">Available</option><option value="active">Active</option><option value="maintenance">Maintenance</option></select><button type="submit">{editingId ? 'Update bus' : 'Add bus'}</button></form>{busMessage && <p className="status-message">{busMessage}</p>}<div className="table-wrap"><table><thead><tr><th>Bus number</th><th>Registration</th><th>Capacity</th><th>Status</th><th>Action</th></tr></thead><tbody>{buses.map((bus) => <tr key={bus._id}><td>{bus.busNumber}</td><td>{bus.registrationNumber}</td><td>{bus.capacity}</td><td>{bus.status}</td><td><button className="secondary-button" onClick={() => { setEditingId(bus._id); setBusForm({ busNumber: bus.busNumber, registrationNumber: bus.registrationNumber, capacity: bus.capacity, status: bus.status }); }}>Edit</button> <button className="danger-button" onClick={() => handleBusDelete(bus._id)}>Delete</button></td></tr>)}{!buses.length && <tr><td colSpan="5" className="empty-cell">No buses have been added yet.</td></tr>}</tbody></table></div></section><section className="bus-section"><div><p className="eyebrow">People records</p><h2>Driver management</h2></div><form className="bus-form driver-form" onSubmit={handleDriverSubmit}><input placeholder="Full name" value={driverForm.name} onChange={(event) => setDriverForm({ ...driverForm, name: event.target.value })} required /><input placeholder="License number" value={driverForm.licenseNumber} onChange={(event) => setDriverForm({ ...driverForm, licenseNumber: event.target.value })} required /><input placeholder="Phone" value={driverForm.phone} onChange={(event) => setDriverForm({ ...driverForm, phone: event.target.value })} required /><input type="email" placeholder="Email" value={driverForm.email} onChange={(event) => setDriverForm({ ...driverForm, email: event.target.value })} required /><input type="password" placeholder={editingDriverId ? 'New password (optional)' : 'Temporary password'} value={driverForm.password} onChange={(event) => setDriverForm({ ...driverForm, password: event.target.value })} required={!editingDriverId} /><select value={driverForm.status} onChange={(event) => setDriverForm({ ...driverForm, status: event.target.value })}><option value="available">Available</option><option value="assigned">Assigned</option><option value="inactive">Inactive</option></select><button type="submit">{editingDriverId ? 'Update driver' : 'Add driver'}</button></form>{driverMessage && <p className="status-message">{driverMessage}</p>}<div className="table-wrap"><table><thead><tr><th>Name</th><th>License</th><th>Phone</th><th>Email</th><th>Status</th><th>Action</th></tr></thead><tbody>{drivers.map((driver) => <tr key={driver._id}><td>{driver.name}</td><td>{driver.licenseNumber}</td><td>{driver.phone}</td><td>{driver.email}</td><td>{driver.status}</td><td><button className="secondary-button" onClick={() => { setEditingDriverId(driver._id); setDriverForm({ name: driver.name, licenseNumber: driver.licenseNumber, phone: driver.phone, email: driver.email, password: '', status: driver.status }); }}>Edit</button> <button className="danger-button" onClick={() => handleDriverDelete(driver._id)}>Delete</button></td></tr>)}{!drivers.length && <tr><td colSpan="6" className="empty-cell">No drivers have been added yet.</td></tr>}</tbody></table></div></section><RouteStopManagement /><ScheduleManagement /><StudentManagement onDataChange={loadStats} /><AllocationManagement onDataChange={loadStats} /></main>;
}

export default function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [user, setUser] = useState(null);
  useEffect(() => {
    const handleHistoryChange = () => setPath(window.location.pathname);
    window.addEventListener('popstate', handleHistoryChange);
    return () => window.removeEventListener('popstate', handleHistoryChange);
  }, []);

  function navigate(nextPath) {
    window.history.pushState({}, '', nextPath);
    setPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showRoles() {
    if (path !== '/') navigate('/');
    window.setTimeout(() => document.getElementById('roles')?.scrollIntoView({ behavior: 'smooth' }), path === '/' ? 0 : 80);
  }

  function handleLoginSuccess(loggedInUser) {
    setUser(loggedInUser);
    navigate(`/dashboard/${loggedInUser.role}`);
  }

  function returnToRoles() {
    navigate('/');
    window.setTimeout(() => document.getElementById('roles')?.scrollIntoView({ behavior: 'smooth' }), 80);
  }

  function openStudentRegistration() {
    navigate('/register/student');
  }

  if (user?.role === 'admin' && path === '/dashboard/admin') return <AdminDashboard user={user} onLogout={() => { localStorage.removeItem('transport_token'); setUser(null); navigate('/'); }} />;
  if (user?.role === 'student' && path === '/dashboard/student') return <StudentDashboard user={user} onLogout={() => { localStorage.removeItem('transport_token'); setUser(null); navigate('/'); }} />;
  if (user?.role === 'driver' && path === '/dashboard/driver') return <DriverDashboard user={user} onLogout={() => { localStorage.removeItem('transport_token'); setUser(null); navigate('/'); }} />;
  const loginMatch = path.match(/^\/login\/(admin|student|driver)$/);
  if (path === '/register/student') return <StudentRegister onRegistered={handleLoginSuccess} onBack={() => navigate('/login/student')} />;
  if (loginMatch) return <Login role={loginMatch[1]} onLogin={handleLoginSuccess} onBack={returnToRoles} onRegister={openStudentRegistration} />;
  return <Landing onShowRoles={showRoles} onRoleSelect={(role) => navigate(`/login/${role}`)} />;
}

function RoleDashboardNotice({ role, onLogout }) {
  const label = roleLabels[role];
  return <main className="auth-page"><section className="auth-card"><p className="eyebrow">{label} dashboard</p><h1>Access confirmed.</h1><p className="muted">Your {label.toLowerCase()} account is authenticated. The {label.toLowerCase()} dashboard module will be connected when that team module is integrated.</p><button className="form-action" onClick={onLogout}>Sign out</button></section></main>;
}
