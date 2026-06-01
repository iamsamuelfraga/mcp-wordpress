import Bottleneck from 'bottleneck';

export function createRateLimiter(rps: number): Bottleneck {
  return new Bottleneck({
    reservoir: Math.max(rps * 10, 100),
    reservoirRefreshAmount: Math.max(rps * 10, 100),
    reservoirRefreshInterval: 10_000,
    maxConcurrent: 5,
    minTime: Math.floor(1000 / rps),
  });
}
