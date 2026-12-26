/**
 * AIController — owns one BotController per non-player hero and the shared
 * TeamCoordinator. The host loop calls `update(dt)` once per simulation step
 * (same dt as `sim.step`); the controller never steps the simulation itself.
 */
import type { BotController } from './bot';
import { BotController as BotControllerImpl } from './bot';
import type { Difficulty, MatchSimulationApi, Team } from '../types';
import { TeamCoordinator } from './team';

export interface AIControllerStats {
  updates: number;
  totalMs: number;
  maxMs: number;
  errors: number;
}

export interface AIControllerHandle {
  update(dt: number): void;
  dispose(): void;
}

export interface AIControllerOptions {
  /** Seed for all bot RNG streams; deterministic for identical seed + sim inputs. */
  seed?: number;
  /** Also drive heroes flagged `isPlayer` (used by AI-vs-AI tests). Default false. */
  controlPlayer?: boolean;
}

const MAX_BOTS = 12;

export class AIController implements AIControllerHandle {
  readonly sim: MatchSimulationApi;
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly controlPlayer: boolean;
  readonly coordinator: TeamCoordinator;
  readonly bots: BotController[] = [];
  readonly stats: AIControllerStats = { updates: 0, totalMs: 0, maxMs: 0, errors: 0 };
  private byEntity = new Map<number, BotController>();
  private syncTimer = 0;
  private disposed = false;

  constructor(sim: MatchSimulationApi, difficulty: Difficulty = 'normal', seedOrOptions: number | AIControllerOptions = 1) {
    this.sim = sim;
    this.difficulty = difficulty;
    if (typeof seedOrOptions === 'number') {
      this.seed = seedOrOptions;
      this.controlPlayer = false;
    } else {
      this.seed = seedOrOptions.seed ?? 1;
      this.controlPlayer = seedOrOptions.controlPlayer ?? false;
    }
    this.coordinator = new TeamCoordinator(sim, difficulty);
    this.syncBots();
  }

  /** Create bots for any new non-player heroes and drop bots whose hero vanished. */
  syncBots(): void {
    let heroes = this.sim.getHeroes();
    if (heroes.length === 0 && this.sim.state?.heroes) heroes = this.sim.state.heroes;
    const seen = new Set<number>();
    for (const h of heroes) {
      if (!this.controlPlayer && h.isPlayer) continue;
      seen.add(h.id);
      if (this.byEntity.has(h.id) || this.byEntity.size >= MAX_BOTS) continue;
      const bot = new BotControllerImpl(this.sim, h, this.difficulty, this.seed, this.coordinator, false);
      this.byEntity.set(h.id, bot);
      this.bots.push(bot);
    }
    for (const [id, bot] of Array.from(this.byEntity.entries())) {
      if (seen.has(id)) continue;
      bot.dispose();
      this.byEntity.delete(id);
      const i = this.bots.indexOf(bot);
      if (i >= 0) this.bots.splice(i, 1);
    }
  }

  /** Bot controlling a given hero entity id, if any. */
  getBot(entityId: number): BotController | undefined {
    return this.byEntity.get(entityId);
  }

  /** Bots of one team. */
  getBots(team?: Team): BotController[] {
    if (!team) return this.bots;
    return this.bots.filter((b) => b.team === team);
  }

  /** Total number of swallowed bot exceptions (should stay 0). */
  get errors(): number {
    let n = 0;
    for (const b of this.bots) n += b.stats.errors;
    return n;
  }

  update(dt: number): void {
    if (this.disposed) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.sim.state.phase !== 'playing') {
      // Still pick up heroes if the controller was created before the lineup existed.
      if (this.bots.length === 0) {
        this.syncTimer -= dt;
        if (this.syncTimer <= 0) {
          this.syncTimer = 0.5;
          this.syncBots();
        }
      }
      return;
    }
    this.syncTimer -= dt;
    if (this.syncTimer <= 0) {
      this.syncTimer = 1.0;
      this.syncBots();
    }
    this.coordinator.update(dt);
    for (const bot of this.bots) bot.update(dt);
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const ms = t1 - t0;
    this.stats.updates++;
    this.stats.totalMs += ms;
    if (ms > this.stats.maxMs) this.stats.maxMs = ms;
    this.stats.errors = this.errors;
  }

  dispose(): void {
    this.disposed = true;
    for (const bot of this.bots) bot.dispose();
    this.bots.length = 0;
    this.byEntity.clear();
  }
}

/**
 * Create the AI controller that drives every non-player hero on both teams.
 * Compatible with the `{ update(dt), dispose() }` contract.
 */
export function createAIController(
  sim: MatchSimulationApi,
  difficulty: Difficulty = 'normal',
  seedOrOptions: number | AIControllerOptions = 1,
): AIController {
  return new AIController(sim, difficulty, seedOrOptions);
}

/**
 * Create a standalone BotController for a single hero (handy for unit tests or
 * subbing in one AI hero). It ticks its own TeamCoordinator from `update(dt)`.
 */
export function createBotController(
  sim: MatchSimulationApi,
  heroEntityId: number,
  difficulty: Difficulty = 'normal',
  seed = 1,
): BotController {
  const hero = sim.getHero(heroEntityId);
  if (!hero) throw new Error(`createBotController: hero ${heroEntityId} not found`);
  const coordinator = new TeamCoordinator(sim, difficulty);
  return new BotControllerImpl(sim, hero, difficulty, seed, coordinator, true);
}

export { BotControllerImpl as BotController };
