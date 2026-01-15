const NIPPON_MODULE_ID = "wfrp4-nippon-by-dakuseiba";

/** Pamięć na oczekujące żądania testów (requestId -> resolve) */
const pendingRequests = {};

/** Lokalny test skilla na tym kliencie (otwiera okno testu) */
async function executeSkillTestLocal(actorUuid, skillName, options = {}) {
  const actor = await fromUuid(actorUuid);
  if (!actor) {
    console.error(`${NIPPON_MODULE_ID} | executeSkillTestLocal: Actor not found`, actorUuid);
    return { error: true, message: "Actor not found" };
  }

  try {
    console.log(`${NIPPON_MODULE_ID} | Local skill test`, { actorUuid, skillName, options });

    // Standardowy flow WFRP4e:
    // setupSkill(...) -> basicTest(setupData) -> otwiera dialog
    const setupData = await actor.setupSkill(skillName, options);
    const test = await actor.basicTest(setupData);

    const result = test.result || {};
    return {
      outcome: result.outcome,
      SL: result.SL,
      roll: result.roll,
      target: result.target
    };
  } catch (err) {
    console.error(`${NIPPON_MODULE_ID} | executeSkillTestLocal error:`, err);
    return { error: true, message: err.message || err.toString() };
  }
}

Hooks.once("ready", () => {
  console.log(`${NIPPON_MODULE_ID} | Remote tests ready`);

  // ===== 1. Socket – przyjmowanie poleceń i zwrot wyników =====
  if (game.socket) {
    game.socket.on(`module.${NIPPON_MODULE_ID}`, async (data) => {
      if (!data || !data.action) return;

      // Ktoś prosi ten klient o wykonanie testu
      if (data.action === "executeSkillTest") {
        console.log(`${NIPPON_MODULE_ID} | executeSkillTest odebrany u`, game.user.id, "target:", data.userId);

        // Ignoruj, jeśli to nie jest klient-docelowy
        if (data.userId !== game.user.id) return;

        const result = await executeSkillTestLocal(data.actorUuid, data.skillName, data.options);

        // Odeślij wynik do inicjatora
        game.socket.emit(`module.${NIPPON_MODULE_ID}`, {
          action: "skillTestResult",
          requestId: data.requestId,
          ...(result.error ? { error: result.message } : { result })
        });
      }

      // Inicjator dostaje wynik zdalnego testu
      else if (data.action === "skillTestResult") {
        const { requestId, result, error } = data;
        const resolver = pendingRequests[requestId];
        if (!resolver) return;

        delete pendingRequests[requestId];
        if (error) {
          console.error(`${NIPPON_MODULE_ID} | Błąd zdalnego testu:`, error);
          resolver({ error: true, message: error });
        } else {
          resolver(result);
        }
      }
    });
  }

  // ===== 2. API modułu =====
  const mod = game.modules.get(NIPPON_MODULE_ID);
  if (!mod) {
    console.error(`${NIPPON_MODULE_ID} | Nie znaleziono modułu w game.modules`);
    return;
  }

  /**
   * Niskopoziomowe API – wysyła prośbę o test umiejętności na właściwego usera.
   *
   * @param {Object} params
   * @param {string} params.actorUuid - UUID aktora, który ma wykonać test
   * @param {string} [params.userId]  - ID usera, któremu ma wyskoczyć okno (opcjonalne)
   * @param {string} params.skillName - Nazwa skilla (już zlokalizowana)
   * @param {Object} [params.options] - Opcje przekazywane do actor.setupSkill(...)
   */
  async function requestSkillTest({ actorUuid, userId, skillName, options = {} }) {
    if (!actorUuid || !skillName) {
      console.error(`${NIPPON_MODULE_ID} | Missing parameters in requestSkillTest`);
      return { error: true, message: "Missing parameters" };
    }

    let targetUserId = userId;

    try {
      const actor = await fromUuid(actorUuid);
      if (!actor) {
        console.error(`${NIPPON_MODULE_ID} | Actor not found for UUID:`, actorUuid);
        return { error: true, message: "Actor not found" };
      }

      if (!targetUserId) {
        // aktywne tokeny tego aktora na scenie
        const activeTokens = actor.getActiveTokens(true);

        // aktywni gracze posiadający OWNER na tokenie lub aktorze
        const owningPlayers = game.users.players.filter(u => {
          if (!u.active) return false;

          const ownsToken = activeTokens.some(t =>
            t.document?.testUserPermission(u, "OWNER")
          );
          const ownsActor = actor.testUserPermission(u, "OWNER");

          return ownsToken || ownsActor;
        });

        const playerOwner = owningPlayers[0];

        if (playerOwner) {
          targetUserId = playerOwner.id;
        } else {
          // aktywny GM -> dowolny GM -> aktualny user
          const activeGm = game.users.find(u => u.isGM && u.active);
          const anyGm = activeGm || game.users.find(u => u.isGM);
          targetUserId = anyGm ? anyGm.id : game.user.id;
        }
      }
    } catch (err) {
      console.error(`${NIPPON_MODULE_ID} | Błąd w requestSkillTest podczas ustalania usera:`, err);
      return { error: true, message: err.message || err.toString() };
    }

    // Jeżeli ten sam klient ma zrobić test → bez socketu
    if (targetUserId === game.user.id || !game.socket) {
      return await executeSkillTestLocal(actorUuid, skillName, options);
    }

    // Inny user – lecimy przez socket
    const requestId = foundry.utils.randomID();
    const promise = new Promise((resolve) => {
      pendingRequests[requestId] = resolve;
    });

    console.log(`${NIPPON_MODULE_ID} | Wysyłam remote skill test`, {
      actorUuid,
      targetUserId,
      skillName,
      options
    });

    game.socket.emit(`module.${NIPPON_MODULE_ID}`, {
      action: "executeSkillTest",
      requestId,
      actorUuid,
      userId: targetUserId,
      skillName,
      options
    });

    return promise;
  }

  /**
   * Wygodny wrapper do używania w efektach:
   *
   *   game.wfrp4e.remoteTests.skillTest(args.actor, "NAME.Athletics", {
   *     difficulty: "average",
   *     title: "Fiery Hands"
   *   });
   *
   * @param {Actor|Token|string} actorOrUuid - Aktor (lub jego uuid)
   * @param {string} skill       - nazwa skilla lub klucz i18n (np. "NAME.Athletics")
   * @param {Object} [opts]      - opcje:
   *        - difficulty: "average" | "easy" | "hard" | ...
   *        - title: dopisek do nazwy testu (np. "Fiery Hands")
   *        - userId: wymuszony user (opcjonalne)
   *        - fields: dodatkowe pola do options.fields
   *        - options: dodatkowe opcje do setupSkill
   */
  async function skillTest(actorOrUuid, skill, opts = {}) {
    // 1. Ustal UUID aktora
    let actorUuid = null;
    if (typeof actorOrUuid === "string") {
      actorUuid = actorOrUuid;
    } else if (actorOrUuid?.uuid) {
      actorUuid = actorOrUuid.uuid;
    } else if (actorOrUuid?.actor?.uuid) {
      actorUuid = actorOrUuid.actor.uuid;
    }

    if (!actorUuid) {
      console.error(`${NIPPON_MODULE_ID} | skillTest: nie mogę ustalić actorUuid`, actorOrUuid);
      return { error: true, message: "No actorUuid" };
    }

    // 2. Nazwa skilla – jeśli wygląda na klucz i18n ("NAME.X"), lokalizujemy
    const skillName = skill?.startsWith("NAME.")
      ? game.i18n.localize(skill)
      : skill;

    // 3. Wyciągamy opcje
	const difficulty = opts.difficulty;          // np. "average"
	const modifier   = opts.modifier;            // np. +20 / -10
	const title      = opts.title || "";         // np. "Fiery Hands"
	const userId     = opts.userId;              // opcjonalny wymuszony user
	const slBonus    = opts.slBonus;

	const baseFields  = foundry.utils.duplicate(opts.fields || {});
	const baseOptions = foundry.utils.duplicate(opts.options || {});

	// Nowy styl WFRP4e: fields: { difficulty: "average", modifier: 20 }
	if (difficulty != null && baseFields.difficulty == null) {
	  baseFields.difficulty = difficulty;
	}

	if (modifier != null && baseFields.modifier == null) {
	  baseFields.modifier = modifier;
	}
	
	if(slBonus != null && baseFields.slBonus == null){
		baseFields.slBonus = slBonus;
	}

    const options = {
      ...baseOptions,
      fields: baseFields
    };

    if (title) {
      options.appendTitle = ` - ${title}`;
    }

    return requestSkillTest({
      actorUuid,
      userId,
      skillName,
      options
    });
  }

  // Podpięcie API
  mod.api = mod.api || {};
  mod.api.remoteTests = {
    requestSkillTest,
    skillTest
  };

  game.wfrp4e = game.wfrp4e || {};
  game.wfrp4e.remoteTests = mod.api.remoteTests;

  console.log(`${NIPPON_MODULE_ID} | API remoteTests zarejestrowane`, mod.api.remoteTests);
});
