const PICK_MARKETS = ['1X2', 'OU_GOALS', 'BTTS'];
const PICK_STATUSES = ['pending', 'voided'];
const STAKE_UNITS = 1;

const MARKET_SELECTIONS = {
  '1X2': ['home', 'draw', 'away'],
  OU_GOALS: ['over', 'under'],
  BTTS: ['yes', 'no'],
};

const OU_LINES = [1.5, 2.5, 3.5];

const VOID_REQUEST_STATUSES = ['pending', 'approved', 'rejected'];

const VOID_QUOTA_SETTING_KEY = 'analystPickMonthlyVoidQuota';
const VOID_QUOTA_TIMEZONE = 'UTC';

module.exports = {
  PICK_MARKETS,
  PICK_STATUSES,
  STAKE_UNITS,
  MARKET_SELECTIONS,
  OU_LINES,
  VOID_REQUEST_STATUSES,
  VOID_QUOTA_SETTING_KEY,
  VOID_QUOTA_TIMEZONE,
};
