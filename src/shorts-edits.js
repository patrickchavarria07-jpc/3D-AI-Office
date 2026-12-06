const percent = (value) => Number.isFinite(value) && value >= 0 && value <= 100;

export function highlightRegion(value) {
  if (!value) return null;
  const { x, y, width, height } = value;
  if (![x, y, width, height].every(percent) || width < 2 || height < 2 ||
    x + width > 100 || y + height > 100) return null;
  return { x, y, width, height };
}

export function pointMarker(value) {
  return value && percent(value.x) && percent(value.y) ? { x: value.x, y: value.y } : null;
}

export function replayPlan(value, footage) {
  if (!value || !footage) return null;
  const explanation = typeof value.explanation === 'string' ? value.explanation.trim().slice(0, 320) : '';
  if (!explanation || !Number.isFinite(value.freezeAt) || value.freezeAt < footage.start ||
    value.freezeAt > footage.end - 0.2) return null;
  return {
    explanation, freezeAt: value.freezeAt,
    annotation: typeof value.annotation === 'string' ? value.annotation.trim().slice(0, 70) : '',
    marker: pointMarker(value.marker),
  };
}

export function visualPreview(value) {
  try {
    const url = new URL(value);
    const hosts = ['https://thumb.wikimedia.org', 'https://upload.wikimedia.org'];
    if (hosts.includes(url.origin) && url.pathname.startsWith('/wikipedia/commons/') &&
      !url.username && !url.password) return url.href;
  } catch {
    // Some Commons records have no usable image preview.
  }
  return '';
}
