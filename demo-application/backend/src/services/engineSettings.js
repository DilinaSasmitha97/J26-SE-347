const defaults = require('../../../engine-defaults.json');
const { SecureQueryError } = require('./secureQueryService');

function engineSettings(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.entries(input).some(([key, value]) => !Object.hasOwn(defaults, key) ||
        (key === 'maxRetries' ? !Number.isInteger(value) || value < 1 || value > 5 : typeof value !== 'boolean'))) {
    throw new SecureQueryError('INVALID_ENGINE_SETTINGS', 'Invalid generation settings. Choose 1–5 retries.', 400);
  }
  const settings = { ...defaults, ...input };
  if (!settings.ranking) settings.reorder = settings.pruning = false;
  if (!settings.validation) settings.refinement = false;
  if (!settings.refinement) settings.inspection = false;
  return settings;
}

module.exports = { engineSettings };
