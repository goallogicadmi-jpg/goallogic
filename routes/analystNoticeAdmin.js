const express = require('express');
const auth = require('../middleware/auth');
const checkAdmin = require('../middleware/checkAdmin');
const logger = require('../utils/logger');
const {
  previewOfficialNotice,
  prepareOfficialNotice,
  deliverOfficialNoticeInLab,
} = require('../utils/analystSubscriberNoticeService');

const router = express.Router();

router.use(auth, checkAdmin);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/analyst-notices/t03/preview', async (req, res) => {
  try {
    const data = await previewOfficialNotice();
    res.json({ success: true, data });
  } catch (err) {
    logger.error('t03_notice_preview_error', { message: err.message });
    res.status(500).json({ success: false, message: 'Error al previsualizar el aviso' });
  }
});

router.post('/analyst-notices/t03/prepare', async (req, res) => {
  try {
    const data = await prepareOfficialNotice({ actorId: req.user.id });
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ success: false, code: err.code, message: err.message });
  }
});

router.post('/analyst-notices/t03/deliver-lab', async (req, res) => {
  try {
    const data = await deliverOfficialNoticeInLab({ actorId: req.user.id });
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ success: false, code: err.code, message: err.message });
  }
});

module.exports = router;
