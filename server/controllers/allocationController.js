import mongoose from 'mongoose';
import Allocation from '../models/Allocation.js';
import Bus from '../models/Bus.js';
import Driver from '../models/Driver.js';
import Route from '../models/Route.js';
import Schedule from '../models/Schedule.js';
import Stop from '../models/Stop.js';
import Student from '../models/Student.js';
import User from '../models/User.js';

function validId(id) {
  return (typeof id === 'string' || id instanceof mongoose.Types.ObjectId) && mongoose.isValidObjectId(id);
}

function validateAllocationInput(body) {
  const { studentId, scheduleId, routeId, stopId } = body;
  if (!studentId || !scheduleId || !routeId || !stopId) return 'Student, schedule, route and stop are required';
  if (![studentId, scheduleId, routeId, stopId].every(validId)) return 'Student, schedule, route or stop ID is invalid';
  return null;
}

function duplicateError(error) {
  return error?.code === 11000;
}

function populatedAllocationQuery(query) {
  return query
    .populate('studentId', 'studentId name department year')
    .populate({ path: 'scheduleId', populate: [
      { path: 'busId', select: 'busNumber registrationNumber capacity status' },
      { path: 'driverId', select: 'name licenseNumber status' },
      { path: 'routeId', select: 'name isActive' },
    ] })
    .populate('routeId', 'name isActive')
    .populate('stopId', 'name sequence pickupTime routeId');
}

async function loadAllocationReferences(input) {
  const [student, schedule, route, stop] = await Promise.all([
    Student.findById(input.studentId),
    Schedule.findById(input.scheduleId),
    Route.findById(input.routeId),
    Stop.findById(input.stopId),
  ]);
  if (!student) return { message: 'Student not found' };
  if (!schedule) return { message: 'Schedule not found' };
  if (!route) return { message: 'Route not found' };
  if (!stop) return { message: 'Stop not found' };
  const user = await User.findById(student.userId);
  if (!user || user.role !== 'student') return { message: 'Student account link is invalid' };
  if (!user.isActive) return { message: 'Student account is inactive' };
  if (!schedule.isActive) return { message: 'Schedule is inactive' };
  if (route.isActive === false) return { message: 'Route is inactive' };
  if (schedule.routeId.toString() !== route._id.toString()) return { message: 'Route does not match the selected schedule' };
  if (stop.routeId.toString() !== route._id.toString()) return { message: 'Stop does not belong to the selected route' };

  const [bus, driver] = await Promise.all([
    Bus.findById(schedule.busId),
    Driver.findById(schedule.driverId),
  ]);
  if (!bus) return { message: 'Schedule bus not found' };
  if (!driver) return { message: 'Schedule driver not found' };
  if (!['available', 'active'].includes(bus.status)) return { message: 'Schedule bus is not active' };
  if (driver.status === 'inactive') return { message: 'Schedule driver is inactive' };
  return { student, schedule, route, stop, bus, driver };
}

async function reserveBusCapacity(bus) {
  const result = await Bus.updateOne(
    {
      _id: bus._id,
      status: { $in: ['available', 'active'] },
      $expr: { $lt: [{ $ifNull: ['$activeAllocationCount', 0] }, '$capacity'] },
    },
    { $inc: { activeAllocationCount: 1 } },
  );
  return result.modifiedCount === 1;
}

async function releaseBusCapacity(busId) {
  await Bus.updateOne(
    { _id: busId, $expr: { $gt: [{ $ifNull: ['$activeAllocationCount', 0] }, 0] } },
    { $inc: { activeAllocationCount: -1 } },
  );
}

export async function listAllocations(request, response) {
  const filter = {};
  for (const field of ['studentId', 'scheduleId', 'routeId']) {
    if (request.query[field]) {
      if (!validId(request.query[field])) return response.status(400).json({ message: `Invalid ${field}` });
      filter[field] = request.query[field];
    }
  }
  if (request.query.status) {
    if (!['active', 'cancelled'].includes(request.query.status)) return response.status(400).json({ message: 'Invalid allocation status' });
    filter.status = request.query.status;
  }
  try {
    const allocations = await populatedAllocationQuery(Allocation.find(filter).sort({ allocatedAt: -1 }));
    return response.json({ allocations });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load allocations' });
  }
}

export async function getAllocation(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid allocation ID' });
  try {
    const allocation = await populatedAllocationQuery(Allocation.findById(request.params.id));
    if (!allocation) return response.status(404).json({ message: 'Allocation not found' });
    return response.json({ allocation });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load allocation' });
  }
}

export async function createAllocation(request, response) {
  const validationError = validateAllocationInput(request.body);
  if (validationError) return response.status(400).json({ message: validationError });
  let reservedBusId;
  try {
    const references = await loadAllocationReferences(request.body);
    if (references.message) return response.status(400).json({ message: references.message });
    const existingActive = await Allocation.exists({ studentId: request.body.studentId, status: 'active' });
    if (existingActive) return response.status(409).json({ message: 'Student already has an active allocation' });
    const reserved = await reserveBusCapacity(references.bus);
    if (!reserved) return response.status(409).json({ message: 'Bus capacity has been reached' });
    reservedBusId = references.bus._id;
    const { studentId, scheduleId, routeId, stopId } = request.body;
    const allocation = await Allocation.create({ studentId, scheduleId, routeId, stopId, status: 'active' });
    reservedBusId = null;
    const populated = await populatedAllocationQuery(Allocation.findById(allocation._id));
    return response.status(201).json({ allocation: populated });
  } catch (error) {
    if (reservedBusId) await releaseBusCapacity(reservedBusId);
    if (duplicateError(error)) return response.status(409).json({ message: 'Student already has an active allocation' });
    return response.status(500).json({ message: 'Unable to create allocation' });
  }
}

export async function cancelAllocation(request, response) {
  if (!validId(request.params.id)) return response.status(400).json({ message: 'Invalid allocation ID' });
  try {
    const allocation = await Allocation.findOneAndUpdate(
      { _id: request.params.id, status: 'active' },
      { $set: { status: 'cancelled' } },
      { new: true },
    );
    if (!allocation) return response.status(404).json({ message: 'Active allocation not found' });
    const schedule = await Schedule.findById(allocation.scheduleId);
    if (schedule?.busId) await releaseBusCapacity(schedule.busId);
    const populated = await populatedAllocationQuery(Allocation.findById(allocation._id));
    return response.json({ allocation: populated || allocation, message: 'Allocation cancelled successfully' });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to cancel allocation' });
  }
}

export { loadAllocationReferences, releaseBusCapacity, reserveBusCapacity, validateAllocationInput };
