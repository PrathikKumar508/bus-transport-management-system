import { useEffect, useState } from 'react';
import { apiUrl, authHeaders } from './api.js';

const emptyRoute = { name: '', description: '', isActive: true };
const emptyStop = { routeId: '', name: '', sequence: '', pickupTime: '' };
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function referenceId(reference) {
  if (!reference) return '';
  if (typeof reference === 'string') return reference;
  return reference._id || '';
}

export default function RouteStopManagement() {
  const [routes, setRoutes] = useState([]);
  const [stops, setStops] = useState([]);
  const [routeForm, setRouteForm] = useState(emptyRoute);
  const [stopForm, setStopForm] = useState(emptyStop);
  const [editingRouteId, setEditingRouteId] = useState(null);
  const [editingStopId, setEditingStopId] = useState(null);
  const [routeFilter, setRouteFilter] = useState('');
  const [loadingRoutes, setLoadingRoutes] = useState(true);
  const [loadingStops, setLoadingStops] = useState(true);
  const [savingRoute, setSavingRoute] = useState(false);
  const [savingStop, setSavingStop] = useState(false);
  const [routeMessage, setRouteMessage] = useState('');
  const [stopMessage, setStopMessage] = useState('');

  async function loadRoutes() {
    setLoadingRoutes(true);
    try {
      const response = await fetch(apiUrl('/routes'), { headers: authHeaders() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to load routes');
      setRoutes(data.routes || []);
    } finally {
      setLoadingRoutes(false);
    }
  }

  async function loadStops(selectedRouteId = routeFilter) {
    setLoadingStops(true);
    try {
      const suffix = selectedRouteId ? `?routeId=${encodeURIComponent(selectedRouteId)}` : '';
      const response = await fetch(apiUrl(`/stops${suffix}`), { headers: authHeaders() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to load stops');
      setStops(data.stops || []);
    } finally {
      setLoadingStops(false);
    }
  }

  useEffect(() => {
    loadRoutes().catch((error) => setRouteMessage(error.message));
    loadStops('').catch((error) => setStopMessage(error.message));
  }, []);

  function cancelRouteEdit() {
    setEditingRouteId(null);
    setRouteForm(emptyRoute);
    setRouteMessage('');
  }

  function cancelStopEdit() {
    setEditingStopId(null);
    setStopForm(emptyStop);
    setStopMessage('');
  }

  async function saveRoute(event) {
    event.preventDefault();
    const trimmedName = routeForm.name.trim();
    if (trimmedName.length < 2) {
      setRouteMessage('Route name must be at least 2 characters.');
      return;
    }

    setSavingRoute(true);
    setRouteMessage('Saving route...');
    try {
      const response = await fetch(apiUrl(`/routes${editingRouteId ? `/${editingRouteId}` : ''}`), {
        method: editingRouteId ? 'PUT' : 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({
          name: trimmedName,
          description: routeForm.description.trim(),
          isActive: routeForm.isActive,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to save route');
      const wasEditing = Boolean(editingRouteId);
      setRouteForm(emptyRoute);
      setEditingRouteId(null);
      window.dispatchEvent(new Event('ctms:routes-updated'));
      setRouteMessage(wasEditing ? 'Route updated successfully.' : 'Route saved successfully.');

      const [routesResult, stopsResult] = await Promise.allSettled([
        loadRoutes(),
        loadStops(routeFilter),
      ]);
      if (routesResult.status === 'rejected') {
        setRouteMessage(
          `${wasEditing ? 'Route updated' : 'Route saved'}, but unable to refresh routes: ${routesResult.reason?.message || 'Unknown error'}`,
        );
      }
      if (stopsResult.status === 'rejected') {
        setStopMessage(stopsResult.reason?.message || 'Unable to refresh stops');
      }
    } catch (error) {
      setRouteMessage(error.message || 'Unable to save route');
    } finally {
      setSavingRoute(false);
    }
  }

  async function toggleRouteStatus(route) {
    const nextActive = route.isActive === false;
    if (!nextActive && !window.confirm(`Deactivate route "${route.name}"?`)) return;
    setRouteMessage(nextActive ? 'Activating route...' : 'Deactivating route...');
    try {
      const response = await fetch(apiUrl(`/routes/${route._id}`), {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify({
          name: route.name,
          description: route.description || '',
          isActive: nextActive,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to update route status');
      await loadRoutes();
      window.dispatchEvent(new Event('ctms:routes-updated'));
      if (editingRouteId === route._id) {
        setRouteForm((current) => ({ ...current, isActive: nextActive }));
      }
      setRouteMessage(nextActive ? 'Route activated successfully.' : 'Route deactivated successfully.');
    } catch (error) {
      setRouteMessage(error.message || 'Unable to update route status');
    }
  }

  async function deleteRoute(id) {
    if (!window.confirm('Delete this route? Routes with stops, schedules, or active allocations must be deactivated instead.')) return;
    try {
      const response = await fetch(apiUrl(`/routes/${id}`), { method: 'DELETE', headers: authHeaders() });
      const data = await response.json();
      if (!response.ok) {
        setRouteMessage(data.message || 'Unable to delete route');
        return;
      }
      if (editingRouteId === id) {
        setEditingRouteId(null);
        setRouteForm(emptyRoute);
      }
      const nextFilter = routeFilter === id ? '' : routeFilter;
      if (nextFilter !== routeFilter) setRouteFilter('');
      window.dispatchEvent(new Event('ctms:routes-updated'));
      setRouteMessage('Route deleted successfully.');

      const [routesResult, stopsResult] = await Promise.allSettled([
        loadRoutes(),
        loadStops(nextFilter),
      ]);
      if (routesResult.status === 'rejected') {
        setRouteMessage(`Route deleted, but unable to refresh routes: ${routesResult.reason?.message || 'Unknown error'}`);
      }
      if (stopsResult.status === 'rejected') {
        setStopMessage(stopsResult.reason?.message || 'Unable to refresh stops');
      }
    } catch (error) {
      setRouteMessage(error.message || 'Unable to delete route');
    }
  }

  async function saveStop(event) {
    event.preventDefault();
    const trimmedName = stopForm.name.trim();
    const trimmedPickupTime = stopForm.pickupTime.trim();
    const sequenceNumber = Number(stopForm.sequence);
    if (!stopForm.routeId) {
      setStopMessage('Please select a route.');
      return;
    }
    if (trimmedName.length < 2) {
      setStopMessage('Stop name must be at least 2 characters.');
      return;
    }
    if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1) {
      setStopMessage('Sequence must be a positive whole number.');
      return;
    }
    if (trimmedPickupTime && !timePattern.test(trimmedPickupTime)) {
      setStopMessage('Pickup time must use HH:mm format (e.g. 07:30).');
      return;
    }

    setSavingStop(true);
    setStopMessage('Saving stop...');
    try {
      const response = await fetch(
        apiUrl(editingStopId ? `/stops/${editingStopId}` : `/routes/${stopForm.routeId}/stops`),
        {
          method: editingStopId ? 'PUT' : 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({
            routeId: stopForm.routeId,
            name: trimmedName,
            sequence: sequenceNumber,
            pickupTime: trimmedPickupTime,
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to save stop');
      const wasEditing = Boolean(editingStopId);
      setStopForm(emptyStop);
      setEditingStopId(null);
      window.dispatchEvent(new Event('ctms:stops-updated'));
      setStopMessage(wasEditing ? 'Stop updated successfully.' : 'Stop saved successfully.');
      try {
        await loadStops(routeFilter);
      } catch (refreshError) {
        setStopMessage(`${wasEditing ? 'Stop updated' : 'Stop saved'}, but unable to refresh stops: ${refreshError.message}`);
      }
    } catch (error) {
      setStopMessage(error.message || 'Unable to save stop');
    } finally {
      setSavingStop(false);
    }
  }

  async function deleteStop(id) {
    if (!window.confirm('Delete this stop?')) return;
    try {
      const response = await fetch(apiUrl(`/stops/${id}`), { method: 'DELETE', headers: authHeaders() });
      const data = await response.json();
      if (!response.ok) {
        setStopMessage(data.message || 'Unable to delete stop');
        return;
      }
      if (editingStopId === id) {
        setEditingStopId(null);
        setStopForm(emptyStop);
      }
      window.dispatchEvent(new Event('ctms:stops-updated'));
      setStopMessage('Stop deleted successfully.');
      try {
        await loadStops(routeFilter);
      } catch (refreshError) {
        setStopMessage(`Stop deleted, but unable to refresh stops: ${refreshError.message}`);
      }
    } catch (error) {
      setStopMessage(error.message || 'Unable to delete stop');
    }
  }

  async function handleFilterChange(nextRouteId) {
    setRouteFilter(nextRouteId);
    setStopMessage('');
    try {
      await loadStops(nextRouteId);
    } catch (error) {
      setStopMessage(error.message || 'Unable to load stops');
    }
  }

  return (
    <>
      <section className="bus-section">
        <div>
          <p className="eyebrow">Network records</p>
          <h2>Route management</h2>
        </div>
        <form className="bus-form route-form" onSubmit={saveRoute}>
          <input
            placeholder="Route name"
            value={routeForm.name}
            onChange={(event) => setRouteForm({ ...routeForm, name: event.target.value })}
            required
          />
          <input
            placeholder="Description (optional)"
            value={routeForm.description}
            onChange={(event) => setRouteForm({ ...routeForm, description: event.target.value })}
          />
          <select
            aria-label="Route status"
            value={String(routeForm.isActive)}
            onChange={(event) => setRouteForm({ ...routeForm, isActive: event.target.value === 'true' })}
          >
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
          <button type="submit" disabled={savingRoute}>
            {savingRoute ? 'Saving...' : editingRouteId ? 'Update route' : 'Add route'}
          </button>
          {editingRouteId && (
            <button type="button" className="secondary-button" onClick={cancelRouteEdit}>
              Cancel
            </button>
          )}
        </form>
        {routeMessage && <p className="status-message">{routeMessage}</p>}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Description</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loadingRoutes ? (
                <tr>
                  <td colSpan="4" className="empty-cell">Loading routes...</td>
                </tr>
              ) : (
                routes.map((route) => {
                  const isActive = route.isActive !== false;
                  return (
                    <tr key={route._id}>
                      <td>{route.name}</td>
                      <td>{route.description || '—'}</td>
                      <td>{isActive ? 'Active' : 'Inactive'}</td>
                      <td>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => {
                            setEditingRouteId(route._id);
                            setRouteForm({
                              name: route.name,
                              description: route.description || '',
                              isActive,
                            });
                            setRouteMessage('');
                          }}
                        >
                          Edit
                        </button>{' '}
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => toggleRouteStatus(route)}
                        >
                          {isActive ? 'Deactivate' : 'Activate'}
                        </button>{' '}
                        <button
                          type="button"
                          className="danger-button"
                          onClick={() => deleteRoute(route._id)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
              {!loadingRoutes && !routes.length && (
                <tr>
                  <td colSpan="4" className="empty-cell">No routes have been added yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bus-section">
        <div>
          <p className="eyebrow">Network records</p>
          <h2>Stop management</h2>
        </div>
        <form className="bus-form stop-form" onSubmit={saveStop}>
          <select
            aria-label="Route"
            value={stopForm.routeId}
            onChange={(event) => setStopForm({ ...stopForm, routeId: event.target.value })}
            required
          >
            <option value="">Select route</option>
            {routes.map((route) => (
              <option key={route._id} value={route._id}>
                {route.name}{route.isActive === false ? ' (Inactive)' : ''}
              </option>
            ))}
          </select>
          <input
            placeholder="Stop name"
            value={stopForm.name}
            onChange={(event) => setStopForm({ ...stopForm, name: event.target.value })}
            required
          />
          <input
            type="number"
            min="1"
            step="1"
            placeholder="Sequence"
            value={stopForm.sequence}
            onChange={(event) => setStopForm({ ...stopForm, sequence: event.target.value })}
            required
          />
          <input
            placeholder="Pickup time (e.g. 07:30)"
            title="Optional pickup time (e.g. 07:30)"
            value={stopForm.pickupTime}
            onChange={(event) => setStopForm({ ...stopForm, pickupTime: event.target.value })}
          />
          <button type="submit" disabled={savingStop}>
            {savingStop ? 'Saving...' : editingStopId ? 'Update stop' : 'Add stop'}
          </button>
          {editingStopId && (
            <button type="button" className="secondary-button" onClick={cancelStopEdit}>
              Cancel
            </button>
          )}
        </form>
        <div className="student-search">
          <select
            aria-label="Filter stops by route"
            value={routeFilter}
            onChange={(event) => handleFilterChange(event.target.value)}
          >
            <option value="">All routes</option>
            {routes.map((route) => (
              <option key={route._id} value={route._id}>
                {route.name}{route.isActive === false ? ' (Inactive)' : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="secondary-button"
            onClick={() => handleFilterChange(routeFilter)}
          >
            Refresh
          </button>
        </div>
        {stopMessage && <p className="status-message">{stopMessage}</p>}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Route</th>
                <th>Stop</th>
                <th>Sequence</th>
                <th>Pickup time</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loadingStops ? (
                <tr>
                  <td colSpan="5" className="empty-cell">Loading stops...</td>
                </tr>
              ) : (
                stops.map((stop) => (
                  <tr key={stop._id}>
                    <td>{stop.routeId?.name || 'Unknown route'}</td>
                    <td>{stop.name}</td>
                    <td>{stop.sequence}</td>
                    <td>{stop.pickupTime || '—'}</td>
                    <td>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => {
                          setEditingStopId(stop._id);
                          setStopForm({
                            routeId: referenceId(stop.routeId),
                            name: stop.name,
                            sequence: stop.sequence,
                            pickupTime: stop.pickupTime || '',
                          });
                          setStopMessage('');
                        }}
                      >
                        Edit
                      </button>{' '}
                      <button
                        type="button"
                        className="danger-button"
                        onClick={() => deleteStop(stop._id)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
              {!loadingStops && !stops.length && (
                <tr>
                  <td colSpan="5" className="empty-cell">
                    {routeFilter ? 'No stops found for the selected route.' : 'No stops have been added yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
