export const planePath =
  'M12 2c.8 0 1.4 1.2 1.4 2.4v4.7l7 4.2c.4.2.6.6.6 1v.8c0 .4-.4.7-.8.6l-6.8-1.9v5.1l2.7 1.8c.3.2.5.5.5.8v.6L12 20.8l-4.6 1.3v-.6c0-.3.2-.6.5-.8l2.7-1.8v-5.1l-6.8 1.9c-.4.1-.8-.2-.8-.6v-.8c0-.4.2-.8.6-1l7-4.2V4.4C10.6 3.2 11.2 2 12 2Z';

const paths = {
  plane: planePath,
  close: 'm6 6 12 12M6 18 18 6',
  fit: 'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  chevron: 'm9 6 6 6-6 6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill={name === 'plane' ? 'currentColor' : 'none'}
      stroke={name === 'plane' ? 'none' : 'currentColor'}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} />
    </svg>
  );
}
