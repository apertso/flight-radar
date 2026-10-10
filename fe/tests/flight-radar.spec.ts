import { test, expect, type Page, type WebSocketRoute } from '@playwright/test';
import type { PlaneBasic, PlaneDetailed } from '../src/flight-data';

const aircraft: PlaneBasic[] = [
  {
    id: 'plane-1',
    latitude: 45,
    longitude: -90,
    altitude: 10000,
    color: '#4ECDC4',
  },
  {
    id: 'plane-2',
    latitude: 52,
    longitude: -105,
    altitude: 11000,
    color: '#FF6B6B',
  },
];

const detailed = (id: string): PlaneDetailed => ({
  ...aircraft.find((plane) => plane.id === id)!,
  model: 'Airbus A320',
  airline: 'Test Airways',
  flightNumber: id === 'plane-1' ? 'TA123' : 'TA456',
  registration: 'N12345',
  speed: 250,
  heading: 180,
  verticalSpeed: -2,
  origin: { airport: 'JFK', city: 'New York' },
  destination: { airport: 'LAX', city: 'Los Angeles' },
  flightDuration: 125,
  estimatedArrival: Date.UTC(2026, 9, 10, 17, 30),
  numberOfPassengers: 180,
  maxPassengers: 200,
  status: 'cruising',
});

async function mockBasic(page: Page, data = aircraft) {
  let current: WebSocketRoute;
  let connections = 0;
  await page.routeWebSocket('**/ws/planes/basic', (ws) => {
    current = ws;
    connections++;
    ws.send(JSON.stringify({ type: 'planes', data }));
  });

  return { socket: () => current!, connections: () => connections };
}

test('real backend plots and moves all aircraft without duplicating markers', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByTestId('connection-status')).toHaveText('Live');
  await expect(
    page.getByRole('button', { name: /^View Aircraft / }),
  ).toHaveCount(20);
  const markers = page.locator('.aircraft-marker');
  await expect(markers).toHaveCount(20);
  const initial = await markers.evaluateAll((elements) =>
    elements.map((el) => (el as HTMLElement).style.transform).join('|'),
  );

  await expect
    .poll(() =>
      markers.evaluateAll((elements) =>
        elements.map((el) => (el as HTMLElement).style.transform).join('|'),
      ),
    )
    .not.toBe(initial);
  await expect(markers).toHaveCount(20);
  expect(errors).toEqual([]);
});

test('real backend supports marker selection, switching, toggling, close, Escape, and map deselection', async ({
  page,
}) => {
  await page.goto('/');
  const marker = page.getByRole('button', {
    name: 'Select Aircraft 1',
    exact: true,
  });

  await marker.focus();
  await marker.press('Enter');
  const details = page.getByTestId('flight-details');
  await expect(details).toContainText('Aircraft 1');
  await expect(marker).toHaveAttribute('aria-pressed', 'true');
  await page
    .getByRole('button', { name: 'View Aircraft 2', exact: true })
    .click();
  await expect(details).toContainText('Aircraft 2');
  await expect(details).not.toContainText('Aircraft 1');
  await page
    .getByRole('button', { name: 'View Aircraft 2', exact: true })
    .click();
  await expect(details).toHaveCount(0);
  await page
    .getByRole('button', { name: 'View Aircraft 1', exact: true })
    .click();
  await expect(details).toBeVisible();
  await page.getByRole('button', { name: 'Close flight details' }).click();
  await expect(details).toHaveCount(0);
  await marker.press('Enter');
  await expect(details).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await marker.press('Enter');
  await expect(details).toBeVisible();
  await page.locator('.map').click({ position: { x: 15, y: 180 } });
  await expect(details).toHaveCount(0);
});

test('malformed frames preserve valid data; removed and empty aircraft update the UI', async ({
  page,
}) => {
  const basic = await mockBasic(page);
  await page.routeWebSocket('**/ws/planes/details', (ws) =>
    ws.onMessage((message) => {
      const request = JSON.parse(String(message));
      ws.send(
        JSON.stringify({
          type: 'plane-details',
          data: detailed(request.planeId),
        }),
      );
    }),
  );
  await page.goto('/');
  await expect(page.getByTestId('connection-status')).toHaveText('Live');
  basic.socket().send('{bad-json');
  await expect(page.getByRole('alert')).toContainText('invalid update');
  await expect(page.locator('.aircraft-marker')).toHaveCount(2);
  basic.socket().send(
    JSON.stringify({
      type: 'planes',
      data: [{ ...aircraft[0], latitude: 999 }],
    }),
  );
  await expect(page.locator('.aircraft-marker')).toHaveCount(2);
  basic.socket().send(JSON.stringify({ type: 'planes', data: aircraft }));
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page
    .getByRole('button', { name: 'View Aircraft 1', exact: true })
    .click();
  await expect(page.getByTestId('flight-details')).toContainText('Aircraft 1');
  basic.socket().send(JSON.stringify({ type: 'planes', data: [aircraft[1]] }));
  await expect(page.getByTestId('flight-details')).toHaveCount(0);
  await expect(page.locator('.aircraft-marker')).toHaveCount(1);
  basic.socket().send(JSON.stringify({ type: 'planes', data: [] }));
  await expect(page.locator('.aircraft-marker')).toHaveCount(0);
  await expect(
    page.getByText('No aircraft are currently broadcasting.'),
  ).toBeVisible();
});

test('basic stream reconnects and marks the retained positions as stale', async ({
  page,
}) => {
  const basic = await mockBasic(page);
  await page.goto('/');
  await expect(page.getByTestId('connection-status')).toHaveText('Live');
  const before = basic.connections();
  await basic.socket().close({ code: 1012, reason: 'Test restart' });
  await expect(page.getByTestId('connection-status')).toHaveText(
    'Reconnecting',
  );
  await expect(page.getByRole('alert')).toContainText(
    'last received positions',
  );
  await expect(page.locator('.aircraft-marker')).toHaveCount(2);
  await expect.poll(basic.connections).toBeGreaterThan(before);
  await expect(page.getByTestId('connection-status')).toHaveText('Live');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('aircraft rotate with movement, stay centered when selected, and fit back into view', async ({
  page,
}) => {
  const basic = await mockBasic(page);
  await page.goto('/');
  const marker = page.getByRole('button', {
    name: 'Select Aircraft 1',
    exact: true,
  });
  await expect(marker).toBeVisible();
  const icon = marker.locator('.plane-icon');

  basic.socket().send(
    JSON.stringify({
      type: 'planes',
      data: [{ ...aircraft[0], longitude: -89 }, aircraft[1]],
    }),
  );
  await expect
    .poll(() =>
      icon.evaluate((element) =>
        element.style.getPropertyValue('--plane-bearing'),
      ),
    )
    .toBe('90deg');
  await marker.focus();
  await marker.press('Enter');
  await expect(marker).toHaveAttribute('aria-pressed', 'true');
  expect(
    await icon.evaluate((element) => {
      const circle = element.getBoundingClientRect();
      const plane = element.querySelector('svg')!.getBoundingClientRect();
      return (
        Math.abs(circle.x + circle.width / 2 - plane.x - plane.width / 2) <
          0.5 &&
        Math.abs(circle.y + circle.height / 2 - plane.y - plane.height / 2) <
          0.5
      );
    }),
  ).toBe(true);

  // Altitude-only updates and selection must preserve the last known direction.
  basic.socket().send(
    JSON.stringify({
      type: 'planes',
      data: [{ ...aircraft[0], longitude: -89, altitude: 12000 }, aircraft[1]],
    }),
  );
  await expect(
    page.getByRole('button', { name: 'View Aircraft 1', exact: true }),
  ).toContainText('12,000');
  expect(
    await icon.evaluate((element) =>
      element.style.getPropertyValue('--plane-bearing'),
    ),
  ).toBe('90deg');

  basic.socket().send(
    JSON.stringify({
      type: 'planes',
      data: [{ ...aircraft[0], longitude: -89, latitude: 46 }, aircraft[1]],
    }),
  );
  await expect
    .poll(() =>
      icon.evaluate((element) =>
        element.style.getPropertyValue('--plane-bearing'),
      ),
    )
    .toBe('0deg');

  await expect
    .poll(() =>
      icon.locator('svg').evaluate((element) => element.getAnimations().length),
    )
    .toBe(0);
  // Small position drift must not restart rotation inside the selected circle.
  basic.socket().send(
    JSON.stringify({
      type: 'planes',
      data: [
        { ...aircraft[0], longitude: -88.9999, latitude: 47, altitude: 12001 },
        aircraft[1],
      ],
    }),
  );
  await expect(
    page.getByRole('button', { name: 'View Aircraft 1', exact: true }),
  ).toContainText('12,001');
  expect(
    await icon.evaluate((element) =>
      element.style.getPropertyValue('--plane-bearing'),
    ),
  ).toBe('0deg');
  expect(
    await icon
      .locator('svg')
      .evaluate((element) => element.getAnimations().length),
  ).toBe(0);

  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await page.getByRole('button', { name: 'Fit aircraft', exact: true }).click();
  await expect(marker).toBeInViewport();
  await expect(
    page.getByRole('button', { name: 'Select Aircraft 2', exact: true }),
  ).toBeInViewport();
});

test('detail stream validates data, resubscribes after reconnect, and closes on deselection', async ({
  page,
}) => {
  await page.clock.install();
  await mockBasic(page);
  let current: WebSocketRoute;
  const subscriptions: string[] = [];
  let closes = 0;
  await page.routeWebSocket('**/ws/planes/details', (ws) => {
    current = ws;
    ws.onClose(() => {
      closes++;
    });
    ws.onMessage((message) => {
      const request = JSON.parse(String(message));
      subscriptions.push(request.planeId);
      ws.send(
        JSON.stringify({
          type: 'plane-details',
          data: detailed(request.planeId),
        }),
      );
    });
  });
  await page.goto('/');
  await page
    .getByRole('button', { name: 'View Aircraft 1', exact: true })
    .click();
  const details = page.getByTestId('flight-details');
  await expect(details).toContainText('TA123');
  await expect(details).toContainText('900'); // 250 m/s in km/h
  await expect(details).toContainText('17:30 UTC');
  current!.send(
    JSON.stringify({
      type: 'plane-details',
      data: { ...detailed('plane-1'), speed: 'bad' },
    }),
  );
  await expect(page.getByRole('alert')).toContainText('invalid update');
  await expect(details).toContainText('TA123');
  const before = subscriptions.length;
  await current!.close({ code: 1012 });
  await expect.poll(() => subscriptions.length).toBeGreaterThan(before);
  expect(subscriptions.at(-1)).toBe('plane-1');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close flight details' }).click();
  await expect(details).toHaveCount(0);
  await expect.poll(() => closes).toBeGreaterThan(0);
  const after = subscriptions.length;
  await page.clock.runFor(1200);
  expect(subscriptions).toHaveLength(after);
});

test('refresh retains the last inferred rotation and ignores invalid cached values', async ({
  page,
}) => {
  const basic = await mockBasic(page);
  await page.goto('/');
  await page.evaluate(() =>
    sessionStorage.setItem('flight-radar:bearings', '{"plane-1":"bad"}'),
  );
  await page.reload();
  const icon = page
    .getByRole('button', {
      name: 'Select Aircraft 1',
      exact: true,
    })
    .locator('.plane-icon');
  await expect(icon).toBeVisible();
  expect(
    await icon.evaluate((element) =>
      element.style.getPropertyValue('--plane-bearing'),
    ),
  ).toBe('0deg');

  basic.socket().send(
    JSON.stringify({
      type: 'planes',
      data: [{ ...aircraft[0], longitude: -89 }, aircraft[1]],
    }),
  );
  await expect
    .poll(() =>
      icon.evaluate((element) =>
        element.style.getPropertyValue('--plane-bearing'),
      ),
    )
    .toBe('90deg');
  await page.reload();
  await expect(icon).toBeVisible();
  expect(
    await icon.evaluate((element) =>
      element.style.getPropertyValue('--plane-bearing'),
    ),
  ).toBe('90deg');

  // A south-to-west turn should advance 90 degrees, not spin backwards 270.
  for (const [latitude, longitude, bearing] of [
    [44, -90, '180deg'],
    [44, -91, '270deg'],
  ] as const) {
    basic.socket().send(
      JSON.stringify({
        type: 'planes',
        data: [{ ...aircraft[0], latitude, longitude }, aircraft[1]],
      }),
    );
    await expect
      .poll(() =>
        icon.evaluate((element) =>
          element.style.getPropertyValue('--plane-bearing'),
        ),
      )
      .toBe(bearing);
  }
});

test('movement interpolates from the visible position and stops when the map zooms', async ({
  page,
}) => {
  const basic = await mockBasic(page);
  await page.goto('/');
  const marker = page.getByRole('button', {
    name: 'Select Aircraft 1',
    exact: true,
  });
  await expect(marker).toBeVisible();
  const start = await marker.evaluate((element) => {
    const position = new DOMMatrix(getComputedStyle(element).transform);
    return { x: position.m41, y: position.m42 };
  });
  basic.socket().send(
    JSON.stringify({
      type: 'planes',
      data: [{ ...aircraft[0], longitude: -88 }, aircraft[1]],
    }),
  );
  await expect
    .poll(() => marker.evaluate((element) => element.getAnimations().length))
    .toBe(1);
  const midpoint = await marker.evaluate((element) => {
    const animation = element.getAnimations()[0];
    animation.pause();
    animation.currentTime = 500;
    const visible = new DOMMatrix(getComputedStyle(element).transform);
    const target = new DOMMatrix(element.style.transform);
    return {
      x: visible.m41,
      y: visible.m42,
      targetX: target.m41,
      targetY: target.m42,
    };
  });
  expect(midpoint.x).toBeCloseTo((start.x + midpoint.targetX) / 2, 0);
  expect(midpoint.y).toBeCloseTo((start.y + midpoint.targetY) / 2, 0);

  basic.socket().send(
    JSON.stringify({
      type: 'planes',
      data: [{ ...aircraft[0], longitude: -87, altitude: 12000 }, aircraft[1]],
    }),
  );
  await expect(
    page.getByRole('button', { name: 'View Aircraft 1', exact: true }),
  ).toContainText('12,000');
  const resumed = await marker.evaluate((element) => {
    const animation = element.getAnimations()[0];
    animation.pause();
    animation.currentTime = 0;
    const position = new DOMMatrix(getComputedStyle(element).transform);
    return { x: position.m41, y: position.m42 };
  });
  expect(resumed.x).toBeCloseTo(midpoint.x, 0);
  expect(resumed.y).toBeCloseTo(midpoint.y, 0);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  expect(
    await marker.evaluate((element) => element.getAnimations().length),
  ).toBe(0);
  await page.getByRole('button', { name: 'Fit aircraft', exact: true }).click();
  await expect(marker).toBeInViewport();
});

test('reduced motion and unavailable browser storage preserve live updates', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('Storage disabled', 'SecurityError');
      },
    });
  });
  const basic = await mockBasic(page);
  await page.goto('/');
  const marker = page.getByRole('button', {
    name: 'Select Aircraft 1',
    exact: true,
  });
  await expect(marker).toBeVisible();
  basic.socket().send(
    JSON.stringify({
      type: 'planes',
      data: [{ ...aircraft[0], longitude: -89 }, aircraft[1]],
    }),
  );
  await expect
    .poll(() =>
      marker
        .locator('.plane-icon')
        .evaluate((element) =>
          element.style.getPropertyValue('--plane-bearing'),
        ),
    )
    .toBe('90deg');
  expect(
    await marker.evaluate((element) => element.getAnimations().length),
  ).toBe(0);
  expect(
    await marker
      .locator('svg')
      .evaluate((element) => getComputedStyle(element).transitionDuration),
  ).toBe('0s');
  await page.reload();
  await expect(page.getByTestId('connection-status')).toHaveText('Live');
  expect(errors).toEqual([]);
});

test('fast aircraft switches skip placeholders; slow loading keeps the layout stable', async ({
  page,
}) => {
  await page.clock.install();
  await page.clock.pauseAt(new Date());
  let basic: WebSocketRoute | undefined;
  let reply: (() => void) | undefined;
  await page.routeWebSocket('**/ws/planes/basic', (ws) => {
    basic = ws;
  });
  await page.routeWebSocket('**/ws/planes/details', (ws) => {
    ws.onMessage((message) => {
      const { planeId } = JSON.parse(String(message));
      const send = () =>
        ws.send(
          JSON.stringify({ type: 'plane-details', data: detailed(planeId) }),
        );
      if (planeId === 'plane-1') {
        send();
      } else {
        reply = send;
      }
    });
  });

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 960 });
    basic = undefined;
    await page.goto('/');
    await expect.poll(() => Boolean(basic)).toBe(true);
    const panel = page.getByRole('region', {
      name: 'Selected aircraft',
      exact: true,
    });
    const initialWidth = await panel.evaluate(
      (element) => element.getBoundingClientRect().width,
    );
    basic!.send(
      JSON.stringify({
        type: 'planes',
        data: Array.from({ length: 20 }, (_, index) => ({
          ...aircraft[index % 2],
          id: `plane-${index + 1}`,
        })),
      }),
    );
    await expect(
      page.getByRole('button', { name: /^View Aircraft / }),
    ).toHaveCount(20);
    expect(
      await panel.evaluate((element) => element.getBoundingClientRect().width),
    ).toBe(initialWidth);
    await page
      .getByRole('button', { name: 'View Aircraft 1', exact: true })
      .click();
    const details = page.getByTestId('flight-details');
    await expect(details).toContainText('TA123');
    const list = page.getByRole('region', {
      name: 'Aircraft list',
      exact: true,
    });
    const listTop = () =>
      list.evaluate(
        (element) =>
          element.getBoundingClientRect().top +
          window.scrollY +
          element.closest('.sidebar')!.scrollTop,
      );
    const before = await listTop();
    reply = undefined;
    const first = page.getByRole('button', {
      name: 'View Aircraft 1',
      exact: true,
    });
    const second = page.getByRole('button', {
      name: 'View Aircraft 2',
      exact: true,
    });
    await second.click();
    await expect.poll(() => Boolean(reply)).toBe(true);
    await page.clock.runFor(200);
    await expect(details).toContainText('TA123');
    await expect(details).toHaveAttribute('aria-busy', 'false');
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(second).toHaveAttribute('aria-pressed', 'false');
    expect(await listTop()).toBeCloseTo(before, 0);
    reply!();
    await expect(details).toContainText('TA456');
    await expect(second).toHaveAttribute('aria-pressed', 'true');
    await expect(details).not.toContainText('Loading details');
    await expect(details).not.toContainText('—');
    await first.click();
    await expect(details).toContainText('TA123');
    reply = undefined;
    await page
      .getByRole('button', { name: 'View Aircraft 2', exact: true })
      .click();
    await expect.poll(() => Boolean(reply)).toBe(true);
    await page.clock.runFor(300);
    await expect(details).toHaveAttribute('aria-busy', 'true');
    await expect(details).toContainText('Loading details for Aircraft 2');
    await expect(details).not.toContainText('TA123');
    expect(await listTop()).toBeCloseTo(before, 0);
    await expect.poll(() => Boolean(reply)).toBe(true);
    reply!();
    await expect(details).toContainText('TA456');
    await expect(details).toHaveAttribute('aria-busy', 'false');
    expect(await listTop()).toBeCloseTo(before, 0);
    await first.click();
    await expect(details).toContainText('TA123');
    reply = undefined;
    await second.click();
    await expect.poll(() => Boolean(reply)).toBe(true);
    await page.getByRole('button', { name: 'Close flight details' }).click();
    await page.clock.runFor(500);
    await expect(details).toHaveCount(0);
    await expect(second).toHaveAttribute('aria-pressed', 'false');
    await first.click();
    await expect(details).toContainText('TA123');
    const close = page.getByRole('button', { name: 'Close flight details' });
    expect(
      await close.evaluate((element) => element.getBoundingClientRect().width),
    ).toBe(44);
    expect(
      await close
        .locator('svg')
        .evaluate((element) => element.getBoundingClientRect().width),
    ).toBe(20);
  }
});

test('subscription errors are displayed and policy rejection stops retrying', async ({
  page,
}) => {
  await page.clock.install();
  await mockBasic(page);
  let requests = 0;
  await page.routeWebSocket('**/ws/planes/details', (ws) =>
    ws.onMessage(async () => {
      requests++;
      ws.send(
        JSON.stringify({ type: 'error', message: 'Plane plane-1 not found' }),
      );
      await ws.close({ code: 1008, reason: 'Plane not found' });
    }),
  );
  await page.goto('/');
  await page
    .getByRole('button', { name: 'View Aircraft 1', exact: true })
    .click();
  await expect(page.getByRole('alert')).toContainText(
    'Plane plane-1 not found',
  );
  await expect(
    page.getByText('Details unavailable for Aircraft 1.'),
  ).toBeVisible();
  const before = requests;
  await page.clock.runFor(1500);
  expect(requests).toBe(before);
});

test('mobile layout remains usable and keyboard list selection works', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByTestId('connection-status')).toHaveText('Live');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const first = page.getByRole('button', {
    name: 'View Aircraft 1',
    exact: true,
  });
  await first.focus();
  await first.press('Enter');
  await expect(page.getByTestId('flight-details')).toContainText('Aircraft 1');
  await page.getByRole('button', { name: 'Close flight details' }).click();
  await expect(page.getByTestId('flight-details')).toHaveCount(0);
});
