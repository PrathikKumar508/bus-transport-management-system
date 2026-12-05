import mongoose from 'mongoose';
import Allocation from '../models/Allocation.js';
import Bus from '../models/Bus.js';
import Driver from '../models/Driver.js';
import Route from '../models/Route.js';
import Schedule, { weekdays } from '../models/Schedule.js';

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function validId(id) {
  return (typeof id === 'string' || id instanceof mongoose.Types.ObjectId) && mongoose.isValidObjectId(id);
}

function minutes(time) {
  const [hours, mins] = time.split(':').map(Number);
  return hours * 60 + mins;
}

function validateScheduleInput(body) {
  if (!body || typeof body !== 'object') {
    return 'Bus, driver, route, departure time, arrival time and weekdays are required';
  }
  const { busId, driverId, routeId, departureTime, arrivalTime, daysOfWeek, isActive } = body;
  if (!busId || !driverId || !routeId || !departureTime || !arrivalTime || !Array.isArray(daysOfWeek)) {
    return 'Bus, driver, route, departure time, arrival time and weekdays are required';
  }
  if (![busId, driverId, routeId].every(validId)) return 'Bus, driver or route ID is invalid';
  if (typeof departureTime !== 'string' || typeof arrivalTime !== 'string' || !timePattern.test(departureTime) || !timePattern.test(arrivalTime)) {
    return 'Times must use HH:mm format';
  }
  if (minutes(arrivalTime) <= minutes(departureTime)) return 'Arrival time must be later than departure time';
  if (!daysOfWeek.length || daysOfWeek.some((day) => !weekdays.includes(day)) || new Set(daysOfWeek).size !== daysOfWeek.length) {
    return 'Weekdays must be valid, non-duplicate weekday names';
  }
  if (isActive !== undefined && typeof isActive !== 'boolean') return 'isActive must be boolean';
  return null;
}

function buildSchedulePayload(body) {
  const payload = {
    busId: body.busId,
    driverId: body.driverId,
    routeId: body.routeId,
    departureTime: body.departureTime,
    arrivalTime: body.arrivalTime,
    daysOfWeek: [...body.daysOfWeek],
  };
  if (body.isActive !== undefined) payload.isActive = body.isActive;
  return payload;
}

async function findReferences(
  { busId, driverId, routeId },
  { requireAvailableBus = true, requireAvailableDriver = true, requireActiveRoute = true } = {},
) {
  const [bus, driver, route] = await Promise.all([
    Bus.findById(busId),
    Driver.findById(driverId),
    Route.findById(routeId),
  ]);
  if (!bus) return { message: 'Bus not found' };
  if (!driver) return { message: 'Driver not found' };
  if (!route) return { message: 'Route not found' };
  if (requireAvailableBus && !['available', 'active'].includes(bus.status)) {
    return { message: 'Bus is not available for assignment' };
  }
  if (requireAvailableDriver && driver.status === 'inactive') {
    return { message: 'Driver is inactive and cannot be assigned' };
  }
  // Older route documents may not have the later-added flag; only an explicit
  // false value should make a route unavailable for scheduling.
  if (requireActiveRoute && route.isActive === false) {
    return { message: 'Route is inactive and cannot be scheduled' };
  }
  return { bus, driver, route };
}

function overlaps(left, right) {
  const commonDay = left.daysOfWeek.some((day) => right.daysOfWeek.includes(day));
  if (!commonDay) return false;
  return minutes(left.departureTime) < minutes(right.arrivalTime)
    && minutes(right.departureTime) < minutes(left.arrivalTime);
}

async function conflictFor(scheduleInput, excludeId) {
  const schedules = await Schedule.find({
    isActive: true,
    $or: [{ busId: scheduleInput.busId }, { driverId: scheduleInput.driverId }],
  });
  for (const existing of schedules) {
    if (excludeId && existing._id.toString() === excludeId.toString()) continue;
    if (!overlaps(scheduleInput, existing)) continue;
    const sameBus = existing.busId?.toString() === scheduleInput.busId.toString();
    const sameDriver = existing.driverId?.toString() === scheduleInput.driverId.toString();
    if (sameBus) return 'Bus has an overlapping active schedule on a common weekday';
    if (sameDriver) return 'Driver has an overlapping active schedule on a common weekday';
  }
  return null;
}

function populatedScheduleQuery(query) {
  return query.populate('busId', 'busNumber registrationNumber capacity status')
    .populate('driverId', 'name licenseNumber status')
    .populate('routeId', 'name isActive');
}

export async function listSchedules(request, response) {
  const filter = {};
  const query = request?.query || {};
  for (const field of ['busId', 'driverId', 'routeId']) {
    if (query[field]) {
      if (!validId(query[field])) return response.status(400).json({ message: `Invalid ${field}` });
      filter[field] = query[field];
    }
  }
  if (query.isActive !== undefined) {
    if (!['true', 'false'].includes(query.isActive)) return response.status(400).json({ message: 'Invalid isActive filter' });
    filter.isActive = query.isActive === 'true';
  }
  try {
    const schedules = await populatedScheduleQuery(Schedule.find(filter).sort({ isActive: -1, departureTime: 1 }));
    return response.json({ schedules });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load schedules' });
  }
}

export async function getSchedule(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid schedule ID' });
  try {
    const schedule = await populatedScheduleQuery(Schedule.findById(request.params.id));
    if (!schedule) return response.status(404).json({ message: 'Schedule not found' });
    return response.json({ schedule });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load schedule' });
  }
}

export async function createSchedule(request, response) {
  const validationError = validateScheduleInput(request.body);
  if (validationError) return response.status(400).json({ message: validationError });
  try {
    const references = await findReferences(request.body);
    if (references.message) return response.status(400).json({ message: references.message });
    const conflict = request.body.isActive === false ? null : await conflictFor(request.body);
    if (conflict) return response.status(409).json({ message: conflict });
    const schedule = await Schedule.create(buildSchedulePayload(request.body));
    const populated = await populatedScheduleQuery(Schedule.findById(schedule._id));
    return response.status(201).json({ schedule: populated });
  } catch (error) {
    if (error?.code === 11000) return response.status(409).json({ message: 'Schedule already exists' });
    if (error?.name === 'ValidationError') return response.status(400).json({ message: error.message });
    return response.status(500).json({ message: 'Unable to create schedule' });
  }
}

export async function updateSchedule(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid schedule ID' });
  const validationError = validateScheduleInput(request.body);
  if (validationError) return response.status(400).json({ message: validationError });
  try {
    const existing = await Schedule.findById(request.params.id);
    if (!existing) return response.status(404).json({ message: 'Schedule not found' });
    const existingRouteId = existing.routeId?._id?.toString() || existing.routeId?.toString();
    const existingBusId = existing.busId?._id?.toString() || existing.busId?.toString();
    const existingDriverId = existing.driverId?._id?.toString() || existing.driverId?.toString();
    const routeChanged = Boolean(existingRouteId && existingRouteId !== request.body.routeId.toString());
    const busChanged = Boolean(existingBusId && existingBusId !== request.body.busId.toString());
    const driverChanged = Boolean(existingDriverId && existingDriverId !== request.body.driverId.toString());
    const nextIsActive = request.body.isActive !== undefined ? request.body.isActive : existing.isActive !== false;
    const isDeactivating = nextIsActive === false;

    if (routeChanged || busChanged || isDeactivating) {
      const activeAllocationCount = await Allocation.countDocuments({ scheduleId: request.params.id, status: 'active' });
      if (activeAllocationCount > 0) {
        if (routeChanged) {
          return response.status(409).json({ message: 'Cannot change route for a schedule with active student allocations' });
        }
        if (busChanged) {
          return response.status(409).json({ message: 'Cannot change bus for a schedule with active student allocations' });
        }
        return response.status(409).json({ message: 'Cannot deactivate a schedule with active student allocations' });
      }
    }

    const references = await findReferences(request.body, {
      requireAvailableBus: nextIsActive || busChanged,
      requireAvailableDriver: nextIsActive || driverChanged,
      requireActiveRoute: nextIsActive || routeChanged,
    });
    if (references.message) return response.status(400).json({ message: references.message });
    const conflict = nextIsActive === false ? null : await conflictFor(request.body, request.params.id);
    if (conflict) return response.status(409).json({ message: conflict });
    const schedule = await Schedule.findByIdAndUpdate(request.params.id, buildSchedulePayload(request.body), { new: true, runValidators: true });
    if (!schedule) return response.status(404).json({ message: 'Schedule not found' });
    const populated = await populatedScheduleQuery(Schedule.findById(schedule._id));
    return response.json({ schedule: populated });
  } catch (error) {
    if (error?.name === 'ValidationError') return response.status(400).json({ message: error.message });
    return response.status(500).json({ message: 'Unable to update schedule' });
  }
}

export async function deleteSchedule(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid schedule ID' });
  try {
    const activeAllocationCount = await Allocation.countDocuments({ scheduleId: request.params.id, status: 'active' });
    if (activeAllocationCount > 0) {
      return response.status(409).json({ message: 'Cannot deactivate a schedule with active student allocations' });
    }
    const schedule = await Schedule.findByIdAndUpdate(request.params.id, { isActive: false }, { new: true, runValidators: true });
    if (!schedule) return response.status(404).json({ message: 'Schedule not found' });
    return response.json({ schedule, message: 'Schedule deactivated successfully' });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to deactivate schedule' });
  }
}

export { conflictFor, minutes, validateScheduleInput };
