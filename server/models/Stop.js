import mongoose from 'mongoose';

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

const stopSchema = new mongoose.Schema(
  {
    routeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Route', required: true },
    name: { type: String, required: true, trim: true, minlength: 2 },
    sequence: { type: Number, required: true, min: 1, validate: Number.isInteger },
    pickupTime: {
      type: String,
      trim: true,
      validate: {
        validator: (value) => value === undefined || value === '' || timePattern.test(value),
        message: 'Pickup time must use HH:mm format',
      },
    },
  },
  { timestamps: true },
);

stopSchema.index({ routeId: 1, sequence: 1 }, { unique: true });
stopSchema.index({ routeId: 1, name: 1 }, { unique: true });

export default mongoose.model('Stop', stopSchema);
