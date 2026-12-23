const express = require('express');
const auth = require('../middleware/auth');
const checkAdmin = require('../middleware/checkAdmin');
const {
  listVoidRequests,
  reviewVoidRequest,
  getConfiguredMonthlyVoidQuota,
  setConfiguredMonthlyVoidQuota,
} = require('../utils/analystPickVoidService');
const { listAnalystPicks } = require('../utils/analystPickService');

const router = express.Router();

router.use(auth, checkAdmin);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/analyst-picks/void-quota', async (req, res) => {
  try {
    const data = await getConfiguredMonthlyVoidQuota();
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

router.put('/analyst-picks/void-quota', async (req, res) => {
  try {
    const data = await setConfiguredMonthlyVoidQuota({
      quota: req.body?.quota,
      actorId: req.user.id,
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, code: err.code, message: err.message });
  }
});

router.get('/analyst-picks/void-requests', async (req, res) => {
  try {
    const data = await listVoidRequests({ status: req.query.status });
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

router.post('/analyst-picks/void-requests/:requestId/review', async (req, res) => {
  try {
    const data = await reviewVoidRequest({
      requestId: req.params.requestId,
      reviewerId: req.user.id,
      decision: req.body?.decision,
      reviewNote: req.body?.reviewNote,
      ip: req.ip,
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, code: err.code, message: err.message });
  }
});

router.get('/analyst-picks/:analystId', async (req, res) => {
  try {
    const data = await listAnalystPicks({
      analystId: req.params.analystId,
      viewer: req.user,
      isAdmin: true,
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({ success: false, message: err.message });
  }
});

module.exports = router;
