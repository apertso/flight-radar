import type { PlaneDetailed } from './flight-data';
import { aircraftLabel } from './flight-data';
import { Icon } from './icons';
import './PlaneDetails.css';

const number = (value: number | undefined, digits = 0) =>
  value?.toLocaleString('en-US', { maximumFractionDigits: digits }) ?? '—';

export function PlaneDetails({
  plane,
  aircraftId,
  message,
}: {
  plane: PlaneDetailed | null;
  aircraftId: string;
  message: string;
}) {
  const arrival = plane ? new Date(plane.estimatedArrival) : null;

  return (
    <div
      className="flight-details"
      data-testid="flight-details"
      aria-busy={!plane}
    >
      <div className="flight-title">
        <div>
          <h2>{plane?.flightNumber ?? aircraftLabel(aircraftId)}</h2>
          <p className="airline-name" role={plane ? undefined : 'status'}>
            {plane?.airline ?? message}
          </p>
        </div>
        {plane && <span className="status-badge">{plane.status}</span>}
      </div>
      <p className="aircraft-model">
        {plane?.model ?? '—'} <span>· {plane?.registration ?? '—'}</span>
      </p>
      <div className="route">
        <div>
          <strong>{plane?.origin.airport ?? '—'}</strong>
          <span>{plane?.origin.city ?? '—'}</span>
        </div>
        <span className="route-arrow" aria-hidden="true">
          <Icon name="arrow" />
        </span>
        <div>
          <strong>{plane?.destination.airport ?? '—'}</strong>
          <span>{plane?.destination.city ?? '—'}</span>
        </div>
      </div>
      <h3>Flight telemetry</h3>
      <dl className="telemetry">
        <div>
          <dt>Altitude</dt>
          <dd>
            {number(plane?.altitude)} <small>m</small>
          </dd>
        </div>
        <div>
          <dt>Ground speed</dt>
          <dd>
            {number(plane ? plane.speed * 3.6 : undefined)} <small>km/h</small>
          </dd>
        </div>
        <div>
          <dt>Heading</dt>
          <dd>
            {number(plane?.heading)}
            <small>°</small>
          </dd>
        </div>
        <div>
          <dt>Vertical speed</dt>
          <dd>
            {number(plane?.verticalSpeed, 1)} <small>m/s</small>
          </dd>
        </div>
      </dl>
      <dl className="detail-rows">
        <div>
          <dt>Coordinates</dt>
          <dd>
            {plane
              ? `${plane.latitude.toFixed(4)}, ${plane.longitude.toFixed(4)}`
              : '—'}
          </dd>
        </div>
        <div>
          <dt>Time in flight</dt>
          <dd>{number(plane?.flightDuration)} min</dd>
        </div>
        <div>
          <dt>Estimated arrival</dt>
          <dd>
            <time dateTime={arrival?.toISOString()}>
              {arrival?.toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'UTC',
              }) ?? '—'}{' '}
              UTC
            </time>
          </dd>
        </div>
        <div>
          <dt>Passengers</dt>
          <dd>
            {number(plane?.numberOfPassengers)} / {number(plane?.maxPassengers)}
          </dd>
        </div>
        <div>
          <dt>Aircraft</dt>
          <dd>{aircraftLabel(aircraftId)}</dd>
        </div>
      </dl>
    </div>
  );
}
