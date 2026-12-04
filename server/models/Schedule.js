import mongoose from 'mongoose';

const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

const scheduleSchema = new mongoose.Schema(
  {
    busId: { type: mongoose.Schema.Types.ObjectId, ref: 'Bus', required: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true },
    routeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Route', required: true },
    departureTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    arrivalTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    daysOfWeek: {
      type: [String],
      required: true,
      enum: weekdays,
      validate: {
        validator: (days) => Array.isArray(days) && days.length > 0 && new Set(days).size === days.length,
        message: 'At least one unique weekday is required',
      },
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

scheduleSchema.index({ busId: 1, isActive: 1, daysOfWeek: 1 });
scheduleSchema.index({ driverId: 1, isActive: 1, daysOfWeek: 1 });

export { weekdays };
export default mongoose.model('Schedule', scheduleSchema);
