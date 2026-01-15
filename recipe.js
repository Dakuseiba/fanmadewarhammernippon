/* modules/wfrp4-nippon-by-dakuseiba/scripts/recipe.js */
const TYPE = `${NIPPON_MODULE_ID}.recipe`;

function registerRecipe() {
  const fields = foundry.data.fields;

  class RecipeModel extends GenericAspectModel {
    static placement = "talents";
    static label = "Recipe";
    static plural = "Recipes";

    static LOCALIZATION_PREFIXES = ["WH.Models.recipe"];

    static defineSchema() {
      const schema = super.defineSchema();

      schema.ingredients = new fields.ArrayField(
        new fields.SchemaField({
          item: new fields.EmbeddedDataField(DocumentReferenceModel),
          quantity: new fields.NumberField({ initial: 1, min: 1, integer: true })
        }),
        { initial: [] }
      );

      schema.result = new fields.SchemaField({
        item: new fields.EmbeddedDataField(DocumentReferenceModel),
        quantity: new fields.NumberField({ initial: 1, min: 1, integer: true })
      });

      schema.category = new fields.StringField({ initial: "" });

      schema.test = new fields.SchemaField({
        mode: new fields.StringField({ initial: "normal" }), // "normal" | "massive"
        skillName: new fields.StringField({ initial: "" }),

        // Normal (Extended)
        modifier: new fields.NumberField({ initial: 0, integer: true }),
        normalGoalSL: new fields.NumberField({ initial: 5, min: 1, integer: true }),
        normalProgressSL: new fields.NumberField({ initial: 0, min: 0, integer: true }),

        // Massive
        massiveAmount: new fields.NumberField({ initial: 1, min: 1, integer: true }),
        massiveChance: new fields.NumberField({ initial: 50, min: 0, max: 100, integer: true })
      });

		schema.quantity = new fields.SchemaField(
		  {
			value: new fields.NumberField({ initial: 1, min: 0, integer: true })
		  },
		  { initial: { value: 1 } }
		);

		schema.price = new fields.SchemaField(
		  {
			gc: new fields.NumberField({ initial: 0, min: 0, integer: true }),
			ss: new fields.NumberField({ initial: 0, min: 0, integer: true }),
			bp: new fields.NumberField({ initial: 0, min: 0, integer: true })
		  },
		  { initial: { gc: 0, ss: 0, bp: 0 } }
		);

		schema.availability = new fields.SchemaField(
		  {
			value: new fields.StringField({ initial: "common" })
		  },
		  { initial: { value: "common" } }
		);

      return schema;
    }

    _addModelProperties() {
      const rel = this.parent.actor?.items ?? game.items;
      for (const ing of this.ingredients) if (ing?.item) ing.item.relative = rel;
      if (this.result?.item) this.result.item.relative = rel;
    }

    get usable() { return true; }
    get tags() { return super.tags.add("recipe"); }

    /* ---------------- List view (jak runy) ---------------- */

    get listHeader() {
      return `<div class="flex large">Progress</div><div></div>`;
    }

    get listContent() {
      const actor = this.parent.actor;
      const mode = (this.parent.system?.test?.mode ?? "normal");

      if (mode !== "normal") {
        const dex = actor ? this._getDexBonus(actor) : 0;
        const base = Math.clamp(Number(this.parent.system?.test?.massiveChance ?? 0), 0, 100);
        return `<div class="large flex">Massive</div><div>Rate: ${base}%</div>`;
      }

		const val = Math.max(0, Number(this.parent.system?.test?.normalProgressSL ?? 0));
		const req = Math.max(1, Number(this.parent.system?.test?.normalGoalSL ?? 5));
		const pct = Math.clamp((val / req) * 100, 0, 100);
		const uuid = this.parent.uuid;

		return `
		  <div class="large flex progress-bar recipe-progress-click"
			   style="pointer-events:auto; cursor:pointer;"
			   data-recipe-progress="1"
			   data-recipe-uuid="${uuid}"
			   title="LPM: +1 SL | PPM: -1 SL">
			<div class="fill" style="width:${pct}%; pointer-events:auto;"></div>
		  </div>

		  <div class="recipe-progress-click"
			   style="pointer-events:auto; cursor:pointer;"
			   data-recipe-progress="1"
			   data-recipe-uuid="${uuid}"
			   title="LPM: +1 SL | PPM: -1 SL">
			${val} / ${req} SL
		  </div>
		`;
    }

    /* ---------------- Click on Recipe => perform usage ---------------- */

    async _performUsage(context = {}) {
      const actor = this.parent.actor;
      if (!actor) return ui.notifications.warn("Recipe musi być na postaci.");

      const mode = (this.parent.system?.test?.mode ?? "normal");
      if (mode === "massive") return this._performMassive(actor);
      return this._performNormal(actor);
    }

    /* ---------------- Normal (Extended) ---------------- */

    async _performNormal(actor) {
      if (!game.wfrp4e?.remoteTests?.skillTest) {
        return ui.notifications.error("Brak remoteTests.skillTest (sprawdź remote-test.js / kolejność ładowania).");
      }

      const sys = this.parent.system;
      const skillName = String(sys?.test?.skillName ?? "").trim();
      if (!skillName) return ui.notifications.warn("Ustaw nazwę skilla w recepcie.");
      if (!sys?.result?.item?.uuid) return ui.notifications.warn("Ustaw Wynik receptury.");

      // składniki 1x
      const missing = await this._getMissingIngredients(actor, { multiplier: 1 });
      if (missing.length) {
        const msg = missing.map(m => `${m.name} (${m.have ?? 0}/${m.need})`).join(", ");
        return ui.notifications.warn(`Brakuje składników: ${msg}`);
      }

      const modifier = Number(sys?.test?.modifier ?? 0);

      // gracz rzuca test
      const test = await game.wfrp4e.remoteTests.skillTest(actor, skillName, {
        modifier,
        title: `Craft (Normal) - ${this.parent.name}`
      });

      if (test?.error) return ui.notifications.error(`Test skilla: ${test.message ?? "błąd"}`);

      const SL = this._getSLFromRemoteTest(test);
	  let doublet = test.roll % 11 == 0;

      const goal = Math.max(1, Number(sys?.test?.normalGoalSL ?? 5));
      const current = Math.max(0, Number(sys?.test?.normalProgressSL ?? 0));
      let next = current + (doublet ? SL * 2 : SL);
      if (next < 0) next = 0;

      await this.parent.update({ "system.test.normalProgressSL": next });

      if (next < goal) {
        ui.notifications.info(`Postęp craftingu: ${next}/${goal} SL`);
        return;
      }

      // ukończone
      await this.parent.update({ "system.test.normalProgressSL": 0 });
      await this._consumeIngredients(actor, { multiplier: 1 });
      await this._produceResult(actor, { multiplier: 1 });

      ui.notifications.info("Ukończono recepturę!");
    }

    /* ---------------- Massive ---------------- */

    async _performMassive(actor) {
      if (!game.wfrp4e?.remoteTests?.skillTest) {
        return ui.notifications.error("Brak remoteTests.skillTest (sprawdź remote-test.js / kolejność ładowania).");
      }

      const sys = this.parent.system;
      const skillName = String(sys?.test?.skillName ?? "").trim();
      if (!skillName) return ui.notifications.warn("Ustaw nazwę skilla w recepcie.");
      if (!sys?.result?.item?.uuid) return ui.notifications.warn("Ustaw Wynik receptury.");

      const dexMax = this._getDexBonus(actor);
      if (dexMax < 1) return ui.notifications.warn("Dex Bonus = 0 → Massive craft niedostępny.");

      const maxByIngredients = await this._getMaxByIngredients(actor);
      const maxAllowed = Math.max(0, Math.min(dexMax, maxByIngredients));
      if (maxAllowed < 1) return ui.notifications.warn("Brak składników na Massive (0 możliwych prób).");

      // dialog ilości
      const defaultVal = Math.min(Number(sys?.test?.massiveAmount ?? 1), maxAllowed);
      const amount = await this._promptMassiveAmount({
        title: `Craft (Massive) - ${this.parent.name}`,
        max: maxAllowed,
        value: Math.max(1, defaultVal)
      });
      if (!amount) return;

      await this.parent.update({ "system.test.massiveAmount": amount });

      // sprawdź składniki dla amount
      const missing = await this._getMissingIngredients(actor, { multiplier: amount });
      if (missing.length) {
        const msg = missing.map(m => `${m.name} (${m.have ?? 0}/${m.need})`).join(", ");
        return ui.notifications.warn(`Brakuje składników: ${msg}`);
      }

      // gracz rzuca skill bez mod
      const test = await game.wfrp4e.remoteTests.skillTest(actor, skillName, {
        modifier: 0,
        title: `Craft (Massive) - ${this.parent.name}`
      });

      if (test?.error) return ui.notifications.error(`Test skilla: ${test.message ?? "błąd"}`);

      const baseChance = Math.clamp(Number(sys?.test?.massiveChance ?? 0), 0, 100);

      // doublet (jak w Twoim teście)
      const rollNum = this._coerceNumber(test?.roll?.total ?? test?.roll?.result ?? test?.roll) ?? 0;
      const doublet = rollNum % 11 === 0;

      const SL = this._getSLFromRemoteTest(test);
      const nSL = doublet ? (SL * 2) : SL;

      const modifiedChance = Math.clamp(baseChance + (nSL * 5), 0, 100);

      // masowe d100
      const massRoll = await (new Roll(`${amount}d100`)).roll({ async: true });
      const results = massRoll.dice?.[0]?.results?.map(r => r.result) ?? [];
      const successes = results.filter(r => r <= modifiedChance).length;

      // zużycie ZAWSZE za amount
      await this._consumeIngredients(actor, { multiplier: amount });

      // produkcja = successes * result.quantity
      await this._produceResult(actor, { multiplier: successes });

      await ChatMessage.create({
        content: `<b>Craft (Massive):</b> ${this.parent.name}<br>
                  SL z testu: <b>${nSL}</b> → Szansa: ${baseChance}% → <b>${modifiedChance}%</b><br>
                  Próby: <b>${amount}</b> (max: ${maxAllowed})<br>
                  Sukcesy tworzenia: <b>${successes}</b>`
      });

      ui.notifications.info(`Massive: ${successes}/${amount} sukcesów.`);
    }

    async _promptMassiveAmount({ title, max, value }) {
      const content = `
        <form>
          <div class="form-group">
            <label>Ilość prób (max ${max})</label>
            <input type="number" name="amount" min="1" max="${max}" step="1" value="${value}">
          </div>
          <p class="notes">Składniki zostaną zużyte za <b>każdą</b> próbę.</p>
        </form>
      `;

      return await new Promise(resolve => {
        new Dialog({
          title,
          content,
          buttons: {
            ok: {
              label: "Start",
              callback: (html) => {
                const raw = Number(html.find('input[name="amount"]').val());
                resolve(Math.clamp(raw, 1, max));
              }
            },
            cancel: { label: "Anuluj", callback: () => resolve(null) }
          },
          default: "ok",
          close: () => resolve(null)
        }).render(true);
      });
    }

    /* ---------------- Ingredient limits / missing / consume / produce ---------------- */

    async _getMaxByIngredients(actor) {
      const ings = this.parent.system?.ingredients ?? [];
      if (!ings.length) return Number.POSITIVE_INFINITY;

      let limit = Number.POSITIVE_INFINITY;
      for (const ing of ings) {
        const per = Math.max(1, Number(ing?.quantity ?? 1));
        const owned = await this._findActorItemForIngredient(ing?.item?.uuid, actor);
        if (!owned) return 0;
        const have = this._getItemQuantity(owned);
        limit = Math.min(limit, Math.floor(have / per));
      }
      return Number.isFinite(limit) ? limit : 0;
    }

    async _getMissingIngredients(actor, { multiplier = 1 } = {}) {
      const missing = [];
      const ings = this.parent.system?.ingredients ?? [];

      for (const ing of ings) {
        const per = Math.max(1, Number(ing?.quantity ?? 1));
        const need = per * Math.max(1, Number(multiplier ?? 1));

        const owned = await this._findActorItemForIngredient(ing?.item?.uuid, actor);
        if (!owned) {
          const ref = ing?.item?.uuid ? await fromUuid(ing.item.uuid) : null;
          missing.push({ name: ref?.name ?? "(nieznany)", need, have: 0 });
          continue;
        }

        const have = this._getItemQuantity(owned);
        if (have < need) missing.push({ name: owned.name, need, have });
      }

      return missing;
    }

    async _consumeIngredients(actor, { multiplier = 1 } = {}) {
      const ings = this.parent.system?.ingredients ?? [];
      for (const ing of ings) {
        const per = Math.max(1, Number(ing?.quantity ?? 1));
        const need = per * Math.max(1, Number(multiplier ?? 1));
        const owned = await this._findActorItemForIngredient(ing?.item?.uuid, actor);
        if (!owned) throw new Error("Ingredient not found");
        const have = this._getItemQuantity(owned);
        await this._setItemQuantity(owned, have - need);
      }
    }

    async _produceResult(actor, { multiplier = 1 } = {}) {
      const resUuid = this.parent.system?.result?.item?.uuid;
      if (!resUuid) return;

      const resDoc = await fromUuid(resUuid);
      if (!resDoc) return;

      const per = Math.max(1, Number(this.parent.system?.result?.quantity ?? 1));
      const qty = per * Math.max(0, Number(multiplier ?? 0));
      if (qty <= 0) return;

      const existing = await this._findExistingResultItem(actor, resDoc);
      if (existing) {
        const have = this._getItemQuantity(existing);
        await this._setItemQuantity(existing, have + qty);
      } else {
        const data = resDoc.toObject();
        if (data.system?.quantity?.value !== undefined) data.system.quantity.value = qty;
        else if (data.system?.quantity !== undefined) data.system.quantity = qty;
        else if (data.system?.amount?.value !== undefined) data.system.amount.value = qty;
        else if (data.system?.amount !== undefined) data.system.amount = qty;
        await actor.createEmbeddedDocuments("Item", [data]);
      }
    }

    /* ---------------- Helpers ---------------- */

    _getDexBonus(actor) {
      const bonus =
        actor?.system?.characteristics?.dex?.bonus?.value ??
        actor?.system?.characteristics?.dex?.bonus ??
        null;
      if (Number.isFinite(bonus)) return bonus;

      const value =
        actor?.system?.characteristics?.dex?.value ??
        actor?.system?.characteristics?.dex?.initial ??
        null;
      if (Number.isFinite(value)) return Math.floor(value / 10);

      return 0;
    }

    _getItemQuantity(item) {
      return Number(
        item.system?.quantity?.value ??
        item.system?.quantity ??
        item.system?.amount?.value ??
        item.system?.amount ??
        1
      );
    }

    async _setItemQuantity(item, qty) {
      if (item.system?.quantity?.value !== undefined) return item.update({ "system.quantity.value": qty });
      if (item.system?.quantity !== undefined) return item.update({ "system.quantity": qty });
      if (item.system?.amount?.value !== undefined) return item.update({ "system.amount.value": qty });
      if (item.system?.amount !== undefined) return item.update({ "system.amount": qty });
      if (qty <= 0) return item.delete();
    }

    async _findActorItemForIngredient(ingredientUuid, actor) {
      if (!ingredientUuid || !actor) return null;

      const doc = await fromUuid(ingredientUuid);
      if (!doc) return null;

      if (doc.actor?.id === actor.id) return doc;

      const candidates = new Set([doc.uuid, doc.flags?.core?.sourceId].filter(Boolean));
      const bySourceId = actor.items.find(i => candidates.has(i.flags?.core?.sourceId));
      if (bySourceId) return bySourceId;

      return actor.items.find(i => i.name === doc.name && i.type === doc.type) ?? null;
    }

    async _findExistingResultItem(actor, resultDoc) {
      if (!actor || !resultDoc) return null;

      const byId = actor.items.get(resultDoc.id);
      if (byId) return byId;

      const src = resultDoc.flags?.core?.sourceId ?? resultDoc.uuid;
      const bySourceId = actor.items.find(i => i.flags?.core?.sourceId === src);
      if (bySourceId) return bySourceId;

      return actor.items.find(i => i.name === resultDoc.name && i.type === resultDoc.type) ?? null;
    }

    _coerceNumber(v) {
      if (v === null || v === undefined) return null;
      if (typeof v === "number" && Number.isFinite(v)) return v;
      if (typeof v === "string") {
        const n = Number(v.trim().replace(",", "."));
        return Number.isFinite(n) ? n : null;
      }
      if (typeof v === "object") {
        const cand = v.value ?? v.total ?? v.current ?? v.modified ?? v.base ?? v.SL ?? v.sl ?? null;
        const n = Number(cand);
        return Number.isFinite(n) ? n : null;
      }
      return null;
    }

    _getSLFromRemoteTest(test) {
      let sl = this._coerceNumber(test?.SL ?? test?.sl ?? test?.result?.SL ?? test?.result?.sl);
      if (sl !== null) return sl;

      const roll = this._coerceNumber(test?.roll?.total ?? test?.roll?.result ?? test?.roll);
      const target = this._coerceNumber(test?.target?.value ?? test?.target);
      if (roll !== null && target !== null) return Math.floor(target / 10) - Math.floor(roll / 10);

      return 0;
    }
  }

  /* ===================== RecipeSheet (EDYCJA) ===================== */

  class RecipeSheet extends BaseWFRP4eItemSheet {
    static type = "recipe";

    static DEFAULT_OPTIONS = (() => {
      const opts = foundry.utils.mergeObject(super.DEFAULT_OPTIONS, {
        actions: {
          "ingredient-add": RecipeSheet._actionIngredientAdd,
          "ingredient-delete": RecipeSheet._actionIngredientDelete,
          "result-clear": RecipeSheet._actionResultClear
        },
        dragDrop: [{ dragSelector: null, dropSelector: "[data-drop-zone]" }]
      });

      opts.classes = [...(super.DEFAULT_OPTIONS.classes ?? []), RecipeSheet.type];
      return opts;
    })();

    static PARTS = {
      //header: { scrollable: [""], template: "systems/wfrp4e/templates/sheets/item/item-header.hbs", classes: ["sheet-header"] },
	  header: {
		  scrollable: [""],
		  template: `modules/${NIPPON_MODULE_ID}/templates/recipe-header.hbs`,
		  classes: ["sheet-header"]
	  },
      tabs: { scrollable: [""], template: "systems/wfrp4e/templates/sheets/item/item-tabs.hbs" },
      description: { scrollable: [""], template: "systems/wfrp4e/templates/sheets/item/tabs/item-description.hbs" },
      details: { scrollable: [""], template: `modules/${NIPPON_MODULE_ID}/templates/recipe-details.hbs` },
      effects: { scrollable: [""], template: "systems/wfrp4e/templates/sheets/item/tabs/item-effects.hbs" }
    };

    _isOpenedFromActor() {
      return (
        !!this.item.actor ||
        this.item.isEmbedded ||
        this.item.parent?.documentName === "Actor" ||
        String(this.item.uuid ?? "").startsWith("Actor.")
      );
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const actor = this.item.actor ?? (this.item.parent?.documentName === "Actor" ? this.item.parent : null);

      const mode = (this.item.system?.test?.mode ?? "normal");
      const isNormal = mode === "normal";
      const isMassive = mode === "massive";

      const massiveMax = actor
        ? (actor.system?.characteristics?.dex?.bonus?.value ?? actor.system?.characteristics?.dex?.bonus ?? Math.floor((actor.system?.characteristics?.dex?.value ?? 0) / 10))
        : 0;
		
	const actorSkills = actor
	  ? actor.items
		  .filter(i => i.type === "skill")
		  .map(i => i.name)
		  .filter(Boolean)
		  .sort((a, b) => a.localeCompare(b))
	  : [];

	context.actorSkillNames = actorSkills;
	
	context.craft = {
	  isOwned: this._isOpenedFromActor(),
	  isNormal,
	  isMassive,
	  massiveMax,

	  // ✅ do datalist
	  skillOptions: actorSkills,
	  skillDatalistId: `recipe-skill-list-${this.item.id}`
	};
	  
	  context.availabilityOptions =
		  game.wfrp4e?.config?.availability ??
		  globalThis.WFRP4E?.availability ??
		  {};

		// Wymuszamy "physical", żeby header pokazał Quantity/Enc/Price/Availability
		context.physical = true;

		// Dopilnuj hide, żeby header nie próbował renderować pól których nie chcemy
		context.hide = context.hide ?? {};
		context.hide.category = true;      // ukryj Category w headerze
		context.hide.quantity = false;
		context.hide.price = false;
		context.hide.availability = false;
		
		context.resolved = {
		  ingredients: [],
		  result: { uuid: "", name: "", img: "", hasDoc: false }
		};

		const ings = this.item.system?.ingredients ?? [];
		for (const ing of ings) {
		  const uuid = ing?.item?.uuid ?? "";
		  let doc = null;
		  try {
			doc = uuid ? await fromUuid(uuid) : null;
		  } catch (e) {
			doc = null;
		  }
		  context.resolved.ingredients.push({
			uuid,
			name: doc?.name ?? "",
			img: doc?.img ?? "",
			hasDoc: !!doc
		  });
		}

		const resUuid = this.item.system?.result?.item?.uuid ?? "";
		let resDoc = null;
		try {
		  resDoc = resUuid ? await fromUuid(resUuid) : null;
		} catch (e) {
		  resDoc = null;
		}
		context.resolved.result = {
		  uuid: resUuid,
		  name: resDoc?.name ?? "",
		  img: resDoc?.img ?? "",
		  hasDoc: !!resDoc
		};
      return context;
    }

    static async _actionIngredientAdd(event) {
      event.preventDefault(); event.stopPropagation();
      if (this._isOpenedFromActor()) return ui.notifications.warn("Nie edytuj receptury z poziomu aktora.");
      const current = foundry.utils.duplicate(this.item.system.ingredients ?? []);
      current.push({ item: { uuid: "" }, quantity: 1 });
      await this.item.update({ "system.ingredients": current });
    }

    static async _actionIngredientDelete(event, target) {
      event.preventDefault(); event.stopPropagation();
      if (this._isOpenedFromActor()) return ui.notifications.warn("Nie edytuj receptury z poziomu aktora.");
      const idx = Number(target.dataset.index);
      if (!Number.isInteger(idx)) return;
      const current = foundry.utils.duplicate(this.item.system.ingredients ?? []);
      current.splice(idx, 1);
      await this.item.update({ "system.ingredients": current });
    }

    static async _actionResultClear(event) {
      event.preventDefault(); event.stopPropagation();
      if (this._isOpenedFromActor()) return ui.notifications.warn("Nie edytuj receptury z poziomu aktora.");
      await this.item.update({ "system.result.item": { uuid: "" } });
    }

    async _updateObject(event, formData) {
      // read-only konfiguracja, jeśli otwarte z aktora
		if (this._isOpenedFromActor()) {
		  const locked = new Set([
			"system.test.mode",
			"system.test.modifier",
			"system.test.normalGoalSL",
			"system.test.massiveChance",
			"system.test.massiveAmount"
		  ]);

		  for (const k of Object.keys(formData)) {
			if (
			  k.startsWith("system.ingredients.") ||
			  k.startsWith("system.result.") ||
			  k.startsWith("system.price.") ||
			  k.startsWith("system.availability.") ||
			  locked.has(k)
			) {
			  delete formData[k];
			}
		  }
		}
      return super._updateObject(event, formData);
    }

    async _onDrop(event) {
      if (this._isOpenedFromActor()) return;

      let data;
      try {
        data = TextEditor.getDragEventData(event);
      } catch {
        const raw = event.dataTransfer?.getData("text/plain") ?? "{}";
        data = JSON.parse(raw);
      }

      if (data?.type !== "Item") return super._onDrop?.(event);

      const uuid = data.uuid ?? (data.id ? `Item.${data.id}` : null);
      if (!uuid) return;

      const doc = await fromUuid(uuid);
      if (!doc || doc.documentName !== "Item") return;

      const dropTarget = event.target?.closest?.("[data-drop-zone]");
      const zone = dropTarget?.dataset?.dropZone;
      if (!zone) return;

      if (zone === "result") {
        await this.item.update({ "system.result.item": { uuid: doc.uuid } });
        return;
      }

      if (zone === "ingredients") {
        const current = foundry.utils.duplicate(this.item.system.ingredients ?? []);
        current.push({ item: { uuid: doc.uuid }, quantity: 1 });
        await this.item.update({ "system.ingredients": current });
        return;
      }

      if (zone === "ingredient-row") {
        const idx = Number(dropTarget.dataset.index);
        if (!Number.isInteger(idx)) return;
        const current = foundry.utils.duplicate(this.item.system.ingredients ?? []);
        if (!current[idx]) return;
        current[idx].item = { uuid: doc.uuid };
        await this.item.update({ "system.ingredients": current });
        return;
      }

      return super._onDrop?.(event);
    }
  }

  // Register model + sheet
  CONFIG.Item.dataModels[TYPE] = RecipeModel;
  foundry.applications.apps.DocumentSheetConfig.registerSheet(Item, NIPPON_MODULE_ID, RecipeSheet, {
    types: [TYPE],
    makeDefault: true
  });
}

Hooks.once("init", () => {
  if (typeof GenericAspectModel === "undefined") {
    console.error(`[${NIPPON_MODULE_ID}] GenericAspectModel not found. Recipe not registered.`);
    return;
  }
  
  game.settings.register(NIPPON_MODULE_ID, "recipeEncumbranceFix_v1", {
	  scope: "world",
	  config: false,
	  type: Boolean,
	  default: false
	});
  registerRecipe();
});

Hooks.once("ready", () => {
  // nie binduj drugi raz przy hot-reloadach
  if (game.modules.get(NIPPON_MODULE_ID)?.flags?.recipeProgressBound) return;
  game.modules.get(NIPPON_MODULE_ID)?.setFlag?.(NIPPON_MODULE_ID, "recipeProgressBound", true).catch(() => {});

  const findProgressEl = (ev) =>
    ev.target?.closest?.("[data-recipe-progress='1'][data-recipe-uuid]");

  const isActorItemUuid = (uuid) =>
    typeof uuid === "string" && uuid.startsWith("Actor.") && uuid.includes(".Item.");

  const adjust = async (el, delta) => {
    const uuid = el.dataset.recipeUuid;
    if (!uuid || !isActorItemUuid(uuid)) return;

    const item = await fromUuid(uuid);
    if (!item) return;

    // tylko nasz typ receptury
    if (item.type !== "wfrp4-nippon-by-dakuseiba.recipe") return;

    // tylko Normal
    if ((item.system?.test?.mode ?? "normal") !== "normal") return;

    // uprawnienia: owner lub GM
    if (!(item.isOwner || game.user.isGM)) return;

    const goal = Math.max(1, Number(item.system?.test?.normalGoalSL ?? 5));
    const cur  = Math.max(0, Number(item.system?.test?.normalProgressSL ?? 0));
    const next = Math.clamp(cur + delta, 0, goal);
    if (next === cur) return;

    await item.update({ "system.test.normalProgressSL": next });
  };

  // LPM (+1) — przechwytujemy click na progress, żeby nie odpaliło "use" na wierszu
  document.addEventListener("click", (ev) => {
    const el = findProgressEl(ev);
    if (!el) return;

    // tylko lewy
    if (ev.button !== 0) return;

    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();

    adjust(el, +1);
  }, true);

  // PPM (-1) — blokujemy menu systemu i odejmujemy 1
  document.addEventListener("contextmenu", (ev) => {
    const el = findProgressEl(ev);
    if (!el) return;

    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();

    adjust(el, -1);
  }, true);
});

Hooks.once("ready", async () => {
  if (!game.user.isGM) return;
  if (game.settings.get(NIPPON_MODULE_ID, "recipeEncumbranceFix_v1")) return;

  const RECIPE_TYPE = `${NIPPON_MODULE_ID}.recipe`;

  const fixOne = async (item) => {
    if (!item || item.type !== RECIPE_TYPE) return;

    const upd = {};

    // quantity.value ma istnieć i być liczbą
    const q = item.system?.quantity?.value;
    if (q === undefined || q === null || Number.isNaN(Number(q))) {
      upd["system.quantity.value"] = 1;
    }

    // encumbrance.value ma istnieć i być liczbą
    const e = item.system?.encumbrance?.value;
    if (e === undefined || e === null || Number.isNaN(Number(e))) {
      upd["system.encumbrance.value"] = 0;
    }

    // dla pewności: price i availability też niech istnieją
    if (item.system?.price?.gc === undefined) upd["system.price.gc"] = 0;
    if (item.system?.price?.ss === undefined) upd["system.price.ss"] = 0;
    if (item.system?.price?.bp === undefined) upd["system.price.bp"] = 0;
    if (item.system?.availability?.value === undefined) upd["system.availability.value"] = "common";

    if (Object.keys(upd).length) await item.update(upd);
  };

  // Items w katalogu
  for (const item of game.items) await fixOne(item);

  // Items na aktorach
  for (const a of game.actors) {
    for (const item of a.items) await fixOne(item);
  }

  await game.settings.set(NIPPON_MODULE_ID, "recipeEncumbranceFix_v1", true);
  ui.notifications.info("Recipe: naprawiono quantity/encumbrance (NaN).");
});

Hooks.on("preCreateItem", (doc, data) => {
  const t = data?.type ?? doc?.type;
  if (t !== TYPE) return;

  data.system ??= {};
  const sys = data.system;

  sys.quantity ??= {};
  sys.encumbrance ??= {};
  sys.price ??= {};
  sys.availability ??= {};

  const q = Number(sys.quantity.value);
  sys.quantity.value = Number.isFinite(q) ? q : 1;

  const e = Number(sys.encumbrance.value);
  sys.encumbrance.value = Number.isFinite(e) ? e : 0;

  const gc = Number(sys.price.gc);
  const ss = Number(sys.price.ss);
  const bp = Number(sys.price.bp);
  sys.price.gc = Number.isFinite(gc) ? gc : 0;
  sys.price.ss = Number.isFinite(ss) ? ss : 0;
  sys.price.bp = Number.isFinite(bp) ? bp : 0;

  sys.availability.value = sys.availability.value ?? "common";
});

Hooks.once("ready", () => {
  // nie binduj drugi raz
  if (game.modules.get(NIPPON_MODULE_ID)?.flags?.recipeOpenItemBound) return;
  game.modules.get(NIPPON_MODULE_ID)?.setFlag?.(NIPPON_MODULE_ID, "recipeOpenItemBound", true).catch(() => {});

  const findOpenEl = (ev) => ev.target?.closest?.("[data-open-uuid]");
  const isInRecipeSheet = (el) => {
    if (!el) return false;

    // 1) jesteśmy w details receptury
    if (el.closest?.(".recipe-details")) return true;

    // 2) albo formularz/item sheet ma klasę "recipe"
    const form = el.closest?.("form");
    if (form?.classList?.contains("recipe")) return true;

    // 3) albo okno aplikacji ma klasę "recipe"
    const win = el.closest?.(".window-app");
    if (win?.classList?.contains("recipe")) return true;

    return false;
  };

  // PPM najlepiej łapać na pointerdown (system często przejmuje contextmenu)
  document.addEventListener("pointerdown", async (ev) => {
    const el = findOpenEl(ev);
    if (!el) return;

    // tylko PPM
    if (ev.button !== 2) return;

    // tylko w sheetcie receptury
    if (!isInRecipeSheet(el)) return;

    const uuid = el.dataset.openUuid;
    if (!uuid) return;

    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();

    const doc = await fromUuid(uuid);
    if (!doc) {
      ui.notifications.warn("Nie mogę znaleźć przedmiotu po UUID.");
      return;
    }

    // otwórz kartę itemu
    doc.sheet?.render(true);
  }, true);

  // backup: jakby przeglądarka/core odpaliły contextmenu mimo wszystko
  document.addEventListener("contextmenu", (ev) => {
    const el = findOpenEl(ev);
    if (!el) return;
    if (!isInRecipeSheet(el)) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
  }, true);
});


