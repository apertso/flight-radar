import type { PlaneBasic, PlaneDetailed } from '../../be/src/types';

export type { PlaneBasic, PlaneDetailed };

export type FlightFrame<T> = { data: T } | { error: string };

type RecordValue = Record<string, unknown>;

export const aircraftLabel = (id: string) =>
  id.replace(/^plane-(\d+)$/, 'Aircraft $1');

const isRecord = (value: unknown): value is RecordValue =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

function isBasic(value: unknown): value is PlaneBasic {
  return (
    isRecord(value) &&
    isText(value.id) &&
    isNumber(value.latitude) &&
    Math.abs(value.latitude) <= 90 &&
    isNumber(value.longitude) &&
    Math.abs(value.longitude) <= 180 &&
    isNumber(value.altitude) &&
    typeof value.color === 'string' &&
    /^#[\da-f]{6}$/i.test(value.color)
  );
}

function isDetailed(value: unknown): value is PlaneDetailed {
  if (!isRecord(value)) {
    return false;
  }

  const fields = value;

  if (!isBasic(value)) {
    return false;
  }

  const texts = ['model', 'airline', 'flightNumber', 'registration'] as const;
  const numbers = [
    'speed',
    'heading',
    'verticalSpeed',
    'flightDuration',
    'estimatedArrival',
    'numberOfPassengers',
    'maxPassengers',
  ] as const;

  const airport = (item: unknown) =>
    isRecord(item) && isText(item.airport) && isText(item.city);

  return (
    texts.every((key) => isText(fields[key])) &&
    numbers.every((key) => isNumber(fields[key])) &&
    airport(fields.origin) &&
    airport(fields.destination) &&
    typeof fields.status === 'string' &&
    ['departed', 'enroute', 'cruising', 'landing'].includes(fields.status) &&
    isNumber(fields.estimatedArrival) &&
    fields.estimatedArrival > 0 &&
    fields.estimatedArrival <= 8.64e15 &&
    isNumber(fields.maxPassengers) &&
    isNumber(fields.numberOfPassengers) &&
    fields.maxPassengers > 0 &&
    fields.numberOfPassengers >= 0 &&
    fields.numberOfPassengers <= fields.maxPassengers
  );
}

function readFrame(raw: unknown): RecordValue {
  if (typeof raw !== 'string') {
    throw new Error('Expected a JSON text message.');
  }

  const frame: unknown = JSON.parse(raw);

  if (!isRecord(frame)) {
    throw new Error('Expected a WebSocket message object.');
  }

  return frame;
}

export function parseBasic(raw: unknown): FlightFrame<PlaneBasic[]> {
  const frame = readFrame(raw);

  if (frame.type === 'error' && isText(frame.message)) {
    return { error: frame.message };
  }

  if (
    frame.type !== 'planes' ||
    !Array.isArray(frame.data) ||
    !frame.data.every(isBasic) ||
    new Set(frame.data.map((plane) => plane.id)).size !== frame.data.length
  ) {
    throw new Error('Invalid aircraft update.');
  }

  return { data: frame.data };
}

export function parseDetails(raw: unknown): FlightFrame<PlaneDetailed> {
  const frame = readFrame(raw);

  if (frame.type === 'error' && isText(frame.message)) {
    return { error: frame.message };
  }

  if (frame.type !== 'plane-details' || !isDetailed(frame.data)) {
    throw new Error('Invalid aircraft details.');
  }

  return { data: frame.data };
}
