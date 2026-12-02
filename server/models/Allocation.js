import mongoose from 'mongoose';

const allocationSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    scheduleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Schedule', required: true },
    routeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Route', required: true },
    stopId: { type: mongoose.Schema.Types.ObjectId, ref: 'Stop', required: true },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active', required: true },
    allocatedAt: { type: Date, default: Date.now, required: true },
  },
  { timestamps: true },
);

allocationSchema.index(
  { studentId: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } },
);

export default mongoose.model('Allocation', allocationSchema);
