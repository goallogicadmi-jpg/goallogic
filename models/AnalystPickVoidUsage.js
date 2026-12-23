const mongoose = require('mongoose');

const analystPickVoidUsageSchema = new mongoose.Schema(
  {
    analystId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    year: { type: Number, required: true },
    month: { type: Number, required: true },
    used: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true }
);

analystPickVoidUsageSchema.index({ analystId: 1, year: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('AnalystPickVoidUsage', analystPickVoidUsageSchema);
