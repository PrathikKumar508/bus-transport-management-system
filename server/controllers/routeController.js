import mongoose from 'mongoose';
import Allocation from '../models/Allocation.js';
import Route from '../models/Route.js';
import Schedule from '../models/Schedule.js';
import Stop from '../models/Stop.js';

function validId(id) {
  return (typeof id === 'string' || id instanceof mongoose.Types.ObjectId) && mongoose.isValidObjectId(id);
}

function validateRouteInput(body) {
  if (!body || typeof body !== 'object') return 'Route details are required';
  const { name, description, isActive } = body;
  if (typeof name !== 'string' || !name.trim()) return 'Route name is required';
  if (name.trim().length < 2) return 'Route name must be at least 2 characters';
  if (description !== undefined && typeof description !== 'string') return 'Description must be text';
  if (isActive !== undefined && typeof isActive !== 'boolean') return 'isActive must be boolean';
  return null;
}

function buildRoutePayload(body) {
  const payload = { name: body.name.trim() };
  if (body.description !== undefined) payload.description = body.description.trim();
  if (body.isActive !== undefined) payload.isActive = body.isActive;
  return payload;
}

function duplicateError(error) {
  return error?.code === 11000;
}

export async function listRoutes(request, response) {
  const filter = {};
  const isActiveQuery = request?.query?.isActive;
  if (isActiveQuery !== undefined) {
    if (!['true', 'false'].includes(isActiveQuery)) return response.status(400).json({ message: 'Invalid isActive filter' });
    filter.isActive = isActiveQuery === 'true' ? { $ne: false } : false;
  }
  try {
    const routes = await Route.find(filter).sort({ name: 1 });
    return response.json({ routes });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load routes' });
  }
}

export async function getRoute(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid route ID' });
  try {
    const route = await Route.findById(request.params.id);
    if (!route) return response.status(404).json({ message: 'Route not found' });
    return response.json({ route });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load route' });
  }
}

export async function createRoute(request, response) {
  const validationError = validateRouteInput(request.body);
  if (validationError) return response.status(400).json({ message: validationError });
  try {
    const route = await Route.create(buildRoutePayload(request.body));
    return response.status(201).json({ route });
  } catch (error) {
    if (duplicateError(error)) return response.status(409).json({ message: 'Route name already exists' });
    if (error?.name === 'ValidationError') return response.status(400).json({ message: error.message });
    return response.status(500).json({ message: 'Unable to create route' });
  }
}

export async function updateRoute(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid route ID' });
  const validationError = validateRouteInput(request.body);
  if (validationError) return response.status(400).json({ message: validationError });
  try {
    if (request.body.isActive === false) {
      const [activeScheduleCount, activeAllocationCount] = await Promise.all([
        Schedule.countDocuments({ routeId: request.params.id, isActive: true }),
        Allocation.countDocuments({ routeId: request.params.id, status: 'active' }),
      ]);
      if (activeScheduleCount > 0 || activeAllocationCount > 0) {
        return response.status(409).json({
          message: 'Cannot deactivate a route referenced by active schedules or active student allocations',
        });
      }
    }
    const route = await Route.findByIdAndUpdate(request.params.id, buildRoutePayload(request.body), { new: true, runValidators: true });
    if (!route) return response.status(404).json({ message: 'Route not found' });
    return response.json({ route });
  } catch (error) {
    if (duplicateError(error)) return response.status(409).json({ message: 'Route name already exists' });
    if (error?.name === 'ValidationError') return response.status(400).json({ message: error.message });
    return response.status(500).json({ message: 'Unable to update route' });
  }
}

export async function deleteRoute(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid route ID' });
  try {
    const stopCount = await Stop.countDocuments({ routeId: request.params.id });
    if (stopCount > 0) return response.status(409).json({ message: 'Cannot delete a route that has stops; deactivate it instead' });
    const [scheduleCount, allocationCount] = await Promise.all([
      Schedule.countDocuments({ routeId: request.params.id }),
      Allocation.countDocuments({ routeId: request.params.id, status: 'active' }),
    ]);
    if (scheduleCount > 0 || allocationCount > 0) {
      return response.status(409).json({ message: 'Cannot delete a route referenced by schedules or allocations; deactivate it instead' });
    }
    const route = await Route.findByIdAndDelete(request.params.id);
    if (!route) return response.status(404).json({ message: 'Route not found' });
    return response.json({ message: 'Route deleted successfully' });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to delete route' });
  }
}

export { validateRouteInput };
