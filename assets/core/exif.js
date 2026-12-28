// Image run: the metadata a photo carries, hashed so the file itself can be
// identified later.
import { sha256Hex } from './hash.js';

function fmtBytes(n) {
  if (!Number.isFinite(n)) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function dms(value) {
  if (value == null) return null;
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = ((minFloat - min) * 60).toFixed(1);
  return `${deg}° ${min}' ${sec}" ${value >= 0 ? 'N' : 'S'}`;
}

export async function runImage(file, ctx = {}) {
  const emit = ctx.emit || (() => {});
  const sections = [];
  const push = (s) => { sections.push(s); emit(s); };
  const buffer = await file.arrayBuffer();
  const hash = await sha256Hex(new Uint8Array(buffer));

  let bitmap = null;
  try {
    bitmap = await createImageBitmap(file);
  } catch (err) {
    bitmap = null;
  }

  const baseRows = [
    { label: 'File', value: file.name, mono: true },
    { label: 'Size', value: fmtBytes(file.size), mono: true, note: `${file.size.toLocaleString()} bytes` },
    { label: 'Type', value: file.type || 'unknown', mono: true },
    { label: 'Dimensions', value: bitmap ? `${bitmap.width} x ${bitmap.height}` : 'not readable in this browser', mono: true },
    { label: 'SHA-256', value: hash, mono: true, block: true }
  ];
  push({
    id: 'image-file',
    title: 'File',
    verdict: 'note',
    summary: `${file.name}, ${fmtBytes(file.size)}, hashed with SHA-256 so the exact bytes can be re-identified.`,
    rows: baseRows,
    data: { name: file.name, size: file.size, type: file.type, width: bitmap && bitmap.width, height: bitmap && bitmap.height, sha256: hash },
    sources: []
  });

  const exifr = typeof window !== 'undefined' ? window.exifr : (globalThis.exifr || null);
  if (!exifr) {
    push({ id: 'image-exif', title: 'Metadata', verdict: 'error', summary: 'The EXIF parser did not load.', rows: [], data: null, sources: [] });
    return sections;
  }

  let tags = null;
  try {
    tags = await exifr.parse(file, { tiff: true, exif: true, gps: true, ifd0: true, reviveValues: true, translateValues: true, silentErrors: true });
  } catch (err) {
    tags = null;
  }

  if (!tags || !Object.keys(tags).length) {
    // A file that the browser could not decode is not an image with no metadata.
    // A text file named .jpg reached this branch and was described as "the image
    // carries no camera data", which reads as a photograph with nothing attached.
    const readable = !!bitmap;
    push({
      id: 'image-exif',
      title: readable ? 'Metadata' : 'Metadata',
      verdict: readable ? 'ok' : 'warn',
      summary: readable
        ? 'No EXIF metadata found. The image carries no camera, time or location data.'
        : 'This file could not be read as an image, so no metadata could be checked. The bytes were still hashed above.',
      rows: [], data: { tags: {}, readable }, sources: []
    });
    return sections;
  }

  const rows = [];
  const add = (label, value, note) => {
    if (value === undefined || value === null || value === '') return;
    rows.push({ label, value: String(value), note: note || '', mono: false });
  };
  add('Camera make', tags.Make);
  add('Camera model', tags.Model);
  add('Lens', tags.LensModel || tags.Lens);
  add('Software', tags.Software);
  add('Captured', tags.DateTimeOriginal || tags.CreateDate || tags.ModifyDate);
  add('Artist', tags.Artist);
  add('Copyright', tags.Copyright);
  add('Orientation', tags.Orientation);
  if (tags.ExposureTime) add('Exposure', `${tags.ExposureTime}s`);
  if (tags.FNumber) add('Aperture', `f/${tags.FNumber}`);
  if (tags.ISO) add('ISO', tags.ISO);
  if (tags.FocalLength) add('Focal length', `${tags.FocalLength}mm`);
  if (tags.ImageWidth && tags.ImageHeight) add('Pixel size', `${tags.ImageWidth} x ${tags.ImageHeight}`);

  const gpsRows = [];
  if (tags.latitude != null && tags.longitude != null) {
    const lat = tags.latitude;
    const lon = tags.longitude;
    gpsRows.push({ label: 'Coordinates', value: `${lat.toFixed(6)}, ${lon.toFixed(6)}`, mono: true, link: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}` });
    gpsRows.push({ label: 'Written as', value: `${dms(lat)}, ${String(dms(lon)).replace('N', 'E').replace('S', 'W')}`, mono: true });
    if (tags.GPSAltitude) gpsRows.push({ label: 'Altitude', value: `${Math.round(tags.GPSAltitude)} m` });
    if (tags.GPSImgDirection) gpsRows.push({ label: 'Direction', value: `${Math.round(tags.GPSImgDirection)}°` });
  }

  const tagCount = Object.keys(tags).length;
  // exifr also answers for formats that carry no EXIF at all: a PNG comes back with
  // its header fields (width, height, bit depth, colour type) and nothing about a
  // camera. Calling those "EXIF tags" overstates what the file holds.
  const exifish = ['Make', 'Model', 'DateTimeOriginal', 'CreateDate', 'Software', 'Artist',
    'Copyright', 'Orientation', 'ExposureTime', 'FNumber', 'ISO'].some((k) => tags[k] != null);
  push({
    id: 'image-exif',
    title: 'Camera and capture data',
    verdict: gpsRows.length ? 'warn' : 'ok',
    summary: gpsRows.length
      ? `${tagCount} EXIF tags. The file carries the coordinates where it was taken.`
      : exifish
        ? `${tagCount} EXIF tags, no location.`
        : `${tagCount} file fields (dimensions and format), no camera or capture data.`,
    rows,
    data: {
      tags: Object.fromEntries(Object.entries(tags).filter(([, v]) => typeof v !== 'object' || v === null).slice(0, 60)),
      tagCount,
      latitude: tags.latitude,
      longitude: tags.longitude
    },
    sources: []
  });

  if (gpsRows.length) {
    push({
      id: 'image-gps',
      title: 'Location in the file',
      verdict: 'risk',
      summary: 'The image records where it was taken. Most social platforms strip this on upload; a file sent directly keeps it.',
      rows: gpsRows,
      data: { latitude: tags.latitude, longitude: tags.longitude, altitude: tags.GPSAltitude },
      sources: []
    });
  }

  return sections;
}
