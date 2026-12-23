const mongoose = require('mongoose');
const { VOID_REQUEST_STATUSES } = require('../utils/analystPickConstants');

const analystPickVoidRequestSchema = new mongoose.Schema(
  {
    pickId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AnalystPick',
      required: true,
      index: true,
    },
    analystId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: VOID_REQUEST_STATUSES,
      default: 'pending',
      index: true,
    },
    requestedAt: { type: Date, default: Date.now },
    reviewedAt: { type: Date, default: null },
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewNote: { type: String, trim: true, maxlength: 1000, default: '' },
  },
  { timestamps: true }
);

analystPickVoidRequestSchema.index(
  { pickId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);

module.exports = mongoose.model('AnalystPickVoidRequest', analystPickVoidRequestSchema);
