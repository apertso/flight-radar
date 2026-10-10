import type { PlaneBasic } from './flight-data';
import { aircraftLabel } from './flight-data';
import { Icon } from './icons';
import './AircraftList.css';

type Props = {
  planes: PlaneBasic[];
  selectedId: string | null;
  connected: boolean;
  onSelect: (id: string) => void;
};

export function AircraftList({
  planes,
  selectedId,
  connected,
  onSelect,
}: Props) {
  return (
    <section className="aircraft-section" aria-label="Aircraft list">
      <div className="section-heading">
        <h2>Aircraft</h2>
        <span>{planes.length}</span>
      </div>
      {!planes.length && (
        <p className="loading" role="status">
          {connected
            ? 'No aircraft are currently broadcasting.'
            : 'Waiting for the aircraft stream…'}
        </p>
      )}
      <ul className="aircraft-list">
        {planes.map((plane) => (
          <li key={plane.id}>
            <button
              className={`aircraft-row${selectedId === plane.id ? ' active' : ''}`}
              onClick={() => onSelect(plane.id)}
              aria-pressed={selectedId === plane.id}
              aria-label={`View ${aircraftLabel(plane.id)}`}
            >
              <span
                className="aircraft-dot"
                style={{ backgroundColor: plane.color }}
              />
              <span>{aircraftLabel(plane.id)}</span>
              <span className="list-altitude">
                {Math.round(plane.altitude).toLocaleString('en-US')}{' '}
                <small>m</small>
              </span>
              <Icon name="chevron" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
