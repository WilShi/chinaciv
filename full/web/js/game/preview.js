// Read-only movement and combat previews. These functions mirror the engine rules without
// mutating state or consuming its deterministic RNG stream.
import { TERRAIN } from "./terrain.js";
import {
  gridOf, reachable, unitAt, cityAt, unitType, effectiveUnitStrength,
} from "./queries.js";

/**
 * Return the least-cost path to a cell using exactly the same movement graph as reachable().
 * The returned path includes both the start and destination. A destination outside the movement
 * budget (or otherwise absent from reachable()) returns null; staying in place has zero cost.
 *
 * @returns {{ path: number[], cost: number } | null}
 */
export function movementPath(state, unit, to, budget = unit.moves) {
  const start = unit.cell;
  if (to === start) return { path: [start], cost: 0 };

  const costs = reachable(state, unit, budget);
  if (!costs.has(to)) return null;

  // Movement cost depends on the entered cell, so a shortest-path tree can be reconstructed by
  // walking backwards along exact Dijkstra cost equalities. This avoids maintaining a second set
  // of terrain, territory, city and occupation rules that could drift from reachable().
  const grid = gridOf(state);
  const path = [to];
  let current = to;
  let currentCost = costs.get(to);
  let remaining = costs.size + 1;

  while (current !== start && remaining-- > 0) {
    const enterCost = TERRAIN[state.terrain[current]].move;
    let previous = -1;
    let previousCost = 0;

    for (let direction = 0; direction < 6; direction++) {
      const candidate = grid.neighbour(current, direction);
      if (candidate < 0) continue;
      const candidateCost = candidate === start ? 0 : costs.get(candidate);
      if (candidateCost == null || candidateCost + enterCost !== currentCost) continue;
      previous = candidate;
      previousCost = candidateCost;
      break;
    }

    // Every non-start cell in reachable() has such a predecessor. Keep a defensive guard so malformed
    // states cannot produce an infinite loop or a path that was not present in the movement graph.
    if (previous < 0) return null;
    path.push(previous);
    current = previous;
    currentCost = previousCost;
  }

  if (current !== start) return null;
  path.reverse();
  return { path, cost: costs.get(to) };
}

/** Exact P(attacker roll >= defender roll) for two independent U(0.8, 1.2) multipliers. */
function rollWinChance(attackerStrength, defenderStrength) {
  // resolveCombat() uses >=, so two zero rolls are an attacker success.
  if (attackerStrength <= 0) return defenderStrength <= 0 ? 1 : 0;
  if (defenderStrength <= 0) return 1;

  // In the unit square of the two RNG draws, the attacker wins below
  // y <= ratio * x + 2 * (ratio - 1). Integrate the line after clipping it to [0, 1].
  const ratio = attackerStrength / defenderStrength;
  const intercept = 2 * (ratio - 1);
  const cuts = [0, 1];
  const zeroCrossing = 2 / ratio - 2;
  const oneCrossing = 3 / ratio - 2;
  if (zeroCrossing > 0 && zeroCrossing < 1) cuts.push(zeroCrossing);
  if (oneCrossing > 0 && oneCrossing < 1) cuts.push(oneCrossing);
  cuts.sort((a, b) => a - b);

  let area = 0;
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i];
    const middle = ratio * ((a + b) / 2) + intercept;
    if (middle <= 0) continue;
    if (middle >= 1) area += b - a;
    else area += (ratio / 2) * (b * b - a * a) + intercept * (b - a);
  }
  return Math.max(0, Math.min(1, area));
}

const damageRange = (min, max) => ({ min, max });
const NO_DAMAGE = () => damageRange(0, 0);

function resolveTarget(state, target) {
  // Accept a cell or an attackTargets() descriptor as a convenience; a garrison takes precedence
  // over its city just as it does in the attack action. Full unit/city objects can also be supplied.
  if (typeof target === "number" || (target && target.hp == null && target.cell != null)) {
    const cell = typeof target === "number" ? target : target.cell;
    return unitAt(state, cell) || cityAt(state, cell);
  }
  return target;
}

/**
 * Preview one attack using resolveCombat()'s current strength, HP, terrain and city formulas.
 * winChance is a fraction in [0, 1]. outcomes.win/loss contain the damage received by each side;
 * city defenders take 5–10 chip damage even when the attacker is repelled, and never damage the
 * attacker. This function calculates a hypothetical matchup and does not validate war/adjacency.
 *
 * @returns {{
 *   kind: "unit" | "city", attackerStrength: number, defenderStrength: number, winChance: number,
 *   outcomes: { win: object, loss: object }
 * } | null}
 */
export function combatPreview(state, attacker, target) {
  const defender = resolveTarget(state, target);
  if (!attacker || !defender || !unitType(attacker)) return null;

  const city = defender.type == null ? defender : null;
  if (!city && !unitType(defender)) return null;
  if (city && !Number.isFinite(city.hp)) return null;

  const hpRatio = Math.max(0, attacker.hp) / unitType(attacker).hp;
  let attackerStrength = effectiveUnitStrength(state, attacker);
  if (city && unitType(attacker).vsCity) {
    // Siege attack substitutes vsCity for normal strength, including normal-strength tech bonuses.
    attackerStrength = unitType(attacker).vsCity * hpRatio;
  }

  const defenderStrength = city
    ? Math.max(2, city.hp / 40)
    : effectiveUnitStrength(state, defender) * (1 + (TERRAIN[state.terrain[defender.cell]].defense || 0));

  return {
    kind: city ? "city" : "unit",
    attackerStrength,
    defenderStrength,
    winChance: rollWinChance(attackerStrength, defenderStrength),
    outcomes: {
      win: {
        attackerDamage: NO_DAMAGE(),
        defenderDamage: damageRange(20, 40),
      },
      loss: {
        attackerDamage: city ? NO_DAMAGE() : damageRange(15, 30),
        defenderDamage: city ? damageRange(5, 10) : NO_DAMAGE(),
      },
    },
  };
}
