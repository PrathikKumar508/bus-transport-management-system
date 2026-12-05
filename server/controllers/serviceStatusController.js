import mongoose from 'mongoose';
import Allocation from '../models/Allocation.js';
import Driver from '../models/Driver.js';
import Schedule from '../models/Schedule.js';
import ServiceStatus, { SERVICE_STATUSES } from '../models/ServiceStatus.js';
import Student from '../models/Student.js';

function validId(id) {
  return (typeof id === 'string' || id instanceof mongoose.Types.ObjectId) && mongoose.isValidObjectId(id);
}

function validateServiceStatusInput(body = {}) {
  const { status, delayMinutes, message } = body;
  if (typeof status !== 'string' || !SERVICE_STATUSES.includes(status)) {
    return { error: `Status must be one of: ${SERVICE_STATUSES.join(', ')}` };
  }

  let normalizedDelay = 0;
  if (status === 'delayed') {
    const parsed = Number(delayMinutes);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 240) {
      return { error: 'Delay minutes must be a whole number between 1 and 240 when status is delayed' };
    }
    normalizedDelay = parsed;
  } else if (delayMinutes !== undefined && delayMinutes !== '' && delayMinutes !== null) {
    const parsed = Number(delayMinutes);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 240) {
      return { error: 'Delay minutes must be a whole number between 0 and 240' };
    }
  }

  if (message !== undefined && typeof message !== 'string') {
    return { error: 'Service message must be text' };
  }

  const normalizedMessage = typeof message === 'string' ? message.trim() : '';
  if (normalizedMessage.length > 240) {
    return { error: 'Service message must be 240 characters or fewer' };
  }

  return {
    value: {
      status,
      delayMinutes: normalizedDelay,
      message: normalizedMessage,
    },
  };
}

function formatScheduleSummary(schedule) {
  if (!schedule || typeof schedule !== 'object' || !('departureTime' in schedule)) return null;
  return {
    _id: schedule._id,
    departureTime: schedule.departureTime,
    arrivalTime: schedule.arrivalTime,
    daysOfWeek: Array.isArray(schedule.daysOfWeek) ? schedule.daysOfWeek : [],
    isActive: schedule.isActive,
    bus: schedule.busId && typeof schedule.busId === 'object'
      ? { busNumber: schedule.busId.busNumber, registrationNumber: schedule.busId.registrationNumber }
      : null,
    driver: schedule.driverId && typeof schedule.driverId === 'object'
      ? { name: schedule.driverId.name, phone: schedule.driverId.phone }
      : null,
    route: schedule.routeId && typeof schedule.routeId === 'object'
      ? { _id: schedule.routeId._id, name: schedule.routeId.name }
      : null,
  };
}

function formatServiceStatus(record) {
  const schedule = formatScheduleSummary(record.scheduleId);
  return {
    _id: record._id,
    scheduleId: schedule ? schedule._id : record.scheduleId,
    schedule,
    status: record.status,
    delayMinutes: record.delayMinutes ?? 0,
    message: record.message || '',
    updatedByRole: record.updatedByRole,
    updatedByName: record.updatedByName,
    updatedAt: record.updatedAt,
  };
}

function populatedStatusQuery(query) {
  return query.populate({
    path: 'scheduleId',
    select: 'busId driverId routeId departureTime arrivalTime daysOfWeek isActive',
    populate: [
      { path: 'busId', select: 'busNumber registrationNumber' },
      { path: 'driverId', select: 'name phone' },
      { path: 'routeId', select: 'name' },
    ],
  });
}

export async function getStudentServiceStatus(request, response) {
  try {
    const student = await Student.findOne({ userId: request.user._id });
    if (!student) return response.status(404).json({ message: 'Student profile not found' });

    const allocation = await Allocation.findOne({ studentId: student._id, status: 'active' });
    if (!allocation) {
      return response.json({ allocated: false, scheduleId: null, serviceStatus: null });
    }

    const record = await ServiceStatus.findOne({ scheduleId: allocation.scheduleId });
    return response.json({
      allocated: true,
      scheduleId: allocation.scheduleId,
      serviceStatus: record ? formatServiceStatus(record) : null,
    });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load bus service status' });
  }
}

export async function listDriverServiceStatuses(request, response) {
  try {
    const driver = await Driver.findOne({ userId: request.user._id });
    if (!driver) return response.status(404).json({ message: 'Driver profile not found' });
    if (driver.status === 'inactive') return response.json({ serviceStatuses: [] });

    const schedules = await Schedule.find({ driverId: driver._id, isActive: true });
    const scheduleIds = schedules.map((schedule) => schedule._id);
    if (!scheduleIds.length) return response.json({ serviceStatuses: [] });

    const records = await ServiceStatus.find({ scheduleId: { $in: scheduleIds } }).sort({ updatedAt: -1 });
    return response.json({ serviceStatuses: records.map(formatServiceStatus) });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load driver service statuses' });
  }
}

async function loadDriverAndSchedule(userId, scheduleId, actionLabel) {
  const driver = await Driver.findOne({ userId });
  if (!driver) return { statusCode: 404, message: 'Driver profile not found' };
  if (driver.status === 'inactive') {
    return { statusCode: 403, message: `Inactive drivers cannot ${actionLabel} service status` };
  }

  const schedule = await Schedule.findById(scheduleId);
  if (!schedule) return { statusCode: 404, message: 'Schedule not found' };
  if (schedule.driverId.toString() !== driver._id.toString()) {
    return { statusCode: 403, message: `You can only ${actionLabel} service status for your assigned schedules` };
  }

  return { driver, schedule };
}

export async function upsertDriverServiceStatus(request, response) {
  const { scheduleId } = request.params;
  if (!validId(scheduleId)) return response.status(400).json({ message: 'Invalid schedule ID' });

  const validation = validateServiceStatusInput(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });

  try {
    const context = await loadDriverAndSchedule(request.user._id, scheduleId, 'update');
    if (context.message) return response.status(context.statusCode).json({ message: context.message });
    if (context.schedule.isActive === false) return response.status(400).json({ message: 'Schedule is inactive' });

    const updated = await ServiceStatus.findOneAndUpdate(
      { scheduleId: context.schedule._id },
      {
        $set: {
          scheduleId: context.schedule._id,
          ...validation.value,
          updatedByRole: 'driver',
          updatedByName: context.driver.name,
          updatedByUserId: request.user._id,
        },
      },
      { new: true, upsert: true, runValidators: true },
    );

    return response.json({
      serviceStatus: formatServiceStatus(updated),
      message: 'Service status updated successfully',
    });
  } catch (error) {
    if (error?.name === 'ValidationError') return response.status(400).json({ message: error.message });
    return response.status(500).json({ message: 'Unable to update service status' });
  }
}

export async function clearDriverServiceStatus(request, response) {
  const { scheduleId } = request.params;
  if (!validId(scheduleId)) return response.status(400).json({ message: 'Invalid schedule ID' });

  try {
    const context = await loadDriverAndSchedule(request.user._id, scheduleId, 'clear');
    if (context.message) return response.status(context.statusCode).json({ message: context.message });

    const deleted = await ServiceStatus.findOneAndDelete({ scheduleId: context.schedule._id });
    if (!deleted) return response.status(404).json({ message: 'Service status notice not found' });

    return response.json({ message: 'Service status cleared successfully' });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to clear service status' });
  }
}

export async function listAdminServiceStatuses(_request, response) {
  try {
    const records = await populatedStatusQuery(ServiceStatus.find().sort({ updatedAt: -1 }));
    return response.json({ serviceStatuses: records.map(formatServiceStatus) });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load service statuses' });
  }
}

export async function upsertAdminServiceStatus(request, response) {
  const { scheduleId } = request.params;
  if (!validId(scheduleId)) return response.status(400).json({ message: 'Invalid schedule ID' });

  const validation = validateServiceStatusInput(request.body);
  if (validation.error) return response.status(400).json({ message: validation.error });

  try {
    const schedule = await Schedule.findById(scheduleId);
    if (!schedule) return response.status(404).json({ message: 'Schedule not found' });
    if (schedule.isActive === false) return response.status(400).json({ message: 'Schedule is inactive' });

    await ServiceStatus.findOneAndUpdate(
      { scheduleId: schedule._id },
      {
        $set: {
          scheduleId: schedule._id,
          ...validation.value,
          updatedByRole: 'admin',
          updatedByName: request.user.name || 'Administrator',
          updatedByUserId: request.user._id,
        },
      },
      { new: true, upsert: true, runValidators: true },
    );

    const populated = await populatedStatusQuery(ServiceStatus.findOne({ scheduleId: schedule._id }));
    return response.json({
      serviceStatus: formatServiceStatus(populated),
      message: 'Service status updated successfully',
    });
  } catch (error) {
    if (error?.name === 'ValidationError') return response.status(400).json({ message: error.message });
    return response.status(500).json({ message: 'Unable to update service status' });
  }
}

export async function clearAdminServiceStatus(request, response) {
  const { scheduleId } = request.params;
  if (!validId(scheduleId)) return response.status(400).json({ message: 'Invalid schedule ID' });

  try {
    const deleted = await ServiceStatus.findOneAndDelete({ scheduleId });
    if (!deleted) return response.status(404).json({ message: 'Service status notice not found' });

    return response.json({ message: 'Service status cleared successfully' });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to clear service status' });
  }
}

export { formatServiceStatus, validateServiceStatusInput };
