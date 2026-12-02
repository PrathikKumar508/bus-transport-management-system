import mongoose from 'mongoose';
import Route from '../models/Route.js';
import Stop from '../models/Stop.js';

function validId(id) {
  return mongoose.isValidObjectId(id);
}

function validateRouteInput(body) {
  const { name, description, isActive } = body;
  if (!name || !name.trim()) return 'Route name is required';
  if (description !== undefined && typeof description !== 'string') return 'Description must be text';
  if (isActive !== undefined && typeof isActive !== 'boolean') return 'isActive must be boolean';
  return null;
}

function duplicateError(error) {
  return error?.code === 11000;
}

export async function listRoutes(_request, response) {
  try {
    const routes = await Route.find().sort({ name: 1 });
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
    const route = await Route.create(request.body);
    return response.status(201).json({ route });
  } catch (error) {
    if (duplicateError(error)) return response.status(409).json({ message: 'Route name already exists' });
    return response.status(500).json({ message: 'Unable to create route' });
  }
}

export async function updateRoute(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid route ID' });
  const validationError = validateRouteInput(request.body);
  if (validationError) return response.status(400).json({ message: validationError });
  try {
    const route = await Route.findByIdAndUpdate(request.params.id, request.body, { new: true, runValidators: true });
    if (!route) return response.status(404).json({ message: 'Route not found' });
    return response.json({ route });
  } catch (error) {
    if (duplicateError(error)) return response.status(409).json({ message: 'Route name already exists' });
    return response.status(500).json({ message: 'Unable to update route' });
  }
}

export async function deleteRoute(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid route ID' });
  try {
    const stopCount = await Stop.countDocuments({ routeId: request.params.id });
    if (stopCount > 0) return response.status(409).json({ message: 'Cannot delete a route that has stops; deactivate it instead' });
    const route = await Route.findByIdAndDelete(request.params.id);
    if (!route) return response.status(404).json({ message: 'Route not found' });
    return response.json({ message: 'Route deleted successfully' });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to delete route' });
  }
}

export { validateRouteInput };
