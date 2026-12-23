const mongoose = require('mongoose');

const NOTICE_STATUSES = ['draft', 'previewed', 'delivered_lab', 'blocked'];

const analystSubscriberNoticeSchema = new mongoose.Schema(
  {
    noticeKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    content: { type: String, required: true, trim: true, maxlength: 5000 },
    recipientUserIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    recipientCount: { type: Number, default: 0 },
    subscriptionCount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: NOTICE_STATUSES,
      default: 'draft',
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    previewedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    deliveryMode: {
      type: String,
      enum: ['none', 'lab_inbox'],
      default: 'none',
    },
    blockedReason: { type: String, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AnalystSubscriberNotice', analystSubscriberNoticeSchema);
module.exports.NOTICE_STATUSES = NOTICE_STATUSES;
