import Allocation from '../models/Allocation.js';
import Bus from '../models/Bus.js';
import Driver from '../models/Driver.js';
import Schedule from '../models/Schedule.js';
import Stop from '../models/Stop.js';
import Student from '../models/Student.js';

export async function getAdminStats(_request, response) {
  try {
    const [totalBuses, totalDrivers, totalStudents, activeAllocations] = await Promise.all([
      Bus.countDocuments(),
      Driver.countDocuments(),
      Student.countDocuments(),
      Allocation.countDocuments({ status: 'active' }),
    ]);
    return response.json({ stats: { totalBuses, totalDrivers, totalStudents, activeAllocations } });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load dashboard statistics' });
  }
}


function studentProfile(student, user) {
  return {
    _id: student._id,
    userId: student.userId,
    studentId: student.studentId,
    name: student.name,
    email: user?.email || '',
    department: student.department,
    year: student.year,
    phone: student.phone,
    isActive: user?.isActive ?? true,
  };
}

function studentAllocation(allocation) {
  if (!allocation) return null;
  const schedule = allocation.scheduleId && typeof allocation.scheduleId === 'object' ? allocation.scheduleId : null;
  const bus = schedule?.busId && typeof schedule.busId === 'object' ? schedule.busId : null;
  const route = (allocation.routeId && typeof allocation.routeId === 'object' ? allocation.routeId : null)
    || (schedule?.routeId && typeof schedule.routeId === 'object' ? schedule.routeId : null);
  const stop = allocation.stopId && typeof allocation.stopId === 'object' ? allocation.stopId : null;
  const driver = schedule?.driverId && typeof schedule.driverId === 'object' ? schedule.driverId : null;
  return {
    _id: allocation._id,
    status: allocation.status,
    allocatedAt: allocation.allocatedAt,
    bus: bus ? { busNumber: bus.busNumber, registrationNumber: bus.registrationNumber } : null,
    route: route ? { _id: route._id, name: route.name, description: route.description } : null,
    stop: stop ? { _id: stop._id, name: stop.name, sequence: stop.sequence, pickupTime: stop.pickupTime } : null,
    schedule: schedule ? {
      departureTime: schedule.departureTime,
      arrivalTime: schedule.arrivalTime,
      daysOfWeek: Array.isArray(schedule.daysOfWeek) ? schedule.daysOfWeek : [],
    } : null,
    driver: driver ? { name: driver.name, phone: driver.phone } : null,
  };
}

export async function getStudentDashboard(request, response) {
  try {
    const student = await Student.findOne({ userId: request.user._id });
    if (!student) return response.status(404).json({ message: 'Student profile not found' });
    const allocation = await Allocation.findOne({ studentId: student._id, status: 'active' })
      .populate({ path: 'scheduleId', populate: [
        { path: 'busId', select: 'busNumber registrationNumber status' },
        { path: 'driverId', select: 'name phone status' },
        { path: 'routeId', select: 'name description isActive' },
      ] })
      .populate('routeId', 'name description isActive')
      .populate('stopId', 'name sequence pickupTime');
    return response.json({ student: studentProfile(student, request.user), allocation: allocation ? studentAllocation(allocation) : null });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load student dashboard' });
  }
}

function driverProfile(driver, user) {
  return {
    _id: driver._id,
    userId: driver.userId,
    name: driver.name,
    email: driver.email || user?.email || '',
    licenseNumber: driver.licenseNumber,
    phone: driver.phone,
    status: driver.status,
  };
}

async function driverSchedule(schedule) {
  const routeId = schedule.routeId?._id || schedule.routeId || null;
  const [stops, allocations] = await Promise.all([
    routeId ? Stop.find({ routeId }).sort({ sequence: 1 }) : [],
    Allocation.find({ scheduleId: schedule._id, status: 'active' })
      .populate({
        path: 'studentId',
        select: 'studentId name department userId',
        populate: { path: 'userId', select: 'isActive' },
      })
      .populate('stopId', 'name sequence pickupTime'),
  ]);
  const safeStops = (stops || []).filter(Boolean);
  const activeAllocations = (allocations || []).filter(
    (allocation) => allocation?.studentId && allocation.studentId.userId?.isActive !== false,
  );
  return {
    _id: schedule._id,
    bus: schedule.busId ? { busNumber: schedule.busId.busNumber, registrationNumber: schedule.busId.registrationNumber } : null,
    route: schedule.routeId ? { _id: schedule.routeId._id, name: schedule.routeId.name, description: schedule.routeId.description } : null,
    departureTime: schedule.departureTime,
    arrivalTime: schedule.arrivalTime,
    daysOfWeek: Array.isArray(schedule.daysOfWeek) ? schedule.daysOfWeek : [],
    stops: safeStops.map((stop) => ({ _id: stop._id, name: stop.name, sequence: stop.sequence, pickupTime: stop.pickupTime })),
    students: activeAllocations.map((allocation) => ({
      _id: allocation.studentId._id,
      studentId: allocation.studentId.studentId,
      name: allocation.studentId.name,
      department: allocation.studentId.department,
      pickupStop: allocation.stopId ? { name: allocation.stopId.name, sequence: allocation.stopId.sequence, pickupTime: allocation.stopId.pickupTime } : null,
    })),
  };
}

export async function getDriverDashboard(request, response) {
  try {
    const driver = await Driver.findOne({ userId: request.user._id });
    if (!driver) return response.status(404).json({ message: 'Driver profile not found' });
    if (driver.status === 'inactive') {
      return response.json({ driver: driverProfile(driver, request.user), schedules: [] });
    }
    const schedules = await Schedule.find({ driverId: driver._id, isActive: true })
      .populate('busId', 'busNumber registrationNumber status')
      .populate('routeId', 'name description isActive');
    const dashboardSchedules = await Promise.all((schedules || []).map(driverSchedule));
    return response.json({ driver: driverProfile(driver, request.user), schedules: dashboardSchedules });
  } catch (_error) {
    return response.status(500).json({ message: 'Unable to load driver dashboard' });
  }
}

export { driverProfile, driverSchedule, studentAllocation, studentProfile };
