import { createRoomTransport, type RoomTransportOptions } from '@arcade/networking';

export * from './engine.js';
export * from './ai.js';
export * from './daily.js';
export * from './storage.js';

export function createDropFourTransport(options: Omit<RoomTransportOptions, 'prefix'> = {}) {
  return createRoomTransport({ prefix: 'df4-', ...options });
}
