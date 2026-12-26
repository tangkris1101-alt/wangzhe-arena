/**
 * 人机 AI（王者峡谷 · 重燃）
 * ============================================================================
 * Public entry for the bot system:
 *
 *   import { createAIController } from './ai';
 *   const ai = createAIController(sim, 'normal', 2026);
 *   // every host tick, right after sim.step(dt):
 *   ai.update(dt);
 *
 * `createAIController` creates one `BotController` per non-player hero on both
 * teams (4 allies + 5 enemies in a standard match) and drives them through the
 * public `MatchSimulationApi` only. It never mutates `sim.state` directly.
 *
 * Architecture
 * ------------
 *   ai/shared.ts      difficulty params, lane geometry, battlefield snapshot,
 *                     tower-danger / strength helpers, shop helpers
 *   ai/skills.ts      hint-driven skill casting (SkillDef.ai): engage, burst,
 *                     finish, poke, peel, heal, shield, buff, farm, mobility;
 *                     target leading + accuracy spread per difficulty
 *   ai/combat.ts      focus-fire target choice, kiting, disengage logic
 *   ai/lane.ts        lane snapshot, last-hitting, trading, tower pressure
 *   ai/jungle.ts      buff/camp route, gank evaluation, objective damage
 *   ai/support.ts     ADC escort, healing/peeling, tank initiation
 *   ai/team.ts        TeamCoordinator: defend / boss / push / focus calls
 *   ai/macro.ts       defend, boss and siege execution
 *   ai/bot.ts         BotController (per-hero brain + throttled update loop)
 *   ai/controller.ts  AIController / createAIController / createBotController
 *
 * Difficulty (DIFFICULTY_INFO from data/constants.ts)
 * ---------------------------------------------------
 *   reaction      → think interval (easy ~0.55s, normal ~0.3s, hard ~0.14s)
 *   skillAccuracy → aim spread, target leading, movement prediction
 *   aggression    → engage/trade thresholds, tower-dive willingness, boss calls
 *   lastHit       → last-hit discipline and farming precision
 *   plus: hard focuses the team-called target, contests and starts bosses
 *   earlier, rotates to defend and pushes after picks; easy is passive.
 *
 * Performance
 * -----------
 *   `update(dt)` is O(heroes) per frame (timer decrements only). Full
 *   evaluations run once per reaction interval per bot; the team coordinator
 *   recomputes at most ~3.3 times per second per team. No per-frame A* — the
 *   sim's `commandMove`/`commandAttack` handle pathfinding, and move orders
 *   are only re-issued when the destination changes meaningfully.
 */
export { AIController, createAIController, createBotController } from './ai/controller';
export { BotController } from './ai/controller';
export type { AIControllerHandle, AIControllerOptions, AIControllerStats } from './ai/controller';
export { TeamCoordinator } from './ai/team';
export type { BossCall, DefendCall, PushCall, TeamPlan } from './ai/team';
export { getAIParams, botSeed, laneForRole, lanePathFor, pathProgress, pointOnPath } from './ai/shared';
export type { AIParams, Battlefield, BotLike, BotMemory, BotMode } from './ai/shared';
export { skillOrderFor } from './ai/skills';
export { chooseCombatTarget } from './ai/combat';
