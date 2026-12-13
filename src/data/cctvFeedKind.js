/** Normalize feed-type values shared by CCTV playback and camera summaries. */
export function normalizeCctvFeedType(value) {
  const raw = String(value || '')
    .trim()
    .toLowerCase();
  if (!raw) return 'image';
  if (raw === 'mjpg') return 'mjpeg';
  if (raw === 'jpeg' || raw === 'jpg' || raw === 'png' || raw === 'gif')
    return 'image';
  if (raw === 'video') return 'mp4';
  if (raw === 'stream') return 'hls';
  return raw;
}

export function isCctvVideoFeedType(feedType) {
  return feedType === 'mp4' || feedType === 'hls' || feedType === 'webm';
}

export function isCctvVideoFeedCamera(camera) {
  return (
    isCctvVideoFeedType(normalizeCctvFeedType(camera?.feedType)) ||
    Boolean(camera?.browserMediaUrl)
  );
}

/** Unreported feed kinds stay unknown instead of being counted as snapshots. */
export function cctvVisualFeedKind(camera) {
  if (camera?.feedKind === 'video' || isCctvVideoFeedCamera(camera))
    return 'video';
  if (camera?.feedKind === 'still') return 'still';
  return 'unknown';
}
