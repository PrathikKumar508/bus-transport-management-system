import mongoose from 'mongoose';
import Allocation from '../models/Allocation.js';
import Route from '../models/Route.js';
import Schedule from '../models/Schedule.js';
import Stop from '../models/Stop.js';

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function validId(id) {
  return (typeof id === 'string' || id instanceof mongoose.Types.ObjectId) && mongoose.isValidObjectId(id);
}

function validateStopInput(body) {
  if (!body || typeof body !== 'object') return 'Stop details are required';
  const { routeId, name, sequence, pickupTime } = body;
  if (!routeId || typeof name !== 'string' || !name.trim() || sequence === undefined || sequence === null || sequence === '') {
    return 'Route, stop name and sequence are required';
  }
  if (!validId(routeId)) return 'Invalid route ID';
  if (name.trim().length < 2) return 'Stop name must be at least 2 characters';
  if (typeof sequence === 'boolean' || (typeof sequence !== 'number' && typeof sequence !== 'string') || !Number.isInteger(Number(sequence)) || Number(sequence) < 1) {
    return 'Sequence must be a positive whole number';
  }
  if (pickupTime !== undefined) {
    if (typeof pickupTime !== 'string') return 'Pickup time must be text';
    const trimmedPickupTime = pickupTime.trim();
    if (trimmedPickupTime && !timePattern.test(trimmedPickupTime)) {
      return 'Pickup time must use HH:mm format';
    }
  }
  return null;
}

function buildStopPayload(body) {
  const payload = {
    routeId: body.routeId,
    name: body.name.trim(),
    sequence: Number(body.sequence),
  };
  if (body.pickupTime !== undefined) payload.pickupTime = body.pickupTime.trim();
  return payload;
}

function duplicateError(error) {
  return error?.code === 11000;
}

async function routeExists(routeId) {
  return Boolean(await Route.exists({ _id: routeId }));
}

export async function listStops(request, response) {
  if (request.query?.routeId && !validId(request.query.routeId)) return response.status(400).json({ message: 'Invalid route ID' });
  try {
    const filter = request.query?.routeId ? { routeId: request.query.routeId } : {};
    const stops = await Stop.find(filter).populate('routeId', 'name').sort({ routeId: 1, sequence: 1 });
    return response.json({ stops });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load stops' });
  }
}

export async function getStop(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid stop ID' });
  try {
    const stop = await Stop.findById(request.params.id).populate('routeId', 'name');
    if (!stop) return response.status(404).json({ message: 'Stop not found' });
    return response.json({ stop });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load stop' });
  }
}

export async function getStopsForRoute(request, response) {
  const routeId = request.params.routeId || request.params.id;
  if (!validId(routeId)) return response.status(400).json({ message: 'Invalid route ID' });
  try {
    if (!(await routeExists(routeId))) return response.status(404).json({ message: 'Route not found' });
    const stops = await Stop.find({ routeId }).sort({ sequence: 1 });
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
  const body = { ...request.body, routeId: request.params.routeId || request.params.id || request.body?.routeId };
  const validationError = validateStopInput(body);
  if (validationError) return response.status(400).json({ message: validationError });
  try {
    if (!(await routeExists(body.routeId))) return response.status(404).json({ message: 'Route not found' });
    const stop = await Stop.create(buildStopPayload(body));
    return response.status(201).json({ stop });
  } catch (error) {
    if (duplicateError(error)) return response.status(409).json({ message: 'Stop sequence or name already exists for this route' });
    if (error?.name === 'ValidationError') return response.status(400).json({ message: error.message });
    return response.status(500).json({ message: 'Unable to create stop' });
  }
}

export async function updateStop(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid stop ID' });
  const validationError = validateStopInput(request.body);
  if (validationError) return response.status(400).json({ message: validationError });
  try {
    if (!(await routeExists(request.body.routeId))) return response.status(404).json({ message: 'Route not found' });
    const existingStop = await Stop.findById(request.params.id);
    if (!existingStop) return response.status(404).json({ message: 'Stop not found' });
    if (existingStop.routeId?.toString() !== request.body.routeId.toString()) {
      const activeAllocationCount = await Allocation.countDocuments({ stopId: request.params.id, status: 'active' });
      if (activeAllocationCount > 0) {
        return response.status(409).json({ message: 'Cannot change route for a stop with active student allocations' });
      }
    }
    const stop = await Stop.findByIdAndUpdate(request.params.id, buildStopPayload(request.body), { new: true, runValidators: true });
    if (!stop) return response.status(404).json({ message: 'Stop not found' });
    return response.json({ stop });
  } catch (error) {
    if (duplicateError(error)) return response.status(409).json({ message: 'Stop sequence or name already exists for this route' });
    if (error?.name === 'ValidationError') return response.status(400).json({ message: error.message });
    return response.status(500).json({ message: 'Unable to update stop' });
  }
}

export async function deleteStop(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid stop ID' });
  try {
    const activeAllocationCount = await Allocation.countDocuments({ stopId: request.params.id, status: 'active' });
    if (activeAllocationCount > 0) {
      return response.status(409).json({ message: 'Cannot delete a stop that is assigned to active student allocations' });
    }
    const stop = await Stop.findByIdAndDelete(request.params.id);
    if (!stop) return response.status(404).json({ message: 'Stop not found' });
    return response.json({ message: 'Stop deleted successfully' });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to delete stop' });
  }
}

export { validateStopInput };
