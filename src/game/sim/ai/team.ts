/**
 * Team-level coordinator: decides the macro calls for each team every ~0.3s.
 *
 *  - defend: crystal / tower under attack → assign defenders + rally point
 *  - boss:   tyrant / overlord call with hysteresis and a member list
 *  - push:   group up and siege an unprotected tower / exposed crystal after picks
 *  - fight:  shared focus target for hard (and normal) bots
 *
 * Bots read `plan` on their own (throttled) think ticks; the coordinator's
 * recompute cost is O(units) and never runs per frame.
 */
import type { Difficulty, Hero, Lane, MatchSimulationApi, Minion, Monster, Team, Tower, Vec2 } from '../types';
import type { AIParams } from './shared';
import {
  baseCenter,
  crystalUp,
  getAIParams,
  heroHpPct,
  isCrowdControlled,
  isTargetable,
  laneForRole,
  monsterUp,
  readBattlefield,
  roleCarryScore,
} from './shared';
import { distance, normalize } from '../math';
import { nearestLane } from '../../data/map';

// ---------------------------------------------------------------------------
// Public plan shapes
// ---------------------------------------------------------------------------

export interface BossCall {
  monsterId: number;
  monsterType: 'tyrant' | 'overlord';
  pos: Vec2;
  members: number[];
}

export interface PushCall {
  targetId: number;
  kind: 'tower' | 'crystal';
  pos: Vec2;
  /** Where to wait when the wave has not arrived / tanking is not possible yet. */
  standPos: Vec2;
  lane: Lane;
  members: number[];
}

export interface DefendCall {
  targetId: number | null;
  pos: Vec2;
  /** Rally point where defenders should stand (slightly on the enemy side of the structure). */
  standPos: Vec2;
  lane: Lane;
  members: number[];
  urgent: boolean;
}

export interface TeamPlan {
  team: Team;
  time: number;
  boss: BossCall | null;
  push: PushCall | null;
  defend: DefendCall | null;
  fight: { pos: Vec2; allies: number; enemies: number } | null;
  focusTargetId: number | null;
  alliesAlive: number;
  enemiesAlive: number;
  enemiesDead: number;
}

function emptyPlan(team: Team): TeamPlan {
  return {
    team,
    time: 0,
    boss: null,
    push: null,
    defend: null,
    fight: null,
    focusTargetId: null,
    alliesAlive: 0,
    enemiesAlive: 0,
    enemiesDead: 0,
  };
}

function centroid(points: Vec2[]): Vec2 {
  if (points.length === 0) return { x: 0, z: 0 };
  let x = 0;
  let z = 0;
  for (const p of points) {
    x += p.x;
    z += p.z;
  }
  return { x: x / points.length, z: z / points.length };
}

// ---------------------------------------------------------------------------
// Coordinator
// ---------------------------------------------------------------------------

export class TeamCoordinator {
  readonly sim: MatchSimulationApi;
  readonly params: AIParams;
  private plans: Record<Team, TeamPlan> = { blue: emptyPlan('blue'), red: emptyPlan('red') };
  private timer = 0;
  private bossLock: Record<Team, { id: number; since: number } | null> = { blue: null, red: null };
  private pushLock: Record<Team, { targetId: number; kind: 'tower' | 'crystal'; until: number } | null> = {
    blue: null,
    red: null,
  };

  constructor(sim: MatchSimulationApi, difficulty: Difficulty = 'normal') {
    this.sim = sim;
    this.params = getAIParams(difficulty);
  }

  /** Force a recompute on the next update (e.g. after match reset). */
  invalidate(): void {
    this.timer = 0;
    this.bossLock = { blue: null, red: null };
    this.pushLock = { blue: null, red: null };
  }

  update(dt: number): void {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.3;
    this.recompute('blue');
    this.recompute('red');
  }

  getPlan(team: Team): TeamPlan {
    return this.plans[team];
  }

  // -------------------------------------------------------------------------

  private recompute(team: Team): void {
    const sim = this.sim;
    if (sim.state.phase !== 'playing') {
      this.plans[team] = { ...emptyPlan(team), time: sim.state.time };
      return;
    }
    const bf = readBattlefield(sim, team);
    const params = this.params;
    const time = bf.time;
    const alliesAlive = bf.alliesAlive;
    const enemiesAlive = bf.enemiesAlive;
    const enemiesDead = bf.enemies.length - enemiesAlive.length;
    const ownBase = baseCenter(team);
    const healthyAllies = alliesAlive.filter((h) => heroHpPct(h) > 0.5);

    const plan: TeamPlan = {
      team,
      time,
      boss: null,
      push: null,
      defend: null,
      fight: null,
      focusTargetId: null,
      alliesAlive: alliesAlive.length,
      enemiesAlive: enemiesAlive.length,
      enemiesDead,
    };

    // ---- 1. Fight / focus target ------------------------------------------
    if (params.difficulty !== 'easy') {
      let bestFocus: { e: Hero; score: number; nearAllies: number; nearEnemies: number } | null = null;
      for (const e of enemiesAlive) {
        if (!isTargetable(e)) continue;
        const nearAllies = alliesAlive.filter((a) => distance(a.pos, e.pos) <= 12).length;
        const nearEnemies = enemiesAlive.filter((o) => isTargetable(o) && distance(o.pos, e.pos) <= 12).length;
        if (nearAllies < 2 || nearEnemies < 2) continue;
        const effPct = (e.hp + e.shield) / Math.max(1, e.maxHp);
        const score =
          nearAllies * 9 -
          effPct * 24 +
          roleCarryScore(e.role) * 0.55 +
          (isCrowdControlled(e) ? 6 : 0) +
          (e.channel ? 5 : 0);
        if (!bestFocus || score > bestFocus.score) bestFocus = { e, score, nearAllies, nearEnemies };
      }
      if (bestFocus) {
        plan.focusTargetId = bestFocus.e.id;
        plan.fight = {
          pos: { x: bestFocus.e.pos.x, z: bestFocus.e.pos.z },
          allies: bestFocus.nearAllies,
          enemies: bestFocus.nearEnemies,
        };
      }
    }

    // ---- 2. Defend ---------------------------------------------------------
    let defend: DefendCall | null = null;
    const nearCrystalHeroes = enemiesAlive.filter((e) => distance(e.pos, ownBase) <= 19);
    const nearCrystalMinions = bf.enemyMinions.filter((m) => distance(m.pos, ownBase) <= 13.5);
    if (crystalUp(bf.ownCrystal) && (nearCrystalHeroes.length >= 1 || nearCrystalMinions.length >= 1)) {
      // Base emergency: everyone comes home.
      const threatPoints: Vec2[] = [...nearCrystalHeroes.map((h) => h.pos), ...nearCrystalMinions.map((m) => m.pos)];
      const threatPos = centroid(threatPoints);
      const towardThreat = normalize({ x: threatPos.x - ownBase.x, z: threatPos.z - ownBase.z });
      const standPos =
        threatPoints.length > 0
          ? { x: ownBase.x + towardThreat.x * 6.5, z: ownBase.z + towardThreat.z * 6.5 }
          : { x: ownBase.x + 5, z: ownBase.z - 5 };
      defend = {
        targetId: bf.ownCrystal.id,
        pos: { x: bf.ownCrystal.pos.x, z: bf.ownCrystal.pos.z },
        standPos,
        lane: nearestLane(threatPoints.length > 0 ? threatPos : ownBase),
        members: alliesAlive.map((a) => a.id),
        urgent: true,
      };
    } else {
      // Tower threats.
      interface TowerCand {
        tower: Tower;
        attackers: Hero[];
        minions: Minion[];
        score: number;
      }
      const cands: TowerCand[] = [];
      for (const t of bf.ownTowers) {
        const attackers = enemiesAlive.filter((e) => isTargetable(e) && distance(e.pos, t.pos) <= t.range + 3.5);
        const minions = bf.enemyMinions.filter((m) => distance(m.pos, t.pos) <= t.range + 1.5);
        if (attackers.length === 0 && minions.length === 0) continue;
        const nA = attackers.length;
        const nM = minions.length;
        let want = false;
        if (params.difficulty === 'easy') {
          if (t.tier === 3 && (nA >= 1 || nM >= 3)) want = true;
          else if (nA >= 3 || (nA >= 2 && t.hp < t.maxHp * 0.5)) want = true;
        } else if (params.difficulty === 'hard') {
          if (t.tier === 3) want = nA >= 1 || nM >= 2;
          else if (t.tier === 2) want = nA >= 1 || (nM >= 3 && t.hp < t.maxHp * 0.8);
          else want = (nA >= 1 && (nM >= 1 || t.hp < t.maxHp * 0.72)) || nA >= 2;
        } else {
          if (t.tier === 3) want = nA >= 1 || nM >= 3;
          else if (t.tier === 2) want = nA >= 2 || (nA >= 1 && nM >= 2) || (t.hp < t.maxHp * 0.5 && nA >= 1);
          else want = nA >= 2 || (nA >= 1 && nM >= 3 && t.hp < t.maxHp * 0.65);
        }
        if (!want) continue;
        let score = nA * 3 + Math.min(6, nM) * 0.6 + (t.tier === 3 ? 6 : t.tier === 2 ? 2.5 : 0);
        if (t.hp < t.maxHp * 0.6) score += 2;
        cands.push({ tower: t, attackers, minions, score });
      }
      cands.sort((a, b) => b.score - a.score);
      if (cands.length > 0) {
        const best = cands[0];
        const t = best.tower;
        const nA = best.attackers.length;
        const nTier = t.tier;
        const memberSet = new Set<number>();
        const lane = t.lane;
        // The laner(s) of this lane always respond.
        for (const a of alliesAlive) {
          if (laneForRole(a.role) === lane) memberSet.add(a.id);
        }
        const jungler = alliesAlive.find((h) => h.role === 'jungle');
        const junglerNear = jungler ? distance(jungler.pos, t.pos) <= 36 : false;
        if (jungler && (nTier >= 2 || nA >= 2 || junglerNear || params.difficulty === 'hard')) memberSet.add(jungler.id);
        // Other laners rotate when the threat is serious.
        const rotateAll =
          params.difficulty === 'hard'
            ? nTier === 3 || nA >= 2 || t.hp < t.maxHp * 0.55
            : params.difficulty === 'normal'
              ? nTier === 3 && nA >= 1
              : nTier === 3 && nA >= 2;
        if (rotateAll) {
          for (const a of alliesAlive) {
            if (laneForRole(a.role) === lane) continue;
            if (distance(a.pos, t.pos) <= (nTier === 3 ? 46 : 32) || params.difficulty === 'hard') memberSet.add(a.id);
          }
        } else {
          for (const a of alliesAlive) {
            if (a.role === 'support' && lane === 'bottom') memberSet.add(a.id);
            if (distance(a.pos, t.pos) <= 22) memberSet.add(a.id);
          }
        }
        for (const id of Array.from(memberSet)) {
          const h = alliesAlive.find((a) => a.id === id);
          if (h && distance(h.pos, t.pos) > 55 && nTier < 3) memberSet.delete(id);
        }
        const towardEnemy = normalize({ x: t.pos.x - ownBase.x, z: t.pos.z - ownBase.z });
        defend = {
          targetId: t.id,
          pos: { x: t.pos.x, z: t.pos.z },
          standPos: { x: t.pos.x + towardEnemy.x * 3.6, z: t.pos.z + towardEnemy.z * 3.6 },
          lane,
          members: Array.from(memberSet),
          urgent: nTier === 3 || nA >= 3 || t.hp < t.maxHp * 0.35,
        };
      }
    }
    plan.defend = defend;
    const baseEmergency = !!defend && defend.urgent && defend.targetId === bf.ownCrystal.id;

    // ---- 3. Boss call ------------------------------------------------------
    if (!baseEmergency) {
      const jungler = alliesAlive.find((h) => h.role === 'jungle') ?? null;
      const bossCands = bf.monstersUp.filter((m) => m.monsterType === 'tyrant' || m.monsterType === 'overlord');
      interface BossCand {
        m: Monster;
        enemiesNear: number;
        alliesNear: number;
        healthy: number;
        score: number;
        locked: boolean;
        junglerOk: boolean;
      }
      const prevLock = this.bossLock[team];
      const cands: BossCand[] = [];
      for (const m of bossCands) {
        if (!monsterUp(m)) continue;
        // "Near" is the contest radius around the pit; "reachable" is how many
        // healthy allies can rotate within a reasonable window.
        const enemiesNear = enemiesAlive.filter((e) => distance(e.pos, m.pos) <= 17).length;
        const alliesNear = alliesAlive.filter((a) => distance(a.pos, m.pos) <= 30).length;
        const reachable = alliesAlive.filter((h) => heroHpPct(h) > 0.5 && distance(h.pos, m.pos) <= 58).length;
        const healthy = alliesAlive.filter((h) => heroHpPct(h) > 0.5).length;
        const bossHpPct = m.hp / m.maxHp;
        const locked = !!prevLock && prevLock.id === m.id;
        const junglerOk = !!jungler && distance(jungler.pos, m.pos) <= 62 && heroHpPct(jungler) > (locked ? 0.28 : 0.42);
        let ok: boolean;
        if (locked) {
          ok = junglerOk && enemiesNear <= alliesNear + 1 && reachable >= 1 && (bossHpPct < 0.72 || enemiesNear === 0);
        } else if (params.difficulty === 'easy') {
          ok =
            junglerOk &&
            healthy >= 4 &&
            reachable >= 4 &&
            enemiesNear === 0 &&
            enemiesAlive.length <= 3 &&
            time >= 80;
        } else if (params.difficulty === 'normal') {
          ok =
            junglerOk &&
            reachable >= 3 &&
            healthy >= 3 &&
            enemiesNear <= 1 &&
            (enemiesNear === 0 || enemiesDead >= 2 || reachable >= enemiesNear + 2) &&
            (enemiesDead >= 1 || enemiesNear === 0) &&
            !(defend && defend.urgent);
        } else {
          ok =
            junglerOk &&
            reachable >= 2 &&
            healthy >= 2 &&
            (enemiesNear <= 1 || reachable >= enemiesNear + 1) &&
            (enemiesNear === 0 || enemiesDead >= 1 || bossHpPct < 0.65 || alliesNear >= 2) &&
            !(defend && defend.urgent);
        }
        if (!ok) continue;
        const score =
          (locked ? 6 : 0) +
          alliesNear * 2 -
          enemiesNear * 4 +
          healthy * 1.5 -
          distance(centroid(alliesAlive.map((a) => a.pos)), m.pos) * 0.05;
        cands.push({ m, enemiesNear, alliesNear, healthy, score, locked, junglerOk });
      }
      cands.sort((a, b) => b.score - a.score);
      const best = cands[0];
      if (best) {
        const m = best.m;
        const members: number[] = [];
        if (jungler) members.push(jungler.id);
        const support = alliesAlive.find((h) => h.role === 'support' && h.id !== jungler?.id && heroHpPct(h) > 0.42);
        if (support && distance(support.pos, m.pos) <= 56) members.push(support.id);
        const laners = alliesAlive
          .filter((h) => h.role !== 'jungle' && h.role !== 'support' && heroHpPct(h) > 0.46)
          .sort((a, b) => distance(a.pos, m.pos) - distance(b.pos, m.pos));
        let need = params.difficulty === 'easy' ? 3 : enemiesDead >= 2 ? 4 : 3;
        if (best.locked && m.hp < m.maxHp * 0.5) need = Math.max(need, 4);
        for (const l of laners) {
          if (members.length >= need) break;
          if (distance(l.pos, m.pos) <= 58) members.push(l.id);
        }
        if (members.length >= 2) {
          plan.boss = {
            monsterId: m.id,
            monsterType: m.monsterType === 'tyrant' ? 'tyrant' : 'overlord',
            pos: { x: m.pos.x, z: m.pos.z },
            members,
          };
          this.bossLock[team] = { id: m.id, since: prevLock && prevLock.id === m.id ? prevLock.since : time };
        } else {
          this.bossLock[team] = null;
        }
      } else {
        this.bossLock[team] = null;
      }
    } else {
      this.bossLock[team] = null;
    }

    // ---- 4. Push call ------------------------------------------------------
    if (!baseEmergency && !plan.boss) {
      const prevPush = this.pushLock[team];
      let lockedId: number | null = null;
      if (prevPush && prevPush.until > time && alliesAlive.length >= 2 && healthyAllies.length >= 2) {
        if (prevPush.kind === 'crystal') {
          if (crystalUp(bf.enemyCrystal) && !bf.enemyCrystal.protected) lockedId = bf.enemyCrystal.id;
        } else {
          const t = bf.enemyTowers.find((x) => x.id === prevPush.targetId);
          if (t && t.alive && t.hp > 0 && !t.protected) lockedId = t.id;
        }
      }
      let wantPush: boolean;
      if (params.difficulty === 'easy') {
        wantPush = enemiesDead >= 3 && alliesAlive.length >= 4 && healthyAllies.length >= 4 && time > 240;
      } else if (params.difficulty === 'hard') {
        wantPush =
          (enemiesDead >= 1 && alliesAlive.length >= 3 && healthyAllies.length >= 2) ||
          (enemiesDead >= 2 && alliesAlive.length >= 2) ||
          (time > 300 && healthyAllies.length >= 4);
      } else {
        wantPush = enemiesDead >= 2 && alliesAlive.length >= 3 && healthyAllies.length >= 2 && time > 120;
      }
      if (wantPush || lockedId != null) {
        const cent = centroid(healthyAllies.length > 0 ? healthyAllies.map((h) => h.pos) : alliesAlive.map((h) => h.pos));
        interface PushCand {
          targetId: number;
          kind: 'tower' | 'crystal';
          pos: Vec2;
          standPos: Vec2;
          lane: Lane;
          score: number;
        }
        const cands: PushCand[] = [];
        for (const t of bf.enemyTowers) {
          if (t.protected || !t.alive || t.hp <= 0) continue;
          const minionsNear = bf.ownMinions.filter((m) => distance(m.pos, t.pos) <= t.range + 8).length;
          const d = distance(cent, t.pos);
          let score =
            -d * 0.55 -
            (t.hp / t.maxHp) * 12 +
            (minionsNear > 0 ? 26 + Math.min(6, minionsNear) * 2 : 0) +
            (t.tier === 3 ? 10 : t.tier === 2 ? 4 : 0) +
            (t.lane === 'mid' ? 3 : 0);
          if (lockedId === t.id) score += 40;
          const towardOwn = normalize({ x: ownBase.x - t.pos.x, z: ownBase.z - t.pos.z });
          const standPos = { x: t.pos.x + towardOwn.x * (t.range + 1.8), z: t.pos.z + towardOwn.z * (t.range + 1.8) };
          cands.push({ targetId: t.id, kind: 'tower', pos: { x: t.pos.x, z: t.pos.z }, standPos, lane: t.lane, score });
        }
        const crystal = bf.enemyCrystal;
        if (crystalUp(crystal) && !crystal.protected) {
          const minionsNear = bf.ownMinions.filter((m) => distance(m.pos, crystal.pos) <= 15).length;
          const d = distance(cent, crystal.pos);
          let score =
            -d * 0.5 -
            (crystal.hp / crystal.maxHp) * 20 +
            (minionsNear > 0 ? 30 : 0) +
            (enemiesDead >= 2 ? 22 : 6) +
            (crystal.hp < crystal.maxHp * 0.5 ? 18 : 0) +
            8;
          if (lockedId === crystal.id) score += 45;
          const dir = normalize({ x: ownBase.x - crystal.pos.x, z: ownBase.z - crystal.pos.z });
          cands.push({
            targetId: crystal.id,
            kind: 'crystal',
            pos: { x: crystal.pos.x, z: crystal.pos.z },
            standPos: { x: crystal.pos.x + dir.x * 6.5, z: crystal.pos.z + dir.z * 6.5 },
            lane: nearestLane(crystal.pos),
            score,
          });
        }
        cands.sort((a, b) => b.score - a.score);
        const best = cands[0];
        if (best) {
          const members = alliesAlive.filter((h) => heroHpPct(h) > 0.42).map((h) => h.id);
          if (members.length >= 2) {
            plan.push = {
              targetId: best.targetId,
              kind: best.kind,
              pos: best.pos,
              standPos: best.standPos,
              lane: best.lane,
              members,
            };
            this.pushLock[team] = { targetId: best.targetId, kind: best.kind, until: time + 9 };
          } else {
            this.pushLock[team] = null;
          }
        } else {
          this.pushLock[team] = null;
        }
      } else {
        this.pushLock[team] = null;
      }
    } else {
      this.pushLock[team] = null;
    }

    this.plans[team] = plan;
  }
}
