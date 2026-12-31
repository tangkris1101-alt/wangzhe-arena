/**
 * BotController — the per-hero brain.
 *
 * One controller drives one non-player hero. `update(dt)` is cheap on most
 * frames (a timer decrement); every reaction interval (from DIFFICULTY_INFO)
 * the bot takes a fresh look at the battlefield and issues at most a few
 * commands through the public MatchSimulationApi. Decisions are deterministic
 * for a given (seed, team, entity id).
 */
import type { Difficulty, Hero, HeroDef, ItemId, MatchSimulationApi, Role, Team, Vec2 } from '../types';
import { HEROES } from '../../data/heroes';
import { clamp, distance, normalize } from '../math';
import { Rng } from '../rng';
import type { AIParams, Battlefield, BotLike, BotMemory } from './shared';
import {
  baseCenter,
  createBotMemory,
  enemyOf,
  getAIParams,
  heroHpPct,
  heroMpPct,
  hasStatus,
  isAtFountain,
  isTargetable,
  makeBotRng,
  nearestEnemyHero,
  nextShopItem,
  readBattlefield,
} from './shared';
import { tryCastSkills } from './skills';
import { runLaner } from './lane';
import { runJungler } from './jungle';
import { runSupport } from './support';
import { runBoss, runDefend, runPush } from './macro';
import type { TeamCoordinator, TeamPlan } from './team';

export interface BotStats {
  /** Number of decision ticks executed. */
  decisions: number;
  /** Exceptions swallowed by the guard; tests assert this stays 0. */
  errors: number;
  lastError: string | null;
  recalls: number;
  purchases: number;
  casts: number;
  /** Actual commandMove calls issued (not per frame — deduped). */
  moves: number;
  /** Actual commandAttack calls issued. */
  attacks: number;
  /** Hold commands issued to suppress idle auto-acquire. */
  holds: number;
}

export class BotController implements BotLike {
  readonly sim: MatchSimulationApi;
  readonly entityId: number;
  readonly team: Team;
  readonly enemyTeam: Team;
  readonly role: Role;
  readonly def: HeroDef;
  readonly difficulty: Difficulty;
  readonly params: AIParams;
  readonly rng: Rng;
  readonly mem: BotMemory;
  readonly coordinator: TeamCoordinator;
  readonly stats: BotStats = {
    decisions: 0,
    errors: 0,
    lastError: null,
    recalls: 0,
    purchases: 0,
    casts: 0,
    moves: 0,
    attacks: 0,
    holds: 0,
  };

  private readonly heroRef: Hero;
  private bfCache: Battlefield | null = null;
  private planCache: TeamPlan | null = null;
  private disposed = false;
  /** True for standalone bots created via createBotController (they tick the coordinator themselves). */
  private manageCoordinator = false;

  constructor(
    sim: MatchSimulationApi,
    hero: Hero,
    difficulty: Difficulty,
    seed: number,
    coordinator: TeamCoordinator,
    manageCoordinator = false,
  ) {
    this.sim = sim;
    this.heroRef = hero;
    this.entityId = hero.id;
    this.team = hero.team === 'red' ? 'red' : 'blue';
    this.enemyTeam = enemyOf(this.team);
    this.role = hero.role;
    this.def = HEROES[hero.heroId];
    this.difficulty = difficulty;
    this.params = getAIParams(difficulty);
    this.rng = makeBotRng(seed, this.team, hero.id);
    this.mem = createBotMemory();
    this.coordinator = coordinator;
    this.manageCoordinator = manageCoordinator;
    // Desync the first decision of each bot so the team does not think in lockstep.
    this.mem.thinkTimer = this.rng.float() * 0.3;
  }

  get hero(): Hero {
    return this.sim.getHero(this.entityId) ?? this.heroRef;
  }

  get bf(): Battlefield {
    if (!this.bfCache) throw new Error('BotController: battlefield not ready');
    return this.bfCache;
  }

  get plan(): TeamPlan {
    return this.planCache ?? this.coordinator.getPlan(this.team);
  }

  /** Current lane the bot is responsible for. */
  get lane(): 'top' | 'mid' | 'bottom' {
    if (this.role === 'top') return 'top';
    if (this.role === 'adc' || this.role === 'support') return 'bottom';
    return 'mid';
  }

  dispose(): void {
    this.disposed = true;
    this.bfCache = null;
  }

  // -------------------------------------------------------------------------
  // Main loop
  // -------------------------------------------------------------------------

  update(dt: number): void {
    if (this.disposed) return;
    if (this.sim.state.phase !== 'playing') {
      this.mem.thinkTimer = 0;
      return;
    }
    if (this.manageCoordinator) this.coordinator.update(dt);
    this.mem.thinkTimer -= dt;
    if (this.mem.thinkTimer > 0) return;

    const hero = this.hero;
    let delay = this.params.thinkMin + this.rng.float() * (this.params.thinkMax - this.params.thinkMin);
    if (!hero.alive || hero.hp <= 0) delay = 0.45;
    else if (hero.recall.active) delay = Math.min(delay, 0.18);
    else if (hero.channel) delay = Math.min(delay, 0.2);
    this.mem.thinkTimer = Math.max(0.05, delay);

    try {
      this.think();
    } catch (err) {
      this.stats.errors++;
      this.stats.lastError = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
    }
  }

  private think(): void {
    const sim = this.sim;
    if (sim.state.phase !== 'playing') return;
    this.stats.decisions++;
    const hero = this.hero;
    const bf = readBattlefield(sim, this.team);
    this.bfCache = bf;
    this.planCache = this.coordinator.getPlan(this.team);
    const plan = this.planCache;
    const now = bf.time;
    this.updateTracks(bf, now);

    // Shop works even while dead; do it before the alive check.
    this.shop(hero);
    this.levelSkills(hero);

    if (!hero.alive || hero.hp <= 0) {
      this.onDeath();
      return;
    }
    const hpPct = heroHpPct(hero);
    const mpPct = heroMpPct(hero);
    const atBase = isAtFountain(hero);

    // 1) Channeling recall: hold still, react only if an enemy closes in.
    if (hero.recall.active) {
      this.handleRecall(bf, hero);
      return;
    }
    this.mem.recalling = false;

    // 2) Fountain: heal up and buy before heading out.
    const baseEmergency = !!plan.defend && plan.defend.urgent && plan.defend.targetId === bf.ownCrystal.id;
    if (atBase) {
      const needHp = hpPct < 0.88;
      const needMp = hero.maxMp > 0 && mpPct < 0.55;
      const fightingAtBase = baseEmergency && hpPct > 0.28;
      if ((needHp || needMp) && !fightingAtBase) {
        this.mem.retreating = false;
        this.mem.mode = 'heal';
        this.mem.tag = 'fountain';
        this.holdPosition();
        return;
      }
      if (fightingAtBase) this.mem.retreating = false;
    }

    // 3) Low HP → retreat / recall. Hysteresis prevents flip-flopping.
    const retreatAt = this.retreatThreshold();
    if (hpPct < retreatAt) this.mem.retreating = true;
    else if (this.mem.retreating && hpPct > retreatAt + 0.16) this.mem.retreating = false;
    if (atBase && this.mem.retreating) this.mem.retreating = false;

    if (this.mem.retreating && !(atBase && baseEmergency)) {
      this.runRetreat(bf, hpPct);
      return;
    }

    // 4) Macro calls take priority over lane / jungle routines.
    if (plan.defend && plan.defend.members.includes(hero.id)) {
      if (runDefend(this, bf, plan)) return;
    }
    // 4.5) Teammate pings: a short, bounded response. Retreat / low HP /
    // urgent base defence always win; the reaction only lasts while the ping
    // is recent (see MatchSimulation.getLastPing / ping()).
    const ping = this.sim.getLastPing(this.team);
    if (
      ping &&
      ping.heroId !== hero.id &&
      now - ping.time <= 4.0 &&
      !atBase &&
      !hero.recall.active &&
      !hero.channel &&
      hpPct >= 0.45 &&
      !(plan.defend && plan.defend.urgent && plan.defend.targetId === bf.ownCrystal.id)
    ) {
      if (ping.kind === 'retreat') {
        if (distance(hero.pos, ping.pos) <= 18) {
          this.mem.mode = 'ping';
          this.mem.tag = 'retreat';
          this.moveTo(baseCenter(this.team));
          return;
        }
      } else {
        const dist = distance(hero.pos, ping.pos);
        // Do not charge into the enemy fountain for a ping.
        if (dist > 4 && dist < 60 && distance(ping.pos, baseCenter(this.enemyTeam)) >= 14) {
          const angle = (hero.slot / 5) * Math.PI * 2;
          const dest = { x: ping.pos.x + Math.cos(angle) * 2.2, z: ping.pos.z + Math.sin(angle) * 2.2 };
          this.mem.mode = 'ping';
          this.mem.tag = ping.kind;
          this.moveTo(dest);
          return;
        }
      }
    }
    if (plan.boss && plan.boss.members.includes(hero.id)) {
      if (runBoss(this, bf, plan)) return;
    }
    if (plan.push && plan.push.members.includes(hero.id)) {
      if (runPush(this, bf, plan)) return;
    }

    // 5) Role brain.
    switch (this.role) {
      case 'jungle':
        runJungler(this, bf);
        break;
      case 'support':
        runSupport(this, bf);
        break;
      case 'top':
      case 'mid':
      case 'adc':
      default:
        runLaner(this, bf);
        break;
    }
  }

  // -------------------------------------------------------------------------
  // Public command helpers (used by the role brains)
  // -------------------------------------------------------------------------

  /** Pathfind toward a point; repeated identical targets are not re-issued. */
  moveTo(target: Vec2): void {
    const hero = this.hero;
    const mem = this.mem;
    const same = mem.lastMove != null && distance(mem.lastMove, target) < 0.55;
    if (same && hero.moveTarget && distance(hero.moveTarget, target) < 1.2) {
      // Already walking there. Make sure a stale attack command is not fighting the move.
      if (hero.commandAttackTargetId != null) {
        this.sim.commandMove(this.entityId, { x: target.x, z: target.z });
        this.stats.moves++;
      }
      mem.attackTargetId = null;
      return;
    }
    this.sim.commandMove(this.entityId, { x: target.x, z: target.z });
    this.stats.moves++;
    mem.lastMove = { x: target.x, z: target.z };
    mem.lastMoveAt = this.bf.time;
    mem.attackTargetId = null;
  }

  /** Unconditional commandMove (used for evasive steps after a cancelled recall). */
  moveRaw(target: Vec2): void {
    this.sim.commandMove(this.entityId, { x: target.x, z: target.z });
    this.stats.moves++;
    this.mem.lastMove = { x: target.x, z: target.z };
    this.mem.lastMoveAt = this.bf.time;
    this.mem.attackTargetId = null;
  }

  /** Stop and stay at the current spot without letting idle auto-acquire wander. */
  holdPosition(): void {
    const hero = this.hero;
    const mem = this.mem;
    if (hero.commandAttackTargetId != null || hero.moveTarget == null || distance(hero.moveTarget, hero.pos) > 0.7) {
      this.sim.commandMove(this.entityId, { x: hero.pos.x, z: hero.pos.z });
      this.stats.holds++;
      mem.lastMove = { x: hero.pos.x, z: hero.pos.z };
      mem.lastMoveAt = this.bf.time;
      mem.attackTargetId = null;
    }
  }

  /** Attack a unit; the sim walks into range and keeps attacking until it dies. */
  attack(targetId: number): void {
    const hero = this.hero;
    const mem = this.mem;
    if (mem.attackTargetId === targetId && hero.commandAttackTargetId === targetId) return;
    this.sim.commandAttack(this.entityId, targetId);
    this.stats.attacks++;
    mem.attackTargetId = targetId;
    mem.lastAttackAt = this.bf.time;
    mem.lastMove = null;
  }

  stop(): void {
    this.sim.stop(this.entityId);
    this.mem.lastMove = null;
    this.mem.attackTargetId = null;
  }

  cast(slot: number, aim: Vec2, targetId: number | null = null): boolean {
    const ok = this.sim.castSkill(this.entityId, slot, { x: aim.x, z: aim.z }, targetId);
    if (ok) {
      this.stats.casts++;
      this.mem.lastMove = null; // casting clears the sim's movement command
    }
    return ok;
  }

  // -------------------------------------------------------------------------
  // Internal systems
  // -------------------------------------------------------------------------

  private retreatThreshold(): number {
    const hero = this.hero;
    let t: number;
    if (hero.role === 'adc' || hero.role === 'mid') t = 0.34;
    else if (hero.role === 'jungle') t = 0.3;
    else if (hero.role === 'support') t = hero.heroId === 'lianpo' ? 0.24 : 0.3;
    else t = hero.heroId === 'arthur' ? 0.24 : 0.27;
    return clamp(t + this.params.retreatBias, 0.14, 0.52);
  }

  private onDeath(): void {
    const mem = this.mem;
    mem.retreating = false;
    mem.recalling = false;
    mem.lastMove = null;
    mem.attackTargetId = null;
    mem.gankUntil = 0;
    mem.gankTargetId = null;
    mem.kiteFlip = false;
    mem.stuckCount = 0;
    mem.holdT = null;
    mem.mode = 'dead';
    mem.tag = 'dead';
  }

  private updateTracks(bf: Battlefield, now: number): void {
    const tracks = this.mem.tracks;
    const seen = new Set<number>();
    for (const e of bf.enemiesAlive) {
      seen.add(e.id);
      const prev = tracks.get(e.id);
      if (!prev) {
        tracks.set(e.id, { x: e.pos.x, z: e.pos.z, t: now, vx: 0, vz: 0 });
        continue;
      }
      const dt = now - prev.t;
      if (dt > 0.03 && dt < 1.6) {
        let vx = (e.pos.x - prev.x) / dt;
        let vz = (e.pos.z - prev.z) / dt;
        const cap = e.stats.moveSpeed * 1.9 + 4;
        const sp = Math.hypot(vx, vz);
        if (sp > cap) {
          vx *= cap / sp;
          vz *= cap / sp;
        }
        tracks.set(e.id, {
          x: e.pos.x,
          z: e.pos.z,
          t: now,
          vx: prev.vx * 0.3 + vx * 0.7,
          vz: prev.vz * 0.3 + vz * 0.7,
        });
      } else {
        tracks.set(e.id, { x: e.pos.x, z: e.pos.z, t: now, vx: 0, vz: 0 });
      }
    }
    for (const id of Array.from(tracks.keys())) {
      if (!seen.has(id)) tracks.delete(id);
    }
  }

  /** Buy the next recommended item when affordable. */
  private shop(hero: Hero): void {
    const next = nextShopItem(hero, this.def.recommendedItems);
    if (!next || hero.gold < next.cost) return;
    const now = this.bfCache?.time ?? this.sim.state.time;
    if (now - this.mem.lastShopAt < 0.35) return;
    this.mem.lastShopAt = now;
    if (this.sim.buyItem(this.entityId, next.itemId as ItemId)) {
      this.stats.purchases++;
    }
  }

  /** Fallback skill levelling when the sim does not auto-spend points. */
  private levelSkills(hero: Hero): void {
    if (hero.skillPoints <= 0) return;
    const skills = this.def.skills;
    const order = hero.level >= 4 ? [3, 0, 1, 2] : [0, 1, 2, 3];
    for (const slot of order) {
      if (hero.skillLevels[slot] >= skills[slot].maxLevel) continue;
      if (this.sim.levelUpSkill(this.entityId, slot)) return;
    }
  }

  private startRecall(): void {
    this.sim.startRecall(this.entityId);
    this.mem.recalling = true;
    this.mem.lastRecallAt = this.bf.time;
    this.mem.lastMove = null;
    this.mem.attackTargetId = null;
    this.mem.kiteFlip = false;
    this.mem.mode = 'recall';
    this.mem.tag = 'recall';
    this.stats.recalls++;
  }

  private handleRecall(bf: Battlefield, hero: Hero): void {
    const mem = this.mem;
    mem.recalling = true;
    const remaining = Math.max(0, hero.recall.duration - hero.recall.elapsed);
    const dangerRange = 7.0 + (remaining > 1 ? 1.5 : 0);
    const danger = bf.enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, hero.pos) <= dangerRange);
    if (danger.length > 0 && remaining > 0.9) {
      // Enemy closing in: abort the channel and run instead of feeding.
      this.sim.cancelRecall(this.entityId);
      mem.recalling = false;
      mem.mode = 'retreat';
      mem.tag = 'recall-abort';
      const threat = danger[0];
      const away = normalize({ x: hero.pos.x - threat.pos.x, z: hero.pos.z - threat.pos.z });
      const home = normalize({ x: baseCenter(this.team).x - hero.pos.x, z: baseCenter(this.team).z - hero.pos.z });
      const dir = normalize({ x: away.x * 0.7 + home.x * 0.3, z: away.z * 0.7 + home.z * 0.3 });
      this.moveRaw({ x: hero.pos.x + dir.x * 4, z: hero.pos.z + dir.z * 4 });
      return;
    }
    mem.mode = 'recall';
    mem.tag = 'recall';
  }

  private runRetreat(bf: Battlefield, _hpPct: number): void {
    const hero = this.hero;
    const mem = this.mem;
    const now = bf.time;
    mem.mode = 'retreat';
    mem.tag = 'retreat';
    if (isAtFountain(hero)) {
      mem.mode = 'heal';
      mem.tag = 'fountain';
      this.holdPosition();
      return;
    }

    // Defensive skills (mobility / shields / heals) while disengaging.
    const cast = tryCastSkills(this, bf, {
      mode: 'retreat',
      retreating: true,
      targetHeroId: null,
      allowPoke: false,
      farmMinions: false,
    });
    if (cast >= 0) {
      // Keep fleeing after the cast (the cast itself cleared the move order).
      const base = baseCenter(this.team);
      const nearest = nearestEnemyHero(bf, hero.pos, true);
      const dir = nearest
        ? normalize({ x: hero.pos.x - nearest.pos.x, z: hero.pos.z - nearest.pos.z })
        : normalize({ x: base.x - hero.pos.x, z: base.z - hero.pos.z });
      const away = { x: hero.pos.x + dir.x * 4, z: hero.pos.z + dir.z * 4 };
      if (distance(hero.pos, base) > 9) this.moveRaw(away);
      mem.mode = 'retreat';
      mem.tag = 'retreat-cast';
      return;
    }

    const nearest = nearestEnemyHero(bf, hero.pos, true);
    const nearestDist = nearest ? distance(nearest.pos, hero.pos) : Infinity;
    const recentDamage = now - Math.max(hero.lastDamagedTime, hero.lastHeroDamageTime) < 0.85;
    const safeDist = 11 + (this.params.difficulty === 'hard' ? 2 : 0);
    const recallReady = hero.recallCooldown <= 0.05;
    const rooted = hasStatus(hero, 'root') || hasStatus(hero, 'stun') || hasStatus(hero, 'knockup');
    if (nearestDist > safeDist && !recentDamage && recallReady && !rooted) {
      this.startRecall();
      return;
    }

    // Run home; the sim pathfinds. When our own front tower is close and enemies are far, recall next tick.
    const base = baseCenter(this.team);
    this.moveTo(base);
    mem.mode = 'retreat';
    mem.tag = 'retreat-run';
  }
}

export type { BotLike };
