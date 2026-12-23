const mongoose = require('mongoose');
const {
  PICK_MARKETS,
  PICK_STATUSES,
  STAKE_UNITS,
} = require('../utils/analystPickConstants');

const oddsSnapshotSchema = new mongoose.Schema(
  {
    value: { type: Number, required: true, min: 1.01 },
    source: { type: String, required: true, trim: true },
    bookmakerId: { type: Number, default: null },
    bookmakerName: { type: String, required: true, trim: true },
    oddsType: { type: String, enum: ['observed'], required: true },
    capturedAt: { type: Date, required: true },
  },
  { _id: false }
);

const analystPickSchema = new mongoose.Schema(
  {
    analystId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    fixtureId: { type: Number, required: true, index: true },
    leagueId: { type: Number, default: null },
    homeTeam: { type: String, required: true, trim: true },
    awayTeam: { type: String, required: true, trim: true },
    market: { type: String, enum: PICK_MARKETS, required: true },
    marketLine: { type: Number, default: null },
    selection: { type: String, required: true, trim: true },
    oddsSnapshot: { type: oddsSnapshotSchema, required: true },
    explanation: { type: String, trim: true, maxlength: 2000, default: '' },
    stakeUnits: { type: Number, default: STAKE_UNITS, immutable: true },
    status: { type: String, enum: PICK_STATUSES, default: 'pending', index: true },
    publishedAt: { type: Date, required: true, default: Date.now },
    kickoffAt: { type: Date, required: true, index: true },
    originalHash: { type: String, required: true, index: true },
    voidedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

analystPickSchema.index({ analystId: 1, publishedAt: -1 });
analystPickSchema.index(
  { analystId: 1, fixtureId: 1, market: 1, marketLine: 1 },
  { unique: true }
);

analystPickSchema.pre('validate', function validateStake(next) {
  this.stakeUnits = STAKE_UNITS;
  next();
});

module.exports = mongoose.model('AnalystPick', analystPickSchema);
