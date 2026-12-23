const express = require('express');
const { authJwt } = require('../middleware/auth');
const logger = require('../utils/logger');
const {
  publishAnalystPick,
  listAnalystPicks,
  getAnalystPick,
  forbidPickMutation,
  forbidSilentDelete,
} = require('../utils/analystPickService');
const { requestPickVoid, getConfiguredMonthlyVoidQuota } = require('../utils/analystPickVoidService');
const { serializePick } = require('../utils/analystPickSerializer');

const router = express.Router();

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function isAdmin(user) {
  return user?.role === 'admin' || user?.role === 'admin_secundario';
}

router.get('/void-quota', authJwt, async (req, res) => {
  try {
    const data = await getConfiguredMonthlyVoidQuota();
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, code: err.code, message: err.message });
  }
});

router.get('/mine', authJwt, async (req, res) => {
  try {
    if (req.user.role !== 'analista') {
      return res.status(403).json({ success: false, message: 'Solo el analista puede ver sus pronósticos.' });
    }
    const data = await listAnalystPicks({
      analystId: req.user.id,
      viewer: req.user,
      isAdmin: false,
    });
    res.json({ success: true, data });
  } catch (err) {
    logger.error('analyst_picks_mine_error', { message: err.message });
    res.status(err.status || 500).json({ success: false, code: err.code, message: err.message });
  }
});

router.post('/', authJwt, async (req, res) => {
  try {
    const pick = await publishAnalystPick({
      analystId: req.user.id,
      actorId: req.user.id,
      payload: req.body || {},
      ip: req.ip,
    });
    res.status(201).json({ success: true, data: serializePick(pick, true) });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, code: err.code, message: err.message });
  }
});

router.get('/analyst/:analystId', authJwt, async (req, res) => {
  try {
    const data = await listAnalystPicks({
      analystId: req.params.analystId,
      viewer: req.user,
      isAdmin: isAdmin(req.user),
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, code: err.code, message: err.message });
  }
});

router.get('/:pickId', authJwt, async (req, res) => {
  try {
    const data = await getAnalystPick({
      pickId: req.params.pickId,
      viewer: req.user,
      isAdmin: isAdmin(req.user),
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, code: err.code, message: err.message });
  }
});

router.post('/:pickId/void-requests', authJwt, async (req, res) => {
  try {
    const data = await requestPickVoid({
      pickId: req.params.pickId,
      analystId: req.user.id,
      reason: req.body?.reason,
      ip: req.ip,
    });
    res.status(201).json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, code: err.code, message: err.message });
  }
});

router.put('/:pickId', authJwt, (req, res) => {
  try {
    forbidPickMutation();
  } catch (err) {
    res.status(err.status || 405).json({ success: false, code: err.code, message: err.message });
  }
});

router.patch('/:pickId', authJwt, (req, res) => {
  try {
    forbidPickMutation();
  } catch (err) {
    res.status(err.status || 405).json({ success: false, code: err.code, message: err.message });
  }
});

router.delete('/:pickId', authJwt, (req, res) => {
  try {
    forbidSilentDelete();
  } catch (err) {
    res.status(err.status || 405).json({ success: false, code: err.code, message: err.message });
  }
});

module.exports = router;
