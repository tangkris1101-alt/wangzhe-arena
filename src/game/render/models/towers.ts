/**
 * 防御塔模型（3 级 × 蓝/红方）—— 原创「星穹圣塔」系列。
 *
 * ── 坐标 / 朝向约定 ─────────────────────────────────────────────
 *  · 模型以脚底（塔基中心地面）为原点，Y 轴向上，+Z 为正面（朝敌方向）。
 *  · 模型不修改外层 group 的位移与朝向；渲染器直接设置
 *    group.position.set(x, groundY, z) 与 group.rotation.y。
 *  · 若模拟层的 facing 为 f（0 指向 +X、π/2 指向 +Z），令模型 +Z 朝向目标：
 *        group.rotation.y = Math.PI / 2 - f
 *    （等价于 +Z 朝前；若用 -Z 朝前则为 -Math.PI / 2 - f，请勿混用。）
 *
 * ── 动作约定 ───────────────────────────────────────────────────
 *  · idle : 能量脉动 / 核心悬浮自转 / 星环公转 / 旗帜轻摆 / 地面法阵呼吸；
 *           血量越低，符文与核心越黯淡，石面出现发光裂纹（hpPct < 0.62 / < 0.32）。
 *  · attack / cast : 蓄力（核心收缩、加速旋转、星环收紧、符板变亮）→ 0.52 处
 *           爆发（闪光球 + 扩散冲击环 + 核心前冲 + 塔身微震）→ 回复。默认时长
 *           0.82 / 0.80 / 0.78 秒，可按渲染器传入 duration 覆盖；也可由 update 的
 *           state.charge 驱动蓄力表现。
 *  · hit   : 叠加式受击（不打断 attack）：塔身抖动、闪白（flash() 亦可单独调用）。
 *  · dead  : 核心过载 → 坠落砸地 → 上层塔冠倾倒 → 碎片飞溅 → 法阵熄灭、
 *           只剩塔墩、余烬裂纹与残旗；结束后保持废墟状态直至 revive/reset。
 *            若 hpPct 归零但未传 dead，也会自动进入 dead。
 *  · spawn / idle  : 在 dead 之后调用 playAction('spawn'|'idle'|'run') 或
 *           update 的 action 从 dead 切换到 idle/run/spawn 时自动复原（对象池复用）。
 *
 * ── 资源 ───────────────────────────────────────────────────────
 *  · 每个模型独享材质（支持独立闪白/能量脉动），全部几何合并，无运行时分配。
 *  · 三角形规模：tier1 ≈ 9–11k，tier2 ≈ 15–18k，tier3 ≈ 22–25k（见各模型 triangleCount 字段）。
 *  · dispose() 释放几何与全部材质；不依赖 DOM / 纹理。
 */
import * as THREE from 'three';
import type { Team } from '../../sim/types';
import type { AnimatedModel, ModelAction, ModelUpdate } from './types';
import {
  FlashController,
  clamp,
  clamp01,
  easeOutCubic,
  lerp,
  pulse,
  smoothstep,
} from './towers/kit';
import { buildTowerRig, type TowerRig } from './towers/tiers';

export type TowerTier = 1 | 2 | 3;

interface TowerTuning {
  attackDur: number;
  idleSpeed: number;
  coreSpin: number;
  orbitSpeed: number;
  runeSpin: number;
  coreBob: number;
  auraBase: number;
  orbSize: number;
  fireAt: number;
}

const TUNING: Record<TowerTier, TowerTuning> = {
  1: { attackDur: 0.82, idleSpeed: 1.6, coreSpin: 0.55, orbitSpeed: 0.7, runeSpin: 0.055, coreBob: 0.06, auraBase: 0.12, orbSize: 0.2, fireAt: 0.52 },
  2: { attackDur: 0.8, idleSpeed: 1.46, coreSpin: 0.48, orbitSpeed: 0.62, runeSpin: 0.048, coreBob: 0.075, auraBase: 0.13, orbSize: 0.24, fireAt: 0.52 },
  3: { attackDur: 0.78, idleSpeed: 1.34, coreSpin: 0.42, orbitSpeed: 0.55, runeSpin: 0.042, coreBob: 0.085, auraBase: 0.14, orbSize: 0.28, fireAt: 0.52 },
};

/** 核心/碎片重力与崩塌节拍（秒）。 */
const GRAVITY_CORE = 26;
const GRAVITY_DEBRIS = 15;
const T_DETACH = 0.26;
const T_TOPPLE = 0.46;
const TOPPLE_DUR = 1.0;
const HIT_DUR = 0.32;
const CORE_IMPACT_Y = 0.55;

export function createTowerModel(team: Team, tier: 1 | 2 | 3): AnimatedModel {
  const rig: TowerRig = buildTowerRig(team, tier);
  const { group, config } = rig;
  const pack = rig.materials;
  const mats = pack.mats;
  const P = TUNING[tier];
  const flash = new FlashController(pack.standard);

  // 倾倒/核心落点方向（单位向量，平面 XZ）。
  const dirX = -config.fallAxis.z;
  const dirZ = config.fallAxis.x;
  const seed = config.seed;

  let time = 0;
  let disposed = false;

  // 动作状态机
  let lastStateAction: ModelAction = 'idle';
  let attackPlaying = false;
  let attackT = 0;
  let attackDur = P.attackDur;
  let attackFired = false;
  let deadActive = false;
  let deadT = 0;
  let coreImpacted = false;
  let coreLandedX = 0;
  let coreLandedZ = 0;
  let hitT = 0;
  let fireT = 0;
  let fireDur = 0.35;
  let hpPct = 1;
  let extCharge = 0;

  // 连续动画相位
  let spinAngle = seed * 0.35;
  let orbitAngle = seed * 0.9;
  let runeAngle = seed * 0.2;
  const ringAngles = rig.rings.map((r) => r.phase + seed * 0.25);

  /* ------------------------------ 状态切换 ------------------------------ */

  const resetTransforms = (): void => {
    rig.upper.position.set(0, config.upperPivotY, 0);
    rig.upper.quaternion.identity();
    for (const d of rig.debris) {
      d.mesh.visible = false;
      d.mesh.position.copy(d.start);
      d.mesh.rotation.copy(d.euler0);
    }
    for (const b of rig.banners) {
      b.pivot.visible = true;
      b.pivot.position.copy(b.basePos);
      b.pivot.rotation.set(0, b.baseRotY, 0);
    }
    rig.core.visible = true;
    rig.core.position.set(0, config.coreY, 0);
    rig.core.rotation.set(0, 0, 0);
    rig.core.scale.setScalar(1);
    rig.aura.visible = true;
    rig.halo.visible = true;
    rig.orbit.visible = true;
    rig.muzzle.visible = true;
    rig.muzzle.position.set(0, config.coreY, 0);
    rig.chargeOrb.visible = false;
    rig.flare.visible = false;
    rig.shockRing.visible = false;
    rig.groundRune.visible = true;
    rig.rig.position.set(0, 0, 0);
    rig.rig.rotation.set(0, 0, 0);
    rig.rig.scale.setScalar(1);
    for (const m of rig.cracksMid) m.visible = false;
    for (const m of rig.cracksHeavy) m.visible = false;
  };

  const startAttack = (dur?: number): void => {
    if (deadActive || disposed) return;
    attackPlaying = true;
    attackT = 0;
    attackFired = false;
    attackDur = Math.max(0.24, dur ?? P.attackDur);
  };

  const triggerFire = (dur: number): void => {
    fireT = dur;
    fireDur = Math.max(0.05, dur);
  };

  const triggerHit = (): void => {
    if (deadActive || disposed) return;
    hitT = HIT_DUR;
    flash.flash('#ffffff', 0.13, 1);
  };

  const startDead = (): void => {
    if (deadActive || disposed) return;
    deadActive = true;
    deadT = 0;
    coreImpacted = false;
    attackPlaying = false;
    attackT = 0;
    hitT = 0;
    fireT = 0;
    flash.reset();
    resetTransforms();
  };

  const revive = (): void => {
    deadActive = false;
    deadT = 0;
    coreImpacted = false;
    attackPlaying = false;
    attackT = 0;
    hitT = 0;
    fireT = 0;
    flash.reset();
    resetTransforms();
  };

  const syncStateAction = (next: ModelAction, state: ModelUpdate): void => {
    const prev = lastStateAction;
    lastStateAction = next;
    switch (next) {
      case 'hit':
        triggerHit();
        break;
      case 'dead':
        if (!deadActive) startDead();
        break;
      case 'attack':
      case 'cast':
        if (!deadActive) {
          // playAction() 可能刚以自定义 duration 触发了攻击；若已在攻击中则不重启，保留该时长。
          if (!attackPlaying) {
            const dur = next === 'cast' ? P.attackDur * 1.12 : P.attackDur;
            startAttack(dur);
          }
          if (state.actionTime !== undefined) attackT = clamp(state.actionTime, 0, attackDur);
        }
        break;
      case 'spawn':
        if (deadActive) revive();
        triggerFire(0.34);
        break;
      default:
        // idle / run / recall / stunned：允许在死亡后复位；其他情况仅作为默认状态。
        if (deadActive && prev === 'dead') revive();
        break;
    }
  };

  const playAction = (action: ModelAction, duration?: number): void => {
    if (disposed) return;
    switch (action) {
      case 'hit':
        triggerHit();
        break;
      case 'dead':
        startDead();
        break;
      case 'attack':
      case 'cast':
        startAttack(duration ?? (action === 'cast' ? P.attackDur * 1.12 : P.attackDur));
        break;
      case 'spawn':
        if (deadActive) revive();
        triggerFire(0.34);
        break;
      default:
        // 显式调用 idle/run/recall/stunned 视作复位意图（用于对象池复用）。
        if (deadActive) revive();
        break;
    }
  };

  /* -------------------------------- 每帧 -------------------------------- */

  const update = (rawDt: number, state: ModelUpdate): void => {
    if (disposed) return;
    const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.1);
    time += dt;

    const sa: ModelAction = state.action ?? 'idle';
    if (sa !== lastStateAction) syncStateAction(sa, state);

    if (state.hpPct !== undefined && Number.isFinite(state.hpPct)) hpPct = clamp01(state.hpPct);
    extCharge = state.charge !== undefined && Number.isFinite(state.charge) ? clamp01(state.charge) : 0;

    if (hitT > 0) hitT = Math.max(0, hitT - dt);
    if (fireT > 0) fireT = Math.max(0, fireT - dt);

    // 渲染器以事件驱动时会传入较短的 duration（如 0.38s）：此时把蓄力压缩到前 36%，保证
    // 「发射闪光」紧跟事件发生；未传 duration 或时长较长时使用完整的 52% 蓄力节奏。
    const fireAt = attackDur < 0.7 ? 0.36 : P.fireAt;

    // —— 攻击推进 ——
    if (attackPlaying) {
      const external = (sa === 'attack' || sa === 'cast') && state.actionTime !== undefined;
      if (external) attackT = Math.max(0, state.actionTime as number);
      else attackT = Math.min(attackDur, attackT + dt);
      const firePoint = attackDur * fireAt;
      if (!attackFired && attackT >= firePoint) {
        attackFired = true;
        triggerFire(0.36);
      }
      if (attackT >= attackDur) attackPlaying = false;
    }

    // —— 死亡推进 ——
    if (deadActive) {
      deadT += dt;
      if (!coreImpacted && deadT >= T_DETACH) {
        const fallTime = deadT - T_DETACH;
        const y = config.coreY - 0.5 * GRAVITY_CORE * fallTime * fallTime;
        if (y <= CORE_IMPACT_Y) {
          coreImpacted = true;
          const tImpact = Math.sqrt((2 * (config.coreY - CORE_IMPACT_Y)) / GRAVITY_CORE);
          coreLandedX = dirX * (0.25 + 1.3 * tImpact);
          coreLandedZ = dirZ * (0.25 + 1.3 * tImpact);
          triggerFire(0.95);
          rig.core.visible = false;
          rig.aura.visible = false;
          rig.halo.visible = false;
          rig.orbit.visible = false;
          rig.muzzle.position.set(coreLandedX, 0.58, coreLandedZ);
        }
      }
    } else if (hpPct <= 0.0005 && state.hpPct !== undefined) {
      // 未显式传 dead 但血量归零：自动进入摧毁流程。
      startDead();
    }

    /* --------------------------- 动画量计算 --------------------------- */
    const fireFrac = fireT > 0 ? 1 - clamp01(fireT / fireDur) : 1;
    const fireKick = fireT > 0 ? Math.pow(1 - fireFrac, 1.7) : 0;

    let wind = 0;
    let kick = 0;
    if (attackPlaying && !deadActive) {
      const p = clamp01(attackT / attackDur);
      if (p < fireAt) {
        wind = smoothstep(0, fireAt, p);
      } else {
        const q = clamp01((p - fireAt) / (1 - fireAt));
        wind = 1 - smoothstep(0, 0.92, q);
        kick = Math.exp(-q * 5.2) * (1 - q);
      }
    }
    if (!deadActive && !attackPlaying && extCharge > 0.01) {
      wind = Math.max(wind, smoothstep(0, 1, extCharge) * 0.86);
    }

    const idlePulse = Math.pow(pulse(time, P.idleSpeed, seed * 0.37), 1.6);
    const vigor = deadActive ? 0 : 0.6 + 0.4 * smoothstep(0.02, 0.5, hpPct);
    const hitK = hitT > 0 ? Math.pow(hitT / HIT_DUR, 1.3) : 0;
    const charge = wind + 0.55 * kick + 0.55 * fireKick;
    const runeFade = deadActive ? 1 - smoothstep(0.08, 1.12, deadT) : 1;
    const groundFade = deadActive ? 1 - smoothstep(0.16, 1.16, deadT) : 1;

    /* --------------------------- 材质能量脉动 --------------------------- */
    if (deadActive) {
      const pre = 1 - smoothstep(0.1, T_DETACH + 0.2, deadT);
      mats.crystal.emissiveIntensity = 1.0 + 1.3 * pre + 0.25 * idlePulse * pre;
      mats.core.emissiveIntensity = 1.8 + 1.8 * pre;
    } else {
      mats.crystal.emissiveIntensity = (0.82 + 0.34 * idlePulse + 1.25 * charge) * vigor * (1 - 0.18 * hitK);
      mats.core.emissiveIntensity = (1.85 + 0.6 * idlePulse + 1.7 * charge) * vigor * (1 - 0.2 * hitK);
    }
    mats.rune.emissiveIntensity = deadActive
      ? 0.12 + 0.1 * (1 - smoothstep(0.1, 1.0, deadT))
      : (0.95 + 0.45 * idlePulse + 0.85 * wind + 1.15 * kick + 0.7 * fireKick) * (0.55 + 0.45 * vigor);
    mats.glowRune.opacity = pack.groundOpacity * (
      deadActive
        ? runeFade * 0.85
        : (0.74 + 0.26 * idlePulse + 0.34 * wind + 0.32 * kick + 0.25 * extCharge) * (0.72 + 0.28 * vigor)
    );
    const auraPulse = deadActive
      ? deadT < T_DETACH
        ? 0.5 + 0.95 * clamp01(deadT / T_DETACH)
        : coreImpacted
          ? 0
          : 0.42 + 0.45 * clamp01((deadT - T_DETACH) / 0.5)
      : (P.auraBase + 0.1 * idlePulse + 0.55 * wind + 0.65 * kick + 0.42 * fireKick) * (0.65 + 0.35 * vigor);
    pack.auraUniforms.uOpacity.value = auraPulse;
    mats.glowFlare.opacity = fireT > 0 ? Math.pow(1 - fireFrac, 1.8) * 0.68 : 0;

    // 裂纹 / 余烬
    const midLow = hpPct < 0.62;
    const heavyLow = hpPct < 0.32;
    const deadEmberIn = deadActive ? smoothstep(0.25, 1.0, deadT) : 0;
    let ember = 0;
    if (deadActive) ember = 0.2 + 0.14 * idlePulse + 0.26 * deadEmberIn;
    else if (midLow) ember = 0.4 + 0.14 * idlePulse + (heavyLow ? 0.18 : 0);
    mats.glowEmber.opacity = clamp(ember, 0, 0.85);
    for (const m of rig.cracksMid) m.visible = deadActive || midLow;
    for (const m of rig.cracksHeavy) m.visible = deadActive || heavyLow;

    /* ----------------------------- 核心与星环 ----------------------------- */
    const bob = Math.sin(time * P.idleSpeed + 0.6) * P.coreBob * (0.75 + 0.25 * vigor);
    spinAngle += dt * P.coreSpin * (1 + 0.25 * idlePulse) * (1 + 2.4 * wind + 2.4 * extCharge + 3.5 * kick + 2.5 * fireKick) * (deadActive ? 3.2 : 1);
    orbitAngle += dt * P.orbitSpeed * (1 + 2.6 * wind + 2.0 * extCharge + 3.2 * kick) * (deadActive ? 2.4 : 1);
    runeAngle += dt * P.runeSpin * (1 + 2.5 * wind);

    for (let i = 0; i < rig.rings.length; i++) {
      const r = rig.rings[i];
      ringAngles[i] += dt * r.speed * (1 + 4.4 * wind + 2.6 * extCharge + 3.4 * kick) * (deadActive ? 2.6 : 1);
      r.spin.rotation.z = ringAngles[i];
      const s = deadActive
        ? 1 + 0.2 * Math.sin(time * 9 + i)
        : 1 + 0.035 * Math.sin(time * 1.25 + i * 1.7) - 0.1 * wind + 0.13 * kick + 0.06 * fireKick;
      r.tilt.scale.setScalar(Math.max(0.2, s));
    }

    // 地面法阵
    rig.groundRune.visible = !deadActive || groundFade > 0.01;
    rig.groundRune.rotation.y = runeAngle;
    const gs = 1 + (deadActive ? 0 : 0.02 * idlePulse + 0.055 * wind + 0.03 * kick);
    rig.groundRune.scale.set(gs, 1, gs);

    // 塔身/核心位置
    const coreYAlive = config.coreY + bob + wind * 0.13;
    const coreZAlive = -wind * 0.1 + kick * 0.26;

    if (!deadActive) {
      rig.core.visible = true;
      rig.core.position.set(0, coreYAlive, coreZAlive);
      rig.core.rotation.set(
        0.05 * Math.sin(time * 0.9) + 0.18 * wind * Math.sin(time * 4.2),
        spinAngle,
        0.045 * Math.cos(time * 0.75),
      );
      rig.core.scale.setScalar(1 + 0.028 * Math.sin(time * P.idleSpeed * 1.6 + 0.4) + 0.085 * wind + 0.17 * kick + 0.05 * fireKick);
      rig.aura.visible = true;
      rig.aura.scale.setScalar(config.auraScale * (1 + 0.18 * idlePulse + 0.38 * wind + 0.42 * kick + 0.5 * fireKick));
      rig.halo.visible = true;
      rig.halo.position.set(0, coreYAlive + 0.02, 0);
      rig.orbit.visible = true;
      rig.orbit.position.set(0, coreYAlive + bob * 0.35 + wind * 0.06, 0);
      rig.orbit.rotation.set(0.06 * Math.sin(time * 0.7), orbitAngle, 0);
      rig.orbit.scale.setScalar(1 + 0.045 * Math.sin(time * 1.1 + 1) + 0.16 * wind + 0.22 * kick + 0.1 * fireKick);
      rig.muzzle.position.set(0, coreYAlive + 0.01, coreZAlive);
    } else if (deadT < T_DETACH) {
      // 过载抖动、核心膨胀
      const q = clamp01(deadT / T_DETACH);
      rig.core.visible = true;
      rig.core.position.set(
        Math.sin(deadT * 73) * 0.055 * q,
        config.coreY + 0.1 * q + 0.07 * Math.sin(deadT * 55) * q,
        Math.cos(deadT * 61) * 0.055 * q,
      );
      rig.core.rotation.set(Math.sin(deadT * 37) * 0.16 * q, spinAngle, Math.cos(deadT * 41) * 0.14 * q);
      rig.core.scale.setScalar(1 + 0.3 * smoothstep(0, 1, q));
      rig.aura.visible = true;
      rig.aura.scale.setScalar(config.auraScale * (1 + 1.0 * q + 0.5 * fireKick));
      rig.halo.visible = true;
      rig.halo.position.set(0, rig.core.position.y, 0);
      rig.orbit.visible = true;
      rig.orbit.position.set(0, rig.core.position.y, 0);
      rig.orbit.rotation.set(0, orbitAngle, 0);
      rig.orbit.scale.setScalar(1 + 0.28 * q);
      rig.muzzle.position.set(0, rig.core.position.y, 0);
    } else if (!coreImpacted) {
      // 核心坠落
      const ft = deadT - T_DETACH;
      const cx = dirX * (0.25 + 1.3 * ft);
      const cz = dirZ * (0.25 + 1.3 * ft);
      const cy = Math.max(CORE_IMPACT_Y, config.coreY - 0.5 * GRAVITY_CORE * ft * ft);
      const k = clamp01(ft / 0.85);
      rig.core.visible = true;
      rig.core.position.set(cx, cy, cz);
      rig.core.rotation.set(0.55 * Math.sin(ft * 9), spinAngle + ft * 7, 0.45 * Math.cos(ft * 8));
      rig.core.scale.setScalar(1.25 - 0.45 * k);
      rig.aura.visible = true;
      rig.aura.scale.setScalar(config.auraScale * (1.7 - 0.5 * k));
      rig.halo.visible = true;
      rig.halo.position.set(cx, cy, cz);
      rig.orbit.visible = true;
      rig.orbit.position.set(cx, cy, cz);
      rig.orbit.rotation.set(0.35 * ft, orbitAngle, 0.25 * ft);
      rig.orbit.scale.setScalar(1.38 - 0.35 * k);
      rig.muzzle.position.set(cx, cy, cz);
    } else {
      rig.core.visible = false;
      rig.aura.visible = false;
      rig.halo.visible = false;
      rig.orbit.visible = false;
      rig.muzzle.position.set(coreLandedX, 0.58, coreLandedZ);
    }

    // 蓄力法球 / 爆发闪光 / 冲击环
    if (!deadActive) {
      const orbCharge = Math.max(wind, extCharge * 0.85);
      const orbShow = orbCharge > 0.035 || kick > 0.035;
      rig.chargeOrb.visible = orbShow;
      if (orbShow) {
        const z = config.coreRadius * 0.75 + 0.22 + wind * 0.42 + extCharge * 0.22;
        rig.chargeOrb.position.set(0, 0.02, z);
        const oscale = P.orbSize * (0.55 + 0.85 * orbCharge) + P.orbSize * 0.75 * kick;
        rig.chargeOrb.scale.setScalar(Math.max(0.001, oscale));
        rig.chargeOrb.rotation.set(time * 2.1, time * 3.3, 0.4 * time);
      }
    } else {
      rig.chargeOrb.visible = false;
    }
    rig.flare.visible = fireT > 0;
    rig.shockRing.visible = fireT > 0;
    if (fireT > 0) {
      const grow = easeOutCubic(fireFrac);
      rig.flare.position.set(0, 0.04, 0.08);
      rig.flare.scale.setScalar(P.orbSize + (0.5 + 0.22 * tier) * grow);
      rig.shockRing.position.set(0, 0.05, 0.06);
      rig.shockRing.scale.setScalar(lerp(0.3, config.shockRadius * 1.25, grow));
      rig.shockRing.rotation.y = time * 1.4;
    }

    /* ------------------------------ 上层塔身 ------------------------------ */
    if (!deadActive) {
      const leanX = 0.006 * Math.sin(time * 0.9 + seed) - 0.02 * wind + 0.03 * kick;
      const leanZ = 0.004 * Math.sin(time * 0.7 + 1.1);
      rig.upper.position.set(
        0,
        config.upperPivotY + 0.012 * Math.sin(time * P.idleSpeed * 0.85 + 0.3) - 0.018 * wind + 0.01 * kick,
        0.03 * kick - 0.018 * wind,
      );
      rig.upper.rotation.set(leanX, 0, leanZ);
    } else {
      const a = clamp01((deadT - T_TOPPLE) / TOPPLE_DUR);
      const eased = Math.pow(a, 1.9);
      const settleT = Math.max(0, deadT - (T_TOPPLE + TOPPLE_DUR));
      const settle = a >= 1 ? Math.exp(-5.5 * settleT) * Math.sin(settleT * 11) * 0.03 : 0;
      rig.upper.quaternion.setFromAxisAngle(config.fallAxis, config.fallAngle * eased + settle);
      const travel = Math.pow(a, 2.1);
      rig.upper.position.set(
        dirX * config.fallSlide * travel,
        config.upperPivotY - config.fallDrop * Math.pow(a, 1.55) - Math.abs(settle) * 0.22,
        dirZ * config.fallSlide * travel,
      );
    }

    /* -------------------------------- 旗帜 -------------------------------- */
    for (const b of rig.banners) {
      if (!deadActive) {
        b.pivot.position.set(b.basePos.x, b.basePos.y + 0.015 * Math.sin(time * 1.8 + b.phase), b.basePos.z);
        b.pivot.rotation.set(
          Math.sin(time * 1.45 + b.phase) * 0.075 + wind * 0.38 + kick * 0.28 + extCharge * 0.08,
          b.baseRotY,
          Math.sin(time * 1.05 + b.phase * 1.7) * 0.055 + wind * 0.08,
        );
      } else {
        const fq = clamp01((deadT - 0.5) / 0.95);
        const fe = fq * fq;
        const flutter = (1 - fq) * Math.sin(time * 9 + b.phase) * 0.18;
        b.pivot.position.set(b.basePos.x, lerp(b.basePos.y, 0.16, fe), b.basePos.z);
        b.pivot.rotation.set(-1.5 * fe + flutter, b.baseRotY, 0.08 * Math.sin(b.phase + time * 2.1) * (1 - fq));
      }
    }

    /* -------------------------------- 碎片 -------------------------------- */
    for (const d of rig.debris) {
      const local = deadActive ? deadT - d.delay : -1;
      if (local <= 0) {
        d.mesh.visible = false;
        continue;
      }
      const restH = d.restY;
      const y0 = d.start.y;
      const vy = d.velocity.y;
      // 落地时刻：y0 + vy t - g/2 t² = restH
      const disc = vy * vy + 2 * GRAVITY_DEBRIS * (y0 - restH);
      const tLand = (vy + Math.sqrt(Math.max(0, disc))) / GRAVITY_DEBRIS;
      const tt = Math.min(local, tLand);
      const y = local >= tLand ? restH : y0 + vy * tt - 0.5 * GRAVITY_DEBRIS * tt * tt;
      d.mesh.visible = true;
      d.mesh.position.set(d.start.x + d.velocity.x * tt, y, d.start.z + d.velocity.z * tt);
      d.mesh.rotation.set(
        d.euler0.x + d.spin.x * tt,
        d.euler0.y + d.spin.y * tt,
        d.euler0.z + d.spin.z * tt,
      );
    }

    /* ------------------------------- 受击抖动 ------------------------------- */
    if (deadActive) {
      rig.rig.position.set(0, 0, 0);
      rig.rig.rotation.set(0, 0, 0);
    } else {
      rig.rig.position.set(Math.sin(time * 61) * 0.045 * hitK, 0, Math.cos(time * 53) * 0.03 * hitK);
      rig.rig.rotation.set(Math.cos(time * 59 + 0.4) * 0.007 * hitK, 0, Math.sin(time * 47 + 0.7) * 0.011 * hitK);
    }

    // 受击闪白（最后一步叠加，下一帧先还原再计算动画）。
    flash.update(dt);
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    flash.reset();
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
    });
    for (const m of pack.all) m.dispose();
    if (group.parent) group.parent.remove(group);
    group.clear();
  };

  // 初始姿态同步一次，保证未调用 update 就渲染时也处于 idle 形态。
  resetTransforms();

  return {
    group,
    height: config.height,
    radius: config.radius,
    update,
    playAction,
    flash(color = '#ffffff', duration = 0.14) {
      if (disposed || deadActive) return;
      flash.flash(color, duration, 0.9);
      hitT = Math.max(hitT, Math.min(0.16, duration * 0.9));
    },
    dispose,
    // 便于调试/测试读取的非契约字段。
    ...({ triangleCount: rig.triangleCount, tier, team } as Record<string, unknown>),
  } as AnimatedModel;
}
