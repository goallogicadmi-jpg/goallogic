function getMongoUri() {
  return String(process.env.MONGO_URI || '').trim();
}

function isLabMongoUri(uri = getMongoUri()) {
  return /^mongodb:\/\/(127\.0\.0\.1|localhost):27017\/goallogic_test(?:\?|$)/.test(uri);
}

function isStripeLiveKey(key = process.env.STRIPE_SECRET_KEY) {
  return String(key || '').trim().startsWith('sk_live_');
}

function assertSafeLabWriteEnvironment() {
  if (!isLabMongoUri()) {
    const err = new Error('Escritura bloqueada: Mongo no es goallogic_test local.');
    err.status = 503;
    err.code = 'unsafe_lab_mongo';
    throw err;
  }
  if (isStripeLiveKey()) {
    const err = new Error('Escritura bloqueada: Stripe live no está permitido en laboratorio.');
    err.status = 503;
    err.code = 'unsafe_lab_stripe';
    throw err;
  }
  if (String(process.env.STRIPE_DISABLED || '').trim() !== 'true') {
    const err = new Error('Escritura bloqueada: STRIPE_DISABLED debe ser true en laboratorio.');
    err.status = 503;
    err.code = 'unsafe_lab_stripe_enabled';
    throw err;
  }
}

function canDeliverLabNotices() {
  try {
    assertSafeLabWriteEnvironment();
    return String(process.env.GOALLOGIC_RUNTIME || '').trim() === 'development';
  } catch {
    return false;
  }
}

module.exports = {
  getMongoUri,
  isLabMongoUri,
  isStripeLiveKey,
  assertSafeLabWriteEnvironment,
  canDeliverLabNotices,
};
