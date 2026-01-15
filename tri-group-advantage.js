/* eslint-disable no-undef */
const SOCKET = `module.${NIPPON_MODULE_ID}`;

/**
 * Settings (module)
 */
function registerModuleSettings() {
  game.settings.register(NIPPON_MODULE_ID, "autoAddOnWound", {
    name: "Auto add Group Advantage on Wound",
    hint: "When damage from an opposed test reduces the victim's Wounds, increase the attacker's group advantage.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(NIPPON_MODULE_ID, "autoAddAmount", {
    name: "Auto add amount",
    hint: "How much group advantage to add when a wound is inflicted.",
    scope: "world",
    config: true,
    type: Number,
    default: 1
  });

  game.settings.register(NIPPON_MODULE_ID, "drilledStartRoundEnabled", {
    name: "Drilled: +1 Group Advantage at start of round",
    hint: "If at least 2 combatants in a group have the Drilled talent, that group's advantage increases by the amount below at the start of each round.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(NIPPON_MODULE_ID, "drilledMinCount", {
    name: "Drilled: minimum count",
    hint: "Minimum number of combatants in a group who must have Drilled to grant the start-of-round bonus.",
    scope: "world",
    config: true,
    type: Number,
    default: 2
  });

  game.settings.register(NIPPON_MODULE_ID, "drilledBonusAmount", {
    name: "Drilled: bonus amount",
    hint: "How much group advantage to add at start of round when the condition is met.",
    scope: "world",
    config: true,
    type: Number,
    default: 1
  });
}

/**
 * Disposition → group key mapping
 * Friendly -> players (UI: Allies)
 * Neutral  -> neutrals
 * Hostile  -> enemies
 */
function getDispositionFromActor(actor) {
  const disp =
    actor?.token?.disposition ??
    actor?.prototypeToken?.disposition ??
    actor?.prototypeToken?.document?.disposition;

  return (typeof disp === "number") ? disp : CONST.TOKEN_DISPOSITIONS.FRIENDLY;
}

function dispositionToGroupKey(disposition) {
  switch (disposition) {
    case CONST.TOKEN_DISPOSITIONS.HOSTILE:
      return "enemies";
    case CONST.TOKEN_DISPOSITIONS.NEUTRAL:
      return "neutrals";
    case CONST.TOKEN_DISPOSITIONS.FRIENDLY:
    default:
      return "players";
  }
}

/**
 * Socket helpers
 */
function emitSocket(payload) {
  payload.userId = game.user.id;
  game.socket.emit(SOCKET, payload);
}

function isSenderGM(userId) {
  const u = game.users.get(userId);
  return !!u?.isGM;
}

async function ensureNeutralsKeyExists() {
  if (!game.user.isUniqueGM) return;

  const current = game.settings.get("wfrp4e", "groupAdvantageValues") ?? {};
  if (current.neutrals === undefined) {
    const next = foundry.utils.deepClone(current);
    if (next.players === undefined) next.players = 0;
    if (next.enemies === undefined) next.enemies = 0;
    next.neutrals = 0;
    await game.settings.set("wfrp4e", "groupAdvantageValues", next);
  }
}

function clamp0(n) {
  const x = Number(n ?? 0);
  return Number.isFinite(x) ? Math.max(0, x) : 0;
}

async function setGroupAdvantageWorld(group, value) {
  const current = game.settings.get("wfrp4e", "groupAdvantageValues") ?? {};
  const next = foundry.utils.deepClone(current);

  if (next.players === undefined) next.players = 0;
  if (next.enemies === undefined) next.enemies = 0;
  if (next.neutrals === undefined) next.neutrals = 0;

  next[group] = clamp0(value);
  await game.settings.set("wfrp4e", "groupAdvantageValues", next);
}

async function deltaGroupAdvantageWorld(group, delta) {
  const current = game.settings.get("wfrp4e", "groupAdvantageValues") ?? {};
  const next = foundry.utils.deepClone(current);

  if (next.players === undefined) next.players = 0;
  if (next.enemies === undefined) next.enemies = 0;
  if (next.neutrals === undefined) next.neutrals = 0;

  next[group] = clamp0((next[group] ?? 0) + Number(delta ?? 0));
  await game.settings.set("wfrp4e", "groupAdvantageValues", next);
}

async function requestResetNeutrals() {
  // reset ma prawo robić tylko GM (w tym nie-Unique), bo socket i tak to zweryfikuje
  if (!game.user.isGM) return;

  // to finalnie zmutuje Unique GM (albo lokalnie jeśli jesteś Unique)
  requestSetGroupAdvantage("neutrals", 0);
}

function requestSetGroupAdvantage(group, value) {
  if (game.user.isUniqueGM) {
    return setGroupAdvantageWorld(group, value).then(() => broadcastRefresh());
  }
  emitSocket({ type: "setGroupAdvantage", group, value });
}

function requestDeltaGroupAdvantage(group, delta) {
  if (game.user.isUniqueGM) {
    return deltaGroupAdvantageWorld(group, delta).then(() => broadcastRefresh());
  }
  emitSocket({ type: "deltaGroupAdvantage", group, delta });
}

function broadcastRefresh() {
  emitSocket({ type: "refreshCombat" });
  try { ui.combat?.render(true); } catch (_) {}
}

/**
 * UI (Combat Tracker) - 3 group inputs
 */
function buildTriGroupUI() {
  const adv = game.settings.get("wfrp4e", "groupAdvantageValues") ?? {};
  const players = Number(adv.players ?? 0);
  const neutrals = Number(adv.neutrals ?? 0);
  const enemies = Number(adv.enemies ?? 0);

  const wrap = document.createElement("div");
  wrap.classList.add("advantage-groups");

  const mkRow = (label, group, value, disabled) => {
    const row = document.createElement("div");
    row.classList.add("advantage-group");

    const lab = document.createElement("label");
    lab.textContent = label;

    const input = document.createElement("input");
    input.type = "number";
    input.value = String(value);
    input.dataset.group = group;
    if (disabled) input.disabled = true;

    input.addEventListener("focus", (ev) => ev.currentTarget.select());
    input.addEventListener("change", async (ev) => {
      const g = ev.currentTarget.dataset.group;
      const val = Number(ev.currentTarget.value ?? 0);
      requestSetGroupAdvantage(g, val);
    });

    row.appendChild(lab);
    row.appendChild(input);
    return row;
  };

  wrap.appendChild(mkRow("Allies", "players", players, false));
  // Neutrals GM-only (zgodnie z Twoją decyzją)
  wrap.appendChild(mkRow("Neutrals", "neutrals", neutrals, !game.user.isGM));
  // Enemies GM-only
  wrap.appendChild(mkRow("Enemies", "enemies", enemies, !game.user.isGM));

  return wrap;
}

/**
 * Patch advantageGroup getter to use disposition mapping
 */
function patchAdvantageGroupGetter() {
  const ActorClass = CONFIG?.Actor?.documentClass;
  if (!ActorClass) return;

  const desc = Object.getOwnPropertyDescriptor(ActorClass.prototype, "advantageGroup");
  Object.defineProperty(ActorClass.prototype, "advantageGroup", {
    configurable: true,
    enumerable: desc?.enumerable ?? false,
    get: function () {
      const disp = getDispositionFromActor(this);
      return dispositionToGroupKey(disp);
    }
  });
}

/**
 * Auto group advantage when wounds are inflicted (opposed-test applyDamage)
 */
const pendingWoundContexts = new Map(); // victimUuid -> Array<context>

function enqueueWoundContext(victimActor, attackerActor) {
  if (!victimActor?.uuid || !attackerActor?.uuid) return;

  const preWounds = Number(victimActor.system?.status?.wounds?.value ?? NaN);
  if (!Number.isFinite(preWounds)) return;

  const arr = pendingWoundContexts.get(victimActor.uuid) ?? [];
  arr.push({ attackerUuid: attackerActor.uuid, preWounds, ts: Date.now() });
  pendingWoundContexts.set(victimActor.uuid, arr);
}

function shiftWoundContext(victimUuid) {
  const arr = pendingWoundContexts.get(victimUuid);
  if (!arr?.length) return null;
  const ctx = arr.shift();
  if (!arr.length) pendingWoundContexts.delete(victimUuid);
  else pendingWoundContexts.set(victimUuid, arr);
  return ctx;
}

function patchApplyDamageForAutoAdvantage() {
  const ActorClass = CONFIG?.Actor?.documentClass;
  if (!ActorClass) return;

  const original = ActorClass.prototype.applyDamage;
  if (typeof original !== "function") return;

  if (original.__tga_patched) return;

  async function wrappedApplyDamage(opposedTest, damageType) {
    try {
      if (
        game.settings.get("wfrp4e", "useGroupAdvantage") &&
        game.settings.get(NIPPON_MODULE_ID, "autoAddOnWound")
      ) {
        const victim = this;
        const attacker = opposedTest?.attacker;
        if (attacker?.uuid && victim?.uuid) enqueueWoundContext(victim, attacker);
      }
    } catch (_) {}

    return original.call(this, opposedTest, damageType);
  }

  wrappedApplyDamage.__tga_patched = true;
  ActorClass.prototype.applyDamage = wrappedApplyDamage;
}

/**
 * Drilled start-of-round bonus
 */
const lastProcessedRoundByCombat = new Map(); // combatId -> round

function getDrilledCandidateNames() {
  const names = ["Drilled"];
  const loc = game.i18n.localize("NAME.Drilled");
  if (loc && loc !== "NAME.Drilled" && !names.includes(loc)) names.push(loc);
  return names;
}

function actorHasDrilled(actor) {
  const names = getDrilledCandidateNames();
  for (const n of names) {
    try {
      if (actor?.has?.(n, "talent")) return true;
      // fallback: direct check
      const talents = actor?.itemTypes?.talent ?? [];
      if (talents.some(t => t?.name === n)) return true;
    } catch (_) {}
  }
  return false;
}

async function applyDrilledStartRoundBonus(combat) {
  if (!game.user.isUniqueGM) return;
  if (!game.settings.get("wfrp4e", "useGroupAdvantage")) return;
  if (!game.settings.get(NIPPON_MODULE_ID, "drilledStartRoundEnabled")) return;
  if (!combat?.active) return;
  if ((combat.round ?? 0) < 1) return;

  const last = lastProcessedRoundByCombat.get(combat.id);
  if (last === combat.round) return;
  lastProcessedRoundByCombat.set(combat.id, combat.round);

  const minCount = Number(game.settings.get(NIPPON_MODULE_ID, "drilledMinCount") ?? 2);
  const bonus = Number(game.settings.get(NIPPON_MODULE_ID, "drilledBonusAmount") ?? 1);
  if (!Number.isFinite(minCount) || minCount <= 0) return;
  if (!Number.isFinite(bonus) || bonus === 0) return;

  const counts = { players: 0, neutrals: 0, enemies: 0 };

  for (const c of combat.combatants) {
    if (!c?.actor) continue;
    if (c.defeated) continue;

    const group = c.actor.advantageGroup;
    if (!counts.hasOwnProperty(group)) continue;

    if (actorHasDrilled(c.actor)) counts[group] += 1;
  }

  const toBuff = Object.entries(counts)
    .filter(([_, cnt]) => cnt >= minCount)
    .map(([g]) => g);

  if (!toBuff.length) return;

  // Update world setting (system will propagate to combatants via updateSetting hook)
  for (const g of toBuff) {
    await deltaGroupAdvantageWorld(g, bonus);
  }
}

/**
 * Hooks
 */
function installHooks() {
  Hooks.on("renderCombatTracker", (app, html) => {
    if (!game.settings.get("wfrp4e", "useGroupAdvantage")) return;

    const root = (html instanceof HTMLElement) ? html : html?.[0];
    if (!root) return;

    const existing = root.querySelector(".advantage-groups");
    if (!existing) return;

    existing.replaceWith(buildTriGroupUI());
  });

  // Start of round detection (when combat.round changes)
  Hooks.on("updateCombat", async (combat, changed) => {
    if (!changed || !Object.prototype.hasOwnProperty.call(changed, "round")) return;
    await applyDrilledStartRoundBonus(combat);
  });

  // Reset neutrals at end of combat
  const seenEndCombat = new Set();
  Hooks.on("wfrp4e:endCombat", async (combat) => {
    if (!game.user.isUniqueGM) return;
    if (!combat?.id) return;
    if (seenEndCombat.has(combat.id)) return;
    seenEndCombat.add(combat.id);

    if (!game.settings.get("wfrp4e", "useGroupAdvantage")) return;

    const current = game.settings.get("wfrp4e", "groupAdvantageValues") ?? {};
    if (current.neutrals === undefined) return;

    const next = foundry.utils.deepClone(current);
    next.neutrals = 0;
    if (next.players === undefined) next.players = 0;
    if (next.enemies === undefined) next.enemies = 0;

    await game.settings.set("wfrp4e", "groupAdvantageValues", next);
	await requestResetNeutrals();
    broadcastRefresh();
  });

  // If disposition changes during combat, sync that combatant's personal advantage to the group's current value
  Hooks.on("updateToken", async (scene, tokenData, diffData) => {
    if (!game.user.isGM) return;
    if (!game.combat?.active) return;
    if (!game.settings.get("wfrp4e", "useGroupAdvantage")) return;

    const dispChanged =
      (diffData && Object.prototype.hasOwnProperty.call(diffData, "disposition")) ||
      (tokenData && Object.prototype.hasOwnProperty.call(tokenData, "disposition"));

    if (!dispChanged) return;

    const tokenId = tokenData?._id ?? tokenData?.id;
    if (!tokenId) return;

    const combatant = game.combat.turns.find((c) => c.tokenId === tokenId);
    if (!combatant?.actor) return;

    const adv = game.settings.get("wfrp4e", "groupAdvantageValues") ?? {};
    const group = combatant.actor.advantageGroup;
    const newValue = Number(adv[group] ?? 0);

    await combatant.actor.update(
      { "system.status.advantage.value": newValue },
      { fromGroupAdvantage: true }
    );
  });

  // Award auto-advantage when wounds decrease
  Hooks.on("updateActor", async (actor, changedData) => {
    if (!game.settings.get("wfrp4e", "useGroupAdvantage")) return;
    if (!game.settings.get(NIPPON_MODULE_ID, "autoAddOnWound")) return;

    const woundsChanged = foundry.utils.hasProperty(changedData, "system.status.wounds.value");
    if (!woundsChanged) return;

    const ctx = shiftWoundContext(actor.uuid);
    if (!ctx) return;
    if (Date.now() - ctx.ts > 5000) return;

    const postWounds = Number(actor.system?.status?.wounds?.value ?? NaN);
    if (!Number.isFinite(postWounds)) return;
    if (!(postWounds < ctx.preWounds)) return;

    let attacker = null;
    try {
      attacker = (typeof fromUuidSync === "function")
        ? fromUuidSync(ctx.attackerUuid)
        : await fromUuid(ctx.attackerUuid);
    } catch (_) {}

    if (!attacker) return;

    const attackerGroup = attacker.advantageGroup;
    const victimGroup = actor.advantageGroup;
    if (!attackerGroup || !victimGroup || attackerGroup === victimGroup) return;

    const amt = Number(game.settings.get(NIPPON_MODULE_ID, "autoAddAmount") ?? 1);
    if (!Number.isFinite(amt) || amt === 0) return;

    requestDeltaGroupAdvantage(attackerGroup, amt);
  });
}

/**
 * Socket listener
 */
function installSocket() {
  game.socket.on(SOCKET, async (payload) => {
    if (!payload?.type) return;

    if (payload.type === "refreshCombat") {
      try { ui.combat?.render(true); } catch (_) {}
      return;
    }

    // Only Unique GM mutates world settings
    if (!game.user.isUniqueGM) return;

    const { userId, group } = payload;
    const allowedGroups = new Set(["players", "neutrals", "enemies"]);
    if (!allowedGroups.has(group)) return;

    // Security policy:
    // - enemies: only GM senders
    // - neutrals: only GM senders
    // - players: anyone
    if ((group === "enemies" || group === "neutrals") && !isSenderGM(userId)) return;

    if (payload.type === "setGroupAdvantage") {
      await setGroupAdvantageWorld(group, payload.value);
      game.socket.emit(SOCKET, { type: "refreshCombat" });
      return;
    }

    if (payload.type === "deltaGroupAdvantage") {
      await deltaGroupAdvantageWorld(group, payload.delta);
      game.socket.emit(SOCKET, { type: "refreshCombat" });
      return;
    }
  });
}

Hooks.once("ready", async () => {
  if (!game.system?.id?.startsWith("wfrp4e")) return;

  registerModuleSettings();
  installSocket();

  await ensureNeutralsKeyExists();
  patchAdvantageGroupGetter();
  patchApplyDamageForAutoAdvantage();
  installHooks();

  console.log(`${NIPPON_MODULE_ID} | Ready`);
});

Hooks.on("deleteCombat", async (combat) => {
  if (!game.settings.get("wfrp4e", "useGroupAdvantage")) return;
  await requestResetNeutrals();
});

Hooks.on("updateCombat", async (combat, changed) => {
  if (!game.settings.get("wfrp4e", "useGroupAdvantage")) return;

  // jeśli combat przestaje być aktywny, potraktuj to jak koniec
  if (Object.prototype.hasOwnProperty.call(changed, "active") && changed.active === false) {
    await requestResetNeutrals();
  }
});
