import mongoose from 'mongoose';

const SERVICE_STATUSES = ['on_time', 'delayed', 'departed', 'completed', 'cancelled'];

const serviceStatusSchema = new mongoose.Schema(
  {
    scheduleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Schedule', required: true, unique: true },
    status: { type: String, enum: SERVICE_STATUSES, default: 'on_time', required: true },
    delayMinutes: { type: Number, min: 0, max: 240, default: 0 },
    message: { type: String, trim: true, maxlength: 240, default: '' },
    updatedByRole: { type: String, enum: ['driver', 'admin'], required: true },
    updatedByName: { type: String, trim: true, required: true },
    updatedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export { SERVICE_STATUSES };
export default mongoose.model('ServiceStatus', serviceStatusSchema);
