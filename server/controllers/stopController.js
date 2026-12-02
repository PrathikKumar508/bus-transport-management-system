import mongoose from 'mongoose';
import Route from '../models/Route.js';
import Schedule from '../models/Schedule.js';
import Stop from '../models/Stop.js';

function validId(id) {
  return mongoose.isValidObjectId(id);
}

function validateStopInput(body) {
  const { routeId, name, sequence, pickupTime } = body;
  if (!routeId || !name || sequence === undefined) return 'Route, stop name and sequence are required';
  if (!validId(routeId)) return 'Invalid route ID';
  if (!Number.isInteger(Number(sequence)) || Number(sequence) < 1) return 'Sequence must be a positive whole number';
  if (pickupTime !== undefined && typeof pickupTime !== 'string') return 'Pickup time must be text';
  return null;
}

function duplicateError(error) {
  return error?.code === 11000;
}

async function routeExists(routeId) {
  return Boolean(await Route.exists({ _id: routeId }));
}

export async function listStops(request, response) {
  if (request.query.routeId && !validId(request.query.routeId)) return response.status(400).json({ message: 'Invalid route ID' });
  try {
    const filter = request.query.routeId ? { routeId: request.query.routeId } : {};
    const stops = await Stop.find(filter).populate('routeId', 'name').sort({ routeId: 1, sequence: 1 });
    return response.json({ stops });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load stops' });
  }
}

export async function getStopsForRoute(request, response) {
  if (!validId(request.params.routeId)) return response.status(400).json({ message: 'Invalid route ID' });
  try {
    if (!(await routeExists(request.params.routeId))) return response.status(404).json({ message: 'Route not found' });
    const stops = await Stop.find({ routeId: request.params.routeId }).sort({ sequence: 1 });
    return response.json({ stops });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load stops' });
  }
}

export async function getStopsForSchedule(request, response) {
  if (!validId(request.params.scheduleId)) return response.status(400).json({ message: 'Invalid schedule ID' });
  try {
    const schedule = await Schedule.findById(request.params.scheduleId).select('routeId');
    if (!schedule) return response.status(404).json({ message: 'Schedule not found' });
    const stops = await Stop.find({ routeId: schedule.routeId }).sort({ sequence: 1 });
    return response.json({ stops });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load stops for schedule' });
  }
}

export async function createStop(request, response) {
  const body = { ...request.body, routeId: request.params.routeId || request.params.id };
  const validationError = validateStopInput(body);
  if (validationError) return response.status(400).json({ message: validationError });
  try {
    if (!(await routeExists(body.routeId))) return response.status(404).json({ message: 'Route not found' });
    const stop = await Stop.create({ ...body, sequence: Number(body.sequence) });
    return response.status(201).json({ stop });
  } catch (error) {
    if (duplicateError(error)) return response.status(409).json({ message: 'Stop sequence or name already exists for this route' });
    return response.status(500).json({ message: 'Unable to create stop' });
  }
}

export async function updateStop(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid stop ID' });
  const validationError = validateStopInput(request.body);
  if (validationError) return response.status(400).json({ message: validationError });
  try {
    if (!(await routeExists(request.body.routeId))) return response.status(404).json({ message: 'Route not found' });
    const stop = await Stop.findByIdAndUpdate(request.params.id, { ...request.body, sequence: Number(request.body.sequence) }, { new: true, runValidators: true });
    if (!stop) return response.status(404).json({ message: 'Stop not found' });
    return response.json({ stop });
  } catch (error) {
    if (duplicateError(error)) return response.status(409).json({ message: 'Stop sequence or name already exists for this route' });
    return response.status(500).json({ message: 'Unable to update stop' });
  }
}

export async function deleteStop(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid stop ID' });
  try {
    const stop = await Stop.findByIdAndDelete(request.params.id);
    if (!stop) return response.status(404).json({ message: 'Stop not found' });
    return response.json({ message: 'Stop deleted successfully' });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to delete stop' });
  }
}

export { validateStopInput };
