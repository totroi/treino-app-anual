/**
 * Utilitários de normalização e formatação numérica padrão pt-BR (suporta vírgula decimal e evita ruído float)
 */
export function parsePtBrNumber(raw) {
  if (raw === null || raw === undefined) return NaN;
  const normalized = String(raw).trim().replace(',', '.');
  if (!normalized) return NaN;
  return Number.parseFloat(normalized);
}

export function normalizeWeightInput(raw) {
  if (raw === null || raw === undefined) return '';
  const cleaned = String(raw).trim().replace(',', '.');
  const num = Number.parseFloat(cleaned);
  if (Number.isNaN(num)) return '';
  return String(Number(num.toFixed(2)));
}

export function formatWeightDisplay(raw) {
  const num = parsePtBrNumber(raw);
  if (Number.isNaN(num)) return String(raw || '');
  return String(Number(num.toFixed(2))).replace('.', ',');
}

export function computeWeightDelta(currentWeight, previousWeight) {
  const curr = parsePtBrNumber(currentWeight);
  const prev = parsePtBrNumber(previousWeight);
  if (Number.isNaN(curr) || Number.isNaN(prev)) return 0;
  return Number((curr - prev).toFixed(2));
}

export function formatWeightDelta(delta) {
  if (!delta || Number.isNaN(delta)) return '';
  const formatted = String(Math.abs(Number(delta.toFixed(2)))).replace('.', ',');
  return delta > 0 ? `+${formatted}kg` : `-${formatted}kg`;
}

export function formatMetricValue(raw, isTimeBased = false) {
  const numStr = formatWeightDisplay(raw);
  return isTimeBased ? `${numStr}s` : `${numStr}kg`;
}

export function formatMetricDelta(delta, isTimeBased = false) {
  if (!delta || Number.isNaN(delta)) return '';
  const formatted = String(Math.abs(Number(delta.toFixed(2)))).replace('.', ',');
  const unit = isTimeBased ? 's' : 'kg';
  return delta > 0 ? `+${formatted}${unit}` : `-${formatted}${unit}`;
}

export function formatStopwatchClock(totalSeconds = 0) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function computeStopwatchElapsedSec(startedAtMs, fallbackSeconds = 0) {
  if (typeof startedAtMs === 'number' && startedAtMs > 0) {
    return Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
  }
  return Math.max(1, Math.floor(Number(fallbackSeconds) || 0));
}
